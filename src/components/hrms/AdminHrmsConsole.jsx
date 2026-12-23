import React, { useState } from 'react';
import { DataTable } from 'primereact/datatable';
import { Column } from 'primereact/column';
import { Tag } from 'primereact/tag';
import { Button } from 'primereact/button';
import { ProgressBar } from 'primereact/progressbar';
import EmployeeAvatar from '../EmployeeAvatar.jsx';
import { TabView, TabPanel } from 'primereact/tabview';
import { Dialog } from 'primereact/dialog';
import { Rating } from 'primereact/rating';
import { Dropdown } from 'primereact/dropdown';
import { Calendar } from 'primereact/calendar';
import { InputText } from 'primereact/inputtext';
import { InputNumber } from 'primereact/inputnumber';
import { InputTextarea } from 'primereact/inputtextarea';
import { Image } from 'primereact/image';
import { Message } from 'primereact/message';
import { ProgressSpinner } from 'primereact/progressspinner';
import DirectoryOrgModule from './DirectoryOrgModule.jsx';
import {
  adminUpdateLeaveStatus,
  adminBulkApproveLeaves,
  adminUpdateCompOffStatus,
  adminUpdateWfhStatus,
  adminRunLeaveAccrual,
  adminAdjustLeaveBalance,
  adminCreateHoliday,
  adminUpdateHoliday,
  adminDeleteHoliday,
  adminSetLeaveDelegation,
  adminUpdateAttendanceStatus,
  adminUpdateExpenseStatus,
  adminUpdateOkrReview,
  adminUpdateTicket
} from '../../services/employeeApi.js';
import {
  formatJoiningDate,
  getInitials,
  getDepartmentSeverity,
  LOCATION_OPTIONS,
  CLIENT_OPTIONS
} from '../../constants/departments.js';

function leaveStatusSeverity(status) {
  switch (status) {
    case 'Approved':
      return 'success';
    case 'Rejected':
      return 'danger';
    case 'Pending':
    case 'CancellationPending':
      return 'warning';
    case 'Cancelled':
      return 'info';
    default:
      return 'secondary';
  }
}

function EmployeeCell({ row }) {
  return (
    <div className="flex align-items-center gap-2 white-space-nowrap">
      <EmployeeAvatar src={row.employeePhotoUrl} name={row.employeeName} size="normal" />
      <div>
        <div className="font-bold text-900 text-sm">{row.employeeName}</div>
        <div className="text-xs text-500">
          {row.employeeDepartment}
          {row.employeeUserId ? ` • @${row.employeeUserId}` : ''}
        </div>
      </div>
    </div>
  );
}

export default function AdminHrmsConsole({
  activeSection,
  hrmsData,
  loading,
  error,
  toast,
  onReloadHrms,
  onNavigateSection,
  selectedEmployeeFilter,
  onClearEmployeeFilter
}) {
  const [busyId, setBusyId] = useState(null);
  const [reviewOkr, setReviewOkr] = useState(null);
  const [reviewRating, setReviewRating] = useState(4);
  const [reviewStatus, setReviewStatus] = useState('On Track');
  const [reviewFeedback, setReviewFeedback] = useState('');
  const [savingReview, setSavingReview] = useState(false);
  const [selectedLeaves, setSelectedLeaves] = useState([]);
  const [commentDialog, setCommentDialog] = useState(null);
  const [decisionComment, setDecisionComment] = useState('');
  const [delegationEmpId, setDelegationEmpId] = useState(null);
  const [delegateTargetId, setDelegateTargetId] = useState(null);
  const [delegateUntil, setDelegateUntil] = useState(new Date(Date.now() + 7 * 24 * 60 * 60 * 1000));

  // Admin Balance Adjustment State
  const [adjEmpId, setAdjEmpId] = useState('');
  const [adjLeaveType, setAdjLeaveType] = useState('Annual');
  const [adjDays, setAdjDays] = useState(1);
  const [adjNote, setAdjNote] = useState('');

  // Admin Location & Client Holiday Studio State
  const [holScopeFilter, setHolScopeFilter] = useState('ALL');
  const [newHolName, setNewHolName] = useState('');
  const [newHolDate, setNewHolDate] = useState(new Date());
  const [newHolScope, setNewHolScope] = useState('LOCATION');
  const [newHolTarget, setNewHolTarget] = useState('Hyderabad HQ');
  const [newHolKind, setNewHolKind] = useState('MANDATORY');

  if (loading && !hrmsData) {
    return (
      <div className="hrms-card p-6 flex flex-column align-items-center justify-content-center gap-3" style={{ minHeight: '320px' }}>
        <ProgressSpinner style={{ width: '44px', height: '44px' }} strokeWidth="4" />
        <div className="text-sm font-semibold text-700">Loading organization-wide HRMS data...</div>
      </div>
    );
  }

  if (error && !hrmsData) {
    return (
      <div className="hrms-card p-5 flex flex-column align-items-center justify-content-center gap-3 text-center">
        <Message severity="error" text={error} className="w-full" />
        <Button label="Retry Sync" icon="pi pi-refresh" className="btn-primary-emerald p-button-sm" onClick={onReloadHrms} />
      </div>
    );
  }

  const employees = hrmsData?.employees || [];
  const holidays = hrmsData?.holidays || [];
  const employeeLeaveMatrix = hrmsData?.employeeLeaveMatrix || [];
  const leaves = hrmsData?.leaves || [];
  const compOffRequests = hrmsData?.compOffRequests || [];
  const wfhRequests = hrmsData?.wfhRequests || [];
  const leaveLedger = hrmsData?.leaveLedger || [];
  const attendance = hrmsData?.attendance || [];
  const payslips = hrmsData?.payslips || [];
  const expenses = hrmsData?.expenses || [];
  const okrs = hrmsData?.okrs || [];
  const courses = hrmsData?.courses || [];
  const recognitions = hrmsData?.recognitions || [];
  const surveys = hrmsData?.surveys || [];
  const tickets = hrmsData?.tickets || [];
  const dependents = hrmsData?.dependents || [];
  const summary = hrmsData?.summary || {};

  const runAction = async (id, fn, successMessage) => {
    setBusyId(id);
    try {
      await fn();
      toast?.current?.show({ severity: 'success', summary: 'Updated', detail: successMessage, life: 3000 });
      await onReloadHrms();
    } catch (err) {
      toast?.current?.show({ severity: 'error', summary: 'Action Failed', detail: err.message, life: 4500 });
    } finally {
      setBusyId(null);
    }
  };

  const openOkrReview = (okr) => {
    setReviewOkr(okr);
    setReviewRating(okr.managerRating || 4);
    setReviewStatus(okr.status || 'On Track');
    setReviewFeedback(okr.peerFeedback || '');
  };

  const handleSaveOkrReview = async (e) => {
    e.preventDefault();
    if (!reviewOkr) return;
    setSavingReview(true);
    try {
      await adminUpdateOkrReview(reviewOkr.id, {
        managerRating: reviewRating,
        status: reviewStatus,
        peerFeedback: reviewFeedback
      });
      toast?.current?.show({ severity: 'success', summary: 'Appraisal Saved', detail: `Updated review for ${reviewOkr.employeeName}.`, life: 3000 });
      setReviewOkr(null);
      await onReloadHrms();
    } catch (err) {
      toast?.current?.show({ severity: 'error', summary: 'Update Failed', detail: err.message, life: 4500 });
    } finally {
      setSavingReview(false);
    }
  };

  // ------------------------------------------------------------------
  // SECTION: ADMIN COMMAND OVERVIEW
  // ------------------------------------------------------------------
  if (activeSection === 'command') {
    const quickCards = [
      { label: 'Total Employees', value: summary.totalEmployees ?? employees.length, sub: 'Active staff across org', icon: 'pi-users', action: 'directory' },
      { label: 'Pending Leaves', value: summary.pendingLeaves ?? 0, sub: 'Awaiting manager/admin approval', icon: 'pi-calendar-times', action: 'leave' },
      { label: 'Expense Claims', value: `₹${(summary.totalExpenseAmount || 0).toLocaleString()}`, sub: `${summary.pendingExpenses || 0} pending • ${summary.flaggedExpenses || 0} flagged`, icon: 'pi-receipt', action: 'expenses' },
      { label: 'Monthly Payroll Pool', value: `₹${Math.round((summary.totalNetPayroll || 0) / 1000)}k`, sub: `${payslips.length} payslip cycles tracked`, icon: 'pi-wallet', action: 'payroll' },
      { label: 'OKR Attainment', value: `${summary.avgOkrProgress ?? 0}%`, sub: `${okrs.length} employee goals tracked`, icon: 'pi-chart-line', action: 'performance' },
      { label: 'LMS Compliance', value: `${summary.complianceCompletionPct ?? 0}%`, sub: `${courses.length} assigned courses`, icon: 'pi-graduation-cap', action: 'lms' },
      { label: 'Regularizations', value: summary.pendingRegularizations ?? 0, sub: `${attendance.length} attendance logs`, icon: 'pi-map-marker', action: 'attendance' },
      { label: 'Open Helpdesk Tickets', value: summary.openTickets ?? 0, sub: `${tickets.length} total HR/IT/Finance`, icon: 'pi-ticket', action: 'tickets' }
    ];

    return (
      <div className="flex flex-column gap-4 animate-fade-up">
        <div className="hrms-page-banner">
          <div className="flex align-items-center gap-3">
            <div className="hrms-banner-icon">
              <i className="pi pi-sliders-h text-xl" />
            </div>
            <div>
              <h2 className="m-0 text-2xl font-black text-900">Organization Command Overview</h2>
              <p className="m-0 text-xs text-600 mt-1">
                Full admin visibility across every employee&apos;s leaves, attendance, payroll, expenses, OKRs, LMS, engagement &amp; helpdesk
              </p>
            </div>
          </div>
          {selectedEmployeeFilter !== 'ALL' && (
            <Button label="Show All Employees" icon="pi pi-users" outlined size="small" className="theme-btn-outlined" onClick={onClearEmployeeFilter} />
          )}
        </div>

        <div className="grid">
          {quickCards.map((c) => (
            <div key={c.label} className="col-12 sm:col-6 lg:col-3">
              <div
                className="hrms-kpi-card h-full flex align-items-center justify-content-between cursor-pointer"
                onClick={() => onNavigateSection(c.action)}
              >
                <div>
                  <span className="text-xs font-bold uppercase text-600">{c.label}</span>
                  <div className="text-3xl font-black mt-2 theme-soft-text">{c.value}</div>
                  <span className="text-xs text-500 mt-1 block">{c.sub}</span>
                </div>
                <div className="w-3rem h-3rem border-round-xl flex align-items-center justify-content-center theme-soft-pill flex-shrink-0">
                  <i className={`pi ${c.icon} text-xl font-bold`} />
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* Action Queue: Latest Requests Across All Employees */}
        <div className="grid">
          <div className="col-12 lg:col-6">
            <div className="hrms-card p-4 h-full">
              <div className="flex align-items-center justify-content-between mb-3">
                <h3 className="m-0 text-base font-extrabold text-900">Recent Leave Requests (All Staff)</h3>
                <Button label="Manage All" text size="small" className="theme-accent-text" onClick={() => onNavigateSection('leave')} />
              </div>
              <DataTable value={leaves.slice(0, 5)} responsiveLayout="scroll" emptyMessage="No leave requests yet.">
                <Column header="Employee" body={(r) => <EmployeeCell row={r} />} />
                <Column field="leaveType" header="Type" body={(r) => <Tag value={r.leaveType} severity="info" />} />
                <Column field="days" header="Days" body={(r) => <span className="white-space-nowrap">{r.days}d</span>} />
                <Column field="status" header="Status" body={(r) => <Tag value={r.status} severity={leaveStatusSeverity(r.status)} />} />
              </DataTable>
            </div>
          </div>

          <div className="col-12 lg:col-6">
            <div className="hrms-card p-4 h-full">
              <div className="flex align-items-center justify-content-between mb-3">
                <h3 className="m-0 text-base font-extrabold text-900">Recent Expense Claims (All Staff)</h3>
                <Button label="Review All" text size="small" className="theme-accent-text" onClick={() => onNavigateSection('expenses')} />
              </div>
              <DataTable value={expenses.slice(0, 5)} responsiveLayout="scroll" emptyMessage="No expense claims yet.">
                <Column header="Employee" body={(r) => <EmployeeCell row={r} />} />
                <Column field="title" header="Claim" body={(r) => <span className="font-semibold text-900">{r.title}</span>} />
                <Column field="amount" header="Amount" body={(r) => <strong className="white-space-nowrap">₹{r.amount.toLocaleString()}</strong>} />
                <Column field="status" header="Status" body={(r) => <Tag value={r.status} severity={r.status === 'Reimbursed' || r.status === 'Approved' ? 'success' : r.status === 'Rejected' ? 'danger' : 'warning'} />} />
              </DataTable>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ------------------------------------------------------------------
  // SECTION: LEAVE, COMP-OFF, WFH, LEDGER & POLICY ENGINE (ALL EMPLOYEES)
  // ------------------------------------------------------------------
  if (activeSection === 'leave') {
    const pendingSelectableIds = selectedLeaves.filter((l) => l.status === 'Pending').map((l) => l.id);

    const handleDecisionWithComment = async (e) => {
      e.preventDefault();
      if (!commentDialog || !decisionComment.trim()) return;
      const { row, nextStatus } = commentDialog;
      await runAction(
        row.id,
        () => adminUpdateLeaveStatus(row.id, nextStatus, decisionComment.trim()),
        `${row.employeeName}'s leave marked ${nextStatus}.`
      );
      setCommentDialog(null);
      setDecisionComment('');
    };

    const handleBulkApprove = async () => {
      if (pendingSelectableIds.length === 0) return;
      await runAction(
        'bulk-approve',
        () => adminBulkApproveLeaves(pendingSelectableIds),
        `Bulk approved ${pendingSelectableIds.length} pending request(s).`
      );
      setSelectedLeaves([]);
    };

    const handleSaveDelegation = async (clear = false) => {
      if (!delegationEmpId) return;
      await runAction(
        'delegation',
        () =>
          adminSetLeaveDelegation({
            employeeId: delegationEmpId,
            delegateApproverId: clear ? null : delegateTargetId,
            delegateUntil: clear ? null : delegateUntil?.toISOString()
          }),
        clear ? 'Approval delegation cleared.' : 'Approval delegation updated.'
      );
    };

    return (
      <div className="flex flex-column gap-4 animate-fade-up">
        <div className="hrms-page-banner flex flex-wrap justify-content-between align-items-center gap-3">
          <div className="flex align-items-center gap-3">
            <div className="hrms-banner-icon"><i className="pi pi-calendar-times text-xl" /></div>
            <div>
              <h2 className="m-0 text-2xl font-black text-900">Leave, Comp-Off, WFH &amp; Ledger Control</h2>
              <p className="m-0 text-xs text-600 mt-1">
                Bulk approve, send back with comments, credit Comp-Off (90d expiry), approve WFH attendance &amp; run accruals
              </p>
            </div>
          </div>
          <div className="flex flex-wrap align-items-center gap-2">
            {pendingSelectableIds.length > 0 && (
              <Button
                label={`Bulk Approve (${pendingSelectableIds.length})`}
                icon="pi pi-check-square"
                size="small"
                severity="success"
                loading={busyId === 'bulk-approve'}
                onClick={handleBulkApprove}
              />
            )}
            <Tag
              value={`${leaves.filter((l) => l.status === 'Pending' || l.status === 'CancellationPending').length} Leave • ${compOffRequests.filter((c) => c.status === 'Pending').length} Comp-Off • ${wfhRequests.filter((w) => w.status === 'Pending').length} WFH`}
              severity="warning"
            />
          </div>
        </div>

        <div className="hrms-card p-4">
          <TabView>
            <TabPanel header={`Leave Requests (${leaves.length})`} leftIcon="pi pi-inbox mr-2">
              <DataTable
                value={leaves}
                selection={selectedLeaves}
                onSelectionChange={(e) => setSelectedLeaves(e.value)}
                dataKey="id"
                loading={loading}
                paginator={leaves.length > 8}
                rows={8}
                stripedRows
                responsiveLayout="scroll"
                emptyMessage="No leave requests found."
              >
                <Column selectionMode="multiple" headerStyle={{ width: '3rem' }} />
                <Column header="Employee" body={(r) => <EmployeeCell row={r} />} />
                <Column
                  field="leaveType"
                  header="Type & Sessions"
                  body={(r) => (
                    <div className="flex flex-column align-items-start gap-1">
                      <Tag value={r.leaveType} severity="info" />
                      <span className="text-xs text-500 font-semibold">
                        {r.startSession || r.daySession || 'Full Day'}
                        {r.endSession && r.endSession !== (r.startSession || r.daySession) ? ` → ${r.endSession}` : ''}
                      </span>
                    </div>
                  )}
                />
                <Column header="Period" body={(r) => <span className="white-space-nowrap">{formatJoiningDate(r.startDate)} – {formatJoiningDate(r.endDate)}</span>} />
                <Column
                  field="days"
                  header="Days"
                  body={(r) => (
                    <div className="flex flex-column gap-1">
                      <strong className="white-space-nowrap">{r.days} d</strong>
                      {r.sandwichDays > 0 && <span className="text-xs text-orange-600">+{r.sandwichDays} sandwich</span>}
                    </div>
                  )}
                />
                <Column
                  field="reason"
                  header="Reason & Notes"
                  body={(r) => (
                    <div className="flex flex-column gap-1">
                      <span>{r.reason}</span>
                      {r.approverComment && <span className="text-xs text-blue-700 font-medium">Admin: {r.approverComment}</span>}
                      {r.cancellationReason && <span className="text-xs text-orange-700 font-medium">Cancel: {r.cancellationReason}</span>}
                    </div>
                  )}
                />
                <Column
                  header="Doc"
                  body={(r) =>
                    r.medicalDocumentUrl ? (
                      <a href={r.medicalDocumentUrl} download={r.medicalDocumentName || 'medical-document'} target="_blank" rel="noreferrer" className="text-xs font-bold theme-accent-text white-space-nowrap">
                        <i className="pi pi-file-pdf mr-1" />View Doc
                      </a>
                    ) : (
                      <span className="text-xs text-400">—</span>
                    )
                  }
                />
                <Column
                  field="status"
                  header="Status"
                  body={(r) => <Tag value={r.status} severity={leaveStatusSeverity(r.status)} />}
                />
                <Column
                  header="Admin Decision"
                  body={(r) => {
                    if (r.status === 'Pending') {
                      return (
                        <div className="flex flex-wrap gap-1 white-space-nowrap">
                          <Button
                            label="Approve"
                            icon="pi pi-check"
                            size="small"
                            severity="success"
                            outlined
                            disabled={busyId === r.id}
                            onClick={() => runAction(r.id, () => adminUpdateLeaveStatus(r.id, 'Approved', 'Approved by Admin'), `Approved ${r.employeeName}'s leave.`)}
                          />
                          <Button
                            label="Send Back"
                            icon="pi pi-reply"
                            size="small"
                            severity="warning"
                            outlined
                            disabled={busyId === r.id}
                            onClick={() => {
                              setCommentDialog({ row: r, nextStatus: 'SentBack', label: 'Send Back for Revision' });
                              setDecisionComment('');
                            }}
                          />
                          <Button
                            label="Reject"
                            icon="pi pi-times"
                            size="small"
                            severity="danger"
                            outlined
                            disabled={busyId === r.id}
                            onClick={() => {
                              setCommentDialog({ row: r, nextStatus: 'Rejected', label: 'Reject Leave Request' });
                              setDecisionComment('');
                            }}
                          />
                        </div>
                      );
                    }
                    if (r.status === 'CancellationPending') {
                      return (
                        <div className="flex gap-2 white-space-nowrap">
                          <Button
                            label="Approve Cancel"
                            icon="pi pi-check"
                            size="small"
                            severity="info"
                            outlined
                            disabled={busyId === r.id}
                            onClick={() => runAction(r.id, () => adminUpdateLeaveStatus(r.id, 'Cancelled', 'Cancellation approved'), `Approved cancellation for ${r.employeeName} & restored balance.`)}
                          />
                          <Button
                            label="Reject Cancel"
                            icon="pi pi-times"
                            size="small"
                            severity="warning"
                            outlined
                            disabled={busyId === r.id}
                            onClick={() => runAction(r.id, () => adminUpdateLeaveStatus(r.id, 'Approved', 'Cancellation rejected'), `Rejected cancellation; ${r.employeeName}'s leave remains Approved.`)}
                          />
                        </div>
                      );
                    }
                    const note =
                      r.status === 'Approved'
                        ? 'Balance Deducted'
                        : r.status === 'Rejected' || r.status === 'Withdrawn' || r.status === 'Cancelled' || r.status === 'SentBack'
                        ? 'Balance Restored'
                        : 'Final';
                    return <span className="text-xs text-500 white-space-nowrap">{note}</span>;
                  }}
                />
              </DataTable>
            </TabPanel>

            <TabPanel header={`Comp-Off Earn (${compOffRequests.length})`} leftIcon="pi pi-clock mr-2">
              <DataTable value={compOffRequests} paginator={compOffRequests.length > 8} rows={8} stripedRows responsiveLayout="scroll" emptyMessage="No comp-off requests.">
                <Column header="Employee" body={(r) => <EmployeeCell row={r} />} />
                <Column header="Worked Date" body={(r) => formatJoiningDate(r.workedDate)} />
                <Column field="hours" header="Hours" body={(r) => `${r.hours}h`} />
                <Column field="creditDays" header="Credit" body={(r) => <strong>+{r.creditDays} d</strong>} />
                <Column field="reason" header="Reason" />
                <Column field="status" header="Status" body={(r) => <Tag value={r.status} severity={leaveStatusSeverity(r.status)} />} />
                <Column
                  header="Decision"
                  body={(r) =>
                    r.status === 'Pending' ? (
                      <div className="flex gap-2">
                        <Button
                          label="Credit + Approve"
                          icon="pi pi-check"
                          size="small"
                          severity="success"
                          outlined
                          disabled={busyId === r.id}
                          onClick={() => runAction(r.id, () => adminUpdateCompOffStatus(r.id, 'Approved'), `Credited +${r.creditDays}d Comp-Off to ${r.employeeName}.`)}
                        />
                        <Button
                          label="Reject"
                          icon="pi pi-times"
                          size="small"
                          severity="danger"
                          outlined
                          disabled={busyId === r.id}
                          onClick={() => runAction(r.id, () => adminUpdateCompOffStatus(r.id, 'Rejected'), 'Rejected comp-off request.')}
                        />
                      </div>
                    ) : (
                      <span className="text-xs text-500">{r.expiresOn ? `Expires ${formatJoiningDate(r.expiresOn)}` : r.status}</span>
                    )
                  }
                />
              </DataTable>
            </TabPanel>

            <TabPanel header={`WFH Requests (${wfhRequests.length})`} leftIcon="pi pi-home mr-2">
              <DataTable value={wfhRequests} paginator={wfhRequests.length > 8} rows={8} stripedRows responsiveLayout="scroll" emptyMessage="No WFH requests.">
                <Column header="Employee" body={(r) => <EmployeeCell row={r} />} />
                <Column header="Dates" body={(r) => <span className="white-space-nowrap">{formatJoiningDate(r.startDate)} → {formatJoiningDate(r.endDate)}</span>} />
                <Column field="days" header="Days" body={(r) => <strong>{r.days} d</strong>} />
                <Column field="location" header="Location" />
                <Column field="reason" header="Reason" />
                <Column field="status" header="Status" body={(r) => <Tag value={r.status} severity={leaveStatusSeverity(r.status)} />} />
                <Column
                  header="Decision"
                  body={(r) =>
                    r.status === 'Pending' ? (
                      <div className="flex gap-2">
                        <Button
                          label="Approve WFH"
                          icon="pi pi-check"
                          size="small"
                          severity="success"
                          outlined
                          disabled={busyId === r.id}
                          onClick={() => runAction(r.id, () => adminUpdateWfhStatus(r.id, 'Approved'), 'Approved WFH & logged remote attendance.')}
                        />
                        <Button
                          label="Reject"
                          icon="pi pi-times"
                          size="small"
                          severity="danger"
                          outlined
                          disabled={busyId === r.id}
                          onClick={() => runAction(r.id, () => adminUpdateWfhStatus(r.id, 'Rejected'), 'Rejected WFH request.')}
                        />
                      </div>
                    ) : (
                      <span className="text-xs text-500">{r.status}</span>
                    )
                  }
                />
              </DataTable>
            </TabPanel>

            <TabPanel header={`Balances & Accrual Jobs (${employees.length})`} leftIcon="pi pi-wallet mr-2">
              <div className="flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
                <span className="text-xs text-600">Run monthly accruals (+1.25 Privilege, +1.0 Planned up to cap) or year-end carry-forward/lapse jobs:</span>
                <div className="flex gap-2">
                  <Button
                    label="Run Monthly Accrual"
                    icon="pi pi-plus-circle"
                    size="small"
                    outlined
                    loading={busyId === 'accrual-monthly'}
                    onClick={() => runAction('accrual-monthly', () => adminRunLeaveAccrual('monthly'), 'Monthly accrual ledger job completed.')}
                  />
                  <Button
                    label="Run Year-End CF / Lapse"
                    icon="pi pi-sync"
                    size="small"
                    outlined
                    severity="warning"
                    loading={busyId === 'accrual-yearend'}
                    onClick={() => runAction('accrual-yearend', () => adminRunLeaveAccrual('yearend'), 'Year-end carry-forward & lapse job completed.')}
                  />
                </div>
              </div>

              {/* Admin Manual Balance Credit / Debit Form */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!adjEmpId || !adjDays || !adjNote.trim()) return;
                  runAction(
                    'adjust-balance',
                    async () => {
                      await adminAdjustLeaveBalance({
                        employeeId: adjEmpId,
                        leaveType: adjLeaveType,
                        days: adjDays,
                        note: adjNote.trim()
                      });
                      setAdjNote('');
                    },
                    'Leave balance adjusted & employee notified.'
                  );
                }}
                className="surface-100 p-3 border-round-xl mb-3"
              >
                <div className="text-sm font-bold text-900 mb-2">Manual Leave Credit / Debit Adjustment</div>
                <div className="grid align-items-end">
                  <div className="col-12 md:col-3">
                    <label className="text-xs font-bold block mb-1">Employee *</label>
                    <Dropdown
                      value={adjEmpId}
                      options={employees.map((e) => ({ label: `${e.name} (${e.department})`, value: e.id }))}
                      onChange={(e) => setAdjEmpId(e.value)}
                      placeholder="Select employee..."
                      className="w-full"
                    />
                  </div>
                  <div className="col-12 md:col-3">
                    <label className="text-xs font-bold block mb-1">Leave Type *</label>
                    <Dropdown
                      value={adjLeaveType}
                      options={[
                        { label: 'Privilege / Earned (PL/EL)', value: 'Annual' },
                        { label: 'Planned Leave (PL)', value: 'Planned' },
                        { label: 'Sick Leave (SL)', value: 'Sick' },
                        { label: 'Casual Leave (CL)', value: 'Casual' },
                        { label: 'Comp-Off', value: 'Comp-Off' },
                        { label: 'WFH Quota', value: 'WFH' },
                        { label: 'Bereavement', value: 'Bereavement' }
                      ]}
                      onChange={(e) => setAdjLeaveType(e.value)}
                      className="w-full"
                    />
                  </div>
                  <div className="col-6 md:col-2">
                    <label className="text-xs font-bold block mb-1">Days (+/-) *</label>
                    <InputNumber value={adjDays} onValueChange={(e) => setAdjDays(e.value ?? 0)} step={0.5} min={-30} max={60} className="w-full" />
                  </div>
                  <div className="col-6 md:col-2">
                    <label className="text-xs font-bold block mb-1">Audit Reason *</label>
                    <InputText value={adjNote} onChange={(e) => setAdjNote(e.target.value)} placeholder="Bonus / correction..." className="w-full custom-input" />
                  </div>
                  <div className="col-12 md:col-2">
                    <Button
                      type="submit"
                      label="Apply"
                      icon="pi pi-check"
                      size="small"
                      className="btn-primary-emerald w-full"
                      loading={busyId === 'adjust-balance'}
                      disabled={!adjEmpId || !adjDays || !adjNote.trim()}
                    />
                  </div>
                </div>
              </form>

              <DataTable value={employees} paginator={employees.length > 8} rows={8} stripedRows responsiveLayout="scroll">
                <Column header="Employee" body={(e) => <EmployeeCell row={{ employeeName: e.name, employeeDepartment: e.department, employeeUserId: e.userId, employeePhotoUrl: e.photoUrl }} />} />
                <Column header="Loc / Client" body={(e) => <div className="text-xs"><strong>{e.location || 'Hyderabad HQ'}</strong><div className="text-500">{e.clientName || 'Internal'}</div></div>} />
                <Column
                  header="Totals (Credited / Used / Locked / Avail)"
                  body={(e) => {
                    const m = employeeLeaveMatrix.find((x) => x.employeeId === e.id);
                    if (!m) return <span className="text-xs text-500">—</span>;
                    return (
                      <div className="text-xs white-space-nowrap">
                        <strong>{m.totalCredited}d</strong> total &bull; <span className="text-indigo-600">{m.totalUsed}d used</span> &bull; <span className="text-amber-600">{m.totalLocked}d lock</span> &bull; <strong className="text-emerald-600">{m.totalAvailable}d avail</strong>
                      </div>
                    );
                  }}
                />
                <Column header="Privilege" body={(e) => <span className="white-space-nowrap"><strong>{e.annualLeaveBalance ?? 15}</strong> d</span>} />
                <Column header="Sick" body={(e) => <span className="white-space-nowrap"><strong>{e.sickLeaveBalance ?? 8}</strong> d</span>} />
                <Column header="Casual" body={(e) => <span className="white-space-nowrap"><strong>{e.casualLeaveBalance ?? 6}</strong> d</span>} />
                <Column header="Comp-Off" body={(e) => <span className="white-space-nowrap"><strong>{e.compOffBalance ?? 0}</strong> d</span>} />
                <Column header="WFH" body={(e) => <Tag value={`${e.wfhBalance ?? 4} d`} severity="info" />} />
                <Column header="LOP Used" body={(e) => <span>{e.lopDaysUsed ?? 0} d</span>} />
              </DataTable>
            </TabPanel>

            <TabPanel header={`Location & Client Holidays (${holidays.length})`} leftIcon="pi pi-globe mr-2">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!newHolName.trim() || !newHolDate) return;
                  const yyyy = newHolDate.getFullYear();
                  const mm = String(newHolDate.getMonth() + 1).padStart(2, '0');
                  const dd = String(newHolDate.getDate()).padStart(2, '0');
                  runAction(
                    'add-holiday',
                    async () => {
                      await adminCreateHoliday({
                        name: newHolName.trim(),
                        date: `${yyyy}-${mm}-${dd}`,
                        scope: newHolScope,
                        target: newHolScope === 'GLOBAL' ? 'All Offices' : newHolTarget,
                        kind: newHolKind,
                        adopted: true
                      });
                      setNewHolName('');
                    },
                    'Holiday added & adopted!'
                  );
                }}
                className="surface-100 p-3 border-round-xl mb-3"
              >
                <div className="text-sm font-bold text-900 mb-2">Add Location-Based or Client-Based Holiday</div>
                <div className="grid align-items-end">
                  <div className="col-12 md:col-3">
                    <label className="text-xs font-bold block mb-1">Holiday Name *</label>
                    <InputText value={newHolName} onChange={(e) => setNewHolName(e.target.value)} placeholder="e.g., US Thanksgiving" className="w-full custom-input" />
                  </div>
                  <div className="col-6 md:col-2">
                    <label className="text-xs font-bold block mb-1">Date *</label>
                    <Calendar value={newHolDate} onChange={(e) => setNewHolDate(e.value)} dateFormat="M dd, yy" className="w-full" />
                  </div>
                  <div className="col-6 md:col-2">
                    <label className="text-xs font-bold block mb-1">Scope</label>
                    <Dropdown
                      value={newHolScope}
                      options={[
                        { label: 'Location-Based', value: 'LOCATION' },
                        { label: 'Client-Based', value: 'CLIENT' },
                        { label: 'Company-Wide', value: 'GLOBAL' }
                      ]}
                      onChange={(e) => {
                        setNewHolScope(e.value);
                        if (e.value === 'CLIENT') setNewHolTarget(CLIENT_OPTIONS[1]);
                        else if (e.value === 'LOCATION') setNewHolTarget(LOCATION_OPTIONS[1]);
                        else setNewHolTarget('All Offices');
                      }}
                      className="w-full"
                    />
                  </div>
                  <div className="col-6 md:col-2">
                    <label className="text-xs font-bold block mb-1">Target Location / Client</label>
                    <Dropdown
                      value={newHolTarget}
                      disabled={newHolScope === 'GLOBAL'}
                      editable
                      options={
                        newHolScope === 'CLIENT'
                          ? CLIENT_OPTIONS.filter((c) => c !== 'Internal').map((c) => ({ label: c, value: c }))
                          : LOCATION_OPTIONS.map((l) => ({ label: l, value: l }))
                      }
                      onChange={(e) => setNewHolTarget(e.value || '')}
                      className="w-full"
                    />
                  </div>
                  <div className="col-6 md:col-2">
                    <label className="text-xs font-bold block mb-1">Classification</label>
                    <Dropdown
                      value={newHolKind}
                      options={[
                        { label: 'Mandatory', value: 'MANDATORY' },
                        { label: 'Optional', value: 'OPTIONAL' }
                      ]}
                      onChange={(e) => setNewHolKind(e.value)}
                      className="w-full"
                    />
                  </div>
                  <div className="col-12 md:col-1">
                    <Button type="submit" icon="pi pi-plus" label="Add" size="small" className="btn-primary-emerald w-full" loading={busyId === 'add-holiday'} disabled={!newHolName.trim()} />
                  </div>
                </div>
              </form>

              <div className="flex justify-content-between align-items-center mb-3 flex-wrap gap-2">
                <span className="text-xs text-600">Adopt or disable Location &amp; Client holidays per organizational requirement.</span>
                <Dropdown
                  value={holScopeFilter}
                  options={[
                    { label: 'All Scopes', value: 'ALL' },
                    { label: 'Location-Based', value: 'LOCATION' },
                    { label: 'Client-Based', value: 'CLIENT' },
                    { label: 'Company-Wide', value: 'GLOBAL' }
                  ]}
                  onChange={(e) => setHolScopeFilter(e.value)}
                  className="w-13rem"
                />
              </div>

              <DataTable
                value={holidays.filter((h) => holScopeFilter === 'ALL' || (h.scope || 'GLOBAL') === holScopeFilter)}
                paginator={holidays.length > 8}
                rows={8}
                stripedRows
                responsiveLayout="scroll"
              >
                <Column field="date" header="Date" body={(r) => <strong className="white-space-nowrap">{formatJoiningDate(r.date)}</strong>} sortable />
                <Column field="name" header="Holiday Name" body={(r) => <span className="font-bold text-900">{r.name}</span>} />
                <Column field="scope" header="Scope" body={(r) => <Tag value={r.scope || 'GLOBAL'} severity={r.scope === 'CLIENT' ? 'info' : r.scope === 'LOCATION' ? 'warning' : 'secondary'} />} />
                <Column field="target" header="Location / Client" />
                <Column field="kind" header="Kind" body={(r) => <Tag value={r.kind || 'MANDATORY'} severity={r.kind === 'OPTIONAL' ? 'warning' : 'success'} />} />
                <Column
                  header="Adopt Status"
                  body={(r) => (
                    <div className="flex gap-2">
                      <Button
                        size="small"
                        outlined={!r.adopted}
                        severity={r.adopted ? 'success' : 'secondary'}
                        icon={r.adopted ? 'pi pi-check-circle' : 'pi pi-circle'}
                        label={r.adopted ? 'Adopted' : 'Not Adopted'}
                        disabled={busyId === r.id}
                        onClick={() => runAction(r.id, () => adminUpdateHoliday(r.id, { adopted: !r.adopted }), `${r.name} ${!r.adopted ? 'adopted' : 'unadopted'}.`)}
                      />
                      <Button
                        size="small"
                        text
                        severity="danger"
                        icon="pi pi-trash"
                        disabled={busyId === r.id}
                        onClick={() => runAction(r.id, () => adminDeleteHoliday(r.id), `Deleted ${r.name}.`)}
                      />
                    </div>
                  )}
                />
              </DataTable>
            </TabPanel>

            <TabPanel header="Ledger & Delegation" leftIcon="pi pi-sitemap mr-2">
              <div className="surface-100 p-3 border-round-xl mb-3">
                <div className="text-sm font-bold text-900 mb-2">Out-of-Office Approval Delegation</div>
                <div className="grid align-items-end">
                  <div className="col-12 md:col-4">
                    <label className="text-xs font-bold block mb-1">Approver / Employee</label>
                    <Dropdown
                      value={delegationEmpId}
                      options={employees.map((e) => ({ label: `${e.name} (${e.department})`, value: e.id }))}
                      onChange={(e) => setDelegationEmpId(e.value)}
                      placeholder="Select manager..."
                      className="w-full"
                    />
                  </div>
                  <div className="col-12 md:col-3">
                    <label className="text-xs font-bold block mb-1">Delegate To</label>
                    <Dropdown
                      value={delegateTargetId}
                      options={employees.filter((e) => e.id !== delegationEmpId).map((e) => ({ label: e.name, value: e.id }))}
                      onChange={(e) => setDelegateTargetId(e.value)}
                      placeholder="Select delegate..."
                      className="w-full"
                    />
                  </div>
                  <div className="col-12 md:col-2">
                    <label className="text-xs font-bold block mb-1">Until Date</label>
                    <Calendar value={delegateUntil} onChange={(e) => setDelegateUntil(e.value)} dateFormat="M dd, yy" className="w-full" />
                  </div>
                  <div className="col-12 md:col-3 flex gap-2">
                    <Button label="Set Delegate" size="small" className="btn-primary-emerald" disabled={!delegationEmpId || !delegateTargetId || busyId === 'delegation'} onClick={() => handleSaveDelegation(false)} />
                    <Button label="Clear" size="small" outlined severity="secondary" disabled={!delegationEmpId || busyId === 'delegation'} onClick={() => handleSaveDelegation(true)} />
                  </div>
                </div>
              </div>
              <DataTable value={leaveLedger} paginator={leaveLedger.length > 8} rows={8} stripedRows responsiveLayout="scroll" emptyMessage="No ledger events yet.">
                <Column header="Employee" body={(r) => <EmployeeCell row={r} />} />
                <Column field="leaveType" header="Type" body={(r) => <Tag value={r.leaveType} severity="info" />} />
                <Column field="txnType" header="Txn" body={(r) => <Tag value={r.txnType} />} />
                <Column field="days" header="Days" body={(r) => <strong className={r.days >= 0 ? 'text-green-700' : 'text-red-600'}>{r.days >= 0 ? `+${r.days}` : r.days} d</strong>} />
                <Column field="note" header="Audit Note" />
              </DataTable>
            </TabPanel>
          </TabView>
        </div>

        {/* MANDATORY COMMENT DIALOG FOR REJECT / SEND BACK */}
        <Dialog
          visible={Boolean(commentDialog)}
          onHide={() => setCommentDialog(null)}
          header={commentDialog?.label || 'Decision Comment Required'}
          style={{ width: '440px', maxWidth: '94vw' }}
          modal
        >
          <form onSubmit={handleDecisionWithComment} className="flex flex-column gap-3 pt-2">
            <Message severity="warn" className="w-full text-xs" text="A clear comment is required so the employee knows why their leave was rejected or sent back." />
            <div className="flex flex-column gap-2">
              <label className="text-xs font-bold text-800">Approver Comment *</label>
              <InputTextarea value={decisionComment} onChange={(e) => setDecisionComment(e.target.value)} rows={3} required placeholder="Enter reason or requested changes..." className="w-full custom-input" />
            </div>
            <div className="flex justify-content-end gap-2">
              <Button type="button" label="Cancel" text severity="secondary" onClick={() => setCommentDialog(null)} />
              <Button
                type="submit"
                label="Confirm Decision"
                icon="pi pi-check"
                severity={commentDialog?.nextStatus === 'Rejected' ? 'danger' : 'warning'}
                disabled={!decisionComment.trim() || Boolean(busyId)}
                className="p-button-sm"
              />
            </div>
          </form>
        </Dialog>
      </div>
    );
  }

  // ------------------------------------------------------------------
  // SECTION: ATTENDANCE & GEO-FENCE (ALL EMPLOYEES)
  // ------------------------------------------------------------------
  if (activeSection === 'attendance') {
    return (
      <div className="flex flex-column gap-4 animate-fade-up">
        <div className="hrms-page-banner">
          <div className="flex align-items-center gap-3">
            <div className="hrms-banner-icon"><i className="pi pi-map-marker text-xl" /></div>
            <div>
              <h2 className="m-0 text-2xl font-black text-900">All Employee Attendance, Geo-Tags &amp; Shifts</h2>
              <p className="m-0 text-xs text-600 mt-1">Monitor check-ins, selfie verification, geo-fence compliance &amp; approve regularizations</p>
            </div>
          </div>
          <Tag value={`${attendance.length} Total Logs`} severity="info" />
        </div>

        <div className="hrms-card p-4">
          <DataTable value={attendance} loading={loading} paginator={attendance.length > 8} rows={8} stripedRows responsiveLayout="scroll" emptyMessage="No attendance records found.">
            <Column header="Employee" body={(r) => <EmployeeCell row={r} />} />
            <Column field="dateLabel" header="Date" body={(r) => <span className="white-space-nowrap font-semibold">{r.dateLabel}</span>} />
            <Column header="In / Out" body={(r) => <span className="white-space-nowrap">{r.checkInTime} – {r.checkOutTime || 'Active'}</span>} />
            <Column field="status" header="Mode" body={(r) => <Tag value={r.status} severity={r.status === 'WFH' ? 'info' : r.status === 'Regularized' ? 'warning' : 'success'} />} />
            <Column
              header="Geo-Fence"
              body={(r) => (
                <div className="flex flex-column align-items-start gap-1">
                  <Tag value={r.withinGeoFence ? 'Inside HQ Fence' : 'Remote Tag'} severity={r.withinGeoFence ? 'success' : 'warning'} />
                  <span className="text-xs text-500">{r.locationLabel}</span>
                </div>
              )}
            />
            <Column header="Selfie" body={(r) => (r.selfieUrl ? <Image src={r.selfieUrl} alt="Selfie" width="38" preview /> : <span className="text-xs text-400">—</span>)} />
            <Column
              header="Regularization"
              body={(r) =>
                r.regularizationStatus && r.regularizationStatus !== 'None' ? (
                  <div className="flex align-items-center gap-2 white-space-nowrap">
                    <Tag value={r.regularizationStatus} severity={r.regularizationStatus === 'Approved' ? 'success' : r.regularizationStatus === 'Rejected' ? 'danger' : 'warning'} />
                    {r.regularizationStatus === 'Pending' && (
                      <>
                        <Button icon="pi pi-check" rounded outlined severity="success" size="small" disabled={busyId === r.id} onClick={() => runAction(r.id, () => adminUpdateAttendanceStatus(r.id, 'Approved'), 'Regularization approved.')} tooltip="Approve" />
                        <Button icon="pi pi-times" rounded outlined severity="danger" size="small" disabled={busyId === r.id} onClick={() => runAction(r.id, () => adminUpdateAttendanceStatus(r.id, 'Rejected'), 'Regularization rejected.')} tooltip="Reject" />
                      </>
                    )}
                  </div>
                ) : (
                  <span className="text-xs text-400">Regular</span>
                )
              }
            />
          </DataTable>
        </div>
      </div>
    );
  }

  // ------------------------------------------------------------------
  // SECTION: PAYROLL & TAX (ALL EMPLOYEES)
  // ------------------------------------------------------------------
  if (activeSection === 'payroll') {
    const totalGross = payslips.reduce((s, p) => s + p.basicSalary + p.hra + p.specialAllowance + p.bonus, 0);
    const totalTds = payslips.reduce((s, p) => s + p.tds + p.pfDeduction + p.professionalTax, 0);

    return (
      <div className="flex flex-column gap-4 animate-fade-up">
        <div className="hrms-page-banner">
          <div className="flex align-items-center gap-3">
            <div className="hrms-banner-icon"><i className="pi pi-wallet text-xl" /></div>
            <div>
              <h2 className="m-0 text-2xl font-black text-900">Organization Payroll, Payslips &amp; Tax Statements</h2>
              <p className="m-0 text-xs text-600 mt-1">Inspect monthly earnings, TDS deductions, tax regime elections &amp; net disbursements across all staff</p>
            </div>
          </div>
          <Tag value={`${payslips.length} Payslips`} severity="success" />
        </div>

        <div className="grid">
          <div className="col-12 md:col-4">
            <div className="hrms-kpi-card flex align-items-center justify-content-between">
              <div>
                <span className="text-xs font-bold uppercase text-600">Total Gross Billed</span>
                <div className="text-3xl font-black text-900 mt-2">₹{totalGross.toLocaleString()}</div>
              </div>
              <div className="w-3rem h-3rem border-round-xl flex align-items-center justify-content-center theme-soft-pill"><i className="pi pi-chart-pie text-xl font-bold" /></div>
            </div>
          </div>
          <div className="col-12 md:col-4">
            <div className="hrms-kpi-card flex align-items-center justify-content-between">
              <div>
                <span className="text-xs font-bold uppercase text-600">Total Statutory &amp; TDS</span>
                <div className="text-3xl font-black text-amber-700 mt-2">₹{totalTds.toLocaleString()}</div>
              </div>
              <div className="w-3rem h-3rem border-round-xl flex align-items-center justify-content-center theme-soft-pill"><i className="pi pi-percentage text-xl font-bold" /></div>
            </div>
          </div>
          <div className="col-12 md:col-4">
            <div className="hrms-kpi-card flex align-items-center justify-content-between">
              <div>
                <span className="text-xs font-bold uppercase text-600">Total Net Paid</span>
                <div className="text-3xl font-black theme-soft-text mt-2">₹{(summary.totalNetPayroll || 0).toLocaleString()}</div>
              </div>
              <div className="w-3rem h-3rem border-round-xl flex align-items-center justify-content-center theme-soft-pill"><i className="pi pi-check-circle text-xl font-bold" /></div>
            </div>
          </div>
        </div>

        <div className="hrms-card p-4">
          <DataTable value={payslips} loading={loading} paginator={payslips.length > 8} rows={8} stripedRows responsiveLayout="scroll" emptyMessage="No payroll cycles found.">
            <Column header="Employee" body={(r) => <EmployeeCell row={r} />} />
            <Column field="monthLabel" header="Pay Period" body={(r) => <span className="white-space-nowrap font-semibold">{r.monthLabel}</span>} sortable />
            <Column field="taxRegime" header="Tax Regime" body={(r) => <Tag value={r.taxRegime} severity="info" />} />
            <Column header="Basic + HRA" body={(r) => <span className="white-space-nowrap">₹{(r.basicSalary + r.hra).toLocaleString()}</span>} />
            <Column field="tds" header="TDS" body={(r) => <span className="white-space-nowrap text-600">₹{r.tds.toLocaleString()}</span>} />
            <Column field="netPay" header="Net Payout" body={(r) => <strong className="theme-soft-text white-space-nowrap">₹{r.netPay.toLocaleString()}</strong>} sortable />
          </DataTable>
        </div>
      </div>
    );
  }

  // ------------------------------------------------------------------
  // SECTION: TRAVEL & EXPENSES (ALL EMPLOYEES)
  // ------------------------------------------------------------------
  if (activeSection === 'expenses') {
    return (
      <div className="flex flex-column gap-4 animate-fade-up">
        <div className="hrms-page-banner">
          <div className="flex align-items-center gap-3">
            <div className="hrms-banner-icon"><i className="pi pi-receipt text-xl" /></div>
            <div>
              <h2 className="m-0 text-2xl font-black text-900">All Employee Travel &amp; Expense Claims</h2>
              <p className="m-0 text-xs text-600 mt-1">Audit receipts, inspect automated policy checks &amp; approve or reimburse claims across all staff</p>
            </div>
          </div>
          <Tag value={`${expenses.length} Total Claims`} severity="info" />
        </div>

        <div className="hrms-card p-4">
          <DataTable value={expenses} loading={loading} paginator={expenses.length > 8} rows={8} stripedRows responsiveLayout="scroll" emptyMessage="No expense claims submitted.">
            <Column header="Employee" body={(r) => <EmployeeCell row={r} />} />
            <Column field="claimType" header="Type" body={(r) => <Tag value={r.claimType} className="theme-soft-pill font-bold" />} />
            <Column
              field="title"
              header="Title / Purpose"
              body={(r) => (
                <div>
                  <div className="font-bold text-900">{r.title}</div>
                  {r.destination && <div className="text-xs text-500">Destination: {r.destination}</div>}
                </div>
              )}
            />
            <Column field="category" header="Category" />
            <Column field="amount" header="Amount" body={(r) => <strong className="white-space-nowrap">₹{r.amount.toLocaleString()}</strong>} sortable />
            <Column field="expenseDate" header="Date" body={(r) => <span className="white-space-nowrap">{formatJoiningDate(r.expenseDate)}</span>} />
            <Column
              field="policyCheckStatus"
              header="Policy Check"
              body={(r) => (
                <div className="flex flex-column align-items-start gap-1">
                  <Tag value={r.policyCheckStatus} severity={r.policyCheckStatus === 'Passed' ? 'success' : 'warning'} />
                  <span className="text-xs text-500" style={{ maxWidth: '210px' }}>{r.policyNote}</span>
                </div>
              )}
            />
            <Column
              header="Receipt"
              body={(r) =>
                r.receiptUrl ? (
                  <a href={r.receiptUrl} target="_blank" rel="noreferrer" className="text-xs font-bold theme-accent-text white-space-nowrap">View Receipt</a>
                ) : (
                  <span className="text-xs text-400">None</span>
                )
              }
            />
            <Column field="status" header="Status" body={(r) => <Tag value={r.status} severity={r.status === 'Reimbursed' || r.status === 'Approved' ? 'success' : r.status === 'Rejected' ? 'danger' : 'warning'} />} />
            <Column
              header="Admin Action"
              body={(r) => (
                <div className="flex gap-1 white-space-nowrap">
                  <Button
                    label="Approve"
                    size="small"
                    outlined
                    severity="info"
                    disabled={r.status === 'Approved' || r.status === 'Reimbursed' || busyId === r.id}
                    onClick={() => runAction(r.id, () => adminUpdateExpenseStatus(r.id, 'Approved'), `Approved ${r.employeeName}'s claim.`)}
                  />
                  <Button
                    label="Reimburse"
                    size="small"
                    outlined
                    severity="success"
                    disabled={r.status === 'Reimbursed' || busyId === r.id}
                    onClick={() => runAction(r.id, () => adminUpdateExpenseStatus(r.id, 'Reimbursed'), `Marked ${r.employeeName}'s claim reimbursed.`)}
                  />
                  <Button
                    icon="pi pi-times"
                    size="small"
                    outlined
                    severity="danger"
                    disabled={r.status === 'Rejected' || busyId === r.id}
                    onClick={() => runAction(r.id, () => adminUpdateExpenseStatus(r.id, 'Rejected'), `Rejected ${r.employeeName}'s claim.`)}
                    tooltip="Reject Claim"
                  />
                </div>
              )}
            />
          </DataTable>
        </div>
      </div>
    );
  }

  // ------------------------------------------------------------------
  // SECTION: PERFORMANCE, OKRs & APPRAISALS (ALL EMPLOYEES)
  // ------------------------------------------------------------------
  if (activeSection === 'performance') {
    return (
      <div className="flex flex-column gap-4 animate-fade-up">
        <div className="hrms-page-banner">
          <div className="flex align-items-center gap-3">
            <div className="hrms-banner-icon"><i className="pi pi-chart-line text-xl" /></div>
            <div>
              <h2 className="m-0 text-2xl font-black text-900">All Employee OKRs, KPIs &amp; Appraisals</h2>
              <p className="m-0 text-xs text-600 mt-1">Track org-wide goal progress, self-ratings &amp; submit manager/admin appraisal feedback</p>
            </div>
          </div>
          <Tag value={`${okrs.length} Goals Tracked`} severity="info" />
        </div>

        <div className="hrms-card p-4">
          <DataTable value={okrs} loading={loading} paginator={okrs.length > 8} rows={8} stripedRows responsiveLayout="scroll" emptyMessage="No OKRs tracked.">
            <Column header="Employee" body={(r) => <EmployeeCell row={r} />} />
            <Column
              field="title"
              header="Objective &amp; Key Result"
              body={(r) => (
                <div>
                  <div className="font-bold text-900">{r.title}</div>
                  <div className="text-xs text-600 mt-1">{r.keyResult}</div>
                  {r.peerFeedback && <div className="text-xs theme-soft-text mt-1">Feedback: {r.peerFeedback}</div>}
                </div>
              )}
            />
            <Column field="appraisalCycle" header="Cycle" body={(r) => <Tag value={r.appraisalCycle} severity="info" />} />
            <Column
              field="progress"
              header="Progress"
              body={(r) => (
                <div style={{ minWidth: '120px' }}>
                  <div className="text-xs font-bold mb-1">{r.progress}%</div>
                  <ProgressBar value={r.progress} showValue={false} style={{ height: '7px' }} />
                </div>
              )}
            />
            <Column header="Ratings (Self / Mgr)" body={(r) => <span className="white-space-nowrap font-bold">{r.selfRating}/5 &bull; <span className="theme-soft-text">{r.managerRating}/5</span></span>} />
            <Column field="status" header="Status" body={(r) => <Tag value={r.status} severity={r.status === 'Completed' ? 'success' : r.status === 'At Risk' ? 'danger' : 'warning'} />} />
            <Column
              header="Review"
              body={(r) => <Button label="Rate / Review" icon="pi pi-star" size="small" outlined className="theme-btn-outlined white-space-nowrap" onClick={() => openOkrReview(r)} />}
            />
          </DataTable>
        </div>

        <Dialog header={`Appraisal Review — ${reviewOkr?.employeeName || ''}`} visible={Boolean(reviewOkr)} onHide={() => setReviewOkr(null)} style={{ width: '480px', maxWidth: '94vw' }}>
          <form onSubmit={handleSaveOkrReview} className="flex flex-column gap-3 pt-2">
            <div className="p-3 border-round-xl surface-50 border-1 surface-border">
              <div className="font-bold text-900 text-sm">{reviewOkr?.title}</div>
              <div className="text-xs text-600 mt-1">{reviewOkr?.keyResult}</div>
            </div>
            <div>
              <label className="text-xs font-bold block mb-1">Manager / Admin Rating</label>
              <Rating value={reviewRating} onChange={(e) => setReviewRating(e.value || 4)} cancel={false} />
            </div>
            <div>
              <label className="text-xs font-bold block mb-1">Appraisal Status</label>
              <Dropdown value={reviewStatus} options={['On Track', 'At Risk', 'Completed']} onChange={(e) => setReviewStatus(e.value)} className="w-full" />
            </div>
            <div>
              <label className="text-xs font-bold block mb-1">Manager / Peer Review Feedback</label>
              <InputTextarea rows={3} value={reviewFeedback} onChange={(e) => setReviewFeedback(e.target.value)} className="w-full" placeholder="Share constructive feedback..." />
            </div>
            <div className="flex justify-content-end gap-2 pt-2">
              <Button type="button" label="Cancel" text severity="secondary" onClick={() => setReviewOkr(null)} />
              <Button type="submit" label="Save Appraisal" loading={savingReview} className="btn-primary-emerald" />
            </div>
          </form>
        </Dialog>
      </div>
    );
  }

  // ------------------------------------------------------------------
  // SECTION: LMS & COMPLIANCE (ALL EMPLOYEES)
  // ------------------------------------------------------------------
  if (activeSection === 'lms') {
    return (
      <div className="flex flex-column gap-4 animate-fade-up">
        <div className="hrms-page-banner">
          <div className="flex align-items-center gap-3">
            <div className="hrms-banner-icon"><i className="pi pi-graduation-cap text-xl" /></div>
            <div>
              <h2 className="m-0 text-2xl font-black text-900">All Employee Learning &amp; Compliance (LMS)</h2>
              <p className="m-0 text-xs text-600 mt-1">Track mandatory compliance training completion and earned certifications across the workforce</p>
            </div>
          </div>
          <Tag value={`${summary.complianceCompletionPct ?? 0}% Mandatory Compliance`} severity="success" />
        </div>

        <div className="hrms-card p-4">
          <DataTable value={courses} loading={loading} paginator={courses.length > 8} rows={8} stripedRows responsiveLayout="scroll" emptyMessage="No courses assigned.">
            <Column header="Employee" body={(r) => <EmployeeCell row={r} />} />
            <Column field="title" header="Course" body={(r) => <span className="font-bold text-900">{r.title}</span>} />
            <Column field="category" header="Category" body={(r) => <Tag value={r.category} severity={r.mandatory ? 'danger' : 'info'} />} />
            <Column field="duration" header="Duration" body={(r) => <span className="white-space-nowrap">{r.duration}</span>} />
            <Column
              field="progress"
              header="Progress"
              body={(r) => (
                <div style={{ minWidth: '120px' }}>
                  <div className="text-xs font-bold mb-1">{r.progress}%</div>
                  <ProgressBar value={r.progress} showValue={false} style={{ height: '7px' }} />
                </div>
              )}
            />
            <Column field="status" header="Status" body={(r) => <Tag value={r.status} severity={r.status === 'Completed' ? 'success' : r.status === 'In Progress' ? 'warning' : 'info'} />} />
            <Column field="certificateId" header="Certificate" body={(r) => (r.certificateId ? <Tag value={r.certificateId} severity="success" /> : <span className="text-xs text-400">Pending</span>)} />
          </DataTable>
        </div>
      </div>
    );
  }

  // ------------------------------------------------------------------
  // SECTION: RECOGNITION & SURVEYS (ALL EMPLOYEES)
  // ------------------------------------------------------------------
  if (activeSection === 'engagement') {
    return (
      <div className="flex flex-column gap-4 animate-fade-up">
        <div className="hrms-page-banner">
          <div className="flex align-items-center gap-3">
            <div className="hrms-banner-icon"><i className="pi pi-trophy text-xl" /></div>
            <div>
              <h2 className="m-0 text-2xl font-black text-900">Rewards, Badges &amp; Employee Pulse (All Staff)</h2>
              <p className="m-0 text-xs text-600 mt-1">Company-wide peer recognitions, reward points &amp; e-NPS survey responses</p>
            </div>
          </div>
        </div>

        <div className="grid">
          <div className="col-12 lg:col-6">
            <div className="hrms-card p-4 h-full">
              <h3 className="m-0 mb-3 text-base font-extrabold text-900">Recognition &amp; Badges Wall ({recognitions.length})</h3>
              <DataTable value={recognitions} paginator={recognitions.length > 6} rows={6} responsiveLayout="scroll">
                <Column header="Awarded To" body={(r) => <strong className="text-900">{r.toName}</strong>} />
                <Column header="From" body={(r) => <span>{r.fromName}</span>} />
                <Column field="badgeName" header="Badge" body={(r) => <Tag value={r.badgeName} severity="info" />} />
                <Column field="points" header="Points" body={(r) => <strong className="theme-soft-text">+{r.points}</strong>} />
                <Column field="message" header="Message" />
              </DataTable>
            </div>
          </div>

          <div className="col-12 lg:col-6">
            <div className="hrms-card p-4 h-full">
              <h3 className="m-0 mb-3 text-base font-extrabold text-900">Employee Pulse &amp; e-NPS Responses ({surveys.length})</h3>
              <DataTable value={surveys} paginator={surveys.length > 6} rows={6} responsiveLayout="scroll">
                <Column header="Employee" body={(r) => <EmployeeCell row={r} />} />
                <Column field="selectedOption" header="Poll Selection" body={(r) => (r.selectedOption ? <Tag value={r.selectedOption} severity="success" /> : <Tag value="Pending" severity="warning" />)} />
                <Column field="npsScore" header="e-NPS" body={(r) => <strong>{r.npsScore !== null && r.npsScore !== undefined ? `${r.npsScore}/10` : '—'}</strong>} />
              </DataTable>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ------------------------------------------------------------------
  // SECTION: BANK DETAILS & DEPENDENTS (ALL EMPLOYEES)
  // ------------------------------------------------------------------
  if (activeSection === 'bank') {
    const bankEmployees =
      selectedEmployeeFilter && selectedEmployeeFilter !== 'ALL'
        ? employees.filter((e) => e.id === selectedEmployeeFilter)
        : employees;
    const configuredCount = bankEmployees.filter((e) => Boolean(e.bankAccountNumber)).length;

    return (
      <div className="flex flex-column gap-4 animate-fade-up">
        <div className="hrms-page-banner">
          <div className="flex align-items-center gap-3">
            <div className="hrms-banner-icon"><i className="pi pi-id-card text-xl" /></div>
            <div>
              <h2 className="m-0 text-2xl font-black text-900">All Employee Bank Details &amp; Dependents</h2>
              <p className="m-0 text-xs text-600 mt-1">Verify salary direct-deposit accounts (Account No, Bank Name, IFSC) &amp; registered family dependents</p>
            </div>
          </div>
          <Tag value={`${configuredCount}/${bankEmployees.length} Bank Configured`} severity="success" />
        </div>

        <div className="grid">
          <div className="col-12 md:col-6">
            <div className="hrms-kpi-card flex align-items-center justify-content-between">
              <div>
                <span className="text-xs font-bold uppercase text-600">Bank Accounts Configured</span>
                <div className="text-3xl font-black theme-soft-text mt-2">{configuredCount} / {bankEmployees.length}</div>
                <span className="text-xs text-500 mt-1 block">Ready for payroll NEFT / IMPS payout</span>
              </div>
              <div className="w-3rem h-3rem border-round-xl flex align-items-center justify-content-center theme-soft-pill"><i className="pi pi-building text-xl font-bold" /></div>
            </div>
          </div>
          <div className="col-12 md:col-6">
            <div className="hrms-kpi-card flex align-items-center justify-content-between">
              <div>
                <span className="text-xs font-bold uppercase text-600">Registered Family Dependents</span>
                <div className="text-3xl font-black text-900 mt-2">{dependents.length}</div>
                <span className="text-xs text-500 mt-1 block">{dependents.filter((d) => d.coveredInInsurance).length} covered in group insurance</span>
              </div>
              <div className="w-3rem h-3rem border-round-xl flex align-items-center justify-content-center theme-soft-pill"><i className="pi pi-users text-xl font-bold" /></div>
            </div>
          </div>
        </div>

        <div className="hrms-card p-4">
          <TabView>
            <TabPanel header={`Bank Accounts (${bankEmployees.length})`} leftIcon="pi pi-credit-card mr-2">
              <DataTable value={bankEmployees} loading={loading} paginator={bankEmployees.length > 8} rows={8} stripedRows responsiveLayout="scroll">
                <Column
                  header="Employee"
                  body={(e) => (
                    <EmployeeCell
                      row={{
                        employeeName: e.name,
                        employeeDepartment: e.department,
                        employeeUserId: e.userId,
                        employeePhotoUrl: e.photoUrl
                      }}
                    />
                  )}
                />
                <Column field="bankAccountHolder" header="Account Holder" body={(e) => <span>{e.bankAccountHolder || e.name}</span>} />
                <Column field="bankName" header="Bank Name" body={(e) => <strong>{e.bankName || '—'}</strong>} />
                <Column field="bankAccountNumber" header="Account Number" body={(e) => <span className="font-mono white-space-nowrap">{e.bankAccountNumber || '—'}</span>} />
                <Column field="bankIfsc" header="IFSC Code" body={(e) => <Tag value={e.bankIfsc || 'Not Set'} severity={e.bankIfsc ? 'info' : 'warning'} />} />
                <Column
                  header="Status"
                  body={(e) => (
                    <Tag
                      value={e.bankAccountNumber && e.bankIfsc ? 'Verified' : 'Pending'}
                      severity={e.bankAccountNumber && e.bankIfsc ? 'success' : 'warning'}
                    />
                  )}
                />
              </DataTable>
            </TabPanel>

            <TabPanel header={`Family Dependents (${dependents.length})`} leftIcon="pi pi-heart mr-2">
              <DataTable value={dependents} loading={loading} paginator={dependents.length > 8} rows={8} stripedRows responsiveLayout="scroll" emptyMessage="No dependents registered yet.">
                <Column header="Employee" body={(r) => <EmployeeCell row={r} />} />
                <Column field="name" header="Dependent Name" body={(r) => <strong className="text-900">{r.name}</strong>} />
                <Column field="relationship" header="Relationship" body={(r) => <Tag value={r.relationship} severity="info" />} />
                <Column field="dateOfBirth" header="Date of Birth" body={(r) => <span className="white-space-nowrap">{r.dateOfBirth ? formatJoiningDate(r.dateOfBirth) : '—'}</span>} />
                <Column field="phone" header="Contact" body={(r) => <span className="white-space-nowrap">{r.phone || '—'}</span>} />
                <Column
                  field="coveredInInsurance"
                  header="Insurance"
                  body={(r) => <Tag value={r.coveredInInsurance ? 'Covered' : 'Not Covered'} severity={r.coveredInInsurance ? 'success' : 'warning'} />}
                />
              </DataTable>
            </TabPanel>
          </TabView>
        </div>
      </div>
    );
  }

  // ------------------------------------------------------------------
  // SECTION: ORG CHART
  // ------------------------------------------------------------------
  if (activeSection === 'orgchart') {
    return <DirectoryOrgModule directory={employees} currentEmployee={employees[0]} />;
  }

  // ------------------------------------------------------------------
  // SECTION: HR / IT / FINANCE TICKETS (ALL EMPLOYEES)
  // ------------------------------------------------------------------
  return (
    <div className="flex flex-column gap-4 animate-fade-up">
      <div className="hrms-page-banner">
        <div className="flex align-items-center gap-3">
          <div className="hrms-banner-icon"><i className="pi pi-ticket text-xl" /></div>
          <div>
            <h2 className="m-0 text-2xl font-black text-900">All HR, IT &amp; Finance Helpdesk Tickets</h2>
            <p className="m-0 text-xs text-600 mt-1">Triage, assign and resolve employee service requests across HR, IT Infrastructure &amp; Finance</p>
          </div>
        </div>
        <Tag value={`${tickets.filter((t) => t.status !== 'Resolved').length} Active Tickets`} severity="warning" />
      </div>

      <div className="hrms-card p-4">
        <DataTable value={tickets} loading={loading} paginator={tickets.length > 8} rows={8} stripedRows responsiveLayout="scroll" emptyMessage="No helpdesk tickets found.">
          <Column field="ticketNumber" header="Ticket #" body={(r) => <strong className="theme-soft-text white-space-nowrap">{r.ticketNumber}</strong>} />
          <Column header="Employee" body={(r) => <EmployeeCell row={r} />} />
          <Column field="department" header="Desk" body={(r) => <Tag value={r.department} className="theme-soft-pill font-bold" />} />
          <Column
            field="subject"
            header="Subject"
            body={(r) => (
              <div>
                <div className="font-bold text-900">{r.subject}</div>
                <div className="text-xs text-600">{r.description}</div>
              </div>
            )}
          />
          <Column field="priority" header="Priority" body={(r) => <Tag value={r.priority} severity={r.priority === 'Urgent' || r.priority === 'High' ? 'danger' : 'info'} />} />
          <Column field="createdAt" header="Created" body={(r) => <span className="white-space-nowrap">{formatJoiningDate(r.createdAt)}</span>} />
          <Column field="status" header="Status" body={(r) => <Tag value={r.status} severity={r.status === 'Resolved' ? 'success' : 'warning'} />} />
          <Column
            header="Admin Action"
            body={(r) => (
              <div className="flex gap-2 white-space-nowrap">
                {r.status !== 'Resolved' ? (
                  <Button
                    label="Resolve"
                    icon="pi pi-check"
                    size="small"
                    severity="success"
                    outlined
                    disabled={busyId === r.id}
                    onClick={() => runAction(r.id, () => adminUpdateTicket(r.id, { status: 'Resolved' }), `Resolved ${r.ticketNumber}.`)}
                  />
                ) : (
                  <Button
                    label="Reopen"
                    icon="pi pi-refresh"
                    size="small"
                    severity="warning"
                    outlined
                    disabled={busyId === r.id}
                    onClick={() => runAction(r.id, () => adminUpdateTicket(r.id, { status: 'Open' }), `Reopened ${r.ticketNumber}.`)}
                  />
                )}
              </div>
            )}
          />
        </DataTable>
      </div>
    </div>
  );
}
