import React, { useState, useMemo, useRef, useEffect } from 'react';
import { Card } from 'primereact/card';
import { Button } from 'primereact/button';
import { DataTable } from 'primereact/datatable';
import { Column } from 'primereact/column';
import { Tag } from 'primereact/tag';
import { Dialog } from 'primereact/dialog';
import { Dropdown } from 'primereact/dropdown';
import { Calendar } from 'primereact/calendar';
import { InputText } from 'primereact/inputtext';
import { InputTextarea } from 'primereact/inputtextarea';
import { InputNumber } from 'primereact/inputnumber';
import { MultiSelect } from 'primereact/multiselect';
import { SelectButton } from 'primereact/selectbutton';
import { FileUpload } from 'primereact/fileupload';
import { Message } from 'primereact/message';
import { ProgressBar } from 'primereact/progressbar';
import { TabView, TabPanel } from 'primereact/tabview';
import { Timeline } from 'primereact/timeline';
import {
  previewLeaveRequest,
  applyLeaveRequest,
  updateLeaveDraft,
  submitLeaveDraft,
  withdrawLeaveRequest,
  cancelApprovedLeaveRequest,
  deleteLeaveDraft,
  selectOptionalHoliday,
  submitCompOffRequest,
  submitWfhRequest,
  fetchTeamLeaveCalendar
} from '../../services/employeeApi.js';
import { formatJoiningDate } from '../../constants/departments.js';

const LEAVE_TYPES = [
  { label: 'Privilege / Earned Leave (PL / EL)', value: 'Annual' },
  { label: 'Planned Leave (PL)', value: 'Planned' },
  { label: 'Sick Leave (SL)', value: 'Sick' },
  { label: 'Casual Leave (CL)', value: 'Casual' },
  { label: 'Maternal Leave (ML)', value: 'Maternal' },
  { label: 'Paternal Leave (PTL)', value: 'Paternal' },
  { label: 'Bereavement Leave (BL)', value: 'Bereavement' },
  { label: 'Comp-Off (Compensatory Off)', value: 'Comp-Off' },
  { label: 'Loss of Pay (LOP - Unpaid)', value: 'LOP' }
];

const SESSION_OPTIONS = [
  { label: 'Full Day', value: 'Full Day' },
  { label: 'First Half', value: 'First Half' },
  { label: 'Second Half', value: 'Second Half' }
];

const START_MULTI_SESSION_OPTIONS = [
  { label: 'Full Day', value: 'Full Day' },
  { label: 'Second Half', value: 'Second Half' }
];

const END_MULTI_SESSION_OPTIONS = [
  { label: 'Full Day', value: 'Full Day' },
  { label: 'First Half', value: 'First Half' }
];

const ICON_MAP = {
  Annual: 'pi-sun',
  Planned: 'pi-calendar-plus',
  Sick: 'pi-heart',
  Casual: 'pi-briefcase',
  Maternal: 'pi-star',
  Paternal: 'pi-users',
  Bereavement: 'pi-shield',
  'Comp-Off': 'pi-clock',
  WFH: 'pi-home',
  LOP: 'pi-minus-circle'
};

function toLocalYmd(dateVal) {
  if (!dateVal) return '';
  const d = new Date(dateVal);
  if (Number.isNaN(d.getTime())) return '';
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function statusSeverity(status) {
  switch (status) {
    case 'Approved':
      return 'success';
    case 'Rejected':
      return 'danger';
    case 'Pending':
    case 'CancellationPending':
    case 'SentBack':
      return 'warning';
    case 'Cancelled':
      return 'info';
    default:
      return 'secondary';
  }
}

function txnSeverity(txnType) {
  switch (txnType) {
    case 'OPENING':
    case 'ACCRUAL':
    case 'CF':
    case 'UNLOCK':
      return 'success';
    case 'DEBIT':
    case 'LAPSE':
      return 'danger';
    case 'LOCK':
      return 'warning';
    default:
      return 'info';
  }
}

function balanceNoteForStatus(row) {
  switch (row.status) {
    case 'Draft':
      return 'Not locked yet';
    case 'Pending':
      return 'Balance locked';
    case 'SentBack':
      return 'Sent back (restored)';
    case 'Approved':
      return 'Balance deducted';
    case 'CancellationPending':
      return 'Cancel review pending';
    case 'Rejected':
    case 'Withdrawn':
    case 'Cancelled':
      return 'Balance restored';
    default:
      return '';
  }
}

export default function LeaveModule({
  employee,
  leaves = [],
  holidays = [],
  applicableHolidayIds = [],
  selectedOptionalHolidayIds = [],
  optionalHolidayQuota = 2,
  blackoutPeriods = [],
  leavePolicyRules = {},
  leavePolicy,
  leaveBalances = [],
  leaveLedger = [],
  compOffRequests = [],
  wfhRequests = [],
  directory = [],
  toast,
  onRefresh
}) {
  const fileUploadRef = useRef(null);
  const [activeTabIdx, setActiveTabIdx] = useState(0);

  // Filters
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [typeFilter, setTypeFilter] = useState('ALL');
  const [ledgerTypeFilter, setLedgerTypeFilter] = useState('ALL');
  const [holidayLocFilter, setHolidayLocFilter] = useState('ALL');

  // Apply / Edit Draft Leave Dialog
  const [dialogVisible, setDialogVisible] = useState(false);
  const [editingDraft, setEditingDraft] = useState(null);
  const [leaveType, setLeaveType] = useState('Annual');
  const [startSession, setStartSession] = useState('Full Day');
  const [endSession, setEndSession] = useState('Full Day');
  const [startDate, setStartDate] = useState(new Date());
  const [endDate, setEndDate] = useState(new Date());
  const [reason, setReason] = useState('');
  const [contactNumber, setContactNumber] = useState(employee?.phone || '');
  const [notifyEmails, setNotifyEmails] = useState([]);
  const [medicalFile, setMedicalFile] = useState(null);
  const [submittingMode, setSubmittingMode] = useState(null);
  const [previewData, setPreviewData] = useState(null);
  const [previewLoading, setPreviewLoading] = useState(false);

  // Cancel / Timeline / CompOff / WFH Dialogs
  const [cancelDialogRow, setCancelDialogRow] = useState(null);
  const [cancelReason, setCancelReason] = useState('');
  const [timelineRow, setTimelineRow] = useState(null);
  const [busyRowId, setBusyRowId] = useState(null);

  const [compOffDialog, setCompOffDialog] = useState(false);
  const [compWorkedDate, setCompWorkedDate] = useState(new Date());
  const [compHours, setCompHours] = useState(8);
  const [compReason, setCompReason] = useState('');
  const [compSubmitting, setCompSubmitting] = useState(false);

  const [wfhDialog, setWfhDialog] = useState(false);
  const [wfhStart, setWfhStart] = useState(new Date());
  const [wfhEnd, setWfhEnd] = useState(new Date());
  const [wfhLocation, setWfhLocation] = useState('Home Office');
  const [wfhReason, setWfhReason] = useState('');
  const [wfhSubmitting, setWfhSubmitting] = useState(false);

  const [teamEvents, setTeamEvents] = useState([]);
  const [teamLoading, setTeamLoading] = useState(false);

  const selectedOptionalSet = useMemo(() => new Set(selectedOptionalHolidayIds || []), [selectedOptionalHolidayIds]);
  const applicableHolidaySet = useMemo(() => new Set(applicableHolidayIds || []), [applicableHolidayIds]);

  const holidayDates = useMemo(
    () =>
      holidays
        .filter((h) =>
          applicableHolidaySet.size > 0
            ? applicableHolidaySet.has(h.id)
            : h.kind !== 'OPTIONAL' || selectedOptionalSet.has(h.id)
        )
        .map((h) => new Date(`${h.date}T00:00:00`)),
    [holidays, selectedOptionalSet, applicableHolidaySet]
  );

  const overallTotals = useMemo(() => {
    const core = leaveBalances.filter((b) =>
      ['Annual', 'Planned', 'Sick', 'Casual', 'Comp-Off', 'WFH'].includes(b.leaveType)
    );
    return {
      totalCredited: +core.reduce((s, b) => s + Number(b.totalEntitlement || 0), 0).toFixed(2),
      used: +core.reduce((s, b) => s + Number(b.used || 0), 0).toFixed(2),
      pendingLocked: +core.reduce((s, b) => s + Number(b.pendingLocked || 0), 0).toFixed(2),
      available: +core.reduce((s, b) => s + Number(b.available || 0), 0).toFixed(2)
    };
  }, [leaveBalances]);

  const startYmd = toLocalYmd(startDate);
  const endYmd = toLocalYmd(endDate);
  const isSingleDay = startYmd && endYmd && startYmd === endYmd;
  const activeRule = leavePolicyRules[leaveType] || {};
  const hasMedicalOnRecord = Boolean(medicalFile || editingDraft?.medicalDocumentUrl);

  // Live preview API call whenever form date/type/session changes inside dialog
  useEffect(() => {
    if (!dialogVisible || !startYmd || !endYmd) return;
    let cancelled = false;
    setPreviewLoading(true);
    previewLeaveRequest({
      leaveType,
      startDate: startDate?.toISOString(),
      endDate: endDate?.toISOString(),
      startDateLabel: startYmd,
      endDateLabel: endYmd,
      startSession,
      endSession: isSingleDay ? startSession : endSession,
      hasMedicalDoc: hasMedicalOnRecord,
      excludeRequestId: editingDraft?.id || null
    })
      .then((res) => {
        if (!cancelled) setPreviewData(res.data);
      })
      .catch(() => {
        if (!cancelled) setPreviewData(null);
      })
      .finally(() => {
        if (!cancelled) setPreviewLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [dialogVisible, leaveType, startYmd, endYmd, startSession, endSession, isSingleDay, hasMedicalOnRecord, editingDraft?.id]);

  // Load Team Calendar on tab switch
  const loadTeamCalendar = async () => {
    setTeamLoading(true);
    try {
      const res = await fetchTeamLeaveCalendar();
      setTeamEvents(res.data || []);
    } catch {
      // ignore
    } finally {
      setTeamLoading(false);
    }
  };

  useEffect(() => {
    if (activeTabIdx === 5 && teamEvents.length === 0) {
      loadTeamCalendar();
    }
  }, [activeTabIdx]);

  const colleagueOptions = useMemo(
    () =>
      directory
        .filter((e) => e.id !== employee?.id && e.email)
        .map((e) => ({ label: `${e.name} (${e.department})`, value: e.email })),
    [directory, employee?.id]
  );

  const filteredLeaves = useMemo(() => {
    return leaves.filter((l) => {
      if (statusFilter !== 'ALL' && l.status !== statusFilter) return false;
      if (typeFilter !== 'ALL' && l.leaveType !== typeFilter) return false;
      return true;
    });
  }, [leaves, statusFilter, typeFilter]);

  const filteredLedger = useMemo(() => {
    if (ledgerTypeFilter === 'ALL') return leaveLedger;
    return leaveLedger.filter((r) => r.leaveType === ledgerTypeFilter);
  }, [leaveLedger, ledgerTypeFilter]);

  const filteredHolidays = useMemo(() => {
    if (holidayLocFilter === 'ALL') return holidays;
    if (holidayLocFilter === 'APPLICABLE') {
      return holidays.filter((h) => applicableHolidaySet.has(h.id));
    }
    if (['GLOBAL', 'LOCATION', 'CLIENT'].includes(holidayLocFilter)) {
      return holidays.filter((h) => (h.scope || 'GLOBAL') === holidayLocFilter);
    }
    return holidays.filter((h) => h.target === holidayLocFilter || h.location === holidayLocFilter);
  }, [holidays, holidayLocFilter, applicableHolidaySet]);

  const resetForm = () => {
    setEditingDraft(null);
    setLeaveType('Annual');
    setStartSession('Full Day');
    setEndSession('Full Day');
    setStartDate(new Date());
    setEndDate(new Date());
    setReason('');
    setContactNumber(employee?.phone || '');
    setNotifyEmails([]);
    setMedicalFile(null);
    setPreviewData(null);
    fileUploadRef.current?.clear();
  };

  const openNewDialog = () => {
    resetForm();
    setDialogVisible(true);
  };

  const openEditDraftDialog = (draft) => {
    setEditingDraft(draft);
    setLeaveType(draft.leaveType || 'Annual');
    setStartSession(draft.startSession || draft.daySession || 'Full Day');
    setEndSession(draft.endSession || draft.daySession || 'Full Day');
    setStartDate(draft.startDate ? new Date(draft.startDate) : new Date());
    setEndDate(draft.endDate ? new Date(draft.endDate) : new Date());
    setReason(draft.reason || '');
    setContactNumber(draft.contactNumber || employee?.phone || '');
    setNotifyEmails(draft.notifyEmails || []);
    setMedicalFile(null);
    fileUploadRef.current?.clear();
    setDialogVisible(true);
  };

  const handleSaveOrSubmit = async (submissionMode) => {
    if (!reason.trim()) {
      toast.current?.show({ severity: 'warn', summary: 'Reason Required', detail: 'Please enter a leave reason.', life: 3500 });
      return;
    }

    setSubmittingMode(submissionMode);
    try {
      const payload = {
        leaveType,
        startSession,
        endSession: isSingleDay ? startSession : endSession,
        daySession: startSession,
        startDate: startDate.toISOString(),
        endDate: endDate.toISOString(),
        startDateLabel: startYmd,
        endDateLabel: endYmd,
        reason,
        contactNumber,
        notifyEmails,
        medicalFile,
        submissionMode
      };

      const res = editingDraft?.id
        ? await updateLeaveDraft(editingDraft.id, payload)
        : await applyLeaveRequest(payload);

      const daysUsed = res?.data?.days ?? previewData?.days ?? 1;
      toast.current?.show({
        severity: 'success',
        summary: submissionMode === 'draft' ? 'Saved as Draft' : 'Submitted (Balance Locked)',
        detail:
          submissionMode === 'draft'
            ? `${leaveType} (${daysUsed} d) saved in Draft without locking balance.`
            : `${leaveType} (${daysUsed} d) submitted with balance locked.`,
        life: 3800
      });
      setDialogVisible(false);
      resetForm();
      await onRefresh();
    } catch (err) {
      toast.current?.show({ severity: 'error', summary: 'Validation / Submit Error', detail: err.message, life: 4500 });
    } finally {
      setSubmittingMode(null);
    }
  };

  const runRowAction = async (rowId, fn, successSummary, successDetail) => {
    setBusyRowId(rowId);
    try {
      const res = await fn();
      toast.current?.show({
        severity: 'success',
        summary: successSummary,
        detail: res?.message || successDetail,
        life: 3800
      });
      await onRefresh();
    } catch (err) {
      toast.current?.show({ severity: 'error', summary: 'Action Failed', detail: err.message, life: 4500 });
    } finally {
      setBusyRowId(null);
    }
  };

  const handleApprovedCancelClick = (row) => {
    if (row.canDirectCancel) {
      runRowAction(
        row.id,
        () => cancelApprovedLeaveRequest(row.id, 'Cancelled directly by employee (within policy)'),
        'Leave Cancelled',
        'Cancelled directly under policy & balance restored.'
      );
      return;
    }
    setCancelDialogRow(row);
    setCancelReason('');
  };

  const submitCancellationRequest = async (e) => {
    e.preventDefault();
    if (!cancelDialogRow) return;
    await runRowAction(
      cancelDialogRow.id,
      () => cancelApprovedLeaveRequest(cancelDialogRow.id, cancelReason),
      'Cancellation Requested',
      'Moved to CancellationPending for approver review.'
    );
    setCancelDialogRow(null);
    setCancelReason('');
  };

  const handleToggleOptionalHoliday = async (holiday) => {
    try {
      const res = await selectOptionalHoliday(holiday.id);
      toast.current?.show({ severity: 'success', summary: 'Holiday Preference Updated', detail: res.message, life: 3000 });
      await onRefresh();
    } catch (err) {
      toast.current?.show({ severity: 'error', summary: 'Selection Limit', detail: err.message, life: 4000 });
    }
  };

  const handleCompOffSubmit = async (e) => {
    e.preventDefault();
    setCompSubmitting(true);
    try {
      const res = await submitCompOffRequest({
        workedDate: compWorkedDate.toISOString(),
        workedDateLabel: toLocalYmd(compWorkedDate),
        hours: compHours,
        reason: compReason
      });
      toast.current?.show({ severity: 'success', summary: 'Comp-Off Requested', detail: res.message, life: 3500 });
      setCompOffDialog(false);
      setCompReason('');
      await onRefresh();
    } catch (err) {
      toast.current?.show({ severity: 'error', summary: 'Comp-Off Error', detail: err.message, life: 4500 });
    } finally {
      setCompSubmitting(false);
    }
  };

  const handleWfhSubmit = async (e) => {
    e.preventDefault();
    setWfhSubmitting(true);
    try {
      const res = await submitWfhRequest({
        startDate: wfhStart.toISOString(),
        endDate: wfhEnd.toISOString(),
        startDateLabel: toLocalYmd(wfhStart),
        endDateLabel: toLocalYmd(wfhEnd),
        location: wfhLocation,
        reason: wfhReason
      });
      toast.current?.show({ severity: 'success', summary: 'WFH Requested', detail: res.message, life: 3500 });
      setWfhDialog(false);
      setWfhReason('');
      await onRefresh();
    } catch (err) {
      toast.current?.show({ severity: 'error', summary: 'WFH Error', detail: err.message, life: 4500 });
    } finally {
      setWfhSubmitting(false);
    }
  };

  return (
    <div className="flex flex-column gap-4 animate-fade-up">
      {/* Banner Header */}
      <div className="hrms-page-banner flex flex-wrap align-items-center justify-content-between gap-3">
        <div className="flex align-items-center gap-3">
          <div className="hrms-banner-icon">
            <i className="pi pi-calendar-times text-xl" />
          </div>
          <div>
            <h2 className="m-0 text-xl md:text-2xl font-black text-900">Leave, Comp-Off, WFH &amp; Holidays</h2>
            <p className="m-0 text-xs text-600 mt-1">
              Location: <strong>{employee?.location || 'Hyderabad HQ'}</strong> &bull; Client Calendar: <strong>{employee?.clientName || 'Internal'}</strong> &bull; Live ledger accounting &amp; approvals
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button label="Request Comp-Off" icon="pi pi-clock" outlined size="small" className="theme-btn-outlined" onClick={() => setCompOffDialog(true)} />
          <Button label="Request WFH" icon="pi pi-home" outlined size="small" className="theme-btn-outlined" onClick={() => setWfhDialog(true)} />
          <Button label="Apply Leave" icon="pi pi-plus" className="btn-primary-emerald p-button-sm" onClick={openNewDialog} />
        </div>
      </div>

      {/* Overall Leave Totals Summary (Total Credited / Used / Pending Locked / Available) */}
      <div className="grid">
        <div className="col-6 lg:col-3">
          <div className="hrms-kpi-card h-full">
            <span className="text-xs font-bold text-600 uppercase">Total Leave Credited</span>
            <div className="text-2xl font-black text-900 mt-1">{overallTotals.totalCredited} d</div>
            <span className="text-xs text-500">Privilege, Planned, Sick, Casual, Comp-Off, WFH</span>
          </div>
        </div>
        <div className="col-6 lg:col-3">
          <div className="hrms-kpi-card h-full">
            <span className="text-xs font-bold text-600 uppercase">Approved &amp; Used</span>
            <div className="text-2xl font-black text-indigo-600 mt-1">{overallTotals.used} d</div>
            <span className="text-xs text-500">Deducted after Admin approval</span>
          </div>
        </div>
        <div className="col-6 lg:col-3">
          <div className="hrms-kpi-card h-full">
            <span className="text-xs font-bold text-600 uppercase">Pending Locked</span>
            <div className="text-2xl font-black text-amber-600 mt-1">{overallTotals.pendingLocked} d</div>
            <span className="text-xs text-500">Held awaiting Admin decision</span>
          </div>
        </div>
        <div className="col-6 lg:col-3">
          <div className="hrms-kpi-card h-full">
            <span className="text-xs font-bold text-600 uppercase">Available Balance</span>
            <div className="text-2xl font-black text-emerald-600 mt-1">{overallTotals.available} d</div>
            <span className="text-xs text-500">Ready to apply now</span>
          </div>
        </div>
      </div>

      {/* Balance Cards Grid (Opening, Accrued, CF, Locked, Used, Available & Total Entitlement) */}
      <div className="grid">
        {leaveBalances.map((b) => {
          const pct = b.totalEntitlement > 0 ? Math.min(100, Math.round((b.available / b.totalEntitlement) * 100)) : 100;
          return (
            <div key={b.leaveType} className="col-12 sm:col-6 lg:col-3">
              <div className="hrms-kpi-card h-full flex flex-column justify-content-between gap-2">
                <div className="flex align-items-start justify-content-between gap-2">
                  <div>
                    <div className="flex align-items-center gap-2">
                      <span className="text-xs font-bold text-600 uppercase">{b.leaveType === 'Annual' ? 'Privilege (PL/EL)' : b.leaveType}</span>
                      <Tag value={b.code} className="text-xs py-0 px-1 theme-soft-pill" />
                    </div>
                    <div className="flex align-items-baseline gap-2 mt-2">
                      <span className="text-2xl font-black theme-soft-text">{b.available} d</span>
                      <span className="text-xs text-500 font-semibold">{b.isPaid ? 'available' : 'unpaid used'}</span>
                    </div>
                  </div>
                  <span className="w-2rem h-2rem border-round-lg flex align-items-center justify-content-center theme-soft-pill flex-shrink-0">
                    <i className={`pi ${ICON_MAP[b.leaveType] || 'pi-calendar'} text-sm font-bold`} />
                  </span>
                </div>
                <div>
                  <ProgressBar value={b.isPaid ? pct : 0} showValue={false} style={{ height: '5px' }} />
                  <div className="flex flex-wrap justify-content-between text-xs text-500 mt-1 gap-1">
                    <span>Total: <strong>{b.totalEntitlement}d</strong></span>
                    {b.accrued > 0 && <span className="text-green-700">Accrued: <strong>+{b.accrued}d</strong></span>}
                    {b.carriedForward > 0 && <span>CF: <strong>{b.carriedForward}d</strong></span>}
                    {b.pendingLocked > 0 && <span className="text-orange-600">Locked: <strong>{b.pendingLocked}d</strong></span>}
                    <span>Used: <strong>{b.used}d</strong></span>
                  </div>
                  <div className="text-xs text-400 mt-1">
                    {b.policyRule?.accrualType} • {b.policyRule?.sandwichRule ? 'Sandwich Rule On' : 'Excl. Weekends'}
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Main Workspace Tabs */}
      <Card className="hrms-card">
        <TabView activeIndex={activeTabIdx} onTabChange={(e) => setActiveTabIdx(e.index)}>
          {/* TAB 1: MY REQUESTS & WORKFLOW */}
          <TabPanel header={`My Requests (${leaves.length})`} leftIcon="pi pi-list mr-2">
            <Message
              severity="info"
              className="w-full mb-3 text-xs"
              text={`Workflow: Draft → Submit (Balance Locked) → Pending → Approved (Deducted) / SentBack / Rejected / Withdrawn (Restored). ${leavePolicy?.description || ''}`}
            />
            <div className="flex flex-wrap gap-2 mb-3">
              <Dropdown
                value={statusFilter}
                options={['ALL', 'Draft', 'Pending', 'Approved', 'SentBack', 'CancellationPending', 'Cancelled', 'Rejected', 'Withdrawn'].map((s) => ({
                  label: s === 'ALL' ? 'All Statuses' : s,
                  value: s
                }))}
                onChange={(e) => setStatusFilter(e.value)}
                className="w-14rem"
              />
              <Dropdown
                value={typeFilter}
                options={[{ label: 'All Leave Types', value: 'ALL' }, ...LEAVE_TYPES]}
                onChange={(e) => setTypeFilter(e.value)}
                className="w-14rem"
              />
            </div>

            <DataTable value={filteredLeaves} paginator={filteredLeaves.length > 6} rows={6} stripedRows responsiveLayout="scroll" emptyMessage="No matching leave requests.">
              <Column
                field="leaveType"
                header="Type & Sessions"
                body={(r) => (
                  <div className="flex flex-column align-items-start gap-1">
                    <Tag value={r.leaveType} className="theme-soft-pill font-bold" />
                    <span className="text-xs text-500 font-semibold">
                      {r.startSession || r.daySession || 'Full Day'}
                      {r.endSession && r.endSession !== (r.startSession || r.daySession) ? ` → ${r.endSession}` : ''}
                    </span>
                  </div>
                )}
                sortable
              />
              <Column
                header="Period & Breakdown"
                body={(r) => (
                  <div className="flex flex-column gap-1">
                    <span className="white-space-nowrap text-700 font-medium">
                      {formatJoiningDate(r.startDate)} → {formatJoiningDate(r.endDate)}
                    </span>
                    <span className="text-xs text-500">
                      <strong>{r.days} d</strong>
                      {r.sandwichDays > 0 ? ` (incl. ${r.sandwichDays} sandwich)` : ''}
                    </span>
                  </div>
                )}
              />
              <Column
                field="reason"
                header="Reason & Notes"
                body={(r) => (
                  <div className="flex flex-column gap-1">
                    <span>{r.reason}</span>
                    {r.approverComment && <span className="text-xs text-blue-700">Approver: {r.approverComment}</span>}
                    {r.cancellationReason && <span className="text-xs text-orange-700">Cancel note: {r.cancellationReason}</span>}
                  </div>
                )}
              />
              <Column
                header="Doc"
                body={(r) =>
                  r.medicalDocumentUrl ? (
                    <a
                      href={r.medicalDocumentUrl}
                      download={r.medicalDocumentName || 'medical-document'}
                      target="_blank"
                      rel="noreferrer"
                      className="text-xs font-bold theme-accent-text white-space-nowrap"
                    >
                      <i className="pi pi-file-pdf mr-1" />View
                    </a>
                  ) : (
                    <span className="text-xs text-400">—</span>
                  )
                }
              />
              <Column
                field="status"
                header="State"
                body={(r) => (
                  <div className="flex flex-column align-items-start gap-1">
                    <Tag value={r.status} severity={statusSeverity(r.status)} />
                    <span className="text-xs text-500">{balanceNoteForStatus(r)}</span>
                  </div>
                )}
                sortable
              />
              <Column
                header="Actions"
                body={(r) => {
                  const busy = busyRowId === r.id;
                  return (
                    <div className="flex align-items-center gap-1 white-space-nowrap">
                      <Button icon="pi pi-history" size="small" text tooltip="View Timeline & Breakdown" onClick={() => setTimelineRow(r)} />
                      {(r.status === 'Draft' || r.status === 'SentBack') && (
                        <>
                          <Button icon="pi pi-pencil" label="Edit" size="small" text onClick={() => openEditDraftDialog(r)} disabled={busy} />
                          <Button
                            icon="pi pi-send"
                            label="Submit"
                            size="small"
                            text
                            severity="success"
                            loading={busy}
                            onClick={() => runRowAction(r.id, () => submitLeaveDraft(r.id), 'Submitted', 'Balance locked pending approval.')}
                          />
                          <Button
                            icon="pi pi-trash"
                            size="small"
                            text
                            severity="danger"
                            disabled={busy}
                            onClick={() => runRowAction(r.id, () => deleteLeaveDraft(r.id), 'Deleted', 'Draft removed.')}
                          />
                        </>
                      )}
                      {r.status === 'Pending' && (
                        <Button
                          icon="pi pi-undo"
                          label="Withdraw"
                          size="small"
                          text
                          severity="warning"
                          loading={busy}
                          onClick={() => runRowAction(r.id, () => withdrawLeaveRequest(r.id), 'Withdrawn', 'Locked balance restored.')}
                        />
                      )}
                      {r.status === 'Approved' && (
                        <Button
                          icon={r.canDirectCancel ? 'pi pi-times' : 'pi pi-ban'}
                          label={r.canDirectCancel ? 'Cancel' : 'Req Cancel'}
                          size="small"
                          text
                          severity="danger"
                          loading={busy}
                          tooltip={r.cancelPolicyReason}
                          onClick={() => handleApprovedCancelClick(r)}
                        />
                      )}
                    </div>
                  );
                }}
              />
            </DataTable>
          </TabPanel>

          {/* TAB 2: LEDGER / TRANSACTIONS */}
          <TabPanel header={`Balance Ledger (${leaveLedger.length})`} leftIcon="pi pi-book mr-2">
            <div className="flex justify-content-between align-items-center flex-wrap gap-2 mb-3">
              <span className="text-xs text-600 font-semibold">
                Immutable audit trail: OPENING + ACCRUAL + CF + ADJ − USED − LOCKED = Available
              </span>
              <Dropdown
                value={ledgerTypeFilter}
                options={[{ label: 'All Leave Types', value: 'ALL' }, ...LEAVE_TYPES, { label: 'Work From Home (WFH)', value: 'WFH' }]}
                onChange={(e) => setLedgerTypeFilter(e.value)}
                className="w-15rem"
              />
            </div>
            <DataTable value={filteredLedger} paginator={filteredLedger.length > 8} rows={8} stripedRows responsiveLayout="scroll" emptyMessage="No ledger transactions yet.">
              <Column field="leaveType" header="Leave Type" body={(r) => <Tag value={r.leaveType} className="theme-soft-pill font-bold" />} sortable />
              <Column field="txnType" header="Txn Type" body={(r) => <Tag value={r.txnType} severity={txnSeverity(r.txnType)} />} sortable />
              <Column
                field="days"
                header="Days"
                body={(r) => (
                  <strong className={r.days >= 0 ? 'text-green-700' : 'text-red-600'}>
                    {r.days >= 0 ? `+${r.days}` : r.days} d
                  </strong>
                )}
              />
              <Column field="note" header="Description / Reference" />
              <Column header="Expires" body={(r) => (r.expiresOn ? formatJoiningDate(r.expiresOn) : '—')} />
              <Column header="Date" body={(r) => <span className="white-space-nowrap text-xs text-600">{formatJoiningDate(r.createdAt)}</span>} sortable />
            </DataTable>
          </TabPanel>

          {/* TAB 3: COMP-OFF 2-STEP EARN & FIFO CREDITS */}
          <TabPanel header={`Comp-Off Credits (${compOffRequests.length})`} leftIcon="pi pi-clock mr-2">
            <div className="flex justify-content-between align-items-center flex-wrap gap-2 mb-3">
              <span className="text-xs text-600">
                Work on a holiday or weekend (4h+ = 0.5d, 8h+ = 1.0d) to earn Comp-Off credits valid for 90 days (consumed oldest-first FIFO).
              </span>
              <Button label="Request Comp-Off Credit" icon="pi pi-plus" size="small" className="btn-primary-emerald" onClick={() => setCompOffDialog(true)} />
            </div>
            <DataTable value={compOffRequests} stripedRows responsiveLayout="scroll" emptyMessage="No comp-off earn requests yet.">
              <Column header="Worked Date" body={(r) => <strong>{formatJoiningDate(r.workedDate)}</strong>} />
              <Column field="hours" header="Hours" body={(r) => `${r.hours} hrs`} />
              <Column field="creditDays" header="Credit" body={(r) => <strong>{r.creditDays} d</strong>} />
              <Column field="remainingDays" header="Remaining (FIFO)" body={(r) => <span>{r.remainingDays} d</span>} />
              <Column header="Expires On" body={(r) => (r.expiresOn ? formatJoiningDate(r.expiresOn) : '—')} />
              <Column field="reason" header="Work Reason" />
              <Column field="status" header="Status" body={(r) => <Tag value={r.status} severity={statusSeverity(r.status)} />} />
            </DataTable>
          </TabPanel>

          {/* TAB 4: WFH / REMOTE WORK REQUESTS */}
          <TabPanel header={`WFH Requests (${wfhRequests.length})`} leftIcon="pi pi-home mr-2">
            <div className="flex justify-content-between align-items-center flex-wrap gap-2 mb-3">
              <span className="text-xs text-600">
                WFH marks attendance as remote present (waives office geo-fence) without deducting Paid Leave balances.
              </span>
              <Button label="New WFH Request" icon="pi pi-plus" size="small" className="btn-primary-emerald" onClick={() => setWfhDialog(true)} />
            </div>
            <DataTable value={wfhRequests} stripedRows responsiveLayout="scroll" emptyMessage="No WFH requests submitted yet.">
              <Column header="Dates" body={(r) => <span className="white-space-nowrap">{formatJoiningDate(r.startDate)} → {formatJoiningDate(r.endDate)}</span>} />
              <Column field="days" header="Working Days" body={(r) => <strong>{r.days} d</strong>} />
              <Column field="location" header="Remote Location" />
              <Column field="reason" header="Reason" />
              <Column field="status" header="Status" body={(r) => <Tag value={r.status} severity={statusSeverity(r.status)} />} />
            </DataTable>
          </TabPanel>

          {/* TAB 5: HOLIDAY CALENDAR (MANDATORY + OPTIONAL PICKER) */}
          <TabPanel header="Holiday Calendar" leftIcon="pi pi-calendar mr-2">
            <div className="flex flex-wrap align-items-center justify-content-between gap-2 mb-3">
              <Message
                severity="info"
                className="text-xs m-0"
                text={`Optional Holidays Selected: ${selectedOptionalSet.size} / ${optionalHolidayQuota} allowed. Weekly Offs: Saturday & Sunday. Blackout: ${blackoutPeriods.map((b) => `${b.name} (${b.startDate}..${b.endDate})`).join(', ') || 'None'}.`}
              />
              <Dropdown
                value={holidayLocFilter}
                options={[
                  { label: 'All Adopted Holidays', value: 'ALL' },
                  { label: 'Applicable to Me', value: 'APPLICABLE' },
                  { label: 'Company-Wide (Global)', value: 'GLOBAL' },
                  { label: 'Location-Based', value: 'LOCATION' },
                  { label: 'Client-Based', value: 'CLIENT' }
                ]}
                onChange={(e) => setHolidayLocFilter(e.value)}
                className="w-15rem"
              />
            </div>
            <DataTable value={filteredHolidays} stripedRows responsiveLayout="scroll">
              <Column field="date" header="Date" body={(r) => <strong className="white-space-nowrap">{formatJoiningDate(r.date)}</strong>} sortable />
              <Column field="day" header="Day" />
              <Column field="name" header="Holiday" body={(r) => <span className="font-bold text-900">{r.name}</span>} />
              <Column
                field="scope"
                header="Scope & Target"
                body={(r) => (
                  <div className="flex align-items-center gap-2">
                    <Tag value={r.scope || 'GLOBAL'} severity={r.scope === 'CLIENT' ? 'info' : r.scope === 'LOCATION' ? 'warning' : 'secondary'} />
                    <span className="text-xs font-semibold text-700">{r.target || r.location}</span>
                  </div>
                )}
              />
              <Column
                field="kind"
                header="Mandatory / Optional"
                body={(r) => <Tag value={r.kind || 'MANDATORY'} severity={r.kind === 'OPTIONAL' ? 'warning' : 'success'} />}
              />
              <Column
                header="Your Calendar"
                body={(r) =>
                  r.kind === 'OPTIONAL' ? (
                    <Button
                      size="small"
                      outlined={!selectedOptionalSet.has(r.id)}
                      severity={selectedOptionalSet.has(r.id) ? 'success' : 'secondary'}
                      icon={selectedOptionalSet.has(r.id) ? 'pi pi-check-circle' : 'pi pi-circle'}
                      label={selectedOptionalSet.has(r.id) ? 'Selected' : 'Select'}
                      onClick={() => handleToggleOptionalHoliday(r)}
                    />
                  ) : applicableHolidaySet.has(r.id) ? (
                    <Tag value="Inherited" severity="success" />
                  ) : (
                    <span className="text-xs text-500">Other Location/Client</span>
                  )
                }
              />
            </DataTable>
          </TabPanel>

          {/* TAB 6: TEAM CALENDAR */}
          <TabPanel header="Team Calendar" leftIcon="pi pi-users mr-2">
            <div className="flex justify-content-between align-items-center mb-3">
              <span className="text-xs text-600">
                Upcoming &amp; active leave / WFH schedules for <strong>{employee?.department}</strong>
              </span>
              <Button icon="pi pi-refresh" label="Refresh" size="small" outlined onClick={loadTeamCalendar} loading={teamLoading} />
            </div>
            <DataTable value={teamEvents} loading={teamLoading} stripedRows responsiveLayout="scroll" emptyMessage="No team members scheduled off.">
              <Column field="employeeName" header="Colleague" body={(r) => <strong>{r.employeeName}</strong>} />
              <Column field="designation" header="Role" />
              <Column field="leaveType" header="Type" body={(r) => <Tag value={r.leaveType} severity={r.kind === 'WFH' ? 'info' : 'warning'} />} />
              <Column header="Period" body={(r) => <span className="white-space-nowrap">{formatJoiningDate(r.startDate)} → {formatJoiningDate(r.endDate)}</span>} />
              <Column field="days" header="Days" body={(r) => `${r.days} d`} />
              <Column field="status" header="Status" body={(r) => <Tag value={r.status} severity={statusSeverity(r.status)} />} />
            </DataTable>
          </TabPanel>
        </TabView>
      </Card>

      {/* APPLY / EDIT DRAFT DIALOG WITH LIVE PREVIEW */}
      <Dialog
        visible={dialogVisible}
        onHide={() => {
          setDialogVisible(false);
          resetForm();
        }}
        header={editingDraft ? 'Edit & Re-Submit Leave' : 'Apply for Leave (Live Policy & Working-Day Preview)'}
        style={{ width: '620px', maxWidth: '95vw' }}
        modal
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleSaveOrSubmit('submit');
          }}
          className="flex flex-column gap-3 pt-2"
        >
          <div className="grid">
            <div className="col-12 md:col-7 flex flex-column gap-2">
              <label className="text-xs font-bold text-800">Leave Type *</label>
              <Dropdown value={leaveType} options={LEAVE_TYPES} onChange={(e) => setLeaveType(e.value)} className="w-full" />
            </div>
            <div className="col-12 md:col-5 flex flex-column gap-2">
              <label className="text-xs font-bold text-800">Contact Number During Leave</label>
              <InputText value={contactNumber} onChange={(e) => setContactNumber(e.target.value)} placeholder="+91 98..." className="w-full" />
            </div>
          </div>

          <div className="text-xs text-600 px-2 py-1 border-round theme-soft-pill">
            <strong>{activeRule.name || leaveType}:</strong> Notice: {activeRule.minNoticeDays || 0}d • Max consecutive: {activeRule.maxConsecutiveDays || 15}d • Backdate limit: {activeRule.backdateLimitDays ?? 7}d • {activeRule.sandwichRule ? 'Sandwich rule active' : 'Weekends/holidays excluded'}
          </div>

          <div className="grid">
            <div className="col-12 sm:col-6 flex flex-column gap-2">
              <label className="text-xs font-bold text-800">From Date *</label>
              <Calendar
                value={startDate}
                disabledDates={holidayDates}
                onChange={(e) => {
                  const val = e.value;
                  setStartDate(val);
                  if (val && endDate && val > endDate) {
                    setEndDate(val);
                  }
                }}
                showIcon
                dateFormat="M dd, yy"
                className="w-full"
              />
            </div>
            <div className="col-12 sm:col-6 flex flex-column gap-2">
              <label className="text-xs font-bold text-800">To Date *</label>
              <Calendar
                value={endDate}
                disabledDates={holidayDates}
                onChange={(e) => setEndDate(e.value)}
                minDate={startDate}
                showIcon
                dateFormat="M dd, yy"
                className="w-full"
              />
            </div>
          </div>

          <div className="grid">
            <div className="col-12 sm:col-6 flex flex-column gap-2">
              <label className="text-xs font-bold text-800">{isSingleDay ? 'Day Session *' : 'Start Date Session'}</label>
              <SelectButton
                value={startSession}
                options={isSingleDay ? SESSION_OPTIONS : START_MULTI_SESSION_OPTIONS}
                onChange={(e) => {
                  if (!e.value) return;
                  setStartSession(e.value);
                  if (isSingleDay) setEndSession(e.value);
                }}
              />
            </div>
            {!isSingleDay && (
              <div className="col-12 sm:col-6 flex flex-column gap-2">
                <label className="text-xs font-bold text-800">End Date Session</label>
                <SelectButton
                  value={endSession}
                  options={END_MULTI_SESSION_OPTIONS}
                  onChange={(e) => e.value && setEndSession(e.value)}
                />
              </div>
            )}
          </div>

          {/* LIVE PREVIEW PANEL */}
          <div className="p-3 border-round-xl surface-100 border-1 surface-border flex flex-column gap-2">
            <div className="flex justify-content-between align-items-center text-xs font-bold text-900">
              <span>Live Leave Preview {previewLoading ? '(Calculating...)' : ''}</span>
              {previewData && (
                <span>
                  Net Debit: <strong>{previewData.days} d</strong> (Working: {previewData.workingDays}d{previewData.sandwichDays > 0 ? `, Sandwich: +${previewData.sandwichDays}d` : ''})
                </span>
              )}
            </div>
            {previewData?.approvalSteps?.length > 0 && (
              <div className="text-xs text-600">
                Approval Route: {previewData.approvalSteps.map((s) => `${s.level} (${s.approverName})`).join(' → ')}
              </div>
            )}
            {previewData?.warnings?.map((w, i) => (
              <Message key={i} severity="warn" text={w} className="w-full text-xs" />
            ))}
            {previewData?.errors?.map((errMsg, i) => (
              <Message key={i} severity="error" text={errMsg} className="w-full text-xs" />
            ))}
          </div>

          {/* Medical Document Upload */}
          {(leaveType === 'Sick' && (previewData?.days ?? 0) > 2) && (
            <div className="p-3 border-round-xl bg-amber-50 border-1 border-amber-300 flex flex-column gap-2">
              <div className="text-xs font-bold text-amber-900 flex align-items-center gap-2">
                <i className="pi pi-file-pdf" />
                <span>Medical Document Required (Sick Leave &gt; 2 days) *</span>
              </div>
              <div className="flex flex-wrap align-items-center gap-2 btn-upload-emerald">
                <FileUpload
                  ref={fileUploadRef}
                  mode="basic"
                  name="medicalDocument"
                  accept=".pdf,.jpg,.jpeg,.png,.webp"
                  maxFileSize={5 * 1024 * 1024}
                  auto={false}
                  customUpload
                  onSelect={(e) => setMedicalFile(e.files?.[0] || null)}
                  chooseLabel={medicalFile ? 'Change Medical Doc' : 'Upload Medical Doc'}
                  chooseOptions={{ icon: 'pi pi-upload', className: 'p-button-sm' }}
                />
                {(medicalFile || editingDraft?.medicalDocumentName) && (
                  <Tag value={medicalFile ? medicalFile.name : `Saved: ${editingDraft.medicalDocumentName}`} severity="success" />
                )}
              </div>
            </div>
          )}

          <div className="flex flex-column gap-2">
            <label className="text-xs font-bold text-800">Notify / CC Colleagues</label>
            <MultiSelect
              value={notifyEmails}
              options={colleagueOptions}
              onChange={(e) => setNotifyEmails(e.value)}
              placeholder="Optional: notify teammates while you are out"
              display="chip"
              filter
              className="w-full"
            />
          </div>

          <div className="flex flex-column gap-2">
            <label className="text-xs font-bold text-800">Reason *</label>
            <InputTextarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              rows={3}
              required
              placeholder="Enter reason for manager/HR approval..."
              className="w-full custom-input"
            />
          </div>

          <div className="flex flex-wrap justify-content-end gap-2 pt-2">
            <Button
              type="button"
              label="Close"
              text
              severity="secondary"
              onClick={() => {
                setDialogVisible(false);
                resetForm();
              }}
            />
            <Button
              type="button"
              label="Save as Draft"
              icon="pi pi-save"
              outlined
              loading={submittingMode === 'draft'}
              disabled={Boolean(submittingMode)}
              onClick={() => handleSaveOrSubmit('draft')}
              className="p-button-sm"
            />
            <Button
              type="submit"
              label="Submit & Lock Balance"
              icon="pi pi-send"
              loading={submittingMode === 'submit'}
              disabled={Boolean(submittingMode) || (previewData && !previewData.valid)}
              className="btn-primary-emerald p-button-sm"
            />
          </div>
        </form>
      </Dialog>

      {/* REQUEST CANCELLATION DIALOG */}
      <Dialog visible={Boolean(cancelDialogRow)} onHide={() => setCancelDialogRow(null)} header="Request Leave Cancellation" style={{ width: '440px', maxWidth: '94vw' }} modal>
        <form onSubmit={submitCancellationRequest} className="flex flex-column gap-3 pt-2">
          <Message severity="warn" className="w-full text-xs" text={cancelDialogRow?.cancelPolicyReason || 'Requires approver review before restoring balance.'} />
          <div className="flex flex-column gap-2">
            <label className="text-xs font-bold text-800">Cancellation Reason *</label>
            <InputTextarea value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} rows={3} required className="w-full custom-input" />
          </div>
          <div className="flex justify-content-end gap-2">
            <Button type="button" label="Close" text severity="secondary" onClick={() => setCancelDialogRow(null)} />
            <Button type="submit" label="Send Cancel Request" icon="pi pi-send" severity="danger" className="p-button-sm" />
          </div>
        </form>
      </Dialog>

      {/* APPROVAL TIMELINE & PER-DAY BREAKDOWN DIALOG */}
      <Dialog visible={Boolean(timelineRow)} onHide={() => setTimelineRow(null)} header="Leave Audit Trail & Breakdown" style={{ width: '560px', maxWidth: '95vw' }} modal>
        {timelineRow && (
          <div className="flex flex-column gap-3 pt-2">
            <div className="text-xs font-bold text-700 uppercase">Approval Workflow Steps</div>
            <Timeline
              value={timelineRow.approvalSteps || [{ level: 'L1 Manager', approverName: timelineRow.approverName, status: timelineRow.status }]}
              content={(step) => (
                <div className="pb-2">
                  <div className="text-sm font-bold text-900">{step.level} — {step.approverName}</div>
                  <div className="text-xs text-600">
                    Status: <strong>{step.status}</strong> {step.actedAt ? `• ${formatJoiningDate(step.actedAt)}` : ''}
                  </div>
                  {step.comment && <div className="text-xs text-700 mt-1">Comment: {step.comment}</div>}
                </div>
              )}
            />
            {Array.isArray(timelineRow.dayBreakdown) && timelineRow.dayBreakdown.length > 0 && (
              <>
                <div className="text-xs font-bold text-700 uppercase">Per-Day Calculation Breakdown</div>
                <DataTable value={timelineRow.dayBreakdown} size="small" responsiveLayout="scroll">
                  <Column field="date" header="Date" />
                  <Column field="session" header="Session" />
                  <Column field="dayValue" header="Credit/Debit" body={(d) => `${d.dayValue} d`} />
                  <Column
                    header="Calendar Note"
                    body={(d) =>
                      d.countedAsSandwich
                        ? 'Sandwich Rule Applied'
                        : d.isHoliday
                        ? `Holiday (${d.holidayName})`
                        : d.isWeeklyOff
                        ? 'Weekly Off (Excluded)'
                        : 'Working Day'
                    }
                  />
                </DataTable>
              </>
            )}
          </div>
        )}
      </Dialog>

      {/* REQUEST COMP-OFF EARN DIALOG */}
      <Dialog visible={compOffDialog} onHide={() => setCompOffDialog(false)} header="Request Comp-Off Credit (Worked on Holiday / Weekend)" style={{ width: '460px', maxWidth: '94vw' }} modal>
        <form onSubmit={handleCompOffSubmit} className="flex flex-column gap-3 pt-2">
          <div className="flex flex-column gap-2">
            <label className="text-xs font-bold text-800">Worked Holiday / Weekly Off Date *</label>
            <Calendar value={compWorkedDate} onChange={(e) => setCompWorkedDate(e.value)} showIcon dateFormat="M dd, yy" className="w-full" />
          </div>
          <div className="flex flex-column gap-2">
            <label className="text-xs font-bold text-800">Hours Worked (4-7.9h = 0.5d, 8h+ = 1.0d) *</label>
            <InputNumber value={compHours} onValueChange={(e) => setCompHours(e.value)} min={4} max={16} step={0.5} className="w-full" />
          </div>
          <div className="flex flex-column gap-2">
            <label className="text-xs font-bold text-800">Work Summary *</label>
            <InputTextarea value={compReason} onChange={(e) => setCompReason(e.target.value)} rows={3} required placeholder="Production release / on-call deployment..." className="w-full custom-input" />
          </div>
          <div className="flex justify-content-end gap-2">
            <Button type="button" label="Cancel" text severity="secondary" onClick={() => setCompOffDialog(false)} />
            <Button type="submit" label="Submit Comp-Off Request" icon="pi pi-check" loading={compSubmitting} className="btn-primary-emerald p-button-sm" />
          </div>
        </form>
      </Dialog>

      {/* REQUEST WFH DIALOG */}
      <Dialog visible={wfhDialog} onHide={() => setWfhDialog(false)} header="Request Work From Home (WFH)" style={{ width: '460px', maxWidth: '94vw' }} modal>
        <form onSubmit={handleWfhSubmit} className="flex flex-column gap-3 pt-2">
          <div className="grid">
            <div className="col-6 flex flex-column gap-2">
              <label className="text-xs font-bold text-800">Start Date *</label>
              <Calendar value={wfhStart} onChange={(e) => setWfhStart(e.value)} showIcon dateFormat="M dd, yy" className="w-full" />
            </div>
            <div className="col-6 flex flex-column gap-2">
              <label className="text-xs font-bold text-800">End Date *</label>
              <Calendar value={wfhEnd} minDate={wfhStart} onChange={(e) => setWfhEnd(e.value)} showIcon dateFormat="M dd, yy" className="w-full" />
            </div>
          </div>
          <div className="flex flex-column gap-2">
            <label className="text-xs font-bold text-800">Remote Location *</label>
            <InputText value={wfhLocation} onChange={(e) => setWfhLocation(e.target.value)} required className="w-full" />
          </div>
          <div className="flex flex-column gap-2">
            <label className="text-xs font-bold text-800">Reason *</label>
            <InputTextarea value={wfhReason} onChange={(e) => setWfhReason(e.target.value)} rows={3} required className="w-full custom-input" />
          </div>
          <div className="flex justify-content-end gap-2">
            <Button type="button" label="Cancel" text severity="secondary" onClick={() => setWfhDialog(false)} />
            <Button type="submit" label="Submit WFH Request" icon="pi pi-home" loading={wfhSubmitting} className="btn-primary-emerald p-button-sm" />
          </div>
        </form>
      </Dialog>
    </div>
  );
}
