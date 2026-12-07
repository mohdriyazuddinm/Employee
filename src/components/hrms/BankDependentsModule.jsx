import React, { useState, useEffect } from 'react';
import { Card } from 'primereact/card';
import { InputText } from 'primereact/inputtext';
import { Dropdown } from 'primereact/dropdown';
import { Calendar } from 'primereact/calendar';
import { Checkbox } from 'primereact/checkbox';
import { Button } from 'primereact/button';
import { DataTable } from 'primereact/datatable';
import { Column } from 'primereact/column';
import { Tag } from 'primereact/tag';
import { Dialog } from 'primereact/dialog';
import { updateBankDetails, addDependent, deleteDependent } from '../../services/employeeApi.js';
import { formatJoiningDate } from '../../constants/departments.js';

const RELATIONSHIP_OPTIONS = [
  'Spouse',
  'Father',
  'Mother',
  'Son',
  'Daughter',
  'Sibling',
  'Others'
];

export function maskAccountNumber(acc = '') {
  const clean = String(acc || '');
  if (!clean) return '—';
  if (clean.length <= 4) return clean;
  return `${'•'.repeat(Math.max(4, clean.length - 4))}${clean.slice(-4)}`;
}

export default function BankDependentsModule({ employee, dependents = [], toast, onRefresh }) {
  const [bankHolder, setBankHolder] = useState(employee?.bankAccountHolder || employee?.name || '');
  const [bankName, setBankName] = useState(employee?.bankName || '');
  const [bankAccountNumber, setBankAccountNumber] = useState(employee?.bankAccountNumber || '');
  const [bankIfsc, setBankIfsc] = useState(employee?.bankIfsc || '');
  const [savingBank, setSavingBank] = useState(false);
  const [showFullAccount, setShowFullAccount] = useState(false);

  const [depDialogVisible, setDepDialogVisible] = useState(false);
  const [depName, setDepName] = useState('');
  const [depRelation, setDepRelation] = useState('Spouse');
  const [depDob, setDepDob] = useState(null);
  const [depPhone, setDepPhone] = useState('');
  const [depInsured, setDepInsured] = useState(true);
  const [savingDep, setSavingDep] = useState(false);

  useEffect(() => {
    setBankHolder(employee?.bankAccountHolder || employee?.name || '');
    setBankName(employee?.bankName || '');
    setBankAccountNumber(employee?.bankAccountNumber || '');
    setBankIfsc(employee?.bankIfsc || '');
  }, [employee]);

  const hasBankSetup = Boolean(employee?.bankName && employee?.bankAccountNumber && employee?.bankIfsc);
  const insuredCount = dependents.filter((d) => d.coveredInInsurance).length;

  const handleSaveBank = async (e) => {
    e.preventDefault();
    setSavingBank(true);
    try {
      await updateBankDetails({
        bankAccountHolder: bankHolder,
        bankName,
        bankAccountNumber,
        bankIfsc: bankIfsc.trim().toUpperCase()
      });
      toast.current?.show({
        severity: 'success',
        summary: 'Bank Details Saved',
        detail: `${bankName.trim()} account updated for direct salary deposit.`,
        life: 3500
      });
      await onRefresh();
    } catch (err) {
      toast.current?.show({
        severity: 'error',
        summary: 'Invalid Bank Details',
        detail: err.message,
        life: 4500
      });
    } finally {
      setSavingBank(false);
    }
  };

  const handleAddDependent = async (e) => {
    e.preventDefault();
    setSavingDep(true);
    try {
      await addDependent({
        name: depName,
        relationship: depRelation,
        dateOfBirth: depDob ? depDob.toISOString() : null,
        phone: depPhone,
        coveredInInsurance: depInsured
      });
      toast.current?.show({
        severity: 'success',
        summary: 'Dependent Added',
        detail: `${depName.trim()} (${depRelation}) added to your family profile.`,
        life: 3500
      });
      setDepDialogVisible(false);
      setDepName('');
      setDepRelation('Spouse');
      setDepDob(null);
      setDepPhone('');
      setDepInsured(true);
      await onRefresh();
    } catch (err) {
      toast.current?.show({
        severity: 'error',
        summary: 'Could Not Add Dependent',
        detail: err.message,
        life: 4500
      });
    } finally {
      setSavingDep(false);
    }
  };

  const handleDeleteDependent = async (dep) => {
    try {
      await deleteDependent(dep.id);
      toast.current?.show({
        severity: 'info',
        summary: 'Dependent Removed',
        detail: `${dep.name} removed from dependents.`,
        life: 3000
      });
      await onRefresh();
    } catch (err) {
      toast.current?.show({ severity: 'error', summary: 'Delete Failed', detail: err.message, life: 4000 });
    }
  };

  return (
    <div className="flex flex-column gap-4 animate-fade-up">
      {/* Banner */}
      <div className="hrms-page-banner">
        <div className="flex align-items-center gap-3">
          <div className="hrms-banner-icon">
            <i className="pi pi-id-card text-xl" />
          </div>
          <div>
            <h2 className="m-0 text-2xl font-black text-900">Bank Details &amp; Family Dependents</h2>
            <p className="m-0 text-xs text-600 mt-1">
              Manage your salary direct-deposit bank account &amp; register family dependents for group insurance
            </p>
          </div>
        </div>
        <Button
          label="Add Dependent"
          icon="pi pi-user-plus"
          className="btn-primary-emerald p-button-sm"
          onClick={() => setDepDialogVisible(true)}
        />
      </div>

      {/* Top KPI Cards */}
      <div className="grid">
        <div className="col-12 md:col-6">
          <div className="hrms-kpi-card h-full flex align-items-center justify-content-between gap-3">
            <div className="min-w-0">
              <span className="text-xs font-bold uppercase text-600">Salary Bank Account</span>
              <div className="text-2xl font-black text-900 mt-2 flex align-items-center gap-2 flex-wrap">
                <span>{hasBankSetup ? employee.bankName : 'Not Configured'}</span>
                <Tag
                  value={hasBankSetup ? 'Verified' : 'Action Needed'}
                  severity={hasBankSetup ? 'success' : 'warning'}
                />
              </div>
              <div className="text-xs text-600 mt-1 flex align-items-center gap-2">
                {hasBankSetup ? (
                  <>
                    <span>
                      A/C:{' '}
                      <strong>
                        {showFullAccount
                          ? employee.bankAccountNumber
                          : maskAccountNumber(employee.bankAccountNumber)}
                      </strong>{' '}
                      &bull; IFSC: <strong>{employee.bankIfsc}</strong>
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowFullAccount((v) => !v)}
                      className="border-none bg-transparent cursor-pointer theme-accent-text p-0"
                      title={showFullAccount ? 'Hide Account Number' : 'Show Full Account Number'}
                    >
                      <i className={`pi ${showFullAccount ? 'pi-eye-slash' : 'pi-eye'} text-xs`} />
                    </button>
                  </>
                ) : (
                  <span>Add your Bank Name, Account Number &amp; IFSC below for payroll</span>
                )}
              </div>
            </div>
            <div className="w-3rem h-3rem border-round-xl flex align-items-center justify-content-center theme-soft-pill flex-shrink-0">
              <i className="pi pi-building text-xl font-bold" />
            </div>
          </div>
        </div>

        <div className="col-12 md:col-6">
          <div className="hrms-kpi-card h-full flex align-items-center justify-content-between gap-3">
            <div>
              <span className="text-xs font-bold uppercase text-600">Family Dependents</span>
              <div className="text-3xl font-black theme-soft-text mt-2">{dependents.length}</div>
              <span className="text-xs text-500 mt-1 block">
                {insuredCount} covered under Employee Group Health Policy
              </span>
            </div>
            <div className="w-3rem h-3rem border-round-xl flex align-items-center justify-content-center theme-soft-pill flex-shrink-0">
              <i className="pi pi-users text-xl font-bold" />
            </div>
          </div>
        </div>
      </div>

      {/* Bank Details Form + Dependents Table */}
      <div className="grid">
        <div className="col-12 lg:col-5">
          <Card className="hrms-card h-full">
            <div className="flex align-items-center gap-2 mb-3">
              <i className="pi pi-credit-card theme-accent-text text-lg" />
              <h3 className="m-0 text-lg font-extrabold text-900">Direct Deposit Bank Details</h3>
            </div>
            <form onSubmit={handleSaveBank} className="flex flex-column gap-3">
              <div>
                <label className="text-xs font-bold text-700 block mb-1">Account Holder Name</label>
                <InputText
                  value={bankHolder}
                  onChange={(e) => setBankHolder(e.target.value)}
                  placeholder="Name as on bank passbook"
                  className="w-full custom-input"
                  required
                />
              </div>
              <div>
                <label className="text-xs font-bold text-700 block mb-1">Bank Name *</label>
                <InputText
                  value={bankName}
                  onChange={(e) => setBankName(e.target.value)}
                  placeholder="e.g. HDFC Bank, ICICI Bank, SBI"
                  className="w-full custom-input"
                  required
                />
              </div>
              <div>
                <label className="text-xs font-bold text-700 block mb-1">Account Number *</label>
                <InputText
                  value={bankAccountNumber}
                  onChange={(e) => setBankAccountNumber(e.target.value.replace(/[^0-9]/g, ''))}
                  placeholder="Enter 6–22 digit account number"
                  className="w-full custom-input"
                  maxLength={22}
                  required
                />
              </div>
              <div>
                <label className="text-xs font-bold text-700 block mb-1">IFSC Code *</label>
                <InputText
                  value={bankIfsc}
                  onChange={(e) => setBankIfsc(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
                  placeholder="e.g. HDFC0001234"
                  className="w-full custom-input"
                  maxLength={11}
                  required
                />
                <small className="text-500 text-xs block mt-1">11-character Indian Financial System Code (e.g. SBIN0004567)</small>
              </div>
              <Button
                type="submit"
                label={hasBankSetup ? 'Update Bank Details' : 'Save Bank Details'}
                icon="pi pi-check"
                loading={savingBank}
                className="btn-primary-emerald mt-1"
              />
            </form>
          </Card>
        </div>

        <div className="col-12 lg:col-7">
          <Card className="hrms-card h-full">
            <div className="flex flex-wrap align-items-center justify-content-between gap-2 mb-3">
              <div className="flex align-items-center gap-2">
                <i className="pi pi-heart theme-accent-text text-lg" />
                <h3 className="m-0 text-lg font-extrabold text-900">Dependents &amp; Nominees ({dependents.length})</h3>
              </div>
              <Button
                label="Add Member"
                icon="pi pi-plus"
                size="small"
                outlined
                className="theme-btn-outlined"
                onClick={() => setDepDialogVisible(true)}
              />
            </div>

            <DataTable
              value={dependents}
              paginator={dependents.length > 5}
              rows={5}
              stripedRows
              responsiveLayout="scroll"
              emptyMessage="No dependents added yet. Click 'Add Dependent' to register spouse, children, or parents."
            >
              <Column field="name" header="Full Name" body={(r) => <strong className="text-900">{r.name}</strong>} />
              <Column field="relationship" header="Relationship" body={(r) => <Tag value={r.relationship} severity="info" />} />
              <Column
                field="dateOfBirth"
                header="Date of Birth"
                body={(r) => (
                  <span className="white-space-nowrap">
                    {r.dateOfBirth ? formatJoiningDate(r.dateOfBirth) : '—'}
                  </span>
                )}
              />
              <Column
                field="phone"
                header="Contact"
                body={(r) => <span className="white-space-nowrap text-600">{r.phone || '—'}</span>}
              />
              <Column
                field="coveredInInsurance"
                header="Insurance"
                body={(r) => (
                  <Tag
                    value={r.coveredInInsurance ? 'Covered' : 'Not Covered'}
                    severity={r.coveredInInsurance ? 'success' : 'warning'}
                  />
                )}
              />
              <Column
                header="Action"
                body={(r) => (
                  <Button
                    icon="pi pi-trash"
                    rounded
                    text
                    severity="danger"
                    size="small"
                    onClick={() => handleDeleteDependent(r)}
                    tooltip="Remove Dependent"
                  />
                )}
              />
            </DataTable>
          </Card>
        </div>
      </div>

      {/* Add Dependent Dialog */}
      <Dialog
        header="Add Family Dependent"
        visible={depDialogVisible}
        onHide={() => setDepDialogVisible(false)}
        style={{ width: '440px', maxWidth: '94vw' }}
      >
        <form onSubmit={handleAddDependent} className="flex flex-column gap-3 pt-2">
          <div>
            <label className="text-xs font-bold block mb-1">Dependent Full Name *</label>
            <InputText
              value={depName}
              onChange={(e) => setDepName(e.target.value)}
              placeholder="e.g. Ayesha Khan"
              className="w-full"
              required
            />
          </div>
          <div>
            <label className="text-xs font-bold block mb-1">Relationship *</label>
            <Dropdown
              value={depRelation}
              options={RELATIONSHIP_OPTIONS}
              onChange={(e) => setDepRelation(e.value)}
              scrollHeight="280px"
              className="w-full"
            />
          </div>
          <div>
            <label className="text-xs font-bold block mb-1">Date of Birth</label>
            <Calendar
              value={depDob}
              onChange={(e) => setDepDob(e.value)}
              maxDate={new Date()}
              showIcon
              className="w-full"
              placeholder="Select date of birth"
            />
          </div>
          <div>
            <label className="text-xs font-bold block mb-1">Contact Phone (Optional)</label>
            <InputText
              value={depPhone}
              onChange={(e) => setDepPhone(e.target.value)}
              placeholder="+91 98765 43210"
              className="w-full"
            />
          </div>
          <div className="flex align-items-center gap-2 pt-1">
            <Checkbox
              inputId="dep-insured"
              checked={depInsured}
              onChange={(e) => setDepInsured(e.checked)}
            />
            <label htmlFor="dep-insured" className="text-sm font-medium text-800 cursor-pointer">
              Include in Group Medical Insurance / Nominee list
            </label>
          </div>
          <div className="flex justify-content-end gap-2 pt-2">
            <Button type="button" label="Cancel" text severity="secondary" onClick={() => setDepDialogVisible(false)} />
            <Button type="submit" label="Add Dependent" icon="pi pi-check" loading={savingDep} className="btn-primary-emerald" />
          </div>
        </form>
      </Dialog>
    </div>
  );
}
