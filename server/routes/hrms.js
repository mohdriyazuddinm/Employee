import express from 'express';
import multer from 'multer';
import prisma from '../lib/prisma.js';
import { verifySessionToken, sanitizeEmployee, sanitizeDirectoryEmployee, EMPLOYEE_SUMMARY_SELECT } from '../lib/password.js';
import { formatDbErrorMessage } from '../lib/dbError.js';
import { uploadEmployeePhoto } from '../lib/s3.js';
import { sendLeaveNotificationEmail } from '../lib/email.js';
import {
  HOLIDAY_CALENDAR,
  LOCATION_OPTIONS,
  CLIENT_OPTIONS,
  OPTIONAL_HOLIDAY_QUOTA,
  WEEKLY_OFF_DAYS,
  BLACKOUT_PERIODS,
  SHIFT_SCHEDULES,
  OFFICE_COORDS,
  LEAVE_TOTAL_QUOTAS,
  LEAVE_POLICY_RULES,
  LEAVE_CANCELLATION_POLICY,
  getLeaveBalanceField,
  normalizeLeaveTypeKey,
  getApplicableHolidays,
  getDbHolidays,
  createNotification,
  findOverlappingHoliday,
  canDirectCancelApprovedLeave,
  ensureEmployeeHrmsData
} from '../lib/hrmsSeed.js';
import {
  evaluateLeavePreview,
  appendLedgerEntry,
  buildEmployeeBalanceSummary,
  getEmployeeSelectedOptionalHolidayIds,
  buildApprovalSteps,
  enumerateYmdDates
} from '../lib/leaveEngine.js';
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
      allEmployees,
      leaveLedger,
      optionalHolidays,
      compOffRequests,
      wfhRequests,
      dbHolidays,
      notifications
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
      prisma.employee.findMany({ select: EMPLOYEE_SUMMARY_SELECT, orderBy: { name: 'asc' } }),
      prisma.leaveLedger.findMany({ where: { employeeId }, orderBy: { createdAt: 'desc' } }),
      prisma.employeeOptionalHoliday.findMany({ where: { employeeId }, orderBy: { createdAt: 'desc' } }),
      prisma.compOffRequest.findMany({ where: { employeeId }, orderBy: { createdAt: 'desc' } }),
      prisma.wfhRequest.findMany({ where: { employeeId }, orderBy: { createdAt: 'desc' } }),
      getDbHolidays({ onlyAdopted: true }),
      prisma.notification.findMany({
        where: { audience: 'EMPLOYEE', employeeId },
        orderBy: { createdAt: 'desc' },
        take: 30
      })
    ]);

    const surveys = myEngagement.filter((e) => e.kind === 'Survey');
    const selectedOptionalHolidayIds = optionalHolidays.map((o) => o.holidayId);
    const leaveBalances = await buildEmployeeBalanceSummary(req.employee, leaveLedger, leaves);
    const applicableHolidays = getApplicableHolidays(
      req.employee.location || 'All Offices',
      selectedOptionalHolidayIds,
      req.employee.clientName || 'Internal',
      dbHolidays
    );

    res.json({
      success: true,
      data: {
        employee: sanitizeEmployee(req.employee),
        holidays: dbHolidays,
        applicableHolidayIds: applicableHolidays.map((h) => h.id),
        locationOptions: LOCATION_OPTIONS,
        clientOptions: CLIENT_OPTIONS,
        notifications,
        unreadNotificationCount: notifications.filter((n) => !n.isRead).length,
        selectedOptionalHolidayIds,
        optionalHolidayQuota: OPTIONAL_HOLIDAY_QUOTA,
        weeklyOffDays: WEEKLY_OFF_DAYS,
        blackoutPeriods: BLACKOUT_PERIODS,
        leaveQuotas: LEAVE_TOTAL_QUOTAS,
        leavePolicyRules: LEAVE_POLICY_RULES,
        leavePolicy: LEAVE_CANCELLATION_POLICY,
        leaveBalances,
        leaveLedger,
        compOffRequests,
        wfhRequests,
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

// --- 1. LEAVE & TIME OFF (Ledger, Preview Engine, State Machine, Comp-Off, WFH, Holidays) ---
function parseNotifyEmails(val) {
  if (Array.isArray(val)) return val.map((v) => String(v).trim()).filter(Boolean);
  if (typeof val === 'string' && val.trim()) {
    try {
      const parsed = JSON.parse(val);
      if (Array.isArray(parsed)) return parsed.map((v) => String(v).trim()).filter(Boolean);
    } catch {
      return val.split(',').map((v) => v.trim()).filter(Boolean);
    }
  }
  return [];
}

async function lockBalanceAndRecordLedger(employee, leaveType, days, refRequestId) {
  const balanceField = getLeaveBalanceField(leaveType);
  if (leaveType === 'LOP') {
    const currentLop = employee.lopDaysUsed ?? 0;
    await prisma.employee.update({
      where: { id: employee.id },
      data: { lopDaysUsed: +(currentLop + days).toFixed(2) }
    });
    await appendLedgerEntry({
      employeeId: employee.id,
      leaveType: 'LOP',
      txnType: 'LOCK',
      days: -days,
      refRequestId,
      note: `Unpaid leave (LOP) locked for ${days} day(s)`
    });
    return;
  }

  if (balanceField) {
    const available = employee[balanceField] ?? LEAVE_TOTAL_QUOTAS[leaveType] ?? 0;
    await prisma.employee.update({
      where: { id: employee.id },
      data: { [balanceField]: Math.max(0, +(available - days).toFixed(2)) }
    });
  }

  // FIFO deduction across earned Comp-Off credits when consuming Comp-Off
  if (leaveType === 'Comp-Off') {
    let remainingToConsume = days;
    const credits = await prisma.compOffRequest.findMany({
      where: { employeeId: employee.id, status: 'Approved', remainingDays: { gt: 0 } },
      orderBy: { expiresOn: 'asc' }
    });
    for (const credit of credits) {
      if (remainingToConsume <= 0) break;
      const take = Math.min(credit.remainingDays, remainingToConsume);
      await prisma.compOffRequest.update({
        where: { id: credit.id },
        data: { remainingDays: +(credit.remainingDays - take).toFixed(2) }
      });
      remainingToConsume = +(remainingToConsume - take).toFixed(2);
    }
  }

  await appendLedgerEntry({
    employeeId: employee.id,
    leaveType,
    txnType: 'LOCK',
    days: -days,
    refRequestId,
    note: `Locked ${days} day(s) on leave submission`
  });
}

async function restoreEmployeeBalanceAndLedger(employeeId, leaveType, days, refRequestId, noteText) {
  const emp = await prisma.employee.findUnique({ where: { id: employeeId } });
  if (!emp) return;

  if (leaveType === 'LOP') {
    const curLop = emp.lopDaysUsed ?? 0;
    await prisma.employee.update({
      where: { id: employeeId },
      data: { lopDaysUsed: Math.max(0, +(curLop - days).toFixed(2)) }
    });
  } else {
    const balanceField = getLeaveBalanceField(leaveType);
    if (balanceField) {
      const currentBal = emp[balanceField] ?? LEAVE_TOTAL_QUOTAS[leaveType] ?? 0;
      await prisma.employee.update({
        where: { id: employeeId },
        data: { [balanceField]: +(currentBal + days).toFixed(2) }
      });
    }
  }

  await appendLedgerEntry({
    employeeId,
    leaveType,
    txnType: 'UNLOCK',
    days,
    refRequestId,
    note: noteText || `Restored ${days} day(s)`
  });
}

async function prepareAndValidateRequest(req, file, existingDoc = null, excludeRequestId = null, isDraft = false) {
  const {
    leaveType,
    daySession,
    startSession,
    endSession,
    startDate,
    endDate,
    startDateLabel,
    endDateLabel,
    reason,
    contactNumber,
    notifyEmails
  } = req.body || {};

  if (!leaveType || (!startDate && !startDateLabel) || (!endDate && !endDateLabel) || !reason?.trim()) {
    throw { statusCode: 400, message: 'Leave type, dates, and reason are required.' };
  }

  const startYmd = toYmdDate(startDate, startDateLabel);
  const endYmd = toYmdDate(endDate, endDateLabel);
  const resolvedStartSession = startSession || daySession || 'Full Day';
  const resolvedEndSession = startYmd === endYmd ? resolvedStartSession : endSession || 'Full Day';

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

  const preview = await evaluateLeavePreview({
    employee: req.employee,
    leaveType,
    startYmd,
    endYmd,
    startSession: resolvedStartSession,
    endSession: resolvedEndSession,
    hasMedicalDoc: Boolean(medicalDocumentUrl),
    ignoreDocumentCheck: isDraft,
    excludeRequestId
  });

  if (!preview.valid) {
    throw { statusCode: 400, message: preview.errors[0] };
  }

  return {
    ...preview,
    reason: reason.trim(),
    contactNumber: String(contactNumber || '').trim() || null,
    notifyEmails: parseNotifyEmails(notifyEmails),
    medicalDocumentUrl,
    medicalDocumentName
  };
}

// GET /api/hrms/leaves/balances
router.get('/leaves/balances', async (req, res) => {
  try {
    const [ledger, leaves] = await Promise.all([
      prisma.leaveLedger.findMany({ where: { employeeId: req.employee.id }, orderBy: { createdAt: 'desc' } }),
      prisma.leaveRequest.findMany({ where: { employeeId: req.employee.id } })
    ]);
    const summary = await buildEmployeeBalanceSummary(req.employee, ledger, leaves);
    res.json({ success: true, data: summary });
  } catch (err) {
    console.error('[GET /leaves/balances]', err);
    res.status(500).json({ success: false, message: 'Failed to load leave balances.' });
  }
});

// GET /api/hrms/leaves/ledger?type=
router.get('/leaves/ledger', async (req, res) => {
  try {
    const where = { employeeId: req.employee.id };
    if (req.query.type && req.query.type !== 'ALL') {
      where.leaveType = String(req.query.type);
    }
    const entries = await prisma.leaveLedger.findMany({ where, orderBy: { createdAt: 'desc' } });
    res.json({ success: true, data: entries });
  } catch (err) {
    console.error('[GET /leaves/ledger]', err);
    res.status(500).json({ success: false, message: 'Failed to load leave ledger.' });
  }
});

// Helper: Notify Admin in-app & via email when an employee submits a leave request
async function notifyAdminOfLeaveSubmission(employee, leaveReq) {
  const startLabel = new Date(leaveReq.startDate).toISOString().split('T')[0];
  const endLabel = new Date(leaveReq.endDate).toISOString().split('T')[0];
  const ruleName = LEAVE_POLICY_RULES[leaveReq.leaveType]?.name || leaveReq.leaveType;

  await createNotification({
    audience: 'ADMIN',
    category: 'LEAVE',
    refRequestId: leaveReq.id,
    title: `Leave Request: ${employee.name}`,
    message: `${employee.name} (${employee.department}) applied for ${ruleName} (${leaveReq.days}d: ${startLabel} → ${endLabel}).`
  });

  const adminEmail = (process.env.ADMIN_EMAIL || '').trim();
  if (adminEmail && adminEmail.includes('@') && !adminEmail.endsWith('@company.com')) {
    sendLeaveNotificationEmail({
      to: adminEmail,
      subject: `[TeamPulse] Leave Request from ${employee.name} (${leaveReq.days}d)`,
      headline: `New Leave Application Pending Review`,
      badgeText: 'Admin Action Required',
      badgeColor: '#d97706',
      recipientName: 'Administrator',
      summaryText: `<strong>${employee.name}</strong> has submitted a new leave request that requires your approval.`,
      details: [
        { label: 'Employee', value: `${employee.name} (${employee.department})` },
        { label: 'Leave Type', value: ruleName },
        { label: 'Dates', value: `${startLabel} to ${endLabel}` },
        { label: 'Days', value: `${leaveReq.days} day(s)` },
        { label: 'Reason', value: leaveReq.reason }
      ]
    }).catch(() => {});
  }
}

// POST /api/hrms/holidays/optional/select
router.post('/holidays/optional/select', async (req, res) => {
  try {
    const { holidayId } = req.body || {};
    const dbHolidays = await getDbHolidays({ onlyAdopted: true });
    const holiday = dbHolidays.find((h) => h.id === holidayId && h.kind === 'OPTIONAL');
    if (!holiday) {
      return res.status(400).json({ success: false, message: 'Valid optional holiday is required.' });
    }
    const year = Number(holiday.date.slice(0, 4)) || 2026;
    const existing = await prisma.employeeOptionalHoliday.findFirst({
      where: { employeeId: req.employee.id, holidayId, year }
    });

    if (existing) {
      await prisma.employeeOptionalHoliday.delete({ where: { id: existing.id } });
      return res.json({ success: true, selected: false, message: `Removed optional holiday: ${holiday.name}.` });
    }

    const currentCount = await prisma.employeeOptionalHoliday.count({
      where: { employeeId: req.employee.id, year }
    });
    if (currentCount >= OPTIONAL_HOLIDAY_QUOTA) {
      return res.status(400).json({
        success: false,
        message: `You can select up to ${OPTIONAL_HOLIDAY_QUOTA} optional holidays for ${year}. Unselect one first.`
      });
    }

    await prisma.employeeOptionalHoliday.create({
      data: { employeeId: req.employee.id, holidayId, year }
    });
    res.json({ success: true, selected: true, message: `Selected optional holiday: ${holiday.name}.` });
  } catch (err) {
    console.error('[POST /holidays/optional/select]', err);
    res.status(500).json({ success: false, message: 'Failed to update optional holiday selection.' });
  }
});

// POST /api/hrms/leaves/preview — Live validation & working day calculation without saving
router.post('/leaves/preview', async (req, res) => {
  try {
    const {
      leaveType = 'Annual',
      startDate,
      endDate,
      startDateLabel,
      endDateLabel,
      daySession,
      startSession,
      endSession,
      hasMedicalDoc = false,
      excludeRequestId = null
    } = req.body || {};

    const startYmd = toYmdDate(startDate, startDateLabel);
    const endYmd = toYmdDate(endDate, endDateLabel);
    const resolvedStartSession = startSession || daySession || 'Full Day';
    const resolvedEndSession = startYmd === endYmd ? resolvedStartSession : endSession || 'Full Day';

    const preview = await evaluateLeavePreview({
      employee: req.employee,
      leaveType,
      startYmd,
      endYmd,
      startSession: resolvedStartSession,
      endSession: resolvedEndSession,
      hasMedicalDoc: Boolean(hasMedicalDoc),
      ignoreDocumentCheck: false,
      excludeRequestId
    });

    res.json({ success: true, data: preview });
  } catch (err) {
    console.error('[POST /api/hrms/leaves/preview]', err);
    res.status(500).json({ success: false, message: 'Failed to preview leave calculation.' });
  }
});

// POST /api/hrms/leaves — Save as Draft OR Submit (locks balance -> Pending)
router.post('/leaves', upload.single('medicalDocument'), async (req, res) => {
  try {
    const isDraft = req.body?.submissionMode === 'draft';
    const parsed = await prepareAndValidateRequest(req, req.file, null, null, isDraft);
    const approverSteps = isDraft ? parsed.approvalSteps : parsed.approvalSteps;

    const created = await prisma.leaveRequest.create({
      data: {
        employeeId: req.employee.id,
        leaveType: parsed.leaveType,
        daySession: parsed.startSession,
        startSession: parsed.startSession,
        endSession: parsed.endSession,
        startDate: new Date(`${parsed.startYmd}T12:00:00.000Z`),
        endDate: new Date(`${parsed.endYmd}T12:00:00.000Z`),
        days: parsed.days,
        workingDays: parsed.workingDays,
        calendarDays: parsed.calendarDays,
        sandwichDays: parsed.sandwichDays,
        dayBreakdown: parsed.dayBreakdown,
        reason: parsed.reason,
        contactNumber: parsed.contactNumber,
        notifyEmails: parsed.notifyEmails,
        medicalDocumentUrl: parsed.medicalDocumentUrl,
        medicalDocumentName: parsed.medicalDocumentName,
        status: isDraft ? 'Draft' : 'Pending',
        balanceState: isDraft ? 'None' : 'Locked',
        approverName: approverSteps[0]?.approverName || req.employee.managerName || 'VP of Operations',
        approvalSteps: approverSteps
      }
    });

    if (!isDraft) {
      await lockBalanceAndRecordLedger(req.employee, parsed.leaveType, parsed.days, created.id);
      await notifyAdminOfLeaveSubmission(req.employee, created);
    }

    res.status(201).json({ success: true, data: created, warnings: parsed.warnings });
  } catch (err) {
    if (err?.statusCode) {
      return res.status(err.statusCode).json({ success: false, message: err.message });
    }
    console.error('[POST /api/hrms/leaves]', err);
    res.status(500).json({ success: false, message: err.message || 'Failed to save leave request.' });
  }
});

// PUT /api/hrms/leaves/:id — Update Draft or SentBack request
router.put('/leaves/:id', upload.single('medicalDocument'), async (req, res) => {
  try {
    const existing = await prisma.leaveRequest.findUnique({ where: { id: req.params.id } });
    if (!existing || existing.employeeId !== req.employee.id) {
      return res.status(404).json({ success: false, message: 'Leave request not found.' });
    }
    if (!['Draft', 'SentBack'].includes(existing.status)) {
      return res.status(400).json({ success: false, message: 'Only Draft or SentBack requests can be edited.' });
    }

    const isDraft = req.body?.submissionMode === 'draft';
    const parsed = await prepareAndValidateRequest(
      req,
      req.file,
      { url: existing.medicalDocumentUrl, name: existing.medicalDocumentName },
      existing.id,
      isDraft
    );

    const updated = await prisma.leaveRequest.update({
      where: { id: existing.id },
      data: {
        leaveType: parsed.leaveType,
        daySession: parsed.startSession,
        startSession: parsed.startSession,
        endSession: parsed.endSession,
        startDate: new Date(`${parsed.startYmd}T12:00:00.000Z`),
        endDate: new Date(`${parsed.endYmd}T12:00:00.000Z`),
        days: parsed.days,
        workingDays: parsed.workingDays,
        calendarDays: parsed.calendarDays,
        sandwichDays: parsed.sandwichDays,
        dayBreakdown: parsed.dayBreakdown,
        reason: parsed.reason,
        contactNumber: parsed.contactNumber,
        notifyEmails: parsed.notifyEmails,
        medicalDocumentUrl: parsed.medicalDocumentUrl,
        medicalDocumentName: parsed.medicalDocumentName,
        status: isDraft ? 'Draft' : 'Pending',
        balanceState: isDraft ? 'None' : 'Locked',
        approverName: parsed.approvalSteps[0]?.approverName || existing.approverName,
        approvalSteps: parsed.approvalSteps
      }
    });

    if (!isDraft) {
      await lockBalanceAndRecordLedger(req.employee, parsed.leaveType, parsed.days, updated.id);
      await notifyAdminOfLeaveSubmission(req.employee, updated);
    }

    res.json({ success: true, data: updated, warnings: parsed.warnings });
  } catch (err) {
    if (err?.statusCode) {
      return res.status(err.statusCode).json({ success: false, message: err.message });
    }
    console.error('[PUT /api/hrms/leaves/:id]', err);
    res.status(500).json({ success: false, message: err.message || 'Failed to update leave request.' });
  }
});

// POST /api/hrms/leaves/:id/submit — Draft / SentBack -> Pending (balance locked)
router.post('/leaves/:id/submit', async (req, res) => {
  try {
    const existing = await prisma.leaveRequest.findUnique({ where: { id: req.params.id } });
    if (!existing || existing.employeeId !== req.employee.id) {
      return res.status(404).json({ success: false, message: 'Leave request not found.' });
    }
    if (!['Draft', 'SentBack'].includes(existing.status)) {
      return res.status(400).json({ success: false, message: `Cannot submit a request in ${existing.status} state.` });
    }

    const startYmd = new Date(existing.startDate).toISOString().split('T')[0];
    const endYmd = new Date(existing.endDate).toISOString().split('T')[0];

    const preview = await evaluateLeavePreview({
      employee: req.employee,
      leaveType: existing.leaveType,
      startYmd,
      endYmd,
      startSession: existing.startSession || existing.daySession || 'Full Day',
      endSession: existing.endSession || existing.daySession || 'Full Day',
      hasMedicalDoc: Boolean(existing.medicalDocumentUrl),
      ignoreDocumentCheck: false,
      excludeRequestId: existing.id
    });

    if (!preview.valid) {
      return res.status(400).json({ success: false, message: preview.errors[0] });
    }

    const approvalSteps = buildApprovalSteps(req.employee, existing.leaveType, preview.days);
    await lockBalanceAndRecordLedger(req.employee, existing.leaveType, preview.days, existing.id);

    const updated = await prisma.leaveRequest.update({
      where: { id: existing.id },
      data: {
        days: preview.days,
        workingDays: preview.workingDays,
        sandwichDays: preview.sandwichDays,
        dayBreakdown: preview.dayBreakdown,
        status: 'Pending',
        balanceState: 'Locked',
        approvalSteps
      }
    });

    await notifyAdminOfLeaveSubmission(req.employee, updated);

    res.json({ success: true, data: updated, message: 'Submitted! Leave balance is now locked pending approval.' });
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

    await restoreEmployeeBalanceAndLedger(
      req.employee.id,
      existing.leaveType,
      existing.days,
      existing.id,
      `Withdrawn by employee (${existing.days}d unlocked)`
    );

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
      await restoreEmployeeBalanceAndLedger(
        req.employee.id,
        existing.leaveType,
        existing.days,
        existing.id,
        `Cancelled within policy by employee (+${existing.days}d restored)`
      );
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

// DELETE /api/hrms/leaves/:id — Delete Draft / SentBack
router.delete('/leaves/:id', async (req, res) => {
  try {
    const existing = await prisma.leaveRequest.findUnique({ where: { id: req.params.id } });
    if (!existing || existing.employeeId !== req.employee.id) {
      return res.status(404).json({ success: false, message: 'Leave request not found.' });
    }
    if (!['Draft', 'SentBack'].includes(existing.status)) {
      return res.status(400).json({
        success: false,
        message: 'Only Draft or SentBack requests can be deleted. Use Withdraw for Pending or Cancel for Approved leaves.'
      });
    }

    await prisma.leaveRequest.delete({ where: { id: existing.id } });
    res.json({ success: true, message: 'Draft leave deleted.' });
  } catch (err) {
    console.error('[DELETE /api/hrms/leaves/:id]', err);
    res.status(500).json({ success: false, message: 'Failed to delete draft leave.' });
  }
});

// POST /api/hrms/compoff/requests — Step 1 of Comp-Off: Request earned credit for holiday / weekend work
router.post('/compoff/requests', async (req, res) => {
  try {
    const { workedDate, workedDateLabel, hours, reason } = req.body || {};
    const ymd = toYmdDate(workedDate, workedDateLabel);
    const hrs = Number(hours || 0);
    if (!ymd || !hrs || !reason?.trim()) {
      return res.status(400).json({ success: false, message: 'Worked date, hours (>= 4), and reason are required.' });
    }
    if (hrs < 4) {
      return res.status(400).json({ success: false, message: 'Minimum 4 hours worked on a non-working day is required for a 0.5 day Comp-Off credit.' });
    }

    const dow = new Date(`${ymd}T12:00:00.000Z`).getUTCDay();
    const [optionalIds, dbHolidays] = await Promise.all([
      getEmployeeSelectedOptionalHolidayIds(req.employee.id, Number(ymd.slice(0, 4))),
      getDbHolidays({ onlyAdopted: true })
    ]);
    const isHoliday = getApplicableHolidays(
      req.employee.location || 'All Offices',
      optionalIds,
      req.employee.clientName || 'Internal',
      dbHolidays
    ).some((h) => h.date === ymd);
    const isWeeklyOff = WEEKLY_OFF_DAYS.includes(dow);
    if (!isHoliday && !isWeeklyOff) {
      return res.status(400).json({
        success: false,
        message: `${ymd} is a regular working weekday. Comp-Off can only be earned on a weekly off or holiday.`
      });
    }

    const creditDays = hrs >= 8 ? 1.0 : 0.5;
    const created = await prisma.compOffRequest.create({
      data: {
        employeeId: req.employee.id,
        workedDate: new Date(`${ymd}T12:00:00.000Z`),
        hours: hrs,
        creditDays,
        remainingDays: 0,
        reason: reason.trim(),
        status: 'Pending'
      }
    });

    await createNotification({
      audience: 'ADMIN',
      category: 'LEAVE',
      refRequestId: created.id,
      title: `Comp-Off Earn Request: ${req.employee.name}`,
      message: `${req.employee.name} requested +${creditDays}d Comp-Off for working ${hrs}h on ${ymd}.`
    });

    res.status(201).json({
      success: true,
      data: created,
      message: `Comp-Off earn request (${creditDays}d for ${hrs}h) submitted for manager approval.`
    });
  } catch (err) {
    console.error('[POST /api/hrms/compoff/requests]', err);
    res.status(500).json({ success: false, message: 'Failed to submit comp-off earn request.' });
  }
});

// POST /api/hrms/wfh/requests — Separate WFH / Remote Work request (marks Attendance WFH without touching Paid Leave)
router.post('/wfh/requests', async (req, res) => {
  try {
    const { startDate, endDate, startDateLabel, endDateLabel, location = 'Home Office', reason } = req.body || {};
    const startYmd = toYmdDate(startDate, startDateLabel);
    const endYmd = toYmdDate(endDate, endDateLabel);
    if (!startYmd || !endYmd || endYmd < startYmd || !reason?.trim()) {
      return res.status(400).json({ success: false, message: 'Valid WFH dates and reason are required.' });
    }

    const [optionalIds, dbHolidays] = await Promise.all([
      getEmployeeSelectedOptionalHolidayIds(req.employee.id, Number(startYmd.slice(0, 4))),
      getDbHolidays({ onlyAdopted: true })
    ]);
    const holidaySet = new Set(
      getApplicableHolidays(
        req.employee.location || 'All Offices',
        optionalIds,
        req.employee.clientName || 'Internal',
        dbHolidays
      ).map((h) => h.date)
    );
    const workingDates = enumerateYmdDates(startYmd, endYmd).filter((d) => {
      const dow = new Date(`${d}T12:00:00.000Z`).getUTCDay();
      return !WEEKLY_OFF_DAYS.includes(dow) && !holidaySet.has(d);
    });

    if (workingDates.length === 0) {
      return res.status(400).json({ success: false, message: 'Selected WFH range has 0 working days.' });
    }

    const wfhAvail = req.employee.wfhBalance ?? LEAVE_TOTAL_QUOTAS.WFH ?? 4;
    if (wfhAvail < workingDates.length) {
      return res.status(400).json({
        success: false,
        message: `Insufficient WFH quota (${wfhAvail}d remaining, ${workingDates.length}d requested).`
      });
    }

    const created = await prisma.wfhRequest.create({
      data: {
        employeeId: req.employee.id,
        startDate: new Date(`${startYmd}T12:00:00.000Z`),
        endDate: new Date(`${endYmd}T12:00:00.000Z`),
        days: workingDates.length,
        location: String(location || 'Home Office').trim(),
        reason: reason.trim(),
        status: 'Pending'
      }
    });

    await createNotification({
      audience: 'ADMIN',
      category: 'LEAVE',
      refRequestId: created.id,
      title: `WFH Request: ${req.employee.name}`,
      message: `${req.employee.name} requested WFH (${workingDates.length}d: ${startYmd} → ${endYmd}).`
    });

    res.status(201).json({
      success: true,
      data: created,
      message: `WFH request (${workingDates.length} working day(s)) submitted for approval.`
    });
  } catch (err) {
    console.error('[POST /api/hrms/wfh/requests]', err);
    res.status(500).json({ success: false, message: 'Failed to submit WFH request.' });
  }
});

// GET /api/hrms/team/calendar?from=&to= — Department team leave & WFH availability
router.get('/team/calendar', async (req, res) => {
  try {
    const teammates = await prisma.employee.findMany({
      where: { department: req.employee.department },
      select: { id: true, name: true, designation: true, userId: true }
    });
    const ids = teammates.map((t) => t.id);
    const nameMap = new Map(teammates.map((t) => [t.id, t]));

    const [teamLeaves, teamWfhs] = await Promise.all([
      prisma.leaveRequest.findMany({
        where: { employeeId: { in: ids }, status: { in: ['Approved', 'Pending', 'CancellationPending'] } },
        orderBy: { startDate: 'asc' },
        take: 60
      }),
      prisma.wfhRequest.findMany({
        where: { employeeId: { in: ids }, status: { in: ['Approved', 'Pending'] } },
        orderBy: { startDate: 'asc' },
        take: 40
      })
    ]);

    const events = [
      ...teamLeaves.map((l) => ({
        id: l.id,
        kind: 'Leave',
        leaveType: l.leaveType,
        employeeName: nameMap.get(l.employeeId)?.name || 'Team Member',
        designation: nameMap.get(l.employeeId)?.designation || '',
        startDate: l.startDate,
        endDate: l.endDate,
        days: l.days,
        status: l.status
      })),
      ...teamWfhs.map((w) => ({
        id: w.id,
        kind: 'WFH',
        leaveType: 'WFH',
        employeeName: nameMap.get(w.employeeId)?.name || 'Team Member',
        designation: nameMap.get(w.employeeId)?.designation || '',
        startDate: w.startDate,
        endDate: w.endDate,
        days: w.days,
        status: w.status
      }))
    ];

    res.json({ success: true, data: events });
  } catch (err) {
    console.error('[GET /api/hrms/team/calendar]', err);
    res.status(500).json({ success: false, message: 'Failed to load team calendar.' });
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

// --- EMPLOYEE NOTIFICATIONS ---
router.get('/notifications', async (req, res) => {
  try {
    const items = await prisma.notification.findMany({
      where: { audience: 'EMPLOYEE', employeeId: req.employee.id },
      orderBy: { createdAt: 'desc' },
      take: 40
    });
    res.json({ success: true, data: items, unreadCount: items.filter((n) => !n.isRead).length });
  } catch (err) {
    console.error('[GET /api/hrms/notifications]', err);
    res.status(500).json({ success: false, message: 'Failed to load notifications.' });
  }
});

router.patch('/notifications/:id/read', async (req, res) => {
  try {
    const existing = await prisma.notification.findUnique({ where: { id: req.params.id } });
    if (!existing || existing.audience !== 'EMPLOYEE' || existing.employeeId !== req.employee.id) {
      return res.status(404).json({ success: false, message: 'Notification not found.' });
    }
    const updated = await prisma.notification.update({
      where: { id: existing.id },
      data: { isRead: true }
    });
    res.json({ success: true, data: updated });
  } catch (err) {
    console.error('[PATCH /api/hrms/notifications/:id/read]', err);
    res.status(500).json({ success: false, message: 'Failed to mark notification read.' });
  }
});

router.post('/notifications/read-all', async (req, res) => {
  try {
    await prisma.notification.updateMany({
      where: { audience: 'EMPLOYEE', employeeId: req.employee.id, isRead: false },
      data: { isRead: true }
    });
    res.json({ success: true, message: 'All notifications marked as read.' });
  } catch (err) {
    console.error('[POST /api/hrms/notifications/read-all]', err);
    res.status(500).json({ success: false, message: 'Failed to mark notifications read.' });
  }
});

export default router;
