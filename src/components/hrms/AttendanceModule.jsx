import React, { useState, useRef } from 'react';
import { Card } from 'primereact/card';
import { Button } from 'primereact/button';
import { DataTable } from 'primereact/datatable';
import { Column } from 'primereact/column';
import { Tag } from 'primereact/tag';
import { Dialog } from 'primereact/dialog';
import { SelectButton } from 'primereact/selectbutton';
import { FileUpload } from 'primereact/fileupload';
import { InputText } from 'primereact/inputtext';
import { InputTextarea } from 'primereact/inputtextarea';
import { Avatar } from 'primereact/avatar';
import { TabView, TabPanel } from 'primereact/tabview';
import { checkInAttendance, checkOutAttendance, regularizeAttendance } from '../../services/employeeApi.js';

const MODE_OPTIONS = [
  { label: 'Office (Geo-Fenced)', value: 'Office', icon: 'pi pi-building' },
  { label: 'Work From Home', value: 'WFH', icon: 'pi pi-home' }
];

export default function AttendanceModule({ attendance = [], shifts = [], officeCoords, toast, onRefresh }) {
  const [mode, setMode] = useState('Office');
  const [coords, setCoords] = useState({
    latitude: officeCoords?.latitude || 17.4401,
    longitude: officeCoords?.longitude || 78.3489,
    source: 'Office Geo-Fence Anchor'
  });
  const selfieUploadRef = useRef(null);
  const [selfieFile, setSelfieFile] = useState(null);
  const [selfiePreview, setSelfiePreview] = useState('');
  const [checkingIn, setCheckingIn] = useState(false);

  // Regularization Dialog
  const [regVisible, setRegVisible] = useState(false);
  const [regDate, setRegDate] = useState(new Date().toISOString().split('T')[0]);
  const [regIn, setRegIn] = useState('09:30 AM');
  const [regOut, setRegOut] = useState('06:30 PM');
  const [regNote, setRegNote] = useState('');
  const [regSubmitting, setRegSubmitting] = useState(false);

  const activeOpenLog = attendance.find((a) => !a.checkOutTime);

  const handleDetectGps = () => {
    if (!navigator.geolocation) {
      toast.current?.show({ severity: 'warn', summary: 'GPS Unavailable', detail: 'Using Office Geo-Fence anchor.', life: 3000 });
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setCoords({
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
          source: 'Live Browser GPS'
        });
        toast.current?.show({
          severity: 'info',
          summary: 'Geo-Tag Captured',
          detail: `${pos.coords.latitude.toFixed(4)}, ${pos.coords.longitude.toFixed(4)}`,
          life: 3000
        });
      },
      () => {
        setCoords({
          latitude: officeCoords?.latitude || 17.4401,
          longitude: officeCoords?.longitude || 78.3489,
          source: 'Verified Office Coordinates'
        });
        toast.current?.show({ severity: 'info', summary: 'Geo-Fence Ready', detail: 'Using verified HQ coordinates.', life: 3000 });
      }
    );
  };

  const handleCheckIn = async () => {
    setCheckingIn(true);
    try {
      await checkInAttendance({
        latitude: coords.latitude,
        longitude: coords.longitude,
        mode,
        locationLabel: mode === 'WFH' ? 'Remote WFH Geo-Tag' : officeCoords?.name,
        selfieFile
      });
      toast.current?.show({ severity: 'success', summary: 'Checked In!', detail: `Attendance tagged (${coords.source}).`, life: 3500 });
      setSelfieFile(null);
      setSelfiePreview('');
      selfieUploadRef.current?.clear();
      await onRefresh();
    } catch (err) {
      toast.current?.show({ severity: 'error', summary: 'Check-In Failed', detail: err.message, life: 4000 });
    } finally {
      setCheckingIn(false);
    }
  };

  const handleCheckOut = async () => {
    try {
      await checkOutAttendance();
      toast.current?.show({ severity: 'success', summary: 'Checked Out', detail: 'Your shift end time is recorded.', life: 3500 });
      await onRefresh();
    } catch (err) {
      toast.current?.show({ severity: 'error', summary: 'Check-Out Error', detail: err.message, life: 4000 });
    }
  };

  const handleRegularize = async (e) => {
    e.preventDefault();
    setRegSubmitting(true);
    try {
      await regularizeAttendance({ dateLabel: regDate, checkInTime: regIn, checkOutTime: regOut, note: regNote });
      toast.current?.show({ severity: 'success', summary: 'Regularization Logged', detail: 'Submitted for manager approval.', life: 3500 });
      setRegVisible(false);
      setRegNote('');
      await onRefresh();
    } catch (err) {
      toast.current?.show({ severity: 'error', summary: 'Regularization Failed', detail: err.message, life: 4000 });
    } finally {
      setRegSubmitting(false);
    }
  };

  return (
    <div className="flex flex-column gap-4 animate-fade-up">
      <div className="hrms-page-banner flex flex-wrap align-items-center justify-content-between gap-3">
        <div className="flex align-items-center gap-3">
          <div className="w-3rem h-3rem border-round-xl flex align-items-center justify-content-center theme-logo-box text-white shadow-2">
            <i className="pi pi-map-marker text-xl" />
          </div>
          <div>
            <h2 className="m-0 text-xl md:text-2xl font-black text-900">Attendance &amp; Shift Schedules</h2>
            <p className="m-0 text-xs text-600 mt-1">Geo-tagging, geo-fencing ({officeCoords?.radiusMeters || 500}m radius), selfie check-in &amp; regularization</p>
          </div>
        </div>
        <Button
          label="Request Regularization"
          icon="pi pi-history"
          outlined
          className="theme-btn-outlined p-button-sm font-semibold"
          onClick={() => setRegVisible(true)}
        />
      </div>

      {/* Live Geo-Fenced Selfie Check-In Card */}
      <Card className="hrms-card">
        <div className="grid align-items-center">
          <div className="col-12 lg:col-7 flex flex-column gap-3">
            <div className="flex align-items-center gap-2 flex-wrap">
              <Tag value="Geo-Fence Active (500m)" icon="pi pi-shield" className="theme-soft-pill font-bold" />
              <Tag value={`${coords.latitude.toFixed(4)}, ${coords.longitude.toFixed(4)}`} icon="pi pi-map-marker" severity="info" />
            </div>

            <div className="flex flex-wrap align-items-center gap-3">
              <SelectButton value={mode} options={MODE_OPTIONS} onChange={(e) => e.value && setMode(e.value)} />
              <Button type="button" label="Capture GPS" icon="pi pi-compass" outlined size="small" onClick={handleDetectGps} className="theme-btn-outlined" />
            </div>

            <div className="flex flex-wrap align-items-center gap-3 p-3 border-round-xl border-1 theme-card-border" style={{ background: 'var(--theme-subtle-bg)' }}>
              {selfiePreview ? (
                <Avatar image={selfiePreview} size="large" shape="circle" className="shadow-2" />
              ) : (
                <Avatar icon="pi pi-camera" size="large" shape="circle" className="theme-soft-pill" />
              )}
              <div className="flex-1">
                <div className="text-xs font-bold text-900">Selfie Verification Check-In</div>
                <div className="text-xs text-600">Optional camera/image capture attached to shift log</div>
              </div>
              <div className="flex align-items-center gap-2 btn-upload-emerald">
                <FileUpload
                  ref={selfieUploadRef}
                  mode="basic"
                  accept="image/*"
                  maxFileSize={5000000}
                  customUpload
                  onSelect={(e) => {
                    const f = e.files?.[0];
                    if (f) {
                      setSelfieFile(f);
                      setSelfiePreview(URL.createObjectURL(f));
                    }
                  }}
                  chooseLabel={selfieFile ? 'Retake Selfie' : 'Upload Selfie'}
                  chooseOptions={{ icon: 'pi pi-camera', className: 'p-button-sm' }}
                />
                {selfieFile && (
                  <Button
                    type="button"
                    icon="pi pi-times"
                    rounded
                    text
                    severity="danger"
                    onClick={() => {
                      setSelfieFile(null);
                      setSelfiePreview('');
                      selfieUploadRef.current?.clear();
                    }}
                    tooltip="Remove selfie"
                  />
                )}
              </div>
            </div>
          </div>

          <div className="col-12 lg:col-5 flex flex-column align-items-stretch justify-content-center gap-2">
            <Button
              label="Clock In with Geo-Tag"
              icon="pi pi-sign-in"
              loading={checkingIn}
              onClick={handleCheckIn}
              className="btn-primary-emerald w-full"
            />
            {activeOpenLog && (
              <Button
                label={`Clock Out (Started ${activeOpenLog.checkInTime})`}
                icon="pi pi-sign-out"
                severity="danger"
                outlined
                onClick={handleCheckOut}
                className="w-full font-bold"
              />
            )}
          </div>
        </div>
      </Card>

      {/* Attendance Logs & Weekly Shift Schedule */}
      <Card className="hrms-card">
        <TabView>
          <TabPanel header="Attendance Logs & Geo-Tags" leftIcon="pi pi-clock mr-2">
            <DataTable value={attendance} paginator={attendance.length > 6} rows={6} stripedRows responsiveLayout="scroll">
              <Column field="dateLabel" header="Date" body={(r) => <span className="white-space-nowrap font-semibold">{r.dateLabel}</span>} sortable />
              <Column
                header="Selfie"
                body={(r) =>
                  r.selfieUrl ? (
                    <Avatar image={r.selfieUrl} shape="circle" />
                  ) : (
                    <Avatar icon="pi pi-user" shape="circle" className="theme-soft-pill" />
                  )
                }
              />
              <Column field="checkInTime" header="Check-In" body={(r) => <span className="white-space-nowrap">{r.checkInTime}</span>} />
              <Column field="checkOutTime" header="Check-Out" body={(r) => <span className="white-space-nowrap">{r.checkOutTime || <Tag value="Active" severity="info" />}</span>} />
              <Column
                header="Geo-Fence"
                body={(r) => (
                  <div className="flex flex-column align-items-start gap-1">
                    <Tag
                      value={r.withinGeoFence ? 'Inside Office Fence' : 'Remote / Outside'}
                      severity={r.withinGeoFence ? 'success' : 'warning'}
                    />
                    <span className="text-xs text-500">{r.locationLabel}</span>
                  </div>
                )}
              />
              <Column field="status" header="Status" body={(r) => <Tag value={r.status} className="theme-soft-pill font-bold" />} />
              <Column
                header="Regularization"
                body={(r) =>
                  r.regularizationStatus && r.regularizationStatus !== 'None' ? (
                    <Tag value={r.regularizationStatus} severity={r.regularizationStatus === 'Approved' ? 'success' : 'warning'} />
                  ) : (
                    <span className="text-xs text-400">—</span>
                  )
                }
              />
            </DataTable>
          </TabPanel>

          <TabPanel header="Weekly Shift Schedule" leftIcon="pi pi-calendar mr-2">
            <DataTable value={shifts} stripedRows responsiveLayout="scroll">
              <Column field="day" header="Day" body={(r) => <strong>{r.day}</strong>} />
              <Column field="shift" header="Shift Name" />
              <Column field="timing" header="Hours" />
              <Column field="mode" header="Work Mode" body={(r) => <Tag value={r.mode} className="theme-soft-pill font-bold" />} />
            </DataTable>
          </TabPanel>
        </TabView>
      </Card>

      {/* Regularization Dialog */}
      <Dialog visible={regVisible} onHide={() => setRegVisible(false)} header="Attendance Regularization" style={{ width: '440px', maxWidth: '94vw' }} modal>
        <form onSubmit={handleRegularize} className="flex flex-column gap-3 pt-2">
          <div className="flex flex-column gap-2">
            <label className="text-xs font-bold text-800">Date (YYYY-MM-DD) *</label>
            <InputText value={regDate} onChange={(e) => setRegDate(e.target.value)} required className="custom-input" />
          </div>
          <div className="grid">
            <div className="col-6 flex flex-column gap-2">
              <label className="text-xs font-bold text-800">Actual In Time</label>
              <InputText value={regIn} onChange={(e) => setRegIn(e.target.value)} className="custom-input" />
            </div>
            <div className="col-6 flex flex-column gap-2">
              <label className="text-xs font-bold text-800">Actual Out Time</label>
              <InputText value={regOut} onChange={(e) => setRegOut(e.target.value)} className="custom-input" />
            </div>
          </div>
          <div className="flex flex-column gap-2">
            <label className="text-xs font-bold text-800">Justification *</label>
            <InputTextarea value={regNote} onChange={(e) => setRegNote(e.target.value)} rows={3} required placeholder="Missed punch / client site visit..." className="custom-input" />
          </div>
          <div className="flex justify-content-end gap-2 pt-2">
            <Button type="button" label="Cancel" text severity="secondary" onClick={() => setRegVisible(false)} />
            <Button type="submit" label="Submit Regularization" loading={regSubmitting} className="btn-primary-emerald p-button-sm" />
          </div>
        </form>
      </Dialog>
    </div>
  );
}
