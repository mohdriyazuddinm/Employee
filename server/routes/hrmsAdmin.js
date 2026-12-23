import express from 'express';
import prisma from '../lib/prisma.js';
import { verifyAdminToken, sanitizeEmployee, EMPLOYEE_SUMMARY_SELECT } from '../lib/password.js';
import { formatDbErrorMessage } from '../lib/dbError.js';
import {
  HOLIDAY_CALENDAR,
  LOCATION_OPTIONS,
  CLIENT_OPTIONS,
  SHIFT_SCHEDULES,
  OFFICE_COORDS,
  LEAVE_TOTAL_QUOTAS,
  LEAVE_POLICY_RULES,
  getLeaveBalanceField,
  normalizeLeaveTypeKey,
  getDbHolidays,
  formatHolidayDto,
  createNotification,
  ensureAllEmployeesHrmsData
} from '../lib/hrmsSeed.js';
import { appendLedgerEntry, buildEmployeeBalanceSummary, toUtcYmd } from '../lib/leaveEngine.js';
import { sendLeaveNotificationEmail } from '../lib/email.js';

const router = express.Router();

function enrichWithEmployee(records, empMap) {
  return records.map((rec) => {
    const emp = empMap.get(rec.employeeId);
    return {
      ...rec,
      employeeName: emp?.name || 'Unknown Employee',
      employeeUserId: emp?.userId || '',
      employeeEmail: emp?.email || '',
      employeeDepartment: emp?.department || 'General',
      employeeDesignation: emp?.designation || '',
      employeePhotoUrl: emp?.photoUrl || null
    };
  });
}

// Middleware: authenticate Admin HMAC session token
function requireAdminAuth(req, res, next) {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const decoded = verifyAdminToken(token);

  if (!decoded) {
    return res.status(401).json({
      success: false,
      message: 'Admin authentication required to access organization-wide data.'
    });
  }

  req.admin = decoded;
  next();
}

router.use(requireAdminAuth);

// GET /api/hrms/admin/overview?employeeId=ALL
router.get('/overview', async (req, res) => {
  try {
    const filterEmployeeId = req.query.employeeId && req.query.employeeId !== 'ALL'
      ? String(req.query.employeeId).trim()
      : null;

    const allEmployees = await prisma.employee.findMany({
      select: EMPLOYEE_SUMMARY_SELECT,
      orderBy: { createdAt: 'desc' }
    });

    // Ensure baseline records only for employees not yet cached in this server process
    await ensureAllEmployeesHrmsData(allEmployees);

    const where = filterEmployeeId ? { employeeId: filterEmployeeId } : {};

    const [
      leavesRaw,
      attendanceRaw,
      payslipsRaw,
      expensesRaw,
      okrsRaw,
      coursesRaw,
      engagementRaw,
      ticketsRaw,
      dependentsRaw,
      compOffRaw,
      wfhRaw,
      ledgerRaw,
      holidays,
      notifications
    ] = await Promise.all([
      prisma.leaveRequest.findMany({ where, orderBy: { createdAt: 'desc' } }),
      prisma.attendanceLog.findMany({ where, orderBy: { createdAt: 'desc' } }),
      prisma.payslip.findMany({ where, orderBy: [{ year: 'desc' }, { monthNumber: 'desc' }] }),
      prisma.expenseClaim.findMany({ where, orderBy: { createdAt: 'desc' } }),
      prisma.goalOkr.findMany({ where, orderBy: { createdAt: 'desc' } }),
      prisma.learningCourse.findMany({ where, orderBy: { createdAt: 'asc' } }),
      prisma.engagementItem.findMany({ where, orderBy: { createdAt: 'desc' } }),
      prisma.supportTicket.findMany({ where, orderBy: { createdAt: 'desc' } }),
      prisma.dependent.findMany({ where, orderBy: { createdAt: 'desc' } }),
      prisma.compOffRequest.findMany({ where, orderBy: { createdAt: 'desc' } }),
      prisma.wfhRequest.findMany({ where, orderBy: { createdAt: 'desc' } }),
      prisma.leaveLedger.findMany({ where, orderBy: { createdAt: 'desc' } }),
      getDbHolidays(),
      prisma.notification.findMany({ where: { audience: 'ADMIN' }, orderBy: { createdAt: 'desc' }, take: 40 })
    ]);

    const safeEmployees = allEmployees.map(sanitizeEmployee);
    const empMap = new Map(safeEmployees.map((e) => [e.id, e]));

    const leaves = enrichWithEmployee(leavesRaw.filter((l) => l.status !== 'Draft'), empMap);
    const attendance = enrichWithEmployee(attendanceRaw, empMap);
    const payslips = enrichWithEmployee(payslipsRaw, empMap);
    const expenses = enrichWithEmployee(expensesRaw, empMap);
    const okrs = enrichWithEmployee(okrsRaw, empMap);
    const courses = enrichWithEmployee(coursesRaw, empMap);
    const engagement = enrichWithEmployee(engagementRaw, empMap);
    const tickets = enrichWithEmployee(ticketsRaw, empMap);
    const dependents = enrichWithEmployee(dependentsRaw, empMap);
    const compOffRequests = enrichWithEmployee(compOffRaw, empMap);
    const wfhRequests = enrichWithEmployee(wfhRaw, empMap);
    const leaveLedger = enrichWithEmployee(ledgerRaw.slice(0, 150), empMap);

    // Build per-employee Leave Matrix (Total Credited / Used / Pending Locked / Available)
    const employeeLeaveMatrix = await Promise.all(
      safeEmployees.map(async (emp) => {
        const empLedger = ledgerRaw.filter((r) => r.employeeId === emp.id);
        const empLeaves = leavesRaw.filter((l) => l.employeeId === emp.id);
        const summaryRows = await buildEmployeeBalanceSummary(emp, empLedger, empLeaves);
        const paidRows = summaryRows.filter((r) => r.isPaid && ['Annual', 'Planned', 'Sick', 'Casual', 'Comp-Off', 'WFH'].includes(r.leaveType));
        const totalCredited = +paidRows.reduce((s, r) => s + (r.totalEntitlement || 0), 0).toFixed(2);
        const totalUsed = +paidRows.reduce((s, r) => s + (r.used || 0), 0).toFixed(2);
        const totalLocked = +paidRows.reduce((s, r) => s + (r.pendingLocked || 0), 0).toFixed(2);
        const totalAvailable = +paidRows.reduce((s, r) => s + (r.available || 0), 0).toFixed(2);
        return {
          employeeId: emp.id,
          name: emp.name,
          userId: emp.userId,
          department: emp.department,
          location: emp.location || 'Hyderabad HQ',
          clientName: emp.clientName || 'Internal',
          photoUrl: emp.photoUrl,
          totalCredited,
          totalUsed,
          totalLocked,
          totalAvailable,
          breakdown: summaryRows
        };
      })
    );

    const recognitions = engagement.filter((e) => e.kind === 'Recognition');
    const surveys = engagement.filter((e) => e.kind === 'Survey');

    const avgOkrProgress = okrs.length
      ? Math.round(okrs.reduce((sum, item) => sum + (item.progress || 0), 0) / okrs.length)
      : 0;

    const mandatoryCourses = courses.filter((c) => c.mandatory);
    const mandatoryCompleted = mandatoryCourses.filter((c) => c.status === 'Completed').length;
    const complianceCompletionPct = mandatoryCourses.length
      ? Math.round((mandatoryCompleted / mandatoryCourses.length) * 100)
      : 100;

    res.json({
      success: true,
      data: {
        employees: safeEmployees,
        holidays,
        locationOptions: LOCATION_OPTIONS,
        clientOptions: CLIENT_OPTIONS,
        notifications,
        unreadNotificationCount: notifications.filter((n) => !n.isRead).length,
        employeeLeaveMatrix,
        leaveQuotas: LEAVE_TOTAL_QUOTAS,
        leavePolicyRules: LEAVE_POLICY_RULES,
        shifts: SHIFT_SCHEDULES,
        officeCoords: OFFICE_COORDS,
        leaves,
        compOffRequests,
        wfhRequests,
        leaveLedger,
        attendance,
        payslips,
        expenses,
        okrs,
        courses,
        recognitions,
        surveys,
        tickets,
        dependents,
        summary: {
          totalEmployees: safeEmployees.length,
          pendingLeaves: leaves.filter((l) => l.status === 'Pending').length,
          pendingRegularizations: attendance.filter((a) => a.regularizationStatus === 'Pending').length,
          pendingExpenses: expenses.filter((e) => e.status === 'Pending').length,
          flaggedExpenses: expenses.filter((e) => e.policyCheckStatus === 'Flagged').length,
          openTickets: tickets.filter((t) => t.status !== 'Resolved').length,
          totalExpenseAmount: expenses.reduce((sum, e) => sum + (e.amount || 0), 0),
          totalNetPayroll: payslips.reduce((sum, p) => sum + (p.netPay || 0), 0),
          avgOkrProgress,
          complianceCompletionPct,
          bankConfiguredCount: safeEmployees.filter((e) => Boolean(e.bankAccountNumber)).length,
          dependentsCount: dependents.length
        }
      }
    });
  } catch (err) {
    console.error('[GET /api/hrms/admin/overview]', err);
    res.status(500).json({
      success: false,
      message: formatDbErrorMessage(err, 'Failed to load organization-wide HRMS data.')
    });
  }
});

async function processAdminLeaveTransition(existing, status, adminEmail, comment = '') {
  const allowedNext = {
    Pending: ['Approved', 'Rejected', 'SentBack'],
    CancellationPending: ['Cancelled', 'Approved']
  }[existing.status];

  if (!allowedNext || !allowedNext.includes(status)) {
    throw { statusCode: 400, message: `Cannot transition leave from ${existing.status} to ${status}.` };
  }

  const balanceField = getLeaveBalanceField(existing.leaveType);
  const shouldRestoreBalance =
    (existing.status === 'Pending' && (status === 'Rejected' || status === 'SentBack')) ||
    (existing.status === 'CancellationPending' && status === 'Cancelled');

  let nextBalanceState = existing.balanceState || 'Locked';
  if (status === 'Approved') {
    nextBalanceState = 'Deducted';
  } else if (shouldRestoreBalance) {
    nextBalanceState = 'Restored';
  }

  if (shouldRestoreBalance) {
    const emp = await prisma.employee.findUnique({ where: { id: existing.employeeId } });
    if (emp) {
      if (existing.leaveType === 'LOP') {
        const curLop = emp.lopDaysUsed ?? 0;
        await prisma.employee.update({
          where: { id: emp.id },
          data: { lopDaysUsed: Math.max(0, +(curLop - existing.days).toFixed(2)) }
        });
      } else if (balanceField) {
        const currentBal = emp[balanceField] ?? LEAVE_TOTAL_QUOTAS[existing.leaveType] ?? 0;
        await prisma.employee.update({
          where: { id: emp.id },
          data: { [balanceField]: +(currentBal + existing.days).toFixed(2) }
        });
      }
      await appendLedgerEntry({
        employeeId: emp.id,
        leaveType: existing.leaveType,
        txnType: existing.status === 'CancellationPending' ? 'ADJ' : 'UNLOCK',
        days: existing.days,
        refRequestId: existing.id,
        note:
          existing.status === 'CancellationPending'
            ? `Cancellation approved by ${adminEmail} (+${existing.days}d restored)`
            : `${status} by ${adminEmail} (+${existing.days}d unlocked)${comment ? `: ${comment}` : ''}`
      });
    }
  } else if (existing.status === 'Pending' && status === 'Approved') {
    await appendLedgerEntry({
      employeeId: existing.employeeId,
      leaveType: existing.leaveType,
      txnType: 'DEBIT',
      days: -existing.days,
      refRequestId: existing.id,
      note: `Approved by ${adminEmail} (${existing.days}d settled from locked balance)`
    });
  }

  const nowIso = new Date().toISOString();
  const baseSteps = Array.isArray(existing.approvalSteps) && existing.approvalSteps.length > 0
    ? existing.approvalSteps
    : [{ level: 'L1 Manager', approverName: existing.approverName || 'Admin', status: 'Pending', actedAt: null, comment: null }];

  const updatedSteps = baseSteps.map((step) => ({
    ...step,
    status: status === 'Approved' ? 'Approved' : status,
    actedAt: nowIso,
    comment: comment || step.comment || (status === 'Approved' ? 'Approved' : status)
  }));

  const updatedLeave = await prisma.leaveRequest.update({
    where: { id: existing.id },
    data: {
      status,
      balanceState: nextBalanceState,
      approverComment: comment || existing.approverComment || null,
      approverName: `Admin (${adminEmail})`,
      approvalSteps: updatedSteps
    }
  });

  // Notify Employee in-app + non-blocking email of the Admin decision
  const empRecord = await prisma.employee.findUnique({ where: { id: existing.employeeId } });
  if (empRecord) {
    const startYmd = toUtcYmd(existing.startDate);
    const endYmd = toUtcYmd(existing.endDate);
    const ruleName = LEAVE_POLICY_RULES[existing.leaveType]?.name || existing.leaveType;
    const isPositive = status === 'Approved' || status === 'Cancelled';
    const actionVerb =
      status === 'Approved'
        ? 'Approved'
        : status === 'Rejected'
        ? 'Denied'
        : status === 'SentBack'
        ? 'Sent Back for Revision'
        : 'Cancellation Approved';

    await createNotification({
      audience: 'EMPLOYEE',
      employeeId: empRecord.id,
      category: 'LEAVE',
      refRequestId: existing.id,
      title: `Leave ${actionVerb}: ${ruleName} (${existing.days}d)`,
      message: `${ruleName} (${startYmd} → ${endYmd}) was ${actionVerb.toLowerCase()} by Admin.${comment ? ` Note: ${comment}` : ''} Your leave totals & balance have been updated.`
    });

    sendLeaveNotificationEmail({
      to: empRecord.email,
      subject: `[TeamPulse] Your ${ruleName} (${existing.days}d) was ${actionVerb}`,
      headline: `Leave Request ${actionVerb}`,
      badgeText: `Status: ${status}`,
      badgeColor: status === 'Rejected' ? '#dc2626' : isPositive ? '#059669' : '#d97706',
      recipientName: empRecord.name,
      summaryText: `Your leave application has been <strong>${actionVerb.toLowerCase()}</strong> by Administrator. Your account totals (Used &amp; Available Balance) have been updated accordingly.`,
      details: [
        { label: 'Leave Type', value: ruleName },
        { label: 'Period', value: `${startYmd} to ${endYmd}` },
        { label: 'Days', value: `${existing.days} day(s)` },
        { label: 'Decision', value: actionVerb },
        ...(comment ? [{ label: 'Admin Note', value: comment }] : [])
      ]
    }).catch(() => {});
  }

  return updatedLeave;
}

// PATCH /api/hrms/admin/leaves/:id — State-machine decisions:
// Pending -> Approved (deducted) | Rejected (restored) | SentBack (restored)
// CancellationPending -> Cancelled (restored) | Approved (rejects cancel, keeps deducted)
router.patch('/leaves/:id', async (req, res) => {
  try {
    const { status, comment = '' } = req.body || {};
    const existing = await prisma.leaveRequest.findUnique({ where: { id: req.params.id } });
    if (!existing) {
      return res.status(404).json({ success: false, message: 'Leave request not found.' });
    }

    const updated = await processAdminLeaveTransition(existing, status, req.admin.email, String(comment || '').trim());
    res.json({ success: true, data: updated });
  } catch (err) {
    if (err?.statusCode) {
      return res.status(err.statusCode).json({ success: false, message: err.message });
    }
    console.error('[PATCH /api/hrms/admin/leaves/:id]', err);
    res.status(500).json({ success: false, message: 'Failed to update leave status.' });
  }
});

// POST /api/hrms/admin/leaves/bulk-approve
router.post('/leaves/bulk-approve', async (req, res) => {
  try {
    const ids = Array.isArray(req.body?.ids) ? req.body.ids : [];
    if (ids.length === 0) {
      return res.status(400).json({ success: false, message: 'Select at least one pending leave request to bulk approve.' });
    }

    const pendingLeaves = await prisma.leaveRequest.findMany({
      where: { id: { in: ids }, status: 'Pending' }
    });

    const updated = [];
    for (const leave of pendingLeaves) {
      const resItem = await processAdminLeaveTransition(leave, 'Approved', req.admin.email, 'Bulk approved by Admin');
      updated.push(resItem);
    }

    res.json({ success: true, count: updated.length, data: updated, message: `Bulk approved ${updated.length} request(s).` });
  } catch (err) {
    console.error('[POST /api/hrms/admin/leaves/bulk-approve]', err);
    res.status(500).json({ success: false, message: 'Bulk approval failed.' });
  }
});

// PATCH /api/hrms/admin/compoff/:id — Approve (credits Comp-Off ledger + 90-day expiry) / Reject
router.patch('/compoff/:id', async (req, res) => {
  try {
    const { status, comment = '' } = req.body || {};
    if (!['Approved', 'Rejected'].includes(status)) {
      return res.status(400).json({ success: false, message: 'Status must be Approved or Rejected.' });
    }

    const existing = await prisma.compOffRequest.findUnique({ where: { id: req.params.id } });
    if (!existing || existing.status !== 'Pending') {
      return res.status(400).json({ success: false, message: 'Pending comp-off request not found.' });
    }

    const expiresOn = status === 'Approved' ? new Date(Date.now() + 90 * 24 * 60 * 60 * 1000) : null;
    const updated = await prisma.compOffRequest.update({
      where: { id: existing.id },
      data: {
        status,
        expiresOn,
        remainingDays: status === 'Approved' ? existing.creditDays : 0,
        approverComment: String(comment || '').trim() || null
      }
    });

    if (status === 'Approved') {
      const emp = await prisma.employee.findUnique({ where: { id: existing.employeeId } });
      if (emp) {
        const cur = emp.compOffBalance ?? 0;
        await prisma.employee.update({
          where: { id: emp.id },
          data: { compOffBalance: +(cur + existing.creditDays).toFixed(2) }
        });
        await appendLedgerEntry({
          employeeId: emp.id,
          leaveType: 'Comp-Off',
          txnType: 'ACCRUAL',
          days: existing.creditDays,
          refRequestId: existing.id,
          expiresOn,
          note: `Comp-Off earned for ${toUtcYmd(existing.workedDate)} (${existing.hours}h worked, expires in 90 days)`
        });
      }
    }

    await createNotification({
      audience: 'EMPLOYEE',
      employeeId: existing.employeeId,
      category: 'LEAVE',
      refRequestId: existing.id,
      title: `Comp-Off Request ${status}`,
      message: `Your Comp-Off earn request (+${existing.creditDays}d for ${toUtcYmd(existing.workedDate)}) was ${status.toLowerCase()}.`
    });

    res.json({ success: true, data: updated });
  } catch (err) {
    console.error('[PATCH /api/hrms/admin/compoff/:id]', err);
    res.status(500).json({ success: false, message: 'Failed to update comp-off request.' });
  }
});

// PATCH /api/hrms/admin/wfh/:id — Approve (marks WFH attendance + deducts WFH quota) / Reject
router.patch('/wfh/:id', async (req, res) => {
  try {
    const { status, comment = '' } = req.body || {};
    if (!['Approved', 'Rejected'].includes(status)) {
      return res.status(400).json({ success: false, message: 'Status must be Approved or Rejected.' });
    }

    const existing = await prisma.wfhRequest.findUnique({ where: { id: req.params.id } });
    if (!existing || existing.status !== 'Pending') {
      return res.status(400).json({ success: false, message: 'Pending WFH request not found.' });
    }

    const updated = await prisma.wfhRequest.update({
      where: { id: existing.id },
      data: {
        status,
        approverComment: String(comment || '').trim() || null
      }
    });

    if (status === 'Approved') {
      const emp = await prisma.employee.findUnique({ where: { id: existing.employeeId } });
      if (emp) {
        const cur = emp.wfhBalance ?? LEAVE_TOTAL_QUOTAS.WFH ?? 4;
        await prisma.employee.update({
          where: { id: emp.id },
          data: { wfhBalance: Math.max(0, +(cur - existing.days).toFixed(2)) }
        });
        await appendLedgerEntry({
          employeeId: emp.id,
          leaveType: 'WFH',
          txnType: 'DEBIT',
          days: -existing.days,
          refRequestId: existing.id,
          note: `WFH approved (${existing.days}d at ${existing.location})`
        });
        await prisma.attendanceLog.create({
          data: {
            employeeId: emp.id,
            dateLabel: toUtcYmd(existing.startDate),
            checkInTime: 'Remote (Approved WFH)',
            checkOutTime: '06:30 PM',
            status: 'WFH',
            locationLabel: existing.location || 'Home Office',
            withinGeoFence: true,
            regularizationStatus: 'Approved'
          }
        });
      }
    }

    await createNotification({
      audience: 'EMPLOYEE',
      employeeId: existing.employeeId,
      category: 'LEAVE',
      refRequestId: existing.id,
      title: `WFH Request ${status}`,
      message: `Your Work From Home request (${existing.days}d from ${toUtcYmd(existing.startDate)}) was ${status.toLowerCase()}.`
    });

    res.json({ success: true, data: updated });
  } catch (err) {
    console.error('[PATCH /api/hrms/admin/wfh/:id]', err);
    res.status(500).json({ success: false, message: 'Failed to update WFH request.' });
  }
});

// POST /api/hrms/admin/leaves/accrual — Trigger monthly accrual OR year-end carry-forward & lapse job
router.post('/leaves/accrual', async (req, res) => {
  try {
    const { mode = 'monthly', periodLabel = new Date().toISOString().slice(0, 7) } = req.body || {};
    const activeEmployees = await prisma.employee.findMany({ where: { status: 'Active' } });
    let creditedCount = 0;

    if (mode === 'yearend') {
      for (const emp of activeEmployees) {
        for (const lt of ['Annual', 'Planned']) {
          const rule = LEAVE_POLICY_RULES[lt];
          const field = getLeaveBalanceField(lt);
          const cur = emp[field] ?? 0;
          const carried = Math.min(cur, rule.carryForwardMax || 0);
          const lapsed = Math.max(0, +(cur - carried).toFixed(2));
          if (lapsed > 0) {
            await prisma.employee.update({ where: { id: emp.id }, data: { [field]: carried } });
            await appendLedgerEntry({
              employeeId: emp.id,
              leaveType: lt,
              txnType: 'LAPSE',
              days: -lapsed,
              note: `Year-end lapse (${periodLabel}): carried forward ${carried}d, lapsed ${lapsed}d`
            });
          }
          await appendLedgerEntry({
            employeeId: emp.id,
            leaveType: lt,
            txnType: 'CF',
            days: carried,
            note: `Year-end carry-forward into next cycle (${carried}d)`
          });
          creditedCount += 1;
        }
      }
      return res.json({ success: true, message: `Year-end carry-forward & lapse completed for ${activeEmployees.length} employees.` });
    }

    // Monthly accrual: +1.25 Annual & +1.0 Planned capped at maxBalanceCap (idempotent per periodLabel note check)
    for (const emp of activeEmployees) {
      for (const lt of ['Annual', 'Planned']) {
        const rule = LEAVE_POLICY_RULES[lt];
        const field = getLeaveBalanceField(lt);
        const cur = emp[field] ?? 0;
        const noteTag = `Monthly accrual (${periodLabel})`;
        const exists = await prisma.leaveLedger.findFirst({
          where: { employeeId: emp.id, leaveType: lt, txnType: 'ACCRUAL', note: noteTag }
        });
        if (!exists && cur < (rule.maxBalanceCap || 30)) {
          const add = Math.min(rule.accrualAmount || 1, +(rule.maxBalanceCap - cur).toFixed(2));
          if (add > 0) {
            await prisma.employee.update({ where: { id: emp.id }, data: { [field]: +(cur + add).toFixed(2) } });
            await appendLedgerEntry({
              employeeId: emp.id,
              leaveType: lt,
              txnType: 'ACCRUAL',
              days: add,
              note: noteTag
            });
            creditedCount += 1;
          }
        }
      }
    }

    res.json({ success: true, creditedCount, message: `Monthly accrual (${periodLabel}) processed cleanly (${creditedCount} credits added).` });
  } catch (err) {
    console.error('[POST /api/hrms/admin/leaves/accrual]', err);
    res.status(500).json({ success: false, message: 'Failed to run leave accrual job.' });
  }
});

// POST /api/hrms/admin/leaves/adjust — Admin manual balance credit/debit adjustment
router.post('/leaves/adjust', async (req, res) => {
  try {
    const { employeeId, leaveType: rawLeaveType, days, note } = req.body || {};
    const leaveType = normalizeLeaveTypeKey(rawLeaveType);
    const delta = Number(days || 0);
    const field = getLeaveBalanceField(leaveType);

    if (!employeeId || !field || !delta || Number.isNaN(delta) || !String(note || '').trim()) {
      return res.status(400).json({
        success: false,
        message: 'Employee, valid leave type, non-zero days, and audit reason are required.'
      });
    }

    const emp = await prisma.employee.findUnique({ where: { id: employeeId } });
    if (!emp) {
      return res.status(404).json({ success: false, message: 'Employee not found.' });
    }

    const currentVal = emp[field] ?? LEAVE_TOTAL_QUOTAS[leaveType] ?? 0;
    const nextVal = Math.max(0, +(currentVal + delta).toFixed(2));
    await prisma.employee.update({
      where: { id: emp.id },
      data: { [field]: nextVal }
    });

    const ruleName = LEAVE_POLICY_RULES[leaveType]?.name || leaveType;
    await appendLedgerEntry({
      employeeId: emp.id,
      leaveType,
      txnType: 'ADJ',
      days: delta,
      note: `Admin (${req.admin.email}): ${String(note).trim()}`
    });

    await createNotification({
      audience: 'EMPLOYEE',
      employeeId: emp.id,
      category: 'BALANCE',
      title: `Leave Balance Adjusted (${delta >= 0 ? '+' : ''}${delta}d)`,
      message: `Admin adjusted your ${ruleName} by ${delta >= 0 ? '+' : ''}${delta}d (${String(note).trim()}). New available: ${nextVal}d.`
    });

    res.json({
      success: true,
      newBalance: nextVal,
      message: `Adjusted ${emp.name}'s ${ruleName} by ${delta >= 0 ? '+' : ''}${delta}d (now ${nextVal}d).`
    });
  } catch (err) {
    console.error('[POST /api/hrms/admin/leaves/adjust]', err);
    res.status(500).json({ success: false, message: 'Failed to adjust leave balance.' });
  }
});

// --- LOCATION & CLIENT HOLIDAY CALENDAR MANAGEMENT ---
router.get('/holidays', async (_req, res) => {
  try {
    const holidays = await getDbHolidays();
    res.json({ success: true, data: holidays });
  } catch (err) {
    console.error('[GET /api/hrms/admin/holidays]', err);
    res.status(500).json({ success: false, message: 'Failed to load holidays.' });
  }
});

router.post('/holidays', async (req, res) => {
  try {
    const {
      date,
      name,
      scope = 'LOCATION',
      target = 'All Offices',
      kind = 'MANDATORY',
      type,
      adopted = true
    } = req.body || {};
    const ymd = String(date || '').trim().slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd) || !String(name || '').trim()) {
      return res.status(400).json({ success: false, message: 'Valid YYYY-MM-DD date and holiday name are required.' });
    }
    const cleanScope = ['GLOBAL', 'LOCATION', 'CLIENT'].includes(String(scope).toUpperCase())
      ? String(scope).toUpperCase()
      : 'GLOBAL';
    const cleanTarget = cleanScope === 'GLOBAL' ? 'All Offices' : String(target || 'All Offices').trim();
    const cleanKind = ['MANDATORY', 'OPTIONAL'].includes(String(kind).toUpperCase()) ? String(kind).toUpperCase() : 'MANDATORY';

    const created = await prisma.holiday.create({
      data: {
        date: ymd,
        name: String(name).trim(),
        scope: cleanScope,
        target: cleanTarget,
        kind: cleanKind,
        type:
          type ||
          (cleanKind === 'OPTIONAL'
            ? 'Optional / Cultural'
            : cleanScope === 'CLIENT'
            ? 'Client Holiday'
            : cleanScope === 'LOCATION'
            ? 'Regional Holiday'
            : 'Public Holiday'),
        adopted: Boolean(adopted),
        recurring: true
      }
    });

    res.status(201).json({ success: true, data: formatHolidayDto(created), message: `Added ${created.name} (${cleanScope}: ${cleanTarget}).` });
  } catch (err) {
    console.error('[POST /api/hrms/admin/holidays]', err);
    res.status(500).json({ success: false, message: 'Failed to add holiday.' });
  }
});

router.patch('/holidays/:id', async (req, res) => {
  try {
    const existing = await prisma.holiday.findUnique({ where: { id: req.params.id } });
    if (!existing) {
      return res.status(404).json({ success: false, message: 'Holiday not found.' });
    }
    const { adopted, name, date, scope, target, kind } = req.body || {};
    const updated = await prisma.holiday.update({
      where: { id: existing.id },
      data: {
        ...(adopted !== undefined ? { adopted: Boolean(adopted) } : {}),
        ...(name !== undefined && String(name).trim() ? { name: String(name).trim() } : {}),
        ...(date !== undefined && /^\d{4}-\d{2}-\d{2}$/.test(String(date).trim()) ? { date: String(date).trim() } : {}),
        ...(scope !== undefined ? { scope: String(scope).toUpperCase() } : {}),
        ...(target !== undefined ? { target: String(target).trim() } : {}),
        ...(kind !== undefined ? { kind: String(kind).toUpperCase() } : {})
      }
    });
    res.json({ success: true, data: formatHolidayDto(updated) });
  } catch (err) {
    console.error('[PATCH /api/hrms/admin/holidays/:id]', err);
    res.status(500).json({ success: false, message: 'Failed to update holiday.' });
  }
});

router.delete('/holidays/:id', async (req, res) => {
  try {
    const existing = await prisma.holiday.findUnique({ where: { id: req.params.id } });
    if (!existing) {
      return res.status(404).json({ success: false, message: 'Holiday not found.' });
    }
    await prisma.holiday.delete({ where: { id: existing.id } });
    res.json({ success: true, message: `Deleted holiday ${existing.name}.` });
  } catch (err) {
    console.error('[DELETE /api/hrms/admin/holidays/:id]', err);
    res.status(500).json({ success: false, message: 'Failed to delete holiday.' });
  }
});

// --- ADMIN NOTIFICATIONS ---
router.get('/notifications', async (_req, res) => {
  try {
    const items = await prisma.notification.findMany({
      where: { audience: 'ADMIN' },
      orderBy: { createdAt: 'desc' },
      take: 40
    });
    res.json({ success: true, data: items, unreadCount: items.filter((n) => !n.isRead).length });
  } catch (err) {
    console.error('[GET /api/hrms/admin/notifications]', err);
    res.status(500).json({ success: false, message: 'Failed to load admin notifications.' });
  }
});

router.patch('/notifications/:id/read', async (req, res) => {
  try {
    const existing = await prisma.notification.findUnique({ where: { id: req.params.id } });
    if (!existing || existing.audience !== 'ADMIN') {
      return res.status(404).json({ success: false, message: 'Notification not found.' });
    }
    const updated = await prisma.notification.update({
      where: { id: existing.id },
      data: { isRead: true }
    });
    res.json({ success: true, data: updated });
  } catch (err) {
    console.error('[PATCH /api/hrms/admin/notifications/:id/read]', err);
    res.status(500).json({ success: false, message: 'Failed to mark notification read.' });
  }
});

router.post('/notifications/read-all', async (_req, res) => {
  try {
    await prisma.notification.updateMany({
      where: { audience: 'ADMIN', isRead: false },
      data: { isRead: true }
    });
    res.json({ success: true, message: 'All admin notifications marked as read.' });
  } catch (err) {
    console.error('[POST /api/hrms/admin/notifications/read-all]', err);
    res.status(500).json({ success: false, message: 'Failed to mark admin notifications read.' });
  }
});

// POST /api/hrms/admin/delegation — Configure out-of-office approval delegation
router.post('/delegation', async (req, res) => {
  try {
    const { employeeId, delegateApproverId, delegateUntil } = req.body || {};
    if (!employeeId) {
      return res.status(400).json({ success: false, message: 'Employee is required.' });
    }
    let delegateName = null;
    if (delegateApproverId) {
      const del = await prisma.employee.findUnique({ where: { id: delegateApproverId }, select: { name: true } });
      delegateName = del?.name || null;
    }

    const updated = await prisma.employee.update({
      where: { id: employeeId },
      data: {
        delegateApproverId: delegateApproverId || null,
        delegateApproverName: delegateName,
        delegateUntil: delegateApproverId && delegateUntil ? new Date(delegateUntil) : null
      },
      select: EMPLOYEE_SUMMARY_SELECT
    });

    res.json({ success: true, data: sanitizeEmployee(updated), message: delegateName ? `Delegated approvals to ${delegateName}.` : 'Approval delegation cleared.' });
  } catch (err) {
    console.error('[POST /api/hrms/admin/delegation]', err);
    res.status(500).json({ success: false, message: 'Failed to update delegation.' });
  }
});

// PATCH /api/hrms/admin/attendance/:id — Approve/Reject regularization
router.patch('/attendance/:id', async (req, res) => {
  try {
    const { regularizationStatus } = req.body || {};
    if (!['Approved', 'Rejected', 'Pending'].includes(regularizationStatus)) {
      return res.status(400).json({ success: false, message: 'Invalid regularization status.' });
    }

    const existing = await prisma.attendanceLog.findUnique({ where: { id: req.params.id } });
    if (!existing) {
      return res.status(404).json({ success: false, message: 'Attendance log not found.' });
    }

    const updated = await prisma.attendanceLog.update({
      where: { id: existing.id },
      data: { regularizationStatus }
    });

    res.json({ success: true, data: updated });
  } catch (err) {
    console.error('[PATCH /api/hrms/admin/attendance/:id]', err);
    res.status(500).json({ success: false, message: 'Failed to update regularization.' });
  }
});

// PATCH /api/hrms/admin/expenses/:id — Approve / Reimburse / Reject expense claim
router.patch('/expenses/:id', async (req, res) => {
  try {
    const { status } = req.body || {};
    if (!['Pending', 'Approved', 'Reimbursed', 'Rejected'].includes(status)) {
      return res.status(400).json({ success: false, message: 'Invalid expense status.' });
    }

    const existing = await prisma.expenseClaim.findUnique({ where: { id: req.params.id } });
    if (!existing) {
      return res.status(404).json({ success: false, message: 'Expense claim not found.' });
    }

    const updated = await prisma.expenseClaim.update({
      where: { id: existing.id },
      data: { status }
    });

    res.json({ success: true, data: updated });
  } catch (err) {
    console.error('[PATCH /api/hrms/admin/expenses/:id]', err);
    res.status(500).json({ success: false, message: 'Failed to update expense claim.' });
  }
});

// PATCH /api/hrms/admin/okrs/:id — Admin/Manager appraisal update
router.patch('/okrs/:id', async (req, res) => {
  try {
    const existing = await prisma.goalOkr.findUnique({ where: { id: req.params.id } });
    if (!existing) {
      return res.status(404).json({ success: false, message: 'OKR record not found.' });
    }

    const { managerRating, peerFeedback, status, progress } = req.body || {};
    const updated = await prisma.goalOkr.update({
      where: { id: existing.id },
      data: {
        managerRating: managerRating !== undefined ? parseInt(managerRating, 10) : existing.managerRating,
        peerFeedback: peerFeedback !== undefined ? String(peerFeedback).trim() : existing.peerFeedback,
        status: status || existing.status,
        progress: progress !== undefined ? Math.min(100, Math.max(0, parseInt(progress, 10))) : existing.progress
      }
    });

    res.json({ success: true, data: updated });
  } catch (err) {
    console.error('[PATCH /api/hrms/admin/okrs/:id]', err);
    res.status(500).json({ success: false, message: 'Failed to update OKR appraisal.' });
  }
});

// PATCH /api/hrms/admin/tickets/:id — Admin helpdesk ticket update
router.patch('/tickets/:id', async (req, res) => {
  try {
    const existing = await prisma.supportTicket.findUnique({ where: { id: req.params.id } });
    if (!existing) {
      return res.status(404).json({ success: false, message: 'Support ticket not found.' });
    }

    const { status, assignedTeam } = req.body || {};
    const updated = await prisma.supportTicket.update({
      where: { id: existing.id },
      data: {
        status: status || existing.status,
        assignedTeam: assignedTeam || existing.assignedTeam
      }
    });

    res.json({ success: true, data: updated });
  } catch (err) {
    console.error('[PATCH /api/hrms/admin/tickets/:id]', err);
    res.status(500).json({ success: false, message: 'Failed to update ticket.' });
  }
});

// PATCH /api/hrms/admin/employees/:id/assignment — Assign Department, Role, Manager, Location & Client
router.patch('/employees/:id/assignment', async (req, res) => {
  try {
    const { department, designation, managerName, location, clientName } = req.body || {};
    const cleanDept = String(department || '').trim();
    const cleanRole = String(designation || '').trim();

    if (!cleanDept || !cleanRole) {
      return res.status(400).json({
        success: false,
        message: 'Both Department and Role / Designation are required.'
      });
    }

    const existing = await prisma.employee.findUnique({ where: { id: req.params.id } });
    if (!existing) {
      return res.status(404).json({ success: false, message: 'Employee not found.' });
    }

    const updated = await prisma.employee.update({
      where: { id: existing.id },
      data: {
        department: cleanDept,
        designation: cleanRole,
        ...(managerName !== undefined && String(managerName).trim()
          ? { managerName: String(managerName).trim() }
          : {}),
        ...(location !== undefined && String(location).trim()
          ? { location: String(location).trim() }
          : {}),
        ...(clientName !== undefined && String(clientName).trim()
          ? { clientName: String(clientName).trim() }
          : {})
      }
    });

    res.json({ success: true, data: sanitizeEmployee(updated) });
  } catch (err) {
    console.error('[PATCH /api/hrms/admin/employees/:id/assignment]', err);
    res.status(500).json({ success: false, message: 'Failed to assign department and role.' });
  }
});

export default router;
