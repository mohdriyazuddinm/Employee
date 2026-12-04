import React, { useState, useRef } from 'react';
import { Card } from 'primereact/card';
import { Button } from 'primereact/button';
import { DataTable } from 'primereact/datatable';
import { Column } from 'primereact/column';
import { Tag } from 'primereact/tag';
import { Dialog } from 'primereact/dialog';
import { Dropdown } from 'primereact/dropdown';
import { InputText } from 'primereact/inputtext';
import { InputNumber } from 'primereact/inputnumber';
import { Calendar } from 'primereact/calendar';
import { FileUpload } from 'primereact/fileupload';
import { Message } from 'primereact/message';
import { submitExpenseClaim } from '../../services/employeeApi.js';
import { formatJoiningDate } from '../../constants/departments.js';

const CLAIM_TYPES = [
  { label: 'Expense Reimbursement', value: 'Reimbursement' },
  { label: 'Travel Requisition', value: 'Travel Requisition' }
];

const CATEGORIES = [
  { label: 'Meals (Cap ₹2,500)', value: 'Meals', cap: 2500 },
  { label: 'Travel (Cap ₹25,000)', value: 'Travel', cap: 25000 },
  { label: 'Lodging (Cap ₹8,000)', value: 'Lodging', cap: 8000 },
  { label: 'Equipment (Cap ₹15,000)', value: 'Equipment', cap: 15000 },
  { label: 'Internet (Cap ₹2,000)', value: 'Internet', cap: 2000 }
];

export default function ExpenseModule({ expenses = [], toast, onRefresh }) {
  const [dialogVisible, setDialogVisible] = useState(false);
  const [claimType, setClaimType] = useState('Reimbursement');
  const [category, setCategory] = useState('Meals');
  const [title, setTitle] = useState('');
  const [destination, setDestination] = useState('');
  const [amount, setAmount] = useState(1200);
  const [expenseDate, setExpenseDate] = useState(new Date());
  const receiptUploadRef = useRef(null);
  const [receiptFile, setReceiptFile] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  const selectedCap = CATEGORIES.find((c) => c.value === category)?.cap || 10000;
  const isOverCap = (amount || 0) > selectedCap;

  const totalClaimed = expenses.reduce((acc, e) => acc + (e.amount || 0), 0);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!title.trim() || !amount) return;
    setSubmitting(true);
    try {
      await submitExpenseClaim({
        claimType,
        category,
        title,
        destination: claimType === 'Travel Requisition' ? destination : '',
        amount,
        expenseDate,
        receiptFile
      });
      toast.current?.show({
        severity: isOverCap ? 'warn' : 'success',
        summary: isOverCap ? 'Submitted with Policy Flag' : 'Claim Submitted',
        detail: isOverCap
          ? 'Amount exceeds standard cap — routed for exception review.'
          : 'Passed automated policy check!',
        life: 4000
      });
      setDialogVisible(false);
      setTitle('');
      setDestination('');
      setReceiptFile(null);
      receiptUploadRef.current?.clear();
      await onRefresh();
    } catch (err) {
      toast.current?.show({ severity: 'error', summary: 'Submission Failed', detail: err.message, life: 4000 });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex flex-column gap-4 animate-fade-up">
      <div className="hrms-page-banner flex flex-wrap align-items-center justify-content-between gap-3">
        <div className="flex align-items-center gap-3">
          <div className="w-3rem h-3rem border-round-xl flex align-items-center justify-content-center theme-logo-box text-white shadow-2">
            <i className="pi pi-receipt text-xl" />
          </div>
          <div>
            <h2 className="m-0 text-xl md:text-2xl font-black text-900">Travel &amp; Expense Claims</h2>
            <p className="m-0 text-xs text-600 mt-1">Travel requisitions, receipt upload &amp; automated reimbursement policy checks</p>
          </div>
        </div>
        <Button label="New Travel / Expense Claim" icon="pi pi-plus" className="btn-primary-emerald p-button-sm" onClick={() => setDialogVisible(true)} />
      </div>

      {/* Balanced Executive KPI Cards */}
      <div className="grid">
        <div className="col-12 sm:col-4">
          <div className="hrms-kpi-card h-full flex align-items-center justify-content-between gap-3">
            <div>
              <span className="text-xs font-bold uppercase text-600">Total Submitted</span>
              <div className="text-3xl font-black theme-soft-text mt-2">₹{totalClaimed.toLocaleString()}</div>
              <span className="text-xs text-500 mt-1 block">{expenses.length} total claim(s)</span>
            </div>
            <span className="w-3rem h-3rem border-round-xl flex align-items-center justify-content-center theme-soft-pill flex-shrink-0">
              <i className="pi pi-wallet text-xl font-bold" />
            </span>
          </div>
        </div>
        <div className="col-12 sm:col-4">
          <div className="hrms-kpi-card h-full flex align-items-center justify-content-between gap-3">
            <div>
              <span className="text-xs font-bold uppercase text-600">Policy Passed</span>
              <div className="text-3xl font-black text-green-600 mt-2">{expenses.filter((e) => e.policyCheckStatus === 'Passed').length}</div>
              <span className="text-xs text-500 mt-1 block">Auto-approved compliance</span>
            </div>
            <span className="w-3rem h-3rem border-round-xl flex align-items-center justify-content-center flex-shrink-0" style={{ background: '#ecfdf5', color: '#047857', border: '1px solid #a7f3d0' }}>
              <i className="pi pi-check-circle text-xl font-bold" />
            </span>
          </div>
        </div>
        <div className="col-12 sm:col-4">
          <div className="hrms-kpi-card h-full flex align-items-center justify-content-between gap-3">
            <div>
              <span className="text-xs font-bold uppercase text-600">Flagged for Review</span>
              <div className="text-3xl font-black text-amber-600 mt-2">{expenses.filter((e) => e.policyCheckStatus === 'Flagged').length}</div>
              <span className="text-xs text-500 mt-1 block">Requires finance exception</span>
            </div>
            <span className="w-3rem h-3rem border-round-xl flex align-items-center justify-content-center flex-shrink-0" style={{ background: '#fffbeb', color: '#b45309', border: '1px solid #fde68a' }}>
              <i className="pi pi-exclamation-triangle text-xl font-bold" />
            </span>
          </div>
        </div>
      </div>

      {/* Claims Table */}
      <Card className="hrms-card">
        <DataTable value={expenses} paginator={expenses.length > 6} rows={6} stripedRows responsiveLayout="scroll" emptyMessage="No travel or expense claims yet.">
          <Column field="claimType" header="Type" body={(r) => <Tag value={r.claimType} className="theme-soft-pill font-bold" />} />
          <Column field="title" header="Title / Purpose" body={(r) => (
            <div>
              <div className="font-bold text-900">{r.title}</div>
              {r.destination && <div className="text-xs text-600 mt-1"><i className="pi pi-map-marker mr-1" />{r.destination}</div>}
            </div>
          )} />
          <Column field="category" header="Category" body={(r) => <span className="font-medium text-700 white-space-nowrap">{r.category}</span>} />
          <Column field="amount" header="Amount" body={(r) => <strong className="white-space-nowrap text-900">₹{r.amount.toLocaleString()}</strong>} sortable />
          <Column field="expenseDate" header="Date" body={(r) => <span className="white-space-nowrap text-700">{formatJoiningDate(r.expenseDate)}</span>} />
          <Column
            header="Policy Check"
            body={(r) => (
              <div className="flex flex-column align-items-start gap-1">
                <Tag value={r.policyCheckStatus} severity={r.policyCheckStatus === 'Passed' ? 'success' : 'warning'} icon={r.policyCheckStatus === 'Passed' ? 'pi pi-check-circle' : 'pi pi-exclamation-triangle'} />
                <span className="text-xs text-500">{r.policyNote}</span>
              </div>
            )}
          />
          <Column
            header="Receipt"
            body={(r) =>
              r.receiptUrl ? (
                <a href={r.receiptUrl} target="_blank" rel="noreferrer" className="text-xs font-bold theme-soft-text no-underline hover:underline white-space-nowrap">
                  <i className="pi pi-paperclip mr-1" />View
                </a>
              ) : (
                <span className="text-xs text-400">—</span>
              )
            }
          />
          <Column field="status" header="Status" body={(r) => <Tag value={r.status} severity={r.status === 'Reimbursed' || r.status === 'Approved' ? 'success' : 'info'} />} />
        </DataTable>
      </Card>

      {/* New Claim Dialog */}
      <Dialog visible={dialogVisible} onHide={() => setDialogVisible(false)} header="Submit Travel Requisition or Expense" style={{ width: '500px', maxWidth: '94vw' }} modal>
        <form onSubmit={handleSubmit} className="flex flex-column gap-3 pt-2">
          <div className="grid">
            <div className="col-12 sm:col-6 flex flex-column gap-2">
              <label className="text-xs font-bold text-800">Request Type</label>
              <Dropdown value={claimType} options={CLAIM_TYPES} onChange={(e) => setClaimType(e.value)} className="w-full" />
            </div>
            <div className="col-12 sm:col-6 flex flex-column gap-2">
              <label className="text-xs font-bold text-800">Category</label>
              <Dropdown value={category} options={CATEGORIES} onChange={(e) => setCategory(e.value)} className="w-full" />
            </div>
          </div>

          <div className="flex flex-column gap-2">
            <label className="text-xs font-bold text-800">Title / Description *</label>
            <InputText value={title} onChange={(e) => setTitle(e.target.value)} required placeholder="e.g. Client Visit Airfare or Team Lunch" className="custom-input" />
          </div>

          {claimType === 'Travel Requisition' && (
            <div className="flex flex-column gap-2">
              <label className="text-xs font-bold text-800">Travel Destination *</label>
              <InputText value={destination} onChange={(e) => setDestination(e.target.value)} required placeholder="e.g. Bengaluru, KA" className="custom-input" />
            </div>
          )}

          <div className="grid">
            <div className="col-6 flex flex-column gap-2">
              <label className="text-xs font-bold text-800">Amount (INR) *</label>
              <InputNumber value={amount} onValueChange={(e) => setAmount(e.value)} mode="currency" currency="INR" locale="en-IN" className="w-full" />
            </div>
            <div className="col-6 flex flex-column gap-2">
              <label className="text-xs font-bold text-800">Date *</label>
              <Calendar value={expenseDate} onChange={(e) => setExpenseDate(e.value)} showIcon dateFormat="M dd, yy" className="w-full" />
            </div>
          </div>

          <Message
            severity={isOverCap ? 'warn' : 'success'}
            text={
              isOverCap
                ? `Policy Check: Exceeds ₹${selectedCap.toLocaleString()} limit for ${category}. Will be flagged for exception review.`
                : `Policy Check Passed: Within ₹${selectedCap.toLocaleString()} limit for ${category}.`
            }
            className="w-full text-xs"
          />

          <div className="flex align-items-center justify-content-between p-2 border-round-xl border-1 theme-card-border" style={{ background: 'var(--theme-subtle-bg)' }}>
            <span className="text-xs font-bold text-800">{receiptFile ? receiptFile.name : 'Upload Receipt (Image / PDF)'}</span>
            <div className="btn-upload-emerald">
              <FileUpload
                ref={receiptUploadRef}
                mode="basic"
                accept="image/*,.pdf"
                maxFileSize={5000000}
                customUpload
                onSelect={(e) => setReceiptFile(e.files?.[0] || null)}
                chooseLabel={receiptFile ? 'Change' : 'Attach Receipt'}
                chooseOptions={{ icon: 'pi pi-paperclip', className: 'p-button-sm' }}
              />
            </div>
          </div>

          <div className="flex justify-content-end gap-2 pt-2">
            <Button type="button" label="Cancel" text severity="secondary" onClick={() => setDialogVisible(false)} />
            <Button type="submit" label="Submit Claim" icon="pi pi-check" loading={submitting} className="btn-primary-emerald p-button-sm" />
          </div>
        </form>
      </Dialog>
    </div>
  );
}
