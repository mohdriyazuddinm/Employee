import express from 'express';
import prisma from '../lib/prisma.js';
import { verifyAdminToken, sanitizeEmployee, EMPLOYEE_SUMMARY_SELECT } from '../lib/password.js';
import { formatDbErrorMessage } from '../lib/dbError.js';
import {
  HOLIDAY_CALENDAR,
  SHIFT_SCHEDULES,
  OFFICE_COORDS,
  LEAVE_TOTAL_QUOTAS,
  getLeaveBalanceField,
  ensureAllEmployeesHrmsData
} from '../lib/hrmsSeed.js';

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
      dependentsRaw
    ] = await Promise.all([
      prisma.leaveRequest.findMany({ where, orderBy: { createdAt: 'desc' } }),
      prisma.attendanceLog.findMany({ where, orderBy: { createdAt: 'desc' } }),
      prisma.payslip.findMany({ where, orderBy: [{ year: 'desc' }, { monthNumber: 'desc' }] }),
      prisma.expenseClaim.findMany({ where, orderBy: { createdAt: 'desc' } }),
      prisma.goalOkr.findMany({ where, orderBy: { createdAt: 'desc' } }),
      prisma.learningCourse.findMany({ where, orderBy: { createdAt: 'asc' } }),
      prisma.engagementItem.findMany({ where, orderBy: { createdAt: 'desc' } }),
      prisma.supportTicket.findMany({ where, orderBy: { createdAt: 'desc' } }),
      prisma.dependent.findMany({ where, orderBy: { createdAt: 'desc' } })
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
        holidays: HOLIDAY_CALENDAR,
        leaveQuotas: LEAVE_TOTAL_QUOTAS,
        shifts: SHIFT_SCHEDULES,
        officeCoords: OFFICE_COORDS,
        leaves,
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

// PATCH /api/hrms/admin/leaves/:id — State-machine decisions:
// Pending -> Approved (deducted) | Rejected (restored)
// CancellationPending -> Cancelled (restored) | Approved (rejects cancel, keeps deducted)
router.patch('/leaves/:id', async (req, res) => {
  try {
    const { status } = req.body || {};
    const existing = await prisma.leaveRequest.findUnique({ where: { id: req.params.id } });
    if (!existing) {
      return res.status(404).json({ success: false, message: 'Leave request not found.' });
    }

    const allowedNext = {
      Pending: ['Approved', 'Rejected'],
      CancellationPending: ['Cancelled', 'Approved']
    }[existing.status];

    if (!allowedNext || !allowedNext.includes(status)) {
      return res.status(400).json({
        success: false,
        message: `Cannot transition leave from ${existing.status} to ${status}.`
      });
    }

    const balanceField = getLeaveBalanceField(existing.leaveType);
    const shouldRestoreBalance =
      (existing.status === 'Pending' && status === 'Rejected') ||
      (existing.status === 'CancellationPending' && status === 'Cancelled');

    let nextBalanceState = existing.balanceState || 'Locked';
    if (status === 'Approved') {
      nextBalanceState = 'Deducted';
    } else if (shouldRestoreBalance) {
      nextBalanceState = 'Restored';
    }

    if (balanceField && shouldRestoreBalance) {
      const emp = await prisma.employee.findUnique({ where: { id: existing.employeeId } });
      if (emp) {
        const currentBal = emp[balanceField] ?? LEAVE_TOTAL_QUOTAS[existing.leaveType] ?? 0;
        await prisma.employee.update({
          where: { id: emp.id },
          data: { [balanceField]: +(currentBal + existing.days).toFixed(2) }
        });
      }
    }

    const updated = await prisma.leaveRequest.update({
      where: { id: existing.id },
      data: {
        status,
        balanceState: nextBalanceState,
        approverName: `Admin (${req.admin.email})`
      }
    });

    res.json({ success: true, data: updated });
  } catch (err) {
    console.error('[PATCH /api/hrms/admin/leaves/:id]', err);
    res.status(500).json({ success: false, message: 'Failed to update leave status.' });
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

// PATCH /api/hrms/admin/employees/:id/assignment — Assign Department, Role & Reporting Manager
router.patch('/employees/:id/assignment', async (req, res) => {
  try {
    const { department, designation, managerName } = req.body || {};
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
