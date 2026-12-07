import React, { useState, useMemo, useRef } from 'react';
import { Card } from 'primereact/card';
import { Button } from 'primereact/button';
import { DataTable } from 'primereact/datatable';
import { Column } from 'primereact/column';
import { Tag } from 'primereact/tag';
import { Dialog } from 'primereact/dialog';
import { Dropdown } from 'primereact/dropdown';
import { Calendar } from 'primereact/calendar';
import { InputTextarea } from 'primereact/inputtextarea';
import { SelectButton } from 'primereact/selectbutton';
import { FileUpload } from 'primereact/fileupload';
import { Message } from 'primereact/message';
import { ProgressBar } from 'primereact/progressbar';
import { TabView, TabPanel } from 'primereact/tabview';
import { applyLeaveRequest, cancelLeaveRequest } from '../../services/employeeApi.js';
import { formatJoiningDate } from '../../constants/departments.js';

const LEAVE_TYPES = [
  { label: 'Annual Leave', value: 'Annual' },
  { label: 'Planned Leave', value: 'Planned' },
  { label: 'Sick Leave', value: 'Sick' },
  { label: 'Casual Leave', value: 'Casual' },
  { label: 'Maternal Leave', value: 'Maternal' },
  { label: 'Paternal Leave', value: 'Paternal' },
  { label: 'Comp-Off (Compensatory Off)', value: 'Comp-Off' },
  { label: 'Work From Home (WFH)', value: 'WFH' }
];

const SESSION_OPTIONS = [
  { label: 'Full Day', value: 'Full Day' },
  { label: 'First Half', value: 'First Half' },
  { label: 'Second Half', value: 'Second Half' }
];

const DEFAULT_QUOTAS = {
  Annual: 14,
  Planned: 12,
  Sick: 8,
  Casual: 6,
  Maternal: 180,
  Paternal: 15,
  'Comp-Off': 2,
  WFH: 4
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

export default function LeaveModule({
  employee,
  leaves = [],
  holidays = [],
  leaveQuotas = DEFAULT_QUOTAS,
  toast,
  onRefresh
}) {
  const fileUploadRef = useRef(null);
  const [dialogVisible, setDialogVisible] = useState(false);
  const [leaveType, setLeaveType] = useState('Annual');
  const [daySession, setDaySession] = useState('Full Day');
  const [startDate, setStartDate] = useState(new Date());
  const [endDate, setEndDate] = useState(new Date());
  const [reason, setReason] = useState('');
  const [medicalFile, setMedicalFile] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  const quotas = { ...DEFAULT_QUOTAS, ...leaveQuotas };

  const balances = [
    { label: 'Annual Leave', available: employee?.annualLeaveBalance ?? quotas.Annual, total: quotas.Annual, icon: 'pi-sun' },
    { label: 'Planned Leave', available: employee?.plannedLeaveBalance ?? quotas.Planned, total: quotas.Planned, icon: 'pi-calendar-plus' },
    { label: 'Sick Leave', available: employee?.sickLeaveBalance ?? quotas.Sick, total: quotas.Sick, icon: 'pi-heart' },
    { label: 'Casual Leave', available: employee?.casualLeaveBalance ?? quotas.Casual, total: quotas.Casual, icon: 'pi-briefcase' },
    { label: 'Maternal Leave', available: employee?.maternalLeaveBalance ?? quotas.Maternal, total: quotas.Maternal, icon: 'pi-star' },
    { label: 'Paternal Leave', available: employee?.paternalLeaveBalance ?? quotas.Paternal, total: quotas.Paternal, icon: 'pi-users' },
    { label: 'Comp-Off', available: employee?.compOffBalance ?? quotas['Comp-Off'], total: quotas['Comp-Off'], icon: 'pi-clock' },
    { label: 'WFH Quota', available: employee?.wfhBalance ?? quotas.WFH, total: quotas.WFH, icon: 'pi-home' }
  ];

  // Disabled dates array for PrimeReact Calendar so company holidays are disabled in the picker
  const holidayDates = useMemo(
    () => holidays.map((h) => new Date(`${h.date}T00:00:00`)),
    [holidays]
  );

  const startYmd = toLocalYmd(startDate);
  const endYmd = daySession === 'Full Day' ? toLocalYmd(endDate) : startYmd;

  const overlappingHoliday = useMemo(() => {
    if (!startYmd || !endYmd) return null;
    return holidays.find((h) => h.date >= startYmd && h.date <= endYmd) || null;
  }, [holidays, startYmd, endYmd]);

  const computedDays = useMemo(() => {
    if (!startYmd || !endYmd || endYmd < startYmd) return 0;
    if (daySession === 'First Half' || daySession === 'Second Half') return 0.5;
    const s = new Date(`${startYmd}T12:00:00.000Z`);
    const e = new Date(`${endYmd}T12:00:00.000Z`);
    return Math.round((e - s) / (1000 * 60 * 60 * 24)) + 1;
  }, [startYmd, endYmd, daySession]);

  const needsMedicalDoc = leaveType === 'Sick' && computedDays > 2;

  const handleSessionChange = (val) => {
    if (!val) return;
    setDaySession(val);
    if (val !== 'Full Day' && startDate) {
      setEndDate(startDate);
    }
  };

  const resetForm = () => {
    setLeaveType('Annual');
    setDaySession('Full Day');
    setStartDate(new Date());
    setEndDate(new Date());
    setReason('');
    setMedicalFile(null);
    fileUploadRef.current?.clear();
  };

  const handleApply = async (e) => {
    e.preventDefault();
    if (!reason.trim()) return;

    if (overlappingHoliday) {
      toast.current?.show({
        severity: 'error',
        summary: 'Holiday Selected',
        detail: `Cannot apply leave on ${overlappingHoliday.name} (${overlappingHoliday.date}).`,
        life: 4500
      });
      return;
    }

    if (needsMedicalDoc && !medicalFile) {
      toast.current?.show({
        severity: 'warn',
        summary: 'Medical Document Required',
        detail: 'Please upload a medical certificate for Sick Leave exceeding 2 days.',
        life: 4500
      });
      return;
    }

    setSubmitting(true);
    try {
      await applyLeaveRequest({
        leaveType,
        daySession,
        startDate: startDate.toISOString(),
        endDate: (daySession === 'Full Day' ? endDate : startDate).toISOString(),
        startDateLabel: startYmd,
        endDateLabel: endYmd,
        reason,
        medicalFile
      });
      toast.current?.show({
        severity: 'success',
        summary: 'Request Submitted',
        detail: `${leaveType} (${daySession} • ${computedDays} d) logged cleanly.`,
        life: 3500
      });
      setDialogVisible(false);
      resetForm();
      await onRefresh();
    } catch (err) {
      toast.current?.show({ severity: 'error', summary: 'Request Failed', detail: err.message, life: 4500 });
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancel = async (row) => {
    try {
      await cancelLeaveRequest(row.id);
      toast.current?.show({ severity: 'info', summary: 'Cancelled', detail: 'Leave cancelled & balance restored.', life: 3000 });
      await onRefresh();
    } catch (err) {
      toast.current?.show({ severity: 'error', summary: 'Cancel Failed', detail: err.message, life: 4000 });
    }
  };

  const statusSeverity = (status) =>
    status === 'Approved' ? 'success' : status === 'Rejected' ? 'danger' : 'warning';

  return (
    <div className="flex flex-column gap-4 animate-fade-up">
      {/* Banner Header */}
      <div className="hrms-page-banner flex flex-wrap align-items-center justify-content-between gap-3">
        <div className="flex align-items-center gap-3">
          <div className="hrms-banner-icon">
            <i className="pi pi-calendar-times text-xl" />
          </div>
          <div>
            <h2 className="m-0 text-xl md:text-2xl font-black text-900">Leave &amp; Time Off</h2>
            <p className="m-0 text-xs text-600 mt-1">
              Total &amp; Available balances, Planned/Maternal/Paternal/Sick leaves, First/Second Half options &amp; holiday checks
            </p>
          </div>
        </div>
        <Button
          label="Apply Leave / Comp-Off / WFH"
          icon="pi pi-plus"
          className="btn-primary-emerald p-button-sm"
          onClick={() => setDialogVisible(true)}
        />
      </div>

      {/* 8 Leave Balance Cards (Showing BOTH Available & Total Balance) */}
      <div className="grid">
        {balances.map((b) => {
          const pct = b.total > 0 ? Math.min(100, Math.round((b.available / b.total) * 100)) : 0;
          return (
            <div key={b.label} className="col-12 sm:col-6 lg:col-3">
              <div className="hrms-kpi-card h-full flex flex-column justify-content-between gap-2">
                <div className="flex align-items-start justify-content-between gap-2">
                  <div>
                    <div className="text-xs font-bold text-600 uppercase">{b.label}</div>
                    <div className="flex align-items-baseline gap-2 mt-2">
                      <span className="text-2xl font-black theme-soft-text">{b.available} d</span>
                      <span className="text-xs text-500 font-semibold">available</span>
                    </div>
                  </div>
                  <span className="w-2rem h-2rem border-round-lg flex align-items-center justify-content-center theme-soft-pill flex-shrink-0">
                    <i className={`pi ${b.icon} text-sm font-bold`} />
                  </span>
                </div>
                <div>
                  <ProgressBar value={pct} showValue={false} style={{ height: '5px' }} />
                  <div className="flex justify-content-between text-xs text-500 mt-1">
                    <span>Total Quota: <strong>{b.total} d</strong></span>
                    <span>Used: <strong>{Math.max(0, +(b.total - b.available).toFixed(1))} d</strong></span>
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Tabs: Approvals Tracker & Holiday Calendar */}
      <Card className="hrms-card">
        <TabView>
          <TabPanel header="Approval Tracker" leftIcon="pi pi-list mr-2">
            <DataTable value={leaves} paginator={leaves.length > 6} rows={6} stripedRows responsiveLayout="scroll" emptyMessage="No leave requests yet.">
              <Column
                field="leaveType"
                header="Type & Session"
                body={(r) => (
                  <div className="flex flex-column align-items-start gap-1">
                    <Tag value={r.leaveType} className="theme-soft-pill font-bold" />
                    <span className="text-xs text-500 font-semibold">{r.daySession || 'Full Day'}</span>
                  </div>
                )}
                sortable
              />
              <Column header="Period" body={(r) => <span className="white-space-nowrap text-700 font-medium">{formatJoiningDate(r.startDate)} → {formatJoiningDate(r.endDate)}</span>} />
              <Column field="days" header="Days" body={(r) => <strong className="white-space-nowrap">{r.days} d</strong>} sortable />
              <Column field="reason" header="Reason" />
              <Column
                header="Medical Doc"
                body={(r) =>
                  r.medicalDocumentUrl ? (
                    <a
                      href={r.medicalDocumentUrl}
                      download={r.medicalDocumentName || 'medical-document'}
                      target="_blank"
                      rel="noreferrer"
                      className="text-xs font-bold theme-accent-text white-space-nowrap"
                    >
                      <i className="pi pi-file-pdf mr-1" />View Doc
                    </a>
                  ) : (
                    <span className="text-xs text-400">—</span>
                  )
                }
              />
              <Column field="approverName" header="Approver" body={(r) => <span className="white-space-nowrap">{r.approverName}</span>} />
              <Column field="status" header="Status" body={(r) => <Tag value={r.status} severity={statusSeverity(r.status)} />} sortable />
              <Column
                header="Action"
                body={(r) =>
                  r.status === 'Pending' && (
                    <Button
                      icon="pi pi-times"
                      label="Cancel"
                      size="small"
                      text
                      severity="danger"
                      onClick={() => handleCancel(r)}
                    />
                  )
                }
              />
            </DataTable>
          </TabPanel>

          <TabPanel header="Company Holiday Calendar" leftIcon="pi pi-calendar mr-2">
            <DataTable value={holidays} stripedRows responsiveLayout="scroll">
              <Column field="date" header="Date" body={(r) => <strong className="white-space-nowrap">{formatJoiningDate(r.date)}</strong>} sortable />
              <Column field="day" header="Day" />
              <Column field="name" header="Holiday" body={(r) => <span className="font-bold text-900">{r.name}</span>} />
              <Column field="type" header="Category" body={(r) => <Tag value={r.type} severity={r.type.includes('Public') || r.type.includes('National') ? 'success' : 'info'} />} />
              <Column field="location" header="Location" />
            </DataTable>
          </TabPanel>
        </TabView>
      </Card>

      {/* Apply Leave Dialog */}
      <Dialog
        visible={dialogVisible}
        onHide={() => setDialogVisible(false)}
        header="Apply for Leave, Comp-Off or WFH"
        style={{ width: '520px', maxWidth: '94vw' }}
        modal
      >
        <form onSubmit={handleApply} className="flex flex-column gap-3 pt-2">
          <div className="flex flex-column gap-2">
            <label className="text-xs font-bold text-800">Leave Type *</label>
            <Dropdown value={leaveType} options={LEAVE_TYPES} onChange={(e) => setLeaveType(e.value)} className="w-full" />
          </div>

          <div className="flex flex-column gap-2">
            <label className="text-xs font-bold text-800">Day Session Option *</label>
            <SelectButton
              value={daySession}
              options={SESSION_OPTIONS}
              onChange={(e) => handleSessionChange(e.value)}
            />
          </div>

          <div className="grid">
            <div className="col-6 flex flex-column gap-2">
              <label className="text-xs font-bold text-800">Start Date *</label>
              <Calendar
                value={startDate}
                disabledDates={holidayDates}
                onChange={(e) => {
                  const val = e.value;
                  setStartDate(val);
                  if (daySession !== 'Full Day' || (val && endDate && val > endDate)) {
                    setEndDate(val);
                  }
                }}
                showIcon
                dateFormat="M dd, yy"
                className="w-full"
              />
            </div>
            <div className="col-6 flex flex-column gap-2">
              <label className="text-xs font-bold text-800">End Date *</label>
              <Calendar
                value={daySession === 'Full Day' ? endDate : startDate}
                disabled={daySession !== 'Full Day'}
                disabledDates={holidayDates}
                onChange={(e) => setEndDate(e.value)}
                minDate={startDate}
                showIcon
                dateFormat="M dd, yy"
                className="w-full"
              />
            </div>
          </div>

          {/* Calculated Days Pill */}
          <div className="p-2 border-round-lg theme-soft-pill text-xs flex align-items-center justify-content-between">
            <span>
              Selected Duration: <strong>{computedDays} day(s)</strong> ({daySession})
            </span>
            <span>Company holidays blocked</span>
          </div>

          {/* Holiday Conflict Blocker Message */}
          {overlappingHoliday && (
            <Message
              severity="error"
              text={`Holiday Blocked: ${overlappingHoliday.name} (${overlappingHoliday.date}). Leave cannot be applied on a holiday.`}
              className="w-full text-xs"
            />
          )}

          {/* Mandatory Medical Document Upload for Sick Leave > 2 days */}
          {needsMedicalDoc && (
            <div className="p-3 border-round-xl bg-amber-50 border-1 border-amber-300 flex flex-column gap-2">
              <div className="text-xs font-bold text-amber-900 flex align-items-center gap-2">
                <i className="pi pi-file-pdf" />
                <span>Medical Document Required (Sick Leave &gt; 2 days) *</span>
              </div>
              <div className="text-xs text-700">
                Attach a doctor&apos;s prescription or medical certificate (PDF, JPG, PNG, WEBP up to 5MB) for approval.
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
                {medicalFile && (
                  <Tag value={medicalFile.name} severity="success" />
                )}
              </div>
            </div>
          )}

          <div className="flex flex-column gap-2">
            <label className="text-xs font-bold text-800">Reason *</label>
            <InputTextarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              rows={3}
              required
              placeholder="Enter details for manager approval..."
              className="w-full custom-input"
            />
          </div>

          <div className="flex justify-content-end gap-2 pt-2">
            <Button type="button" label="Cancel" text severity="secondary" onClick={() => setDialogVisible(false)} />
            <Button
              type="submit"
              label="Submit Request"
              icon="pi pi-send"
              loading={submitting}
              disabled={submitting || Boolean(overlappingHoliday) || (needsMedicalDoc && !medicalFile)}
              className="btn-primary-emerald p-button-sm"
            />
          </div>
        </form>
      </Dialog>
    </div>
  );
}
