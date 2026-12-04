import React, { useState } from 'react';
import { Card } from 'primereact/card';
import { Button } from 'primereact/button';
import { DataTable } from 'primereact/datatable';
import { Column } from 'primereact/column';
import { Tag } from 'primereact/tag';
import { Dialog } from 'primereact/dialog';
import { Dropdown } from 'primereact/dropdown';
import { InputText } from 'primereact/inputtext';
import { InputTextarea } from 'primereact/inputtextarea';
import { TabView, TabPanel } from 'primereact/tabview';
import { createSupportTicket, updateSupportTicket } from '../../services/employeeApi.js';
import { formatJoiningDate } from '../../constants/departments.js';

const TICKET_DEPTS = [
  { label: 'IT Support Desk', value: 'IT' },
  { label: 'HR / People Operations', value: 'HR' },
  { label: 'Finance & Payroll', value: 'Finance' }
];

const PRIORITIES = [
  { label: 'Low', value: 'Low' },
  { label: 'Medium', value: 'Medium' },
  { label: 'High', value: 'High' },
  { label: 'Urgent', value: 'Urgent' }
];

export default function TicketsModule({ tickets = [], toast, onRefresh }) {
  const [dialogVisible, setDialogVisible] = useState(false);
  const [department, setDepartment] = useState('IT');
  const [priority, setPriority] = useState('Medium');
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleRaise = async (e) => {
    e.preventDefault();
    if (!subject.trim() || !description.trim()) return;
    setSubmitting(true);
    try {
      await createSupportTicket({ department, priority, subject, description });
      toast.current?.show({ severity: 'success', summary: 'Ticket Raised', detail: `Routed to ${department} Service Desk.`, life: 3500 });
      setDialogVisible(false);
      setSubject('');
      setDescription('');
      await onRefresh();
    } catch (err) {
      toast.current?.show({ severity: 'error', summary: 'Error', detail: err.message, life: 4000 });
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleStatus = async (row) => {
    const nextStatus = row.status === 'Resolved' ? 'Open' : 'Resolved';
    try {
      await updateSupportTicket(row.id, { status: nextStatus });
      toast.current?.show({ severity: 'info', summary: 'Ticket Updated', detail: `${row.ticketNumber} marked ${nextStatus}.`, life: 2500 });
      await onRefresh();
    } catch (err) {
      toast.current?.show({ severity: 'error', summary: 'Update Failed', detail: err.message, life: 4000 });
    }
  };

  const renderTable = (list) => (
    <DataTable value={list} paginator={list.length > 6} rows={6} stripedRows responsiveLayout="scroll" emptyMessage="No tickets in this queue.">
      <Column field="ticketNumber" header="Ticket #" body={(r) => <strong className="theme-soft-text white-space-nowrap">{r.ticketNumber}</strong>} />
      <Column field="department" header="Desk" body={(r) => <Tag value={r.department} className="theme-soft-pill font-bold" />} />
      <Column field="subject" header="Subject" body={(r) => (
        <div>
          <div className="font-bold text-900">{r.subject}</div>
          <div className="text-xs text-600">{r.description}</div>
        </div>
      )} />
      <Column field="priority" header="Priority" body={(r) => <Tag value={r.priority} severity={r.priority === 'Urgent' || r.priority === 'High' ? 'danger' : 'info'} />} />
      <Column field="assignedTeam" header="Assigned Team" body={(r) => <span className="white-space-nowrap">{r.assignedTeam}</span>} />
      <Column field="createdAt" header="Created" body={(r) => <span className="white-space-nowrap">{formatJoiningDate(r.createdAt)}</span>} />
      <Column field="status" header="Status" body={(r) => <Tag value={r.status} severity={r.status === 'Resolved' ? 'success' : 'warning'} />} />
      <Column
        header="Action"
        body={(r) => (
          <Button
            label={r.status === 'Resolved' ? 'Reopen' : 'Mark Resolved'}
            size="small"
            outlined
            className="theme-btn-outlined white-space-nowrap"
            onClick={() => handleToggleStatus(r)}
          />
        )}
      />
    </DataTable>
  );

  return (
    <div className="flex flex-column gap-4 animate-fade-up">
      <div className="hrms-page-banner">
        <div className="flex align-items-center gap-3">
          <div className="hrms-banner-icon">
            <i className="pi pi-ticket text-xl" />
          </div>
          <div>
            <h2 className="m-0 text-2xl font-black text-900">HR, IT &amp; Finance Helpdesk</h2>
            <p className="m-0 text-xs text-600 mt-1">Raise service requests across HR, IT Infrastructure &amp; Finance/Payroll desks</p>
          </div>
        </div>
        <Button label="Raise Support Ticket" icon="pi pi-plus" className="btn-primary-emerald p-button-sm" onClick={() => setDialogVisible(true)} />
      </div>

      <Card className="hrms-card">
        <TabView>
          <TabPanel header={`All Tickets (${tickets.length})`} leftIcon="pi pi-ticket mr-2">
            {renderTable(tickets)}
          </TabPanel>
          <TabPanel header="HR Desk" leftIcon="pi pi-users mr-2">
            {renderTable(tickets.filter((t) => t.department === 'HR'))}
          </TabPanel>
          <TabPanel header="IT Desk" leftIcon="pi pi-desktop mr-2">
            {renderTable(tickets.filter((t) => t.department === 'IT'))}
          </TabPanel>
          <TabPanel header="Finance Desk" leftIcon="pi pi-wallet mr-2">
            {renderTable(tickets.filter((t) => t.department === 'Finance'))}
          </TabPanel>
        </TabView>
      </Card>

      <Dialog visible={dialogVisible} onHide={() => setDialogVisible(false)} header="Raise Helpdesk Ticket" style={{ width: '480px', maxWidth: '94vw' }} modal>
        <form onSubmit={handleRaise} className="flex flex-column gap-3 pt-2">
          <div className="grid">
            <div className="col-6 flex flex-column gap-2">
              <label className="text-xs font-bold text-800">Support Desk *</label>
              <Dropdown value={department} options={TICKET_DEPTS} onChange={(e) => setDepartment(e.value)} className="w-full" />
            </div>
            <div className="col-6 flex flex-column gap-2">
              <label className="text-xs font-bold text-800">Priority</label>
              <Dropdown value={priority} options={PRIORITIES} onChange={(e) => setPriority(e.value)} className="w-full" />
            </div>
          </div>
          <div className="flex flex-column gap-2">
            <label className="text-xs font-bold text-800">Subject *</label>
            <InputText value={subject} onChange={(e) => setSubject(e.target.value)} required placeholder="e.g. Form 16 Query / Laptop Upgrade" className="custom-input" />
          </div>
          <div className="flex flex-column gap-2">
            <label className="text-xs font-bold text-800">Description *</label>
            <InputTextarea value={description} onChange={(e) => setDescription(e.target.value)} rows={4} required placeholder="Describe your request clearly..." className="custom-input" />
          </div>
          <div className="flex justify-content-end gap-2 pt-2">
            <Button type="button" label="Cancel" text severity="secondary" onClick={() => setDialogVisible(false)} />
            <Button type="submit" label="Submit Ticket" icon="pi pi-send" loading={submitting} className="btn-primary-emerald p-button-sm" />
          </div>
        </form>
      </Dialog>
    </div>
  );
}
