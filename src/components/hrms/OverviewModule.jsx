import React from 'react';
import { Card } from 'primereact/card';
import { Button } from 'primereact/button';
import { Tag } from 'primereact/tag';
import { ProgressBar } from 'primereact/progressbar';
import EmployeeAvatar from '../EmployeeAvatar.jsx';
import { formatJoiningDate, getDepartmentSeverity } from '../../constants/departments.js';

export default function OverviewModule({ data, onNavigate }) {
  const {
    employee,
    leaves = [],
    holidays = [],
    applicableHolidayIds = [],
    attendance = [],
    payslips = [],
    expenses = [],
    okrs = [],
    courses = [],
    recognitions = [],
    tickets = []
  } = data;

  const totalLeaveAvail =
    +(
      (employee?.annualLeaveBalance || 0) +
      (employee?.plannedLeaveBalance ?? 12) +
      (employee?.sickLeaveBalance || 0) +
      (employee?.casualLeaveBalance || 0)
    ).toFixed(2);

  const todayStr = new Date().toISOString().split('T')[0];
  const appSet = new Set(applicableHolidayIds || []);
  const nextHoliday = (appSet.size > 0 ? holidays.filter((h) => appSet.has(h.id)) : holidays)
    .filter((h) => h.date >= todayStr)
    .sort((a, b) => a.date.localeCompare(b.date))[0] || null;

  const latestPayslip = payslips[0] || null;
  const avgOkr = okrs.length
    ? Math.round(okrs.reduce((acc, g) => acc + (g.progress || 0), 0) / okrs.length)
    : 0;
  const completedCourses = courses.filter((c) => c.status === 'Completed').length;
  const openTickets = tickets.filter((t) => t.status !== 'Resolved').length;
  const checkedInToday = attendance.some((a) => a.dateLabel === todayStr);

  const shortcuts = [
    { key: 'leave', label: 'Apply Leave / WFH', icon: 'pi pi-calendar-times', desc: `${totalLeaveAvail} days available` },
    { key: 'attendance', label: 'Geo Check-In & Shifts', icon: 'pi pi-map-marker', desc: checkedInToday ? 'Checked in today' : 'Pending check-in' },
    { key: 'payroll', label: 'Payslips & Tax Sheet', icon: 'pi pi-wallet', desc: latestPayslip ? `Net ₹${latestPayslip.netPay.toLocaleString()}` : 'View statements' },
    { key: 'expenses', label: 'Travel & Expenses', icon: 'pi pi-receipt', desc: `${expenses.length} claims tracked` },
    { key: 'performance', label: 'OKRs & Appraisals', icon: 'pi pi-chart-line', desc: `${avgOkr}% avg goal progress` },
    { key: 'lms', label: 'Learning & Compliance', icon: 'pi pi-graduation-cap', desc: `${completedCourses}/${courses.length} completed` },
    { key: 'engagement', label: 'Rewards & e-NPS', icon: 'pi pi-trophy', desc: `${recognitions.length} kudos on wall` },
    { key: 'directory', label: 'Org Chart & Directory', icon: 'pi pi-sitemap', desc: 'Explore team structure' },
    { key: 'tickets', label: 'HR / IT / Finance Desk', icon: 'pi pi-ticket', desc: `${openTickets} open ticket(s)` }
  ];

  return (
    <div className="flex flex-column gap-4 animate-fade-up">
      {/* Welcome Employee Banner */}
      <div className="hrms-page-banner">
        <div className="flex flex-wrap align-items-center justify-content-between gap-4 w-full">
          <div className="flex align-items-center gap-3">
            <EmployeeAvatar
              src={employee?.photoUrl}
              name={employee?.name}
              size="xlarge"
              className="shadow-2"
              style={{ width: '4.5rem', height: '4.5rem' }}
            />
            <div>
              <div className="flex align-items-center gap-2 flex-wrap">
                <h2 className="m-0 text-2xl font-black text-900">Welcome back, {employee?.name}</h2>
                <Tag value={`@${employee?.userId || 'employee'}`} className="font-bold" style={{ background: 'rgba(255,255,255,0.14)', color: '#ffffff', border: '1px solid rgba(255,255,255,0.22)' }} />
              </div>
              <div className="text-sm text-600 font-medium mt-1 flex flex-wrap align-items-center gap-2">
                <span>{employee?.designation}</span>
                <span>&bull;</span>
                <Tag value={employee?.department} severity={getDepartmentSeverity(employee?.department)} />
                <span>&bull;</span>
                <span className="text-xs text-500">Joined {formatJoiningDate(employee?.dateOfJoining)}</span>
              </div>
            </div>
          </div>

          <div className="flex align-items-center gap-2 flex-wrap">
            <Button
              label={checkedInToday ? 'View Attendance' : 'Geo Check-In Now'}
              icon="pi pi-map-marker"
              className="btn-primary-emerald p-button-sm"
              onClick={() => onNavigate('attendance')}
            />
            <Button
              label="Apply Leave"
              icon="pi pi-calendar-plus"
              outlined
              className="theme-btn-outlined p-button-sm font-semibold"
              onClick={() => onNavigate('leave')}
            />
          </div>
        </div>
      </div>

      {/* Top 4 Executive KPI Tiles */}
      <div className="grid">
        <div className="col-12 sm:col-6 lg:col-3">
          <div className="hrms-kpi-card h-full flex align-items-center justify-content-between">
            <div>
              <span className="text-xs font-bold uppercase text-600">Leave Balances</span>
              <div className="text-3xl font-black mt-2 theme-soft-text">{totalLeaveAvail} d</div>
              <span className="text-xs text-500 mt-1 block">+{employee?.wfhBalance || 0} WFH &bull; {leaves.filter((l) => l.status === 'Pending').length} pending</span>
            </div>
            <div className="w-3rem h-3rem border-round-xl flex align-items-center justify-content-center theme-soft-pill">
              <i className="pi pi-calendar text-xl font-bold" />
            </div>
          </div>
        </div>

        <div className="col-12 sm:col-6 lg:col-3">
          <div className="hrms-kpi-card h-full flex align-items-center justify-content-between">
            <div>
              <span className="text-xs font-bold uppercase text-600">Latest Net Pay</span>
              <div className="text-3xl font-black mt-2 theme-accent-text">
                {latestPayslip ? `₹${Math.round(latestPayslip.netPay / 1000)}k` : '—'}
              </div>
              <span className="text-xs text-500 mt-1 block">{latestPayslip?.monthLabel || 'No payslip'} ({latestPayslip?.taxRegime})</span>
            </div>
            <div className="w-3rem h-3rem border-round-xl flex align-items-center justify-content-center theme-soft-pill">
              <i className="pi pi-wallet text-xl font-bold" />
            </div>
          </div>
        </div>

        <div className="col-12 sm:col-6 lg:col-3">
          <div className="hrms-kpi-card h-full flex flex-column justify-content-between gap-2">
            <div className="flex align-items-center justify-content-between">
              <span className="text-xs font-bold uppercase text-600">OKR Attainment</span>
              <span className="text-sm font-black theme-soft-text">{avgOkr}%</span>
            </div>
            <ProgressBar value={avgOkr} showValue={false} style={{ height: '8px' }} />
            <span className="text-xs text-500">{okrs.length} active goals &bull; Continuous reviews</span>
          </div>
        </div>

        <div className="col-12 sm:col-6 lg:col-3">
          <div className="hrms-kpi-card h-full flex align-items-center justify-content-between">
            <div>
              <span className="text-xs font-bold uppercase text-600">Next Holiday</span>
              <div className="text-lg font-black mt-2 text-900">
                {nextHoliday ? nextHoliday.name : 'No upcoming'}
              </div>
              <span className="text-xs text-500 mt-1 block">
                {nextHoliday
                  ? `${formatJoiningDate(nextHoliday.date)} • ${nextHoliday.kind === 'OPTIONAL' ? 'Optional' : 'Mandatory'}`
                  : `${completedCourses}/${courses.length} LMS • ${openTickets} open tickets`}
              </span>
            </div>
            <div className="w-3rem h-3rem border-round-xl flex align-items-center justify-content-center theme-soft-pill">
              <i className="pi pi-sun text-xl font-bold" />
            </div>
          </div>
        </div>
      </div>

      {/* All 9 Module Quick Launch Grid */}
      <div className="grid">
        {shortcuts.map((item) => (
          <div key={item.key} className="col-12 sm:col-6 lg:col-4">
            <div
              onClick={() => onNavigate(item.key)}
              className="hrms-card p-3 h-full flex align-items-center justify-content-between gap-3 cursor-pointer feature-pill-card"
            >
              <div className="flex align-items-center gap-3">
                <div className="w-3rem h-3rem border-round-xl flex align-items-center justify-content-center flex-shrink-0 theme-soft-pill">
                  <i className={`${item.icon} text-lg font-bold`} />
                </div>
                <div>
                  <div className="font-bold text-sm text-900">{item.label}</div>
                  <div className="text-xs text-600 mt-1">{item.desc}</div>
                </div>
              </div>
              <i className="pi pi-chevron-right text-xs theme-accent-text font-bold" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
