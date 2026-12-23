import prisma from './prisma.js';
import {
  LEAVE_TOTAL_QUOTAS,
  LEAVE_POLICY_RULES,
  WEEKLY_OFF_DAYS,
  BLACKOUT_PERIODS,
  getLeaveBalanceField,
  normalizeLeaveTypeKey,
  getApplicableHolidays,
  getDbHolidays
} from './hrmsSeed.js';

export function toUtcYmd(dateVal) {
  if (!dateVal) return '';
  const d = new Date(dateVal);
  return Number.isNaN(d.getTime()) ? '' : d.toISOString().split('T')[0];
}

export function enumerateYmdDates(startYmd, endYmd) {
  const result = [];
  if (!startYmd || !endYmd || endYmd < startYmd) return result;
  let cur = new Date(`${startYmd}T12:00:00.000Z`);
  const end = new Date(`${endYmd}T12:00:00.000Z`);
  let guard = 0;
  while (cur <= end && guard < 400) {
    result.push(cur.toISOString().split('T')[0]);
    cur = new Date(cur.getTime() + 24 * 60 * 60 * 1000);
    guard += 1;
  }
  return result;
}

export async function getEmployeeSelectedOptionalHolidayIds(employeeId, year = new Date().getUTCFullYear()) {
  const rows = await prisma.employeeOptionalHoliday.findMany({
    where: { employeeId, year },
    select: { holidayId: true }
  });
  return rows.map((r) => r.holidayId);
}

export function buildApprovalSteps(employee, leaveType, totalDays) {
  const rule = LEAVE_POLICY_RULES[leaveType] || {};
  const now = new Date();
  const hasActiveDelegate =
    employee?.delegateApproverName &&
    employee?.delegateUntil &&
    new Date(employee.delegateUntil) >= now;

  const l1Approver = hasActiveDelegate
    ? `${employee.delegateApproverName} (Delegated for ${employee.managerName || 'Manager'})`
    : employee?.managerName || 'VP of Operations';

  const steps = [
    {
      level: 'L1 Manager',
      approverName: l1Approver,
      status: 'Pending',
      actedAt: null,
      comment: null
    }
  ];

  const needsHr =
    Boolean(rule.hrApprovalRequired) ||
    (typeof rule.hrThresholdDays === 'number' && rule.hrThresholdDays > 0 && totalDays > rule.hrThresholdDays);

  if (needsHr) {
    steps.push({
      level: 'L2 HR',
      approverName: 'HR Operations Lead',
      status: 'Pending',
      actedAt: null,
      comment: null
    });
  }

  return steps;
}

function sessionsOverlap(aStartSession, bStartSession) {
  if (aStartSession === 'Full Day' || bStartSession === 'Full Day') return true;
  return aStartSession === bStartSession;
}

/**
 * Single shared validation + day calculation + warning preview engine
 * used by POST /leaves/preview, POST /leaves, and PUT /leaves/:id.
 */
export async function evaluateLeavePreview({
  employee,
  leaveType: rawLeaveType,
  startYmd,
  endYmd,
  startSession = 'Full Day',
  endSession = 'Full Day',
  hasMedicalDoc = false,
  ignoreDocumentCheck = false,
  excludeRequestId = null
}) {
  const leaveType = normalizeLeaveTypeKey(rawLeaveType);
  const errors = [];
  const warnings = [];
  const rule = LEAVE_POLICY_RULES[leaveType] || LEAVE_POLICY_RULES.Annual;

  if (!startYmd || !endYmd) {
    return { valid: false, errors: ['Start date and end date are required.'], warnings: [], days: 0, dayBreakdown: [] };
  }
  if (endYmd < startYmd) {
    return { valid: false, errors: ['End date cannot be earlier than start date.'], warnings: [], days: 0, dayBreakdown: [] };
  }

  const normalizedStart = ['Full Day', 'First Half', 'Second Half'].includes(startSession) ? startSession : 'Full Day';
  const normalizedEnd =
    startYmd === endYmd
      ? normalizedStart
      : ['Full Day', 'First Half', 'Second Half'].includes(endSession)
      ? endSession
      : 'Full Day';

  if (startYmd === endYmd && normalizedStart !== normalizedEnd) {
    errors.push('For a single-day leave, Start Session and End Session must match.');
  }
  if (startYmd !== endYmd && normalizedStart === 'First Half') {
    errors.push('Start Session on a multi-day leave can be Full Day or Second Half.');
  }
  if (startYmd !== endYmd && normalizedEnd === 'Second Half') {
    errors.push('End Session on a multi-day leave can be Full Day or First Half.');
  }

  const selectedYear = Number(startYmd.slice(0, 4)) || new Date().getUTCFullYear();
  const [optionalIds, dbHolidays] = await Promise.all([
    getEmployeeSelectedOptionalHolidayIds(employee.id, selectedYear),
    getDbHolidays({ onlyAdopted: true })
  ]);
  const applicableHolidays = getApplicableHolidays(
    employee.location || 'All Offices',
    optionalIds,
    employee.clientName || 'Internal',
    dbHolidays
  );
  const holidayByDate = new Map(applicableHolidays.map((h) => [h.date, h]));

  const startBoundaryHoliday = holidayByDate.get(startYmd);
  const endBoundaryHoliday = holidayByDate.get(endYmd);
  if (startBoundaryHoliday) {
    errors.push(`Leave cannot be applied on a company holiday (${startBoundaryHoliday.name} on ${startBoundaryHoliday.date}).`);
  } else if (endBoundaryHoliday) {
    errors.push(`Leave cannot be applied on a company holiday (${endBoundaryHoliday.name} on ${endBoundaryHoliday.date}).`);
  }

  const dateList = enumerateYmdDates(startYmd, endYmd);
  if (dateList.length === 0 || dateList.length > 200) {
    errors.push('Selected date range is invalid or exceeds 200 calendar days.');
  }

  // Per-day breakdown excluding weekly offs & holidays
  const rawDays = dateList.map((ymd, idx) => {
    const dow = new Date(`${ymd}T12:00:00.000Z`).getUTCDay();
    const isWeeklyOff = WEEKLY_OFF_DAYS.includes(dow);
    const holiday = holidayByDate.get(ymd) || null;
    const isHoliday = Boolean(holiday);

    let session = 'Full Day';
    if (dateList.length === 1) {
      session = normalizedStart;
    } else if (idx === 0) {
      session = normalizedStart;
    } else if (idx === dateList.length - 1) {
      session = normalizedEnd;
    }

    const isNonWorking = isWeeklyOff || isHoliday;
    const dayValue = isNonWorking ? 0 : session === 'First Half' || session === 'Second Half' ? 0.5 : 1;

    return {
      date: ymd,
      session,
      dayValue,
      isWeeklyOff,
      isHoliday,
      holidayName: holiday?.name || null,
      countedAsSandwich: false
    };
  });

  // Apply sandwich rule only to strictly intervening non-working days between working days
  let sandwichDays = 0;
  if (rule.sandwichRule && rawDays.length >= 3) {
    for (let i = 1; i < rawDays.length - 1; i += 1) {
      if (rawDays[i].isWeeklyOff || rawDays[i].isHoliday) {
        const hasWorkBefore = rawDays.slice(0, i).some((d) => d.dayValue > 0);
        const hasWorkAfter = rawDays.slice(i + 1).some((d) => d.dayValue > 0);
        if (hasWorkBefore && hasWorkAfter) {
          rawDays[i].countedAsSandwich = true;
          rawDays[i].dayValue = 1;
          sandwichDays += 1;
        }
      }
    }
  }

  const workingDays = +rawDays.reduce((s, d) => s + (d.countedAsSandwich ? 0 : d.dayValue), 0).toFixed(2);
  const totalDays = +(workingDays + sandwichDays).toFixed(2);

  if (workingDays <= 0 && !startBoundaryHoliday && !endBoundaryHoliday) {
    errors.push('Selected dates only fall on weekly offs or holidays (0 working days).');
  }

  // Blackout period check
  const blackout = BLACKOUT_PERIODS.find((b) => !(endYmd < b.startDate || startYmd > b.endDate));
  if (blackout) {
    errors.push(`Dates fall inside restricted blackout period: ${blackout.name} (${blackout.startDate} to ${blackout.endDate}).`);
  }

  // Max consecutive & backdate checks
  if (totalDays > (rule.maxConsecutiveDays || 180)) {
    errors.push(`${leaveType} exceeds maximum consecutive limit of ${rule.maxConsecutiveDays} days.`);
  }

  const todayYmd = new Date().toISOString().split('T')[0];
  const todayUtc = new Date(`${todayYmd}T12:00:00.000Z`);
  const startUtc = new Date(`${startYmd}T12:00:00.000Z`);
  const diffDaysFromToday = Math.round((startUtc - todayUtc) / (1000 * 60 * 60 * 24));

  if (diffDaysFromToday < -(rule.backdateLimitDays ?? 14)) {
    errors.push(`${leaveType} cannot be backdated more than ${rule.backdateLimitDays ?? 14} days.`);
  }

  if (diffDaysFromToday >= 0 && typeof rule.minNoticeDays === 'number' && diffDaysFromToday < rule.minNoticeDays) {
    warnings.push(
      `Notice policy: ${leaveType} usually requires ${rule.minNoticeDays} days advance notice (${diffDaysFromToday}d notice given).`
    );
  }

  if (sandwichDays > 0) {
    warnings.push(
      `Sandwich rule applied: ${sandwichDays} intervening weekly-off/holiday day(s) counted in total (${totalDays}d).`
    );
  }

  // Overlap checks + team capacity
  const rangeStart = new Date(`${startYmd}T00:00:00.000Z`);
  const rangeEnd = new Date(`${endYmd}T23:59:59.999Z`);

  const [myLeaves, myWfhs, deptEmployees] = await Promise.all([
    prisma.leaveRequest.findMany({
      where: {
        employeeId: employee.id,
        status: { in: ['Pending', 'Approved', 'CancellationPending'] },
        startDate: { lte: rangeEnd },
        endDate: { gte: rangeStart }
      }
    }),
    prisma.wfhRequest.findMany({
      where: {
        employeeId: employee.id,
        status: { in: ['Pending', 'Approved'] },
        startDate: { lte: rangeEnd },
        endDate: { gte: rangeStart }
      }
    }),
    prisma.employee.findMany({
      where: { department: employee.department, id: { not: employee.id } },
      select: { id: true, name: true }
    })
  ]);

  const conflictingLeave = myLeaves.find((l) => {
    if (excludeRequestId && l.id === excludeRequestId) return false;
    if (startYmd === endYmd && toUtcYmd(l.startDate) === startYmd && toUtcYmd(l.endDate) === endYmd) {
      return sessionsOverlap(normalizedStart, l.startSession || l.daySession || 'Full Day');
    }
    return true;
  });
  if (conflictingLeave) {
    errors.push(
      `Overlaps with your existing ${conflictingLeave.status} ${conflictingLeave.leaveType} leave (${toUtcYmd(conflictingLeave.startDate)} to ${toUtcYmd(conflictingLeave.endDate)}).`
    );
  }

  if (myWfhs.length > 0 && leaveType !== 'WFH') {
    errors.push(`Overlaps with an existing ${myWfhs[0].status} WFH request.`);
  }

  if (deptEmployees.length > 0) {
    const teamOff = await prisma.leaveRequest.findMany({
      where: {
        employeeId: { in: deptEmployees.map((e) => e.id) },
        status: { in: ['Pending', 'Approved'] },
        startDate: { lte: rangeEnd },
        endDate: { gte: rangeStart }
      },
      select: { employeeId: true }
    });
    const uniqueTeamOff = new Set(teamOff.map((t) => t.employeeId)).size;
    if (uniqueTeamOff > 0) {
      warnings.push(
        `Team capacity alert: ${uniqueTeamOff} colleague(s) in ${employee.department} are already on leave during these dates.`
      );
    }
  }

  // Balance & medical doc checks
  const balanceField = getLeaveBalanceField(leaveType);
  const availableBalance = balanceField
    ? employee[balanceField] ?? LEAVE_TOTAL_QUOTAS[leaveType] ?? 0
    : rule.negativeAllowed
    ? 999
    : 0;

  if (!rule.negativeAllowed && balanceField && availableBalance < totalDays) {
    errors.push(`Insufficient ${leaveType} balance (${availableBalance} days available, ${totalDays} requested).`);
  }

  if (!ignoreDocumentCheck && rule.requiresDocAfterDays && totalDays > rule.requiresDocAfterDays && !hasMedicalDoc) {
    errors.push(`Medical certificate / document upload is required for ${leaveType} Leave exceeding ${rule.requiresDocAfterDays} days.`);
  }

  const approvalSteps = buildApprovalSteps(employee, leaveType, totalDays);

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    leaveType,
    startYmd,
    endYmd,
    startSession: normalizedStart,
    endSession: normalizedEnd,
    calendarDays: dateList.length,
    workingDays,
    sandwichDays,
    days: totalDays,
    availableBalance,
    dayBreakdown: rawDays,
    approvalSteps
  };
}

export async function appendLedgerEntry({
  employeeId,
  leaveType,
  txnType,
  days,
  refRequestId = null,
  expiresOn = null,
  note
}) {
  return prisma.leaveLedger.create({
    data: {
      employeeId,
      leaveType,
      txnType,
      days: +Number(days).toFixed(2),
      refRequestId,
      expiresOn,
      note
    }
  });
}

export async function buildEmployeeBalanceSummary(employee, ledgerRows = [], leaves = []) {
  const types = Object.keys(LEAVE_POLICY_RULES);
  return types.map((lt) => {
    const rule = LEAVE_POLICY_RULES[lt];
    const field = getLeaveBalanceField(lt);
    const typeLedger = ledgerRows.filter((r) => r.leaveType === lt);

    const opening = +typeLedger.filter((r) => r.txnType === 'OPENING').reduce((s, r) => s + r.days, 0).toFixed(2);
    const accrued = +typeLedger.filter((r) => r.txnType === 'ACCRUAL').reduce((s, r) => s + r.days, 0).toFixed(2);
    const carriedForward = +typeLedger.filter((r) => r.txnType === 'CF').reduce((s, r) => s + r.days, 0).toFixed(2);
    const adjustments = +typeLedger.filter((r) => ['ADJ', 'LAPSE', 'ENCASH'].includes(r.txnType)).reduce((s, r) => s + r.days, 0).toFixed(2);

    const pendingLocked = +leaves
      .filter((l) => l.leaveType === lt && l.status === 'Pending')
      .reduce((s, l) => s + Number(l.days || 0), 0)
      .toFixed(2);

    const used = +leaves
      .filter((l) => l.leaveType === lt && ['Approved', 'CancellationPending'].includes(l.status))
      .reduce((s, l) => s + Number(l.days || 0), 0)
      .toFixed(2);

    const available =
      lt === 'LOP'
        ? employee?.lopDaysUsed ?? 0
        : field
        ? +(employee?.[field] ?? LEAVE_TOTAL_QUOTAS[lt] ?? 0).toFixed(2)
        : 0;

    const ledgerSum = +(opening + accrued + carriedForward + adjustments).toFixed(2);
    const totalEntitlement =
      lt === 'LOP'
        ? used
        : typeLedger.length > 0
        ? Math.max(0, ledgerSum)
        : +(available + used + pendingLocked).toFixed(2);

    return {
      leaveType: lt,
      code: rule.code,
      name: rule.name,
      isPaid: rule.isPaid,
      available,
      totalEntitlement,
      opening: typeLedger.length > 0 ? opening : available,
      accrued,
      carriedForward,
      adjustments,
      used,
      pendingLocked,
      policyRule: rule
    };
  });
}
