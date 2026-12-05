import React, { useState, useMemo } from 'react';
import { Card } from 'primereact/card';
import { Dropdown } from 'primereact/dropdown';
import { Button } from 'primereact/button';
import { Tag } from 'primereact/tag';
import { TabView, TabPanel } from 'primereact/tabview';
import { DataTable } from 'primereact/datatable';
import { Column } from 'primereact/column';
import { SelectButton } from 'primereact/selectbutton';
import { updateTaxRegime } from '../../services/employeeApi.js';

const REGIME_OPTIONS = [
  { label: 'New Tax Regime', value: 'New Regime' },
  { label: 'Old Tax Regime', value: 'Old Regime' }
];

export default function PayrollModule({ employee, payslips = [], toast, onRefresh, onOpenBank }) {
  const [selectedId, setSelectedId] = useState(payslips[0]?.id || null);
  const [updatingRegime, setUpdatingRegime] = useState(false);

  const activeSlip = useMemo(
    () => payslips.find((p) => p.id === selectedId) || payslips[0] || null,
    [payslips, selectedId]
  );

  const annualTotals = useMemo(() => {
    const gross = payslips.reduce((acc, p) => acc + p.basicSalary + p.hra + p.specialAllowance + p.bonus, 0);
    const tds = payslips.reduce((acc, p) => acc + p.tds, 0);
    const pf = payslips.reduce((acc, p) => acc + p.pfDeduction, 0);
    const net = payslips.reduce((acc, p) => acc + p.netPay, 0);
    return { gross, tds, pf, net };
  }, [payslips]);

  const handleRegimeSwitch = async (nextRegime) => {
    if (!nextRegime || nextRegime === activeSlip?.taxRegime) return;
    setUpdatingRegime(true);
    try {
      await updateTaxRegime(nextRegime);
      toast.current?.show({ severity: 'success', summary: 'Tax Regime Updated', detail: `Switched to ${nextRegime}.`, life: 3000 });
      await onRefresh();
    } catch (err) {
      toast.current?.show({ severity: 'error', summary: 'Update Failed', detail: err.message, life: 4000 });
    } finally {
      setUpdatingRegime(false);
    }
  };

  const handleDownloadStatement = () => {
    if (!activeSlip) return;
    const gross = activeSlip.basicSalary + activeSlip.hra + activeSlip.specialAllowance + activeSlip.bonus;
    const text = [
      `TEAMPULSE PAYSLIP — ${activeSlip.monthLabel}`,
      `Employee: ${employee?.name} (@${employee?.userId}) | ${employee?.department}`,
      `Tax Regime: ${activeSlip.taxRegime}`,
      `----------------------------------------`,
      `Basic Salary:      INR ${activeSlip.basicSalary}`,
      `HRA:               INR ${activeSlip.hra}`,
      `Special Allowance: INR ${activeSlip.specialAllowance}`,
      `Bonus:             INR ${activeSlip.bonus}`,
      `Gross Earnings:    INR ${gross}`,
      `PF Deduction:      INR ${activeSlip.pfDeduction}`,
      `Professional Tax:  INR ${activeSlip.professionalTax}`,
      `Income Tax (TDS):  INR ${activeSlip.tds}`,
      `----------------------------------------`,
      `NET PAYABLE:       INR ${activeSlip.netPay}`
    ].join('\n');

    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Payslip_${activeSlip.monthLabel.replace(/\s+/g, '_')}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="flex flex-column gap-4 animate-fade-up">
      <div className="hrms-page-banner flex flex-wrap align-items-center justify-content-between gap-3">
        <div className="flex align-items-center gap-3">
          <div className="w-3rem h-3rem border-round-xl flex align-items-center justify-content-center theme-logo-box text-white shadow-2">
            <i className="pi pi-wallet text-xl" />
          </div>
          <div>
            <h2 className="m-0 text-xl md:text-2xl font-black text-900">Payroll &amp; Tax Center</h2>
            <p className="m-0 text-xs text-600 mt-1">Monthly payslips, tax computation sheet &amp; annual compensation statements</p>
          </div>
        </div>
        {activeSlip && (
          <Button label="Download Payslip" icon="pi pi-download" className="btn-primary-emerald p-button-sm" onClick={handleDownloadStatement} />
        )}
      </div>

      <Card className="hrms-card">
        <TabView>
          <TabPanel header="Monthly Payslips" leftIcon="pi pi-file-pdf mr-2">
            {activeSlip ? (
              <div className="flex flex-column gap-4">
                <div className="flex flex-wrap align-items-center justify-content-between gap-3 p-3 border-round-xl theme-soft-pill">
                  <div className="flex align-items-center gap-3">
                    <span className="text-xs font-bold uppercase">Select Pay Period:</span>
                    <Dropdown
                      value={activeSlip.id}
                      options={payslips.map((p) => ({ label: p.monthLabel, value: p.id }))}
                      onChange={(e) => setSelectedId(e.value)}
                    />
                  </div>
                  <div className="text-right">
                    <span className="text-xs font-bold block">Net Disbursed Salary</span>
                    <span className="text-2xl font-black">₹{activeSlip.netPay.toLocaleString()}</span>
                    <div className="mt-1 flex align-items-center justify-content-end gap-2">
                      <span className="text-xs">
                        {employee?.bankName && employee?.bankAccountNumber
                          ? `${employee.bankName} • ••••${employee.bankAccountNumber.slice(-4)} (${employee.bankIfsc})`
                          : 'No direct deposit bank configured'}
                      </span>
                      {onOpenBank && (
                        <Button
                          label={employee?.bankAccountNumber ? 'Update Bank' : 'Add Bank Details'}
                          link
                          size="small"
                          className="p-0 text-xs font-bold"
                          onClick={onOpenBank}
                        />
                      )}
                    </div>
                  </div>
                </div>

                <div className="grid">
                  <div className="col-12 md:col-6">
                    <div className="p-3 border-round-xl border-1 surface-border h-full">
                      <div className="font-bold text-sm text-900 mb-3 flex align-items-center gap-2">
                        <i className="pi pi-plus-circle theme-accent-text" />
                        <span>Earnings</span>
                      </div>
                      <div className="flex justify-content-between py-2 border-bottom-1 surface-border text-sm">
                        <span>Basic Salary</span><strong>₹{activeSlip.basicSalary.toLocaleString()}</strong>
                      </div>
                      <div className="flex justify-content-between py-2 border-bottom-1 surface-border text-sm">
                        <span>House Rent Allowance (HRA)</span><strong>₹{activeSlip.hra.toLocaleString()}</strong>
                      </div>
                      <div className="flex justify-content-between py-2 border-bottom-1 surface-border text-sm">
                        <span>Special Allowance</span><strong>₹{activeSlip.specialAllowance.toLocaleString()}</strong>
                      </div>
                      <div className="flex justify-content-between py-2 text-sm">
                        <span>Performance Bonus</span><strong>₹{activeSlip.bonus.toLocaleString()}</strong>
                      </div>
                    </div>
                  </div>

                  <div className="col-12 md:col-6">
                    <div className="p-3 border-round-xl border-1 surface-border h-full">
                      <div className="font-bold text-sm text-900 mb-3 flex align-items-center gap-2">
                        <i className="pi pi-minus-circle text-red-500" />
                        <span>Deductions &amp; Taxes</span>
                      </div>
                      <div className="flex justify-content-between py-2 border-bottom-1 surface-border text-sm">
                        <span>Provident Fund (EPF)</span><strong>₹{activeSlip.pfDeduction.toLocaleString()}</strong>
                      </div>
                      <div className="flex justify-content-between py-2 border-bottom-1 surface-border text-sm">
                        <span>Professional Tax</span><strong>₹{activeSlip.professionalTax.toLocaleString()}</strong>
                      </div>
                      <div className="flex justify-content-between py-2 border-bottom-1 surface-border text-sm">
                        <span>Income Tax (TDS)</span><strong>₹{activeSlip.tds.toLocaleString()}</strong>
                      </div>
                      <div className="flex justify-content-between py-2 text-sm theme-soft-text">
                        <strong>Active Regime</strong><Tag value={activeSlip.taxRegime} className="theme-soft-pill font-bold" />
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <div className="text-center py-4 text-600">No payslips generated yet.</div>
            )}
          </TabPanel>

          <TabPanel header="Tax Computation Sheet" leftIcon="pi pi-calculator mr-2">
            <div className="flex flex-column gap-4">
              <div className="flex flex-wrap align-items-center justify-content-between gap-3">
                <div>
                  <div className="font-bold text-base text-900">FY 2026–27 Projected Tax Computation</div>
                  <div className="text-xs text-600">Switch tax regime to compare TDS deductions dynamically</div>
                </div>
                <SelectButton
                  value={activeSlip?.taxRegime || 'New Regime'}
                  options={REGIME_OPTIONS}
                  disabled={updatingRegime}
                  onChange={(e) => handleRegimeSwitch(e.value)}
                />
              </div>

              <div className="grid text-sm">
                <div className="col-12 md:col-4">
                  <div className="p-3 border-round-xl theme-soft-pill">
                    <span className="text-xs font-bold block">Projected Annual CTC</span>
                    <span className="text-2xl font-black mt-1 block">₹13,20,000</span>
                  </div>
                </div>
                <div className="col-12 md:col-4">
                  <div className="p-3 border-round-xl border-1 surface-border bg-white">
                    <span className="text-xs font-bold text-600 block">Standard Exemption</span>
                    <span className="text-2xl font-black text-900 mt-1 block">₹75,000</span>
                  </div>
                </div>
                <div className="col-12 md:col-4">
                  <div className="p-3 border-round-xl border-1 surface-border bg-white">
                    <span className="text-xs font-bold text-600 block">Estimated Monthly TDS</span>
                    <span className="text-2xl font-black text-red-600 mt-1 block">₹{(activeSlip?.tds || 7200).toLocaleString()}</span>
                  </div>
                </div>
              </div>
            </div>
          </TabPanel>

          <TabPanel header="Annual Statement (YTD)" leftIcon="pi pi-chart-bar mr-2">
            <div className="grid mb-3">
              <div className="col-6 md:col-3"><div className="p-3 border-round-xl theme-soft-pill"><div className="text-xs font-bold">YTD Gross</div><div className="text-xl font-black">₹{annualTotals.gross.toLocaleString()}</div></div></div>
              <div className="col-6 md:col-3"><div className="p-3 border-round-xl border-1 surface-border"><div className="text-xs font-bold text-600">YTD PF</div><div className="text-xl font-black text-900">₹{annualTotals.pf.toLocaleString()}</div></div></div>
              <div className="col-6 md:col-3"><div className="p-3 border-round-xl border-1 surface-border"><div className="text-xs font-bold text-600">YTD TDS</div><div className="text-xl font-black text-900">₹{annualTotals.tds.toLocaleString()}</div></div></div>
              <div className="col-6 md:col-3"><div className="p-3 border-round-xl theme-soft-pill"><div className="text-xs font-bold">YTD Net Paid</div><div className="text-xl font-black">₹{annualTotals.net.toLocaleString()}</div></div></div>
            </div>

            <DataTable value={payslips} stripedRows responsiveLayout="scroll">
              <Column field="monthLabel" header="Month" />
              <Column header="Gross" body={(r) => `₹${(r.basicSalary + r.hra + r.specialAllowance + r.bonus).toLocaleString()}`} />
              <Column header="TDS" body={(r) => `₹${r.tds.toLocaleString()}`} />
              <Column header="Net Pay" body={(r) => <strong>₹{r.netPay.toLocaleString()}</strong>} />
              <Column field="taxRegime" header="Regime" body={(r) => <Tag value={r.taxRegime} className="theme-soft-pill font-bold" />} />
            </DataTable>
          </TabPanel>
        </TabView>
      </Card>
    </div>
  );
}
