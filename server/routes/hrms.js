import express from 'express';
import multer from 'multer';
import prisma from '../lib/prisma.js';
import { verifySessionToken, sanitizeEmployee, sanitizeDirectoryEmployee, EMPLOYEE_SUMMARY_SELECT } from '../lib/password.js';
import { formatDbErrorMessage } from '../lib/dbError.js';
import { uploadEmployeePhoto } from '../lib/s3.js';
import {
  HOLIDAY_CALENDAR,
  SHIFT_SCHEDULES,
  OFFICE_COORDS,
  LEAVE_TOTAL_QUOTAS,
  LEAVE_CANCELLATION_POLICY,
  getLeaveBalanceField,
  findOverlappingHoliday,
  canDirectCancelApprovedLeave,
  ensureEmployeeHrmsData
} from '../lib/hrmsSeed.js';
import hrmsAdminRouter from './hrmsAdmin.js';

const router = express.Router();

// Admin Command Center endpoints (protected by requireAdminAuth)
router.use('/admin', hrmsAdminRouter);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 }
});

function haversineMeters(lat1, lon1, lat2, lon2) {
  const R = 6371000;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

function formatTimeNow() {
  return new Date().toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true
  });
}

function toYmdDate(input, label) {
  if (label && /^\d{4}-\d{2}-\d{2}$/.test(String(label).trim())) {
    return String(label).trim();
  }
  const d = new Date(input);
  return Number.isNaN(d.getTime()) ? '' : d.toISOString().split('T')[0];
}

const ALLOWED_MEDICAL_MIME = new Set([
  'application/pdf',
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp'
]);

// Middleware: authenticate logged-in employee
async function requireEmployeeAuth(req, res, next) {
  try {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const decoded = verifySessionToken(token);

    if (!decoded || decoded.role !== 'employee' || !decoded.id) {
      return res.status(401).json({ success: false, message: 'Please sign in to access your employee portal.' });
    }

    const employee = await prisma.employee.findUnique({
      where: { id: decoded.id },
      select: EMPLOYEE_SUMMARY_SELECT
    });
    if (!employee) {
      return res.status(401).json({ success: false, message: 'Employee account not found.' });
    }

    req.employee = employee;
    next();
  } catch (err) {
    console.error('[requireEmployeeAuth]', err);
    res.status(401).json({ success: false, message: 'Session verification failed.' });
  }
}

router.use(requireEmployeeAuth);

// GET /api/hrms/workspace — loads complete portal state for signed-in employee
router.get('/workspace', async (req, res) => {
  try {
    await ensureEmployeeHrmsData(req.employee);
    const employeeId = req.employee.id;

    const [
      leaves,
      attendance,
      payslips,
      expenses,
      okrs,
      courses,
      myEngagement,
      teamRecognitions,
      tickets,
      dependents,
      allEmployees
    ] = await Promise.all([
      prisma.leaveRequest.findMany({ where: { employeeId }, orderBy: { createdAt: 'desc' } }),
      prisma.attendanceLog.findMany({ where: { employeeId }, orderBy: { createdAt: 'desc' } }),
      prisma.payslip.findMany({ where: { employeeId }, orderBy: [{ year: 'desc' }, { monthNumber: 'desc' }] }),
      prisma.expenseClaim.findMany({ where: { employeeId }, orderBy: { createdAt: 'desc' } }),
      prisma.goalOkr.findMany({ where: { employeeId }, orderBy: { createdAt: 'desc' } }),
      prisma.learningCourse.findMany({ where: { employeeId }, orderBy: { createdAt: 'asc' } }),
      prisma.engagementItem.findMany({ where: { employeeId }, orderBy: { createdAt: 'desc' } }),
      prisma.engagementItem.findMany({
        where: { kind: 'Recognition' },
        orderBy: { createdAt: 'desc' },
        take: 15
      }),
      prisma.supportTicket.findMany({ where: { employeeId }, orderBy: { createdAt: 'desc' } }),
      prisma.dependent.findMany({ where: { employeeId }, orderBy: { createdAt: 'desc' } }),
      prisma.employee.findMany({ select: EMPLOYEE_SUMMARY_SELECT, orderBy: { name: 'asc' } })
    ]);

    const surveys = myEngagement.filter((e) => e.kind === 'Survey');

    res.json({
      success: true,
      data: {
        employee: sanitizeEmployee(req.employee),
        holidays: HOLIDAY_CALENDAR,
        leaveQuotas: LEAVE_TOTAL_QUOTAS,
        leavePolicy: LEAVE_CANCELLATION_POLICY,
        shifts: SHIFT_SCHEDULES,
        officeCoords: OFFICE_COORDS,
        leaves: leaves.map((l) => {
          const policy = canDirectCancelApprovedLeave(l);
          return {
            ...l,
            canDirectCancel: policy.allowed,
            cancelPolicyReason: policy.reason
          };
        }),
        attendance,
        payslips,
        expenses,
        okrs,
        courses,
        recognitions: teamRecognitions,
        surveys,
        tickets,
        dependents,
        directory: allEmployees.map(sanitizeDirectoryEmployee)
      }
    });
  } catch (err) {
    console.error('[GET /api/hrms/workspace]', err);
    res.status(500).json({ success: false, message: formatDbErrorMessage(err, 'Failed to load workspace data') });
  }
});

// --- 1. LEAVE & TIME OFF (State Machine: Draft -> Pending -> Approved/Rejected/Withdrawn/CancellationPending/Cancelled) ---
async function parseAndValidateLeaveInput(body, file, existingDoc = null) {
  const {
    leaveType,
    daySession = 'Full Day',
    startDate,
    endDate,
    startDateLabel,
    endDateLabel,
    reason
  } = body || {};

  if (!leaveType || (!startDate && !startDateLabel) || (!endDate && !endDateLabel) || !reason?.trim()) {
    throw { statusCode: 400, message: 'Leave type, dates, and reason are required.' };
  }

  const startYmd = toYmdDate(startDate, startDateLabel);
  const endYmd = toYmdDate(endDate, endDateLabel);
  if (!startYmd || !endYmd) {
    throw { statusCode: 400, message: 'Invalid start or end date.' };
  }
  if (endYmd < startYmd) {
    throw { statusCode: 400, message: 'End date cannot be earlier than start date.' };
  }

  const overlappingHoliday = findOverlappingHoliday(startYmd, endYmd);
  if (overlappingHoliday) {
    throw {
      statusCode: 400,
      message: `Leave cannot be applied on a company holiday (${overlappingHoliday.name} on ${overlappingHoliday.date}).`
    };
  }

  const normalizedSession = ['Full Day', 'First Half', 'Second Half'].includes(daySession)
    ? daySession
    : 'Full Day';

  let days;
  if (normalizedSession === 'First Half' || normalizedSession === 'Second Half') {
    if (startYmd !== endYmd) {
      throw {
        statusCode: 400,
        message: `${normalizedSession} leave applies to a single date. Keep Start Date and End Date the same.`
      };
    }
    days = 0.5;
  } else {
    const startUtc = new Date(`${startYmd}T12:00:00.000Z`);
    const endUtc = new Date(`${endYmd}T12:00:00.000Z`);
    days = Math.round((endUtc - startUtc) / (1000 * 60 * 60 * 24)) + 1;
  }

  let medicalDocumentUrl = existingDoc?.url || null;
  let medicalDocumentName = existingDoc?.name || null;
  if (file) {
    if (!ALLOWED_MEDICAL_MIME.has(file.mimetype)) {
      throw { statusCode: 400, message: 'Medical document must be a PDF, JPG, PNG, or WEBP file (max 5MB).' };
    }
    const uploaded = await uploadEmployeePhoto(file);
    medicalDocumentUrl = uploaded.photoUrl;
    medicalDocumentName = file.originalname || 'medical-document';
  }

  return {
    leaveType,
    daySession: normalizedSession,
    startYmd,
    endYmd,
    days,
    reason: reason.trim(),
    medicalDocumentUrl,
    medicalDocumentName
  };
}

async function lockBalanceForSubmit(employee, leaveType, days, medicalDocumentUrl) {
  if (leaveType === 'Sick' && days > 2 && !medicalDocumentUrl) {
    throw {
      statusCode: 400,
      message: 'Medical certificate / document upload is required for Sick Leave exceeding 2 days.'
    };
  }

  const balanceField = getLeaveBalanceField(leaveType);
  const availableBalance = balanceField
    ? (employee[balanceField] ?? LEAVE_TOTAL_QUOTAS[leaveType] ?? 0)
    : 0;

  if (balanceField && availableBalance < days) {
    throw {
      statusCode: 400,
      message: `Insufficient ${leaveType} balance (${availableBalance} days available, ${days} requested).`
    };
  }

  if (balanceField) {
    await prisma.employee.update({
      where: { id: employee.id },
      data: { [balanceField]: Math.max(0, +(availableBalance - days).toFixed(2)) }
    });
  }
}

async function restoreEmployeeBalance(employeeId, leaveType, days) {
  const balanceField = getLeaveBalanceField(leaveType);
  if (!balanceField) return;
  const emp = await prisma.employee.findUnique({ where: { id: employeeId } });
  if (!emp) return;
  const currentBal = emp[balanceField] ?? LEAVE_TOTAL_QUOTAS[leaveType] ?? 0;
  await prisma.employee.update({
    where: { id: employeeId },
    data: { [balanceField]: +(currentBal + days).toFixed(2) }
  });
}

// POST /api/hrms/leaves — Save as Draft OR Submit (locks balance -> Pending)
router.post('/leaves', upload.single('medicalDocument'), async (req, res) => {
  try {
    const isDraft = req.body?.submissionMode === 'draft';
    const parsed = await parseAndValidateLeaveInput(req.body, req.file);

    if (!isDraft) {
      await lockBalanceForSubmit(req.employee, parsed.leaveType, parsed.days, parsed.medicalDocumentUrl);
    }

    const created = await prisma.leaveRequest.create({
      data: {
        employeeId: req.employee.id,
        leaveType: parsed.leaveType,
        daySession: parsed.daySession,
        startDate: new Date(`${parsed.startYmd}T12:00:00.000Z`),
        endDate: new Date(`${parsed.endYmd}T12:00:00.000Z`),
        days: parsed.days,
        reason: parsed.reason,
        medicalDocumentUrl: parsed.medicalDocumentUrl,
        medicalDocumentName: parsed.medicalDocumentName,
        status: isDraft ? 'Draft' : 'Pending',
        balanceState: isDraft ? 'None' : 'Locked',
        approverName: req.employee.managerName || 'VP of Operations'
      }
    });

    res.status(201).json({ success: true, data: created });
  } catch (err) {
    if (err?.statusCode) {
      return res.status(err.statusCode).json({ success: false, message: err.message });
    }
    console.error('[POST /api/hrms/leaves]', err);
    res.status(500).json({ success: false, message: err.message || 'Failed to save leave request.' });
  }
});

// PUT /api/hrms/leaves/:id — Update Draft (and optionally submit -> Pending)
router.put('/leaves/:id', upload.single('medicalDocument'), async (req, res) => {
  try {
    const existing = await prisma.leaveRequest.findUnique({ where: { id: req.params.id } });
    if (!existing || existing.employeeId !== req.employee.id) {
      return res.status(404).json({ success: false, message: 'Leave request not found.' });
    }
    if (existing.status !== 'Draft') {
      return res.status(400).json({ success: false, message: 'Only Draft requests can be edited.' });
    }

    const isDraft = req.body?.submissionMode === 'draft';
    const parsed = await parseAndValidateLeaveInput(req.body, req.file, {
      url: existing.medicalDocumentUrl,
      name: existing.medicalDocumentName
    });

    if (!isDraft) {
      await lockBalanceForSubmit(req.employee, parsed.leaveType, parsed.days, parsed.medicalDocumentUrl);
    }

    const updated = await prisma.leaveRequest.update({
      where: { id: existing.id },
      data: {
        leaveType: parsed.leaveType,
        daySession: parsed.daySession,
        startDate: new Date(`${parsed.startYmd}T12:00:00.000Z`),
        endDate: new Date(`${parsed.endYmd}T12:00:00.000Z`),
        days: parsed.days,
        reason: parsed.reason,
        medicalDocumentUrl: parsed.medicalDocumentUrl,
        medicalDocumentName: parsed.medicalDocumentName,
        status: isDraft ? 'Draft' : 'Pending',
        balanceState: isDraft ? 'None' : 'Locked'
      }
    });

    res.json({ success: true, data: updated });
  } catch (err) {
    if (err?.statusCode) {
      return res.status(err.statusCode).json({ success: false, message: err.message });
    }
    console.error('[PUT /api/hrms/leaves/:id]', err);
    res.status(500).json({ success: false, message: err.message || 'Failed to update draft.' });
  }
});

// POST /api/hrms/leaves/:id/submit — Draft -> Pending (balance locked)
router.post('/leaves/:id/submit', async (req, res) => {
  try {
    const existing = await prisma.leaveRequest.findUnique({ where: { id: req.params.id } });
    if (!existing || existing.employeeId !== req.employee.id) {
      return res.status(404).json({ success: false, message: 'Leave request not found.' });
    }
    if (existing.status !== 'Draft') {
      return res.status(400).json({ success: false, message: `Cannot submit a request in ${existing.status} state.` });
    }

    const startYmd = new Date(existing.startDate).toISOString().split('T')[0];
    const endYmd = new Date(existing.endDate).toISOString().split('T')[0];
    const overlappingHoliday = findOverlappingHoliday(startYmd, endYmd);
    if (overlappingHoliday) {
      return res.status(400).json({
        success: false,
        message: `Leave cannot be submitted on a company holiday (${overlappingHoliday.name} on ${overlappingHoliday.date}).`
      });
    }

    await lockBalanceForSubmit(req.employee, existing.leaveType, existing.days, existing.medicalDocumentUrl);

    const updated = await prisma.leaveRequest.update({
      where: { id: existing.id },
      data: {
        status: 'Pending',
        balanceState: 'Locked'
      }
    });

    res.json({ success: true, data: updated, message: 'Draft submitted. Leave balance is now locked pending approval.' });
  } catch (err) {
    if (err?.statusCode) {
      return res.status(err.statusCode).json({ success: false, message: err.message });
    }
    console.error('[POST /api/hrms/leaves/:id/submit]', err);
    res.status(500).json({ success: false, message: 'Failed to submit draft.' });
  }
});

// POST /api/hrms/leaves/:id/withdraw — Pending -> Withdrawn (balance restored)
router.post('/leaves/:id/withdraw', async (req, res) => {
  try {
    const existing = await prisma.leaveRequest.findUnique({ where: { id: req.params.id } });
    if (!existing || existing.employeeId !== req.employee.id) {
      return res.status(404).json({ success: false, message: 'Leave request not found.' });
    }
    if (existing.status !== 'Pending') {
      return res.status(400).json({ success: false, message: 'Only Pending requests can be withdrawn.' });
    }

    await restoreEmployeeBalance(req.employee.id, existing.leaveType, existing.days);

    const updated = await prisma.leaveRequest.update({
      where: { id: existing.id },
      data: {
        status: 'Withdrawn',
        balanceState: 'Restored'
      }
    });

    res.json({ success: true, data: updated, message: 'Pending leave withdrawn and locked balance restored.' });
  } catch (err) {
    console.error('[POST /api/hrms/leaves/:id/withdraw]', err);
    res.status(500).json({ success: false, message: 'Failed to withdraw leave request.' });
  }
});

// POST /api/hrms/leaves/:id/cancel — Approved -> Cancelled (if policy allows) OR CancellationPending
router.post('/leaves/:id/cancel', async (req, res) => {
  try {
    const existing = await prisma.leaveRequest.findUnique({ where: { id: req.params.id } });
    if (!existing || existing.employeeId !== req.employee.id) {
      return res.status(404).json({ success: false, message: 'Leave request not found.' });
    }
    if (existing.status !== 'Approved') {
      return res.status(400).json({
        success: false,
        message: 'Only Approved leaves can be cancelled or sent for cancellation approval.'
      });
    }

    const reasonText = String(req.body?.reason || '').trim();
    const policyCheck = canDirectCancelApprovedLeave(existing);

    if (policyCheck.allowed) {
      await restoreEmployeeBalance(req.employee.id, existing.leaveType, existing.days);
      const updated = await prisma.leaveRequest.update({
        where: { id: existing.id },
        data: {
          status: 'Cancelled',
          balanceState: 'Restored',
          cancellationReason: reasonText || 'Cancelled directly by employee (within policy)'
        }
      });
      return res.json({
        success: true,
        data: updated,
        directCancelled: true,
        message: 'Approved leave cancelled directly within policy and balance restored.'
      });
    }

    const updated = await prisma.leaveRequest.update({
      where: { id: existing.id },
      data: {
        status: 'CancellationPending',
        cancellationReason: reasonText || 'Employee requested cancellation'
      }
    });

    res.json({
      success: true,
      data: updated,
      directCancelled: false,
      message: `${policyCheck.reason} Status moved to CancellationPending.`
    });
  } catch (err) {
    console.error('[POST /api/hrms/leaves/:id/cancel]', err);
    res.status(500).json({ success: false, message: 'Failed to process leave cancellation.' });
  }
});

// DELETE /api/hrms/leaves/:id — Delete Draft (or discard never-submitted draft)
router.delete('/leaves/:id', async (req, res) => {
  try {
    const existing = await prisma.leaveRequest.findUnique({ where: { id: req.params.id } });
    if (!existing || existing.employeeId !== req.employee.id) {
      return res.status(404).json({ success: false, message: 'Leave request not found.' });
    }
    if (existing.status !== 'Draft') {
      return res.status(400).json({
        success: false,
        message: 'Only Draft requests can be deleted. Use Withdraw for Pending or Cancel for Approved leaves.'
      });
    }

    await prisma.leaveRequest.delete({ where: { id: existing.id } });
    res.json({ success: true, message: 'Draft leave deleted.' });
  } catch (err) {
    console.error('[DELETE /api/hrms/leaves/:id]', err);
    res.status(500).json({ success: false, message: 'Failed to delete draft leave.' });
  }
});

// --- 2. ATTENDANCE & SHIFTS (Geo-tag, Geo-fence, Selfie, Regularization) ---
router.post('/attendance/checkin', upload.single('selfie'), async (req, res) => {
  try {
    const {
      latitude,
      longitude,
      mode = 'Office',
      locationLabel
    } = req.body || {};

    const lat = latitude ? parseFloat(latitude) : OFFICE_COORDS.latitude;
    const lon = longitude ? parseFloat(longitude) : OFFICE_COORDS.longitude;
    const distanceMeters = haversineMeters(lat, lon, OFFICE_COORDS.latitude, OFFICE_COORDS.longitude);
    const withinGeoFence = distanceMeters <= OFFICE_COORDS.radiusMeters;

    let selfieUrl = null;
    if (req.file) {
      const uploaded = await uploadEmployeePhoto(req.file);
      selfieUrl = uploaded.photoUrl;
    }

    const todayLabel = new Date().toISOString().split('T')[0];

    const log = await prisma.attendanceLog.create({
      data: {
        employeeId: req.employee.id,
        dateLabel: todayLabel,
        checkInTime: formatTimeNow(),
        checkOutTime: null,
        status: mode === 'WFH' ? 'WFH' : 'Present',
        latitude: lat,
        longitude: lon,
        locationLabel:
          locationLabel ||
          (withinGeoFence ? OFFICE_COORDS.name : `Remote Geo-Tag (${lat.toFixed(4)}, ${lon.toFixed(4)})`),
        withinGeoFence,
        distanceMeters,
        selfieUrl,
        shiftName: req.employee.shiftName || 'General Shift (09:30 AM - 06:30 PM)',
        regularizationStatus: 'None'
      }
    });

    res.status(201).json({ success: true, data: log });
  } catch (err) {
    console.error('[POST /api/hrms/attendance/checkin]', err);
    res.status(500).json({ success: false, message: err.message || 'Check-in failed.' });
  }
});

router.post('/attendance/checkout', async (req, res) => {
  try {
    const latest = await prisma.attendanceLog.findFirst({
      where: {
        employeeId: req.employee.id,
        OR: [{ checkOutTime: null }, { checkOutTime: { isSet: false } }]
      },
      orderBy: { createdAt: 'desc' }
    });

    if (!latest) {
      return res.status(400).json({ success: false, message: 'No active check-in found to check out from.' });
    }

    const updated = await prisma.attendanceLog.update({
      where: { id: latest.id },
      data: { checkOutTime: formatTimeNow() }
    });

    res.json({ success: true, data: updated });
  } catch (err) {
    console.error('[POST /api/hrms/attendance/checkout]', err);
    res.status(500).json({ success: false, message: 'Check-out failed.' });
  }
});

router.post('/attendance/regularize', async (req, res) => {
  try {
    const { dateLabel, checkInTime, checkOutTime, note } = req.body || {};
    if (!dateLabel || !note?.trim()) {
      return res.status(400).json({ success: false, message: 'Date and regularization reason are required.' });
    }

    const log = await prisma.attendanceLog.create({
      data: {
        employeeId: req.employee.id,
        dateLabel,
        checkInTime: checkInTime || '09:30 AM',
        checkOutTime: checkOutTime || '06:30 PM',
        status: 'Regularized',
        locationLabel: 'Regularized Entry',
        withinGeoFence: true,
        distanceMeters: 0,
        shiftName: req.employee.shiftName || 'General Shift (09:30 AM - 06:30 PM)',
        regularizationNote: note.trim(),
        regularizationStatus: 'Pending'
      }
    });

    res.status(201).json({ success: true, data: log });
  } catch (err) {
    console.error('[POST /api/hrms/attendance/regularize]', err);
    res.status(500).json({ success: false, message: 'Regularization request failed.' });
  }
});

// --- 3. PAYROLL & TAX ---
router.patch('/payroll/regime', async (req, res) => {
  try {
    const { taxRegime } = req.body || {};
    if (!['New Regime', 'Old Regime'].includes(taxRegime)) {
      return res.status(400).json({ success: false, message: 'Select New Regime or Old Regime.' });
    }

    const payslips = await prisma.payslip.findMany({ where: { employeeId: req.employee.id } });
    await Promise.all(
      payslips.map((p) => {
        const tds = taxRegime === 'Old Regime' ? Math.round(p.tds * 1.12) : Math.round((p.basicSalary + p.hra) * 0.085);
        const gross = p.basicSalary + p.hra + p.specialAllowance + p.bonus;
        const netPay = gross - (p.pfDeduction + p.professionalTax + tds);
        return prisma.payslip.update({
          where: { id: p.id },
          data: { taxRegime, tds, netPay }
        });
      })
    );

    const updated = await prisma.payslip.findMany({
      where: { employeeId: req.employee.id },
      orderBy: [{ year: 'desc' }, { monthNumber: 'desc' }]
    });
    res.json({ success: true, data: updated });
  } catch (err) {
    console.error('[PATCH /api/hrms/payroll/regime]', err);
    res.status(500).json({ success: false, message: 'Failed to update tax regime.' });
  }
});

// --- 4. TRAVEL & EXPENSE CLAIMS (Receipt Upload + Automated Policy Check) ---
const POLICY_CAPS = {
  Meals: 2500,
  Travel: 25000,
  Lodging: 8000,
  Equipment: 15000,
  Internet: 2000
};

router.post('/expenses', upload.single('receipt'), async (req, res) => {
  try {
    const { claimType = 'Reimbursement', category = 'Meals', title, destination, amount, expenseDate } = req.body || {};
    const numericAmount = parseFloat(amount);

    if (!title?.trim() || Number.isNaN(numericAmount) || numericAmount <= 0) {
      return res.status(400).json({ success: false, message: 'Valid title and positive amount are required.' });
    }

    let receiptUrl = null;
    if (req.file) {
      const uploaded = await uploadEmployeePhoto(req.file);
      receiptUrl = uploaded.photoUrl;
    }

    const cap = POLICY_CAPS[category] || 10000;
    const isFlagged = numericAmount > cap;
    const policyCheckStatus = isFlagged ? 'Flagged' : 'Passed';
    const policyNote = isFlagged
      ? `Exceeds ₹${cap.toLocaleString()} ${category} policy cap — routed for Finance/VP exception approval.`
      : `Compliant with ₹${cap.toLocaleString()} ${category} policy threshold.`;

    const created = await prisma.expenseClaim.create({
      data: {
        employeeId: req.employee.id,
        claimType,
        category,
        title: title.trim(),
        destination: destination ? String(destination).trim() : null,
        amount: numericAmount,
        expenseDate: expenseDate ? new Date(expenseDate) : new Date(),
        receiptUrl,
        policyCheckStatus,
        policyNote,
        status: 'Pending'
      }
    });

    res.status(201).json({ success: true, data: created });
  } catch (err) {
    console.error('[POST /api/hrms/expenses]', err);
    res.status(500).json({ success: false, message: err.message || 'Failed to submit claim.' });
  }
});

// --- 5. PERFORMANCE, OKRS & APPRAISALS ---
router.post('/okrs', async (req, res) => {
  try {
    const { title, quarter = 'Q4 2026', keyResult, appraisalCycle = 'Annual 2026' } = req.body || {};
    if (!title?.trim() || !keyResult?.trim()) {
      return res.status(400).json({ success: false, message: 'OKR title and measurable Key Result are required.' });
    }

    const created = await prisma.goalOkr.create({
      data: {
        employeeId: req.employee.id,
        title: title.trim(),
        quarter,
        keyResult: keyResult.trim(),
        progress: 0,
        status: 'On Track',
        appraisalCycle,
        selfRating: 4,
        managerRating: 4
      }
    });

    res.status(201).json({ success: true, data: created });
  } catch (err) {
    console.error('[POST /api/hrms/okrs]', err);
    res.status(500).json({ success: false, message: 'Failed to create OKR.' });
  }
});

router.patch('/okrs/:id', async (req, res) => {
  try {
    const existing = await prisma.goalOkr.findUnique({ where: { id: req.params.id } });
    if (!existing || existing.employeeId !== req.employee.id) {
      return res.status(404).json({ success: false, message: 'OKR not found.' });
    }

    const { progress, status, selfRating, peerFeedback } = req.body || {};
    const nextProgress = progress !== undefined ? Math.min(100, Math.max(0, parseInt(progress, 10))) : existing.progress;
    const nextStatus = nextProgress === 100 ? 'Completed' : status || existing.status;

    const updated = await prisma.goalOkr.update({
      where: { id: existing.id },
      data: {
        progress: nextProgress,
        status: nextStatus,
        selfRating: selfRating !== undefined ? parseInt(selfRating, 10) : existing.selfRating,
        peerFeedback: peerFeedback !== undefined ? String(peerFeedback).trim() : existing.peerFeedback
      }
    });

    res.json({ success: true, data: updated });
  } catch (err) {
    console.error('[PATCH /api/hrms/okrs/:id]', err);
    res.status(500).json({ success: false, message: 'Failed to update OKR.' });
  }
});

// --- 6. LEARNING & COMPLIANCE (LMS) ---
router.patch('/courses/:id', async (req, res) => {
  try {
    const existing = await prisma.learningCourse.findUnique({ where: { id: req.params.id } });
    if (!existing || existing.employeeId !== req.employee.id) {
      return res.status(404).json({ success: false, message: 'Course not found.' });
    }

    const { progress } = req.body || {};
    const nextProgress = Math.min(100, Math.max(0, parseInt(progress ?? 100, 10)));
    const nextStatus = nextProgress === 100 ? 'Completed' : nextProgress > 0 ? 'In Progress' : 'Not Started';
    const certificateId =
      nextProgress === 100
        ? existing.certificateId || `CERT-TP-${Date.now().toString().slice(-5)}`
        : existing.certificateId;

    const updated = await prisma.learningCourse.update({
      where: { id: existing.id },
      data: { progress: nextProgress, status: nextStatus, certificateId }
    });

    res.json({ success: true, data: updated });
  } catch (err) {
    console.error('[PATCH /api/hrms/courses/:id]', err);
    res.status(500).json({ success: false, message: 'Failed to update course progress.' });
  }
});

// --- 7. RECOGNITION, REWARDS, SURVEYS & e-NPS ---
router.post('/engagement/recognize', async (req, res) => {
  try {
    const { toName, badgeName = 'Team Player', points = 100, message } = req.body || {};
    if (!toName?.trim() || !message?.trim()) {
      return res.status(400).json({ success: false, message: 'Colleague name and appreciation message are required.' });
    }

    const created = await prisma.engagementItem.create({
      data: {
        employeeId: req.employee.id,
        kind: 'Recognition',
        badgeName,
        fromName: req.employee.name,
        toName: toName.trim(),
        points: parseInt(points, 10) || 100,
        message: message.trim()
      }
    });

    res.status(201).json({ success: true, data: created });
  } catch (err) {
    console.error('[POST /api/hrms/engagement/recognize]', err);
    res.status(500).json({ success: false, message: 'Failed to send recognition.' });
  }
});

router.post('/engagement/survey/:id', async (req, res) => {
  try {
    const existing = await prisma.engagementItem.findUnique({ where: { id: req.params.id } });
    if (!existing || existing.employeeId !== req.employee.id) {
      return res.status(404).json({ success: false, message: 'Survey not found.' });
    }

    const { selectedOption, npsScore } = req.body || {};
    const updated = await prisma.engagementItem.update({
      where: { id: existing.id },
      data: {
        selectedOption: selectedOption || existing.selectedOption,
        npsScore: npsScore !== undefined ? parseInt(npsScore, 10) : existing.npsScore
      }
    });

    res.json({ success: true, data: updated });
  } catch (err) {
    console.error('[POST /api/hrms/engagement/survey/:id]', err);
    res.status(500).json({ success: false, message: 'Failed to save survey response.' });
  }
});

// --- 8. HELPDESK TICKETING (HR / IT / Finance) ---
const ASSIGNED_TEAMS = {
  HR: 'People Operations Desk',
  IT: 'IT Infrastructure Desk',
  Finance: 'Payroll & Finance Desk'
};

router.post('/tickets', async (req, res) => {
  try {
    const { department = 'IT', subject, priority = 'Medium', description } = req.body || {};
    if (!subject?.trim() || !description?.trim()) {
      return res.status(400).json({ success: false, message: 'Subject and description are required.' });
    }

    const created = await prisma.supportTicket.create({
      data: {
        employeeId: req.employee.id,
        ticketNumber: `TKT-${Math.floor(1000 + Math.random() * 8999)}`,
        department,
        subject: subject.trim(),
        priority,
        description: description.trim(),
        status: 'Open',
        assignedTeam: ASSIGNED_TEAMS[department] || 'Service Desk'
      }
    });

    res.status(201).json({ success: true, data: created });
  } catch (err) {
    console.error('[POST /api/hrms/tickets]', err);
    res.status(500).json({ success: false, message: 'Failed to raise ticket.' });
  }
});

router.patch('/tickets/:id', async (req, res) => {
  try {
    const existing = await prisma.supportTicket.findUnique({ where: { id: req.params.id } });
    if (!existing || existing.employeeId !== req.employee.id) {
      return res.status(404).json({ success: false, message: 'Ticket not found.' });
    }

    const { status } = req.body || {};
    const updated = await prisma.supportTicket.update({
      where: { id: existing.id },
      data: { status: status || 'Resolved' }
    });

    res.json({ success: true, data: updated });
  } catch (err) {
    console.error('[PATCH /api/hrms/tickets/:id]', err);
    res.status(500).json({ success: false, message: 'Failed to update ticket status.' });
  }
});

// --- 9. BANK DETAILS & DEPENDENTS ---
router.patch('/bank-details', async (req, res) => {
  try {
    const { bankName, bankAccountNumber, bankIfsc, bankAccountHolder } = req.body || {};
    const cleanBankName = String(bankName || '').trim();
    const cleanAccount = String(bankAccountNumber || '').replace(/\s+/g, '');
    const cleanIfsc = String(bankIfsc || '').trim().toUpperCase();
    const cleanHolder = String(bankAccountHolder || req.employee.name || '').trim();

    if (!cleanBankName || cleanBankName.length < 2) {
      return res.status(400).json({ success: false, message: 'Please enter a valid Bank Name.' });
    }
    if (!/^[0-9]{6,22}$/.test(cleanAccount)) {
      return res.status(400).json({ success: false, message: 'Account Number must contain 6 to 22 digits.' });
    }
    if (!/^[A-Z]{4}0[A-Z0-9]{6}$/.test(cleanIfsc)) {
      return res.status(400).json({
        success: false,
        message: 'Enter a valid 11-character IFSC Code (e.g. HDFC0001234).'
      });
    }

    const updated = await prisma.employee.update({
      where: { id: req.employee.id },
      data: {
        bankName: cleanBankName,
        bankAccountNumber: cleanAccount,
        bankIfsc: cleanIfsc,
        bankAccountHolder: cleanHolder
      }
    });

    res.json({ success: true, data: sanitizeEmployee(updated) });
  } catch (err) {
    console.error('[PATCH /api/hrms/bank-details]', err);
    res.status(500).json({ success: false, message: 'Failed to save bank details.' });
  }
});

router.post('/dependents', async (req, res) => {
  try {
    const { name, relationship, dateOfBirth, phone, coveredInInsurance = true } = req.body || {};
    if (!String(name || '').trim() || !String(relationship || '').trim()) {
      return res.status(400).json({ success: false, message: 'Dependent name and relationship are required.' });
    }

    const created = await prisma.dependent.create({
      data: {
        employeeId: req.employee.id,
        name: String(name).trim(),
        relationship: String(relationship).trim(),
        dateOfBirth: dateOfBirth ? new Date(dateOfBirth) : null,
        phone: phone ? String(phone).trim() : null,
        coveredInInsurance: Boolean(coveredInInsurance)
      }
    });

    res.status(201).json({ success: true, data: created });
  } catch (err) {
    console.error('[POST /api/hrms/dependents]', err);
    res.status(500).json({ success: false, message: 'Failed to add dependent.' });
  }
});

router.delete('/dependents/:id', async (req, res) => {
  try {
    const existing = await prisma.dependent.findUnique({ where: { id: req.params.id } });
    if (!existing || existing.employeeId !== req.employee.id) {
      return res.status(404).json({ success: false, message: 'Dependent record not found.' });
    }

    await prisma.dependent.delete({ where: { id: existing.id } });
    res.json({ success: true, message: 'Dependent removed.' });
  } catch (err) {
    console.error('[DELETE /api/hrms/dependents/:id]', err);
    res.status(500).json({ success: false, message: 'Failed to remove dependent.' });
  }
});

export default router;
