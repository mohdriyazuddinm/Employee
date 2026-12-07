import prisma from './prisma.js';

export const HOLIDAY_CALENDAR = [
  { id: 'h1', date: '2026-12-25', day: 'Friday', name: 'Christmas Day', type: 'Public Holiday', kind: 'MANDATORY', location: 'All Offices', recurring: true },
  { id: 'h2', date: '2027-01-01', day: 'Friday', name: 'New Year\'s Day', type: 'Public Holiday', kind: 'MANDATORY', location: 'All Offices', recurring: true },
  { id: 'h3', date: '2027-01-14', day: 'Thursday', name: 'Sankranti / Pongal', type: 'Regional Holiday', kind: 'MANDATORY', location: 'Hyderabad HQ', recurring: true },
  { id: 'h4', date: '2027-01-26', day: 'Tuesday', name: 'Republic Day', type: 'National Holiday', kind: 'MANDATORY', location: 'All Offices', recurring: true },
  { id: 'h5', date: '2027-03-04', day: 'Thursday', name: 'Holi Festival', type: 'Public Holiday', kind: 'MANDATORY', location: 'All Offices', recurring: true },
  { id: 'h6', date: '2027-03-20', day: 'Saturday', name: 'Eid-ul-Fitr', type: 'Optional / Cultural', kind: 'OPTIONAL', location: 'All Offices', recurring: true },
  { id: 'h7', date: '2026-12-26', day: 'Saturday', name: 'Boxing Day (Optional)', type: 'Optional / Cultural', kind: 'OPTIONAL', location: 'All Offices', recurring: true },
  { id: 'h8', date: '2027-04-14', day: 'Wednesday', name: 'Ambedkar Jayanti / Vishu', type: 'Optional / Cultural', kind: 'OPTIONAL', location: 'All Offices', recurring: true },
  { id: 'h9', date: '2027-05-01', day: 'Saturday', name: 'May Day / Labour Day', type: 'Regional Holiday', kind: 'MANDATORY', location: 'Bengaluru', recurring: true }
];

export const OPTIONAL_HOLIDAY_QUOTA = 2;
export const WEEKLY_OFF_DAYS = [0, 6]; // Sunday (0), Saturday (6)
export const BLACKOUT_PERIODS = [
  { id: 'bp1', name: 'FY Financial Closing Freeze', startDate: '2027-03-29', endDate: '2027-03-31' }
];

export const SHIFT_SCHEDULES = [
  { id: 's1', day: 'Monday', shift: 'General Shift', timing: '09:30 AM - 06:30 PM', mode: 'Office (Geo-Fenced)' },
  { id: 's2', day: 'Tuesday', shift: 'General Shift', timing: '09:30 AM - 06:30 PM', mode: 'Office (Geo-Fenced)' },
  { id: 's3', day: 'Wednesday', shift: 'Hybrid Flex', timing: '09:30 AM - 06:30 PM', mode: 'WFH Allowed' },
  { id: 's4', day: 'Thursday', shift: 'General Shift', timing: '09:30 AM - 06:30 PM', mode: 'Office (Geo-Fenced)' },
  { id: 's5', day: 'Friday', shift: 'Hybrid Flex', timing: '09:30 AM - 06:00 PM', mode: 'WFH Allowed' }
];

export const LEAVE_TOTAL_QUOTAS = {
  Annual: 14,
  Planned: 12,
  Sick: 8,
  Casual: 6,
  Maternal: 180,
  Paternal: 15,
  Bereavement: 5,
  'Comp-Off': 2,
  LOP: 0,
  WFH: 4
};

export const LEAVE_POLICY_RULES = {
  Annual: {
    code: 'EL',
    name: 'Annual / Earned Leave',
    isPaid: true,
    accrualType: 'Monthly (Pro-rata)',
    accrualAmount: 1.25,
    cycle: 'Calendar Year',
    carryForwardMax: 6,
    encashMax: 5,
    maxBalanceCap: 30,
    negativeAllowed: false,
    minNoticeDays: 3,
    maxConsecutiveDays: 15,
    backdateLimitDays: 7,
    sandwichRule: true,
    requiresDocAfterDays: null,
    hrThresholdDays: 5
  },
  Planned: {
    code: 'PL',
    name: 'Planned Leave',
    isPaid: true,
    accrualType: 'Monthly',
    accrualAmount: 1,
    cycle: 'Calendar Year',
    carryForwardMax: 4,
    encashMax: 0,
    maxBalanceCap: 16,
    negativeAllowed: false,
    minNoticeDays: 2,
    maxConsecutiveDays: 10,
    backdateLimitDays: 7,
    sandwichRule: false,
    requiresDocAfterDays: null,
    hrThresholdDays: 5
  },
  Sick: {
    code: 'SL',
    name: 'Sick Leave',
    isPaid: true,
    accrualType: 'Upfront',
    accrualAmount: 8,
    cycle: 'Calendar Year',
    carryForwardMax: 0,
    encashMax: 0,
    maxBalanceCap: 8,
    negativeAllowed: false,
    minNoticeDays: 0,
    maxConsecutiveDays: 8,
    backdateLimitDays: 14,
    sandwichRule: false,
    requiresDocAfterDays: 2,
    hrThresholdDays: 5
  },
  Casual: {
    code: 'CL',
    name: 'Casual Leave',
    isPaid: true,
    accrualType: 'Quarterly',
    accrualAmount: 1.5,
    cycle: 'Calendar Year',
    carryForwardMax: 0,
    encashMax: 0,
    maxBalanceCap: 6,
    negativeAllowed: false,
    minNoticeDays: 0,
    maxConsecutiveDays: 3,
    backdateLimitDays: 7,
    sandwichRule: false,
    requiresDocAfterDays: null,
    hrThresholdDays: 5
  },
  Maternal: {
    code: 'ML',
    name: 'Maternity Leave',
    isPaid: true,
    accrualType: 'Event-Based',
    accrualAmount: 180,
    cycle: 'Per Event',
    carryForwardMax: 0,
    encashMax: 0,
    maxBalanceCap: 180,
    negativeAllowed: false,
    minNoticeDays: 15,
    maxConsecutiveDays: 180,
    backdateLimitDays: 0,
    sandwichRule: true,
    requiresDocAfterDays: null,
    hrThresholdDays: 0,
    hrApprovalRequired: true
  },
  Paternal: {
    code: 'PTL',
    name: 'Paternity Leave',
    isPaid: true,
    accrualType: 'Event-Based',
    accrualAmount: 15,
    cycle: 'Per Event',
    carryForwardMax: 0,
    encashMax: 0,
    maxBalanceCap: 15,
    negativeAllowed: false,
    minNoticeDays: 7,
    maxConsecutiveDays: 15,
    backdateLimitDays: 7,
    sandwichRule: false,
    requiresDocAfterDays: null,
    hrThresholdDays: 5
  },
  Bereavement: {
    code: 'BL',
    name: 'Bereavement Leave',
    isPaid: true,
    accrualType: 'Upfront',
    accrualAmount: 5,
    cycle: 'Calendar Year',
    carryForwardMax: 0,
    encashMax: 0,
    maxBalanceCap: 5,
    negativeAllowed: false,
    minNoticeDays: 0,
    maxConsecutiveDays: 5,
    backdateLimitDays: 14,
    sandwichRule: false,
    requiresDocAfterDays: null,
    hrThresholdDays: 5
  },
  'Comp-Off': {
    code: 'CO',
    name: 'Compensatory Off',
    isPaid: true,
    accrualType: 'Earned (90-Day Expiry FIFO)',
    accrualAmount: 0,
    cycle: 'Rolling 90 Days',
    carryForwardMax: 0,
    encashMax: 0,
    maxBalanceCap: 10,
    negativeAllowed: false,
    minNoticeDays: 0,
    maxConsecutiveDays: 5,
    backdateLimitDays: 7,
    sandwichRule: false,
    requiresDocAfterDays: null,
    hrThresholdDays: 5
  },
  LOP: {
    code: 'LOP',
    name: 'Loss of Pay (Unpaid)',
    isPaid: false,
    accrualType: 'Unpaid / On-Demand',
    accrualAmount: 0,
    cycle: 'Calendar Year',
    carryForwardMax: 0,
    encashMax: 0,
    maxBalanceCap: 999,
    negativeAllowed: true,
    minNoticeDays: 0,
    maxConsecutiveDays: 30,
    backdateLimitDays: 14,
    sandwichRule: false,
    requiresDocAfterDays: null,
    hrThresholdDays: 3
  },
  WFH: {
    code: 'WFH',
    name: 'Work From Home Quota',
    isPaid: true,
    accrualType: 'Monthly',
    accrualAmount: 4,
    cycle: 'Calendar Year',
    carryForwardMax: 0,
    encashMax: 0,
    maxBalanceCap: 12,
    negativeAllowed: false,
    minNoticeDays: 0,
    maxConsecutiveDays: 5,
    backdateLimitDays: 3,
    sandwichRule: false,
    requiresDocAfterDays: null,
    hrThresholdDays: 5
  }
};

const BALANCE_FIELD_MAP = {
  Annual: 'annualLeaveBalance',
  Planned: 'plannedLeaveBalance',
  Sick: 'sickLeaveBalance',
  Casual: 'casualLeaveBalance',
  Maternal: 'maternalLeaveBalance',
  Paternal: 'paternalLeaveBalance',
  Bereavement: 'bereavementLeaveBalance',
  'Comp-Off': 'compOffBalance',
  WFH: 'wfhBalance'
};

export function getLeaveBalanceField(leaveType) {
  return BALANCE_FIELD_MAP[leaveType] || null;
}

export function getApplicableHolidays(employeeLocation = 'All Offices', selectedOptionalIds = []) {
  const loc = String(employeeLocation || 'All Offices').toLowerCase();
  const optionalSet = new Set(selectedOptionalIds || []);
  return HOLIDAY_CALENDAR.filter((h) => {
    const hLoc = String(h.location || 'All Offices').toLowerCase();
    const locationMatches = hLoc === 'all offices' || loc.includes(hLoc) || hLoc.includes(loc);
    if (!locationMatches) return false;
    if (h.kind === 'OPTIONAL') {
      return optionalSet.has(h.id);
    }
    return true;
  });
}

export function findOverlappingHoliday(startYmd, endYmd, employeeLocation = 'All Offices', selectedOptionalIds = []) {
  const activeHolidays = getApplicableHolidays(employeeLocation, selectedOptionalIds);
  return activeHolidays.find((h) => h.date >= startYmd && h.date <= endYmd) || null;
}

export const LEAVE_CANCELLATION_POLICY = {
  directCancelMaxDays: 1,
  requiresFutureStartDate: true,
  description:
    'Approved leaves of 1 day or less with a future start date can be cancelled directly by the employee. Same-day, past, or multi-day (> 1 day) approved leaves enter CancellationPending for approver review.'
};

/**
 * Policy check for `Approved -> Cancelled` direct self-cancellation vs `Approved -> CancellationPending`.
 * Direct cancel is allowed only for future leaves of <= 1 day (including Half Day 0.5).
 */
export function canDirectCancelApprovedLeave(leave, todayYmd = new Date().toISOString().split('T')[0]) {
  if (!leave || leave.status !== 'Approved') {
    return { allowed: false, reason: 'Only Approved leaves can be cancelled.' };
  }
  const startYmd = leave.startDate ? new Date(leave.startDate).toISOString().split('T')[0] : '';
  const days = Number(leave.days || 0);
  if (startYmd > todayYmd && days <= LEAVE_CANCELLATION_POLICY.directCancelMaxDays) {
    return {
      allowed: true,
      reason: 'Upcoming single-day leave eligible for direct policy cancellation.'
    };
  }
  return {
    allowed: false,
    reason:
      days > LEAVE_CANCELLATION_POLICY.directCancelMaxDays
        ? 'Multi-day approved leaves (> 1 day) require approver review (CancellationPending).'
        : 'Same-day or already started leaves require approver review (CancellationPending).'
  };
}

export const OFFICE_COORDS = {
  name: 'Hyderabad HQ - HITEC City',
  latitude: 17.4401,
  longitude: 78.3489,
  radiusMeters: 500
};

const seededEmployeeIds = new Set();

/**
 * Ensures an employee has baseline realistic enterprise records across all 9 HRMS modules
 * the first time they access their portal. Idempotent per collection & cached per process.
 */
export async function ensureEmployeeHrmsData(employee) {
  if (!employee?.id) return;
  const employeeId = employee.id;
  if (seededEmployeeIds.has(employeeId)) return;

  const [
    leaveCount,
    attendanceCount,
    payslipCount,
    expenseCount,
    okrCount,
    courseCount,
    engagementCount,
    ticketCount,
    ledgerCount
  ] = await Promise.all([
    prisma.leaveRequest.count({ where: { employeeId } }),
    prisma.attendanceLog.count({ where: { employeeId } }),
    prisma.payslip.count({ where: { employeeId } }),
    prisma.expenseClaim.count({ where: { employeeId } }),
    prisma.goalOkr.count({ where: { employeeId } }),
    prisma.learningCourse.count({ where: { employeeId } }),
    prisma.engagementItem.count({ where: { employeeId } }),
    prisma.supportTicket.count({ where: { employeeId } }),
    prisma.leaveLedger.count({ where: { employeeId } })
  ]);

  const tasks = [];

  if (ledgerCount === 0) {
    const ledgerRows = Object.entries(BALANCE_FIELD_MAP).map(([lt, field]) => ({
      employeeId,
      leaveType: lt,
      txnType: 'OPENING',
      days: employee[field] ?? LEAVE_TOTAL_QUOTAS[lt] ?? 0,
      note: `Opening cycle entitlement (${LEAVE_POLICY_RULES[lt]?.cycle || 'Calendar Year'})`
    }));
    tasks.push(prisma.leaveLedger.createMany({ data: ledgerRows }));
  }

  if (leaveCount === 0) {
    tasks.push(
      prisma.leaveRequest.createMany({
        data: [
          {
            employeeId,
            leaveType: 'WFH',
            startDate: new Date('2026-11-20'),
            endDate: new Date('2026-11-20'),
            days: 1,
            reason: 'Focus sprint deliverable & home internet maintenance',
            status: 'Approved',
            approverName: employee.managerName || 'VP of Operations'
          },
          {
            employeeId,
            leaveType: 'Annual',
            startDate: new Date('2026-12-28'),
            endDate: new Date('2026-12-30'),
            days: 3,
            reason: 'Year-end family vacation',
            status: 'Pending',
            approverName: employee.managerName || 'VP of Operations'
          }
        ]
      })
    );
  }

  if (attendanceCount === 0) {
    tasks.push(
      prisma.attendanceLog.createMany({
        data: [
          {
            employeeId,
            dateLabel: '2026-12-03',
            checkInTime: '09:26 AM',
            checkOutTime: '06:34 PM',
            status: 'Present',
            latitude: 17.4404,
            longitude: 78.3491,
            locationLabel: 'Hyderabad HQ - HITEC City',
            withinGeoFence: true,
            distanceMeters: 40,
            shiftName: employee.shiftName || 'General Shift (09:30 AM - 06:30 PM)',
            regularizationStatus: 'None'
          },
          {
            employeeId,
            dateLabel: '2026-12-02',
            checkInTime: '09:35 AM',
            checkOutTime: '06:40 PM',
            status: 'WFH',
            latitude: 17.425,
            longitude: 78.412,
            locationLabel: 'Remote Home Location',
            withinGeoFence: false,
            distanceMeters: 6900,
            shiftName: 'Hybrid Flex',
            regularizationStatus: 'Approved',
            regularizationNote: 'Approved Wednesday Hybrid WFH shift'
          }
        ]
      })
    );
  }

  if (payslipCount === 0) {
    tasks.push(
      prisma.payslip.createMany({
        data: [
          {
            employeeId,
            monthLabel: 'November 2026',
            year: 2026,
            monthNumber: 11,
            basicSalary: 60000,
            hra: 24000,
            specialAllowance: 26000,
            bonus: 5000,
            pfDeduction: 3600,
            professionalTax: 200,
            tds: 7200,
            netPay: 104000,
            taxRegime: 'New Regime'
          },
          {
            employeeId,
            monthLabel: 'October 2026',
            year: 2026,
            monthNumber: 10,
            basicSalary: 60000,
            hra: 24000,
            specialAllowance: 26000,
            bonus: 0,
            pfDeduction: 3600,
            professionalTax: 200,
            tds: 6700,
            netPay: 99500,
            taxRegime: 'New Regime'
          },
          {
            employeeId,
            monthLabel: 'September 2026',
            year: 2026,
            monthNumber: 9,
            basicSalary: 60000,
            hra: 24000,
            specialAllowance: 26000,
            bonus: 0,
            pfDeduction: 3600,
            professionalTax: 200,
            tds: 6700,
            netPay: 99500,
            taxRegime: 'New Regime'
          }
        ]
      })
    );
  }

  if (expenseCount === 0) {
    tasks.push(
      prisma.expenseClaim.createMany({
        data: [
          {
            employeeId,
            claimType: 'Reimbursement',
            category: 'Internet',
            title: 'Monthly Broadband & Home Office Allowance',
            amount: 1499,
            expenseDate: new Date('2026-11-28'),
            policyCheckStatus: 'Passed',
            policyNote: 'Within ₹2,000 monthly broadband cap.',
            status: 'Reimbursed'
          },
          {
            employeeId,
            claimType: 'Travel Requisition',
            category: 'Travel',
            title: 'Client Architecture Workshop - Bengaluru',
            destination: 'Bengaluru, KA',
            amount: 12500,
            expenseDate: new Date('2026-12-15'),
            policyCheckStatus: 'Passed',
            policyNote: 'Domestic airfare & hotel within ₹25,000 limit.',
            status: 'Approved'
          }
        ]
      })
    );
  }

  if (okrCount === 0) {
    tasks.push(
      prisma.goalOkr.createMany({
        data: [
          {
            employeeId,
            title: 'Accelerate Platform Delivery & Reliability',
            quarter: 'Q4 2026',
            keyResult: 'Achieve 99.95% uptime & complete 4 core feature releases',
            progress: 82,
            status: 'On Track',
            appraisalCycle: 'Annual 2026',
            selfRating: 5,
            managerRating: 4,
            peerFeedback: 'Consistently unblocks cross-functional teams during sprint reviews.'
          },
          {
            employeeId,
            title: 'Department Cross-Training & Knowledge Base',
            quarter: 'Q4 2026',
            keyResult: 'Publish 6 onboarding runbooks & mentor 2 new hires',
            progress: 65,
            status: 'On Track',
            appraisalCycle: 'Mid-Year 2026',
            selfRating: 4,
            managerRating: 4,
            peerFeedback: 'Documentation quality has significantly improved new hire ramp-up.'
          }
        ]
      })
    );
  }

  if (courseCount === 0) {
    tasks.push(
      prisma.learningCourse.createMany({
        data: [
          {
            employeeId,
            title: 'Information Security & Data Privacy (ISO 27001)',
            category: 'Compliance',
            duration: '45 mins',
            mandatory: true,
            progress: 100,
            status: 'Completed',
            certificateId: `CERT-ISO-${employee.id.slice(-4).toUpperCase()}`,
            dueDate: new Date('2026-12-31')
          },
          {
            employeeId,
            title: 'Workplace Ethics & POSH Awareness',
            category: 'Compliance',
            duration: '30 mins',
            mandatory: true,
            progress: 50,
            status: 'In Progress',
            dueDate: new Date('2026-12-20')
          },
          {
            employeeId,
            title: 'Cloud Architecture & Modern MERN Systems',
            category: 'Technical',
            duration: '3.5 hrs',
            mandatory: false,
            progress: 100,
            status: 'Completed',
            certificateId: `CERT-CLD-${employee.id.slice(-4).toUpperCase()}`
          },
          {
            employeeId,
            title: 'Effective Stakeholder Communication',
            category: 'Leadership',
            duration: '1.5 hrs',
            mandatory: false,
            progress: 0,
            status: 'Not Started'
          }
        ]
      })
    );
  }

  if (engagementCount === 0) {
    tasks.push(
      prisma.engagementItem.createMany({
        data: [
          {
            employeeId,
            kind: 'Recognition',
            badgeName: 'Star Performer',
            fromName: 'People Operations',
            toName: employee.name,
            points: 250,
            message: 'Welcome aboard and thank you for maintaining high engineering & collaboration standards!'
          },
          {
            employeeId,
            kind: 'Survey',
            pollQuestion: 'Q4 Hybrid Work & Wellness Pulse: Which office perk matters most to you?',
            pollOptions: [
              'Flexible Hybrid Hours',
              'Learning & Certification Stipend',
              'Team Offsites & Wellness Days',
              'Home Office Ergonomics Grant'
            ]
          }
        ]
      })
    );
  }

  if (ticketCount === 0) {
    tasks.push(
      prisma.supportTicket.createMany({
        data: [
          {
            employeeId,
            ticketNumber: `TKT-${Math.floor(1000 + Math.random() * 8999)}`,
            department: 'IT',
            subject: 'VPN & SSO Access Provisioning',
            priority: 'Medium',
            description: 'Provisioned corporate VPN profile and Git repository access.',
            status: 'Resolved',
            assignedTeam: 'IT Infrastructure Desk'
          }
        ]
      })
    );
  }

  if (tasks.length > 0) {
    await Promise.all(tasks);
  }
  seededEmployeeIds.add(employeeId);
}

export async function ensureAllEmployeesHrmsData(employees = []) {
  const uncached = employees.filter((e) => e?.id && !seededEmployeeIds.has(e.id));
  if (uncached.length === 0) return;
  await Promise.all(uncached.map((emp) => ensureEmployeeHrmsData(emp)));
}
