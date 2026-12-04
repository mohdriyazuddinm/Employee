import React, { useState } from 'react';
import { Card } from 'primereact/card';
import { Button } from 'primereact/button';
import { ProgressBar } from 'primereact/progressbar';
import { Slider } from 'primereact/slider';
import { Tag } from 'primereact/tag';
import { Rating } from 'primereact/rating';
import { TabView, TabPanel } from 'primereact/tabview';
import { Dialog } from 'primereact/dialog';
import { InputText } from 'primereact/inputtext';
import { InputTextarea } from 'primereact/inputtextarea';
import { Dropdown } from 'primereact/dropdown';
import { createGoalOkr, updateGoalOkr } from '../../services/employeeApi.js';

const CYCLES = [
  { label: 'Annual Appraisal 2026', value: 'Annual 2026' },
  { label: 'Mid-Year Review 2026', value: 'Mid-Year 2026' }
];

export default function PerformanceModule({ okrs = [], toast, onRefresh }) {
  const [dialogVisible, setDialogVisible] = useState(false);
  const [title, setTitle] = useState('');
  const [keyResult, setKeyResult] = useState('');
  const [quarter, setQuarter] = useState('Q4 2026');
  const [appraisalCycle, setAppraisalCycle] = useState('Annual 2026');
  const [submitting, setSubmitting] = useState(false);

  const [feedbackDrafts, setFeedbackDrafts] = useState({});

  const handleCreate = async (e) => {
    e.preventDefault();
    if (!title.trim() || !keyResult.trim()) return;
    setSubmitting(true);
    try {
      await createGoalOkr({ title, quarter, keyResult, appraisalCycle });
      toast.current?.show({ severity: 'success', summary: 'OKR Added', detail: 'Goal synced with appraisal cycle.', life: 3000 });
      setDialogVisible(false);
      setTitle('');
      setKeyResult('');
      await onRefresh();
    } catch (err) {
      toast.current?.show({ severity: 'error', summary: 'Error', detail: err.message, life: 4000 });
    } finally {
      setSubmitting(false);
    }
  };

  const handleUpdate = async (okrId, patch, toastMsg) => {
    try {
      await updateGoalOkr(okrId, patch);
      if (toastMsg) {
        toast.current?.show({ severity: 'success', summary: 'Updated', detail: toastMsg, life: 2500 });
      }
      await onRefresh();
    } catch (err) {
      toast.current?.show({ severity: 'error', summary: 'Update Failed', detail: err.message, life: 4000 });
    }
  };

  return (
    <div className="flex flex-column gap-4 animate-fade-up">
      <div className="hrms-page-banner">
        <div className="flex align-items-center gap-3">
          <div className="hrms-banner-icon">
            <i className="pi pi-chart-line text-xl" />
          </div>
          <div>
            <h2 className="m-0 text-2xl font-black text-900">Performance, OKRs &amp; Appraisals</h2>
            <p className="m-0 text-xs text-600 mt-1">Track OKRs &amp; KPIs, continuous feedback, mid-year/annual appraisals &amp; peer/manager reviews</p>
          </div>
        </div>
        <Button label="Add New OKR" icon="pi pi-plus" className="btn-primary-emerald p-button-sm" onClick={() => setDialogVisible(true)} />
      </div>

      <Card className="hrms-card">
        <TabView>
          <TabPanel header="Active OKRs & KPIs" leftIcon="pi pi-bullseye mr-2">
            <div className="grid">
              {okrs.map((g) => (
                <div key={g.id} className="col-12 md:col-6">
                  <div className="p-4 border-round-xl border-1 theme-card-border h-full flex flex-column justify-content-between gap-3 bg-white">
                    <div>
                      <div className="flex align-items-center justify-content-between gap-2 mb-2">
                        <Tag value={g.quarter} className="theme-soft-pill font-bold" />
                        <Tag value={g.status} severity={g.status === 'Completed' ? 'success' : g.status === 'At Risk' ? 'danger' : 'info'} rounded />
                      </div>
                      <h3 className="m-0 text-base font-bold text-900">{g.title}</h3>
                      <p className="m-0 text-xs text-600 mt-1 line-height-3">{g.keyResult}</p>
                    </div>

                    <div className="flex flex-column gap-2">
                      <div className="flex justify-content-between text-xs font-bold">
                        <span>Progress</span>
                        <span className="theme-soft-text">{g.progress}%</span>
                      </div>
                      <ProgressBar value={g.progress} showValue={false} style={{ height: '8px' }} />
                      <Slider
                        value={g.progress}
                        onChange={(e) => handleUpdate(g.id, { progress: e.value })}
                        className="mt-1"
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </TabPanel>

          <TabPanel header="Mid-Year & Annual Appraisals" leftIcon="pi pi-star mr-2">
            <div className="flex flex-column gap-3">
              {okrs.map((g) => (
                <div key={g.id} className="p-4 border-round-xl border-1 theme-card-border flex flex-wrap align-items-center justify-content-between gap-3">
                  <div>
                    <Tag value={g.appraisalCycle} className="theme-soft-pill font-bold mb-2" />
                    <div className="font-bold text-base text-900">{g.title}</div>
                    <div className="text-xs text-600 mt-1">Peer / Manager Note: {g.peerFeedback || 'Pending feedback'}</div>
                  </div>

                  <div className="flex flex-wrap gap-4 align-items-center">
                    <div>
                      <span className="text-xs font-bold text-600 block mb-1">Self Rating</span>
                      <Rating value={g.selfRating} cancel={false} onChange={(e) => handleUpdate(g.id, { selfRating: e.value }, 'Self-rating saved')} />
                    </div>
                    <div>
                      <span className="text-xs font-bold text-600 block mb-1">Manager Rating</span>
                      <Rating value={g.managerRating} cancel={false} readOnly />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </TabPanel>

          <TabPanel header="Continuous Peer Feedback" leftIcon="pi pi-comments mr-2">
            <div className="flex flex-column gap-3">
              {okrs.map((g) => (
                <div key={g.id} className="p-3 border-round-xl border-1 surface-border flex flex-column gap-2">
                  <div className="font-bold text-sm text-900">{g.title}</div>
                  <div className="text-xs text-700 bg-gray-50 p-2 border-round-lg">
                    <strong>Current Feedback:</strong> {g.peerFeedback || 'No continuous feedback logged yet.'}
                  </div>
                  <div className="flex gap-2">
                    <InputText
                      value={feedbackDrafts[g.id] || ''}
                      onChange={(e) => setFeedbackDrafts({ ...feedbackDrafts, [g.id]: e.target.value })}
                      placeholder="Add continuous review or reflection note..."
                      className="flex-1 custom-input"
                    />
                    <Button
                      label="Save Note"
                      icon="pi pi-check"
                      className="btn-primary-emerald p-button-sm"
                      onClick={() => {
                        if (!feedbackDrafts[g.id]?.trim()) return;
                        handleUpdate(g.id, { peerFeedback: feedbackDrafts[g.id] }, 'Continuous feedback updated');
                        setFeedbackDrafts({ ...feedbackDrafts, [g.id]: '' });
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </TabPanel>
        </TabView>
      </Card>

      <Dialog visible={dialogVisible} onHide={() => setDialogVisible(false)} header="Create New OKR / KPI" style={{ width: '480px', maxWidth: '94vw' }} modal>
        <form onSubmit={handleCreate} className="flex flex-column gap-3 pt-2">
          <div className="flex flex-column gap-2">
            <label className="text-xs font-bold text-800">Objective Title *</label>
            <InputText value={title} onChange={(e) => setTitle(e.target.value)} required placeholder="e.g. Launch Automated Onboarding v2" className="custom-input" />
          </div>
          <div className="grid">
            <div className="col-6 flex flex-column gap-2">
              <label className="text-xs font-bold text-800">Quarter</label>
              <InputText value={quarter} onChange={(e) => setQuarter(e.target.value)} className="custom-input" />
            </div>
            <div className="col-6 flex flex-column gap-2">
              <label className="text-xs font-bold text-800">Appraisal Cycle</label>
              <Dropdown value={appraisalCycle} options={CYCLES} onChange={(e) => setAppraisalCycle(e.value)} className="w-full" />
            </div>
          </div>
          <div className="flex flex-column gap-2">
            <label className="text-xs font-bold text-800">Measurable Key Result *</label>
            <InputTextarea value={keyResult} onChange={(e) => setKeyResult(e.target.value)} rows={3} required placeholder="Reduce onboarding turnaround time by 40%..." className="custom-input" />
          </div>
          <div className="flex justify-content-end gap-2 pt-2">
            <Button type="button" label="Cancel" text severity="secondary" onClick={() => setDialogVisible(false)} />
            <Button type="submit" label="Create OKR" loading={submitting} className="btn-primary-emerald p-button-sm" />
          </div>
        </form>
      </Dialog>
    </div>
  );
}
