import React, { useState } from 'react';
import { Card } from 'primereact/card';
import { Button } from 'primereact/button';
import { DataTable } from 'primereact/datatable';
import { Column } from 'primereact/column';
import { Tag } from 'primereact/tag';
import { Dialog } from 'primereact/dialog';
import { Dropdown } from 'primereact/dropdown';
import { Calendar } from 'primereact/calendar';
import { InputTextarea } from 'primereact/inputtextarea';
import { TabView, TabPanel } from 'primereact/tabview';
import { applyLeaveRequest, cancelLeaveRequest } from '../../services/employeeApi.js';
import { formatJoiningDate } from '../../constants/departments.js';

const LEAVE_TYPES = [
  { label: 'Annual Leave', value: 'Annual' },
  { label: 'Sick Leave', value: 'Sick' },
  { label: 'Casual Leave', value: 'Casual' },
  { label: 'Comp-Off (Compensatory Off)', value: 'Comp-Off' },
  { label: 'Work From Home (WFH)', value: 'WFH' }
];

export default function LeaveModule({ employee, leaves = [], holidays = [], toast, onRefresh }) {
  const [dialogVisible, setDialogVisible] = useState(false);
  const [leaveType, setLeaveType] = useState('Annual');
  const [startDate, setStartDate] = useState(new Date());
  const [endDate, setEndDate] = useState(new Date());
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const balances = [
    { label: 'Annual Leave', value: employee?.annualLeaveBalance ?? 14, icon: 'pi-sun' },
    { label: 'Sick Leave', value: employee?.sickLeaveBalance ?? 8, icon: 'pi-heart' },
    { label: 'Casual Leave', value: employee?.casualLeaveBalance ?? 6, icon: 'pi-briefcase' },
    { label: 'Comp-Off', value: employee?.compOffBalance ?? 2, icon: 'pi-clock' },
    { label: 'WFH Quota', value: employee?.wfhBalance ?? 4, icon: 'pi-home' }
  ];

  const handleApply = async (e) => {
    e.preventDefault();
    if (!reason.trim()) return;
    setSubmitting(true);
    try {
      await applyLeaveRequest({
        leaveType,
        startDate: startDate.toISOString(),
        endDate: endDate.toISOString(),
        reason
      });
      toast.current?.show({
        severity: 'success',
        summary: 'Request Submitted',
        detail: `${leaveType} request logged cleanly.`,
        life: 3500
      });
      setDialogVisible(false);
      setReason('');
      await onRefresh();
    } catch (err) {
      toast.current?.show({ severity: 'error', summary: 'Request Failed', detail: err.message, life: 4000 });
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
          <div className="w-3rem h-3rem border-round-xl flex align-items-center justify-content-center theme-logo-box text-white shadow-2">
            <i className="pi pi-calendar-times text-xl" />
          </div>
          <div>
            <h2 className="m-0 text-xl md:text-2xl font-black text-900">Leave &amp; Time Off</h2>
            <p className="m-0 text-xs text-600 mt-1">Manage leave balances, comp-off, WFH, holiday calendar &amp; approvals</p>
          </div>
        </div>
        <Button
          label="Apply Leave / Comp-Off / WFH"
          icon="pi pi-plus"
          className="btn-primary-emerald p-button-sm"
          onClick={() => setDialogVisible(true)}
        />
      </div>

      {/* 5 Balance Cards */}
      <div className="grid">
        {balances.map((b) => (
          <div key={b.label} className="col-6 sm:col-4 lg:col">
            <div className="hrms-kpi-card h-full flex align-items-center justify-content-between gap-2">
              <div>
                <div className="text-xs font-bold text-600 uppercase">{b.label}</div>
                <div className="text-2xl font-black theme-soft-text mt-2">{b.value} d</div>
              </div>
              <span className="w-2rem h-2rem border-round-lg flex align-items-center justify-content-center theme-soft-pill flex-shrink-0">
                <i className={`pi ${b.icon} text-sm font-bold`} />
              </span>
            </div>
          </div>
        ))}
      </div>

      {/* Tabs: Approvals Tracker & Holiday Calendar */}
      <Card className="hrms-card">
        <TabView>
          <TabPanel header="Approval Tracker" leftIcon="pi pi-list mr-2">
            <DataTable value={leaves} paginator={leaves.length > 6} rows={6} stripedRows responsiveLayout="scroll" emptyMessage="No leave requests yet.">
              <Column field="leaveType" header="Type" body={(r) => <Tag value={r.leaveType} className="theme-soft-pill font-bold" />} sortable />
              <Column header="Period" body={(r) => <span className="white-space-nowrap text-700 font-medium">{formatJoiningDate(r.startDate)} → {formatJoiningDate(r.endDate)}</span>} />
              <Column field="days" header="Days" body={(r) => <strong className="white-space-nowrap">{r.days} d</strong>} sortable />
              <Column field="reason" header="Reason" />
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
        style={{ width: '480px', maxWidth: '94vw' }}
        modal
      >
        <form onSubmit={handleApply} className="flex flex-column gap-3 pt-2">
          <div className="flex flex-column gap-2">
            <label className="text-xs font-bold text-800">Request Type *</label>
            <Dropdown value={leaveType} options={LEAVE_TYPES} onChange={(e) => setLeaveType(e.value)} className="w-full" />
          </div>
          <div className="grid">
            <div className="col-6 flex flex-column gap-2">
              <label className="text-xs font-bold text-800">Start Date *</label>
              <Calendar
                value={startDate}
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
            <div className="col-6 flex flex-column gap-2">
              <label className="text-xs font-bold text-800">End Date *</label>
              <Calendar value={endDate} onChange={(e) => setEndDate(e.value)} minDate={startDate} showIcon dateFormat="M dd, yy" className="w-full" />
            </div>
          </div>
          <div className="flex flex-column gap-2">
            <label className="text-xs font-bold text-800">Reason *</label>
            <InputTextarea value={reason} onChange={(e) => setReason(e.target.value)} rows={3} required placeholder="Enter details for manager approval..." className="w-full custom-input" />
          </div>
          <div className="flex justify-content-end gap-2 pt-2">
            <Button type="button" label="Cancel" text severity="secondary" onClick={() => setDialogVisible(false)} />
            <Button type="submit" label="Submit Request" icon="pi pi-send" loading={submitting} className="btn-primary-emerald p-button-sm" />
          </div>
        </form>
      </Dialog>
    </div>
  );
}
