import React, { useState } from 'react';
import { Card } from 'primereact/card';
import { Button } from 'primereact/button';
import { Tag } from 'primereact/tag';
import { Avatar } from 'primereact/avatar';
import { Dialog } from 'primereact/dialog';
import { Dropdown } from 'primereact/dropdown';
import { InputTextarea } from 'primereact/inputtextarea';
import { RadioButton } from 'primereact/radiobutton';
import { TabView, TabPanel } from 'primereact/tabview';
import { sendRecognition, submitSurveyResponse } from '../../services/employeeApi.js';
import { getInitials } from '../../constants/departments.js';

const BADGES = [
  { label: 'Star Performer (+250 pts)', value: 'Star Performer', points: 250 },
  { label: 'Team Player (+150 pts)', value: 'Team Player', points: 150 },
  { label: 'Innovation Champion (+200 pts)', value: 'Innovation Champion', points: 200 },
  { label: 'Customer Hero (+180 pts)', value: 'Customer Hero', points: 180 }
];

export default function EngagementModule({ employee, recognitions = [], surveys = [], directory = [], toast, onRefresh }) {
  const [dialogVisible, setDialogVisible] = useState(false);
  const [toName, setToName] = useState(directory[0]?.name || '');
  const [badgeName, setBadgeName] = useState('Star Performer');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [pollChoice, setPollChoice] = useState(surveys[0]?.selectedOption || '');
  const [npsScore, setNpsScore] = useState(surveys[0]?.npsScore ?? 9);

  const myPoints = recognitions
    .filter((r) => r.toName?.toLowerCase() === employee?.name?.toLowerCase())
    .reduce((acc, r) => acc + (r.points || 0), 0);

  const activeSurvey = surveys[0] || null;

  const targetColleague = toName || directory[0]?.name || '';

  const handleSendKudos = async (e) => {
    e.preventDefault();
    if (!targetColleague || !message.trim()) return;
    setSubmitting(true);
    const chosen = BADGES.find((b) => b.value === badgeName);
    try {
      await sendRecognition({
        toName: targetColleague,
        badgeName,
        points: chosen?.points || 150,
        message
      });
      toast.current?.show({ severity: 'success', summary: 'Recognition Sent!', detail: `Awarded ${badgeName} to ${toName}.`, life: 3500 });
      setDialogVisible(false);
      setMessage('');
      await onRefresh();
    } catch (err) {
      toast.current?.show({ severity: 'error', summary: 'Error', detail: err.message, life: 4000 });
    } finally {
      setSubmitting(false);
    }
  };

  const handleVoteSurvey = async () => {
    if (!activeSurvey) return;
    try {
      await submitSurveyResponse(activeSurvey.id, { selectedOption: pollChoice, npsScore });
      toast.current?.show({ severity: 'success', summary: 'Response Saved', detail: 'Thank you for submitting your pulse poll & e-NPS score!', life: 3500 });
      await onRefresh();
    } catch (err) {
      toast.current?.show({ severity: 'error', summary: 'Save Failed', detail: err.message, life: 4000 });
    }
  };

  const colleagues = directory.map((d) => ({ label: `${d.name} (${d.department})`, value: d.name }));

  return (
    <div className="flex flex-column gap-4 animate-fade-up">
      <div className="hrms-page-banner">
        <div className="flex align-items-center gap-3">
          <div className="hrms-banner-icon">
            <i className="pi pi-trophy text-xl" />
          </div>
          <div>
            <h2 className="m-0 text-2xl font-black text-900">Rewards, Badges &amp; Employee Pulse</h2>
            <p className="m-0 text-xs text-600 mt-1">Peer recognition wall, reward points, company surveys &amp; e-NPS feedback</p>
          </div>
        </div>
        <Button label="Give Recognition Badge" icon="pi pi-trophy" className="btn-primary-emerald p-button-sm" onClick={() => setDialogVisible(true)} />
      </div>

      {/* Points Wallet */}
      <div className="grid">
        <div className="col-12 sm:col-6">
          <div className="hrms-kpi-card flex align-items-center justify-content-between">
            <div>
              <span className="text-xs font-bold uppercase text-600">Your Reward Balance</span>
              <div className="text-3xl font-black theme-soft-text mt-1">{myPoints} pts</div>
              <span className="text-xs text-500">Redeemable for vouchers &amp; perks</span>
            </div>
            <div className="w-3rem h-3rem border-round-xl flex align-items-center justify-content-center theme-soft-pill">
              <i className="pi pi-gift text-2xl font-bold" />
            </div>
          </div>
        </div>
        <div className="col-12 sm:col-6">
          <div className="hrms-kpi-card flex align-items-center justify-content-between">
            <div>
              <span className="text-xs font-bold uppercase text-600">e-NPS Score Submitted</span>
              <div className="text-3xl font-black theme-accent-text mt-1">
                {activeSurvey?.npsScore !== null && activeSurvey?.npsScore !== undefined ? `${activeSurvey.npsScore} / 10` : 'Pending'}
              </div>
              <span className="text-xs text-500">Employee Net Promoter Pulse</span>
            </div>
            <div className="w-3rem h-3rem border-round-xl flex align-items-center justify-content-center theme-soft-pill">
              <i className="pi pi-heart text-2xl font-bold" />
            </div>
          </div>
        </div>
      </div>

      <Card className="hrms-card">
        <TabView>
          <TabPanel header="Recognition & Badges Wall" leftIcon="pi pi-trophy mr-2">
            <div className="flex flex-column gap-3">
              {recognitions.map((r) => (
                <div key={r.id} className="p-3 border-round-xl border-1 theme-card-border flex flex-wrap align-items-start justify-content-between gap-3 bg-white">
                  <div className="flex align-items-start gap-3">
                    <Avatar label={getInitials(r.toName)} size="large" shape="circle" style={{ background: 'var(--theme-gradient)', color: '#fff', fontWeight: 700 }} />
                    <div>
                      <div className="flex align-items-center gap-2 flex-wrap">
                        <strong className="text-900">{r.toName}</strong>
                        <span className="text-xs text-600">received</span>
                        <Tag value={r.badgeName} icon="pi pi-star" className="theme-soft-pill font-bold" rounded />
                      </div>
                      <p className="m-0 text-sm text-700 mt-1">&ldquo;{r.message}&rdquo;</p>
                      <div className="text-xs text-500 mt-1">Recognized by <strong>{r.fromName}</strong></div>
                    </div>
                  </div>
                  <Tag value={`+${r.points} pts`} severity="success" rounded className="font-bold" />
                </div>
              ))}
            </div>
          </TabPanel>

          <TabPanel header="Surveys, Polls & e-NPS" leftIcon="pi pi-chart-pie mr-2">
            {activeSurvey ? (
              <div className="flex flex-column gap-4">
                <div className="p-4 border-round-xl border-1 theme-card-border" style={{ background: 'var(--theme-subtle-bg)' }}>
                  <div className="font-bold text-base text-900 mb-3">{activeSurvey.pollQuestion}</div>
                  <div className="flex flex-column gap-2">
                    {activeSurvey.pollOptions.map((opt) => (
                      <div key={opt} className="flex align-items-center gap-2">
                        <RadioButton
                          inputId={opt}
                          name="poll"
                          value={opt}
                          checked={(pollChoice || activeSurvey.selectedOption) === opt}
                          onChange={(e) => setPollChoice(e.value)}
                        />
                        <label htmlFor={opt} className="text-sm text-800 cursor-pointer">{opt}</label>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="p-4 border-round-xl border-1 theme-card-border bg-white">
                  <div className="font-bold text-sm text-900 mb-1">
                    e-NPS: How likely are you to recommend TeamPulse as a great place to work? (0–10)
                  </div>
                  <div className="flex flex-wrap gap-2 mt-3">
                    {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((num) => (
                      <Button
                        key={num}
                        type="button"
                        label={String(num)}
                        rounded
                        outlined={npsScore !== num}
                        className={npsScore === num ? 'btn-primary-emerald p-button-sm' : 'p-button-sm theme-btn-outlined'}
                        onClick={() => setNpsScore(num)}
                      />
                    ))}
                  </div>
                </div>

                <div className="flex justify-content-end">
                  <Button label="Submit Survey & e-NPS" icon="pi pi-check" className="btn-primary-emerald p-button-sm" onClick={handleVoteSurvey} />
                </div>
              </div>
            ) : (
              <div className="text-center py-4 text-600">No active surveys right now.</div>
            )}
          </TabPanel>
        </TabView>
      </Card>

      <Dialog visible={dialogVisible} onHide={() => setDialogVisible(false)} header="Recognize a Colleague" style={{ width: '460px', maxWidth: '94vw' }} modal>
        <form onSubmit={handleSendKudos} className="flex flex-column gap-3 pt-2">
          <div className="flex flex-column gap-2">
            <label className="text-xs font-bold text-800">Select Colleague *</label>
            <Dropdown value={targetColleague} options={colleagues} onChange={(e) => setToName(e.value)} filter placeholder="Choose teammate" className="w-full" />
          </div>
          <div className="flex flex-column gap-2">
            <label className="text-xs font-bold text-800">Select Badge *</label>
            <Dropdown value={badgeName} options={BADGES} onChange={(e) => setBadgeName(e.value)} className="w-full" />
          </div>
          <div className="flex flex-column gap-2">
            <label className="text-xs font-bold text-800">Appreciation Message *</label>
            <InputTextarea value={message} onChange={(e) => setMessage(e.target.value)} rows={3} required placeholder="Thank you for stepping up on..." className="custom-input" />
          </div>
          <div className="flex justify-content-end gap-2 pt-2">
            <Button type="button" label="Cancel" text severity="secondary" onClick={() => setDialogVisible(false)} />
            <Button type="submit" label="Send Badge & Points" icon="pi pi-send" loading={submitting} className="btn-primary-emerald p-button-sm" />
          </div>
        </form>
      </Dialog>
    </div>
  );
}
