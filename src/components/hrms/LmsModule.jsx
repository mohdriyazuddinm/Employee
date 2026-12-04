import React, { useState } from 'react';
import { Card } from 'primereact/card';
import { Button } from 'primereact/button';
import { ProgressBar } from 'primereact/progressbar';
import { Tag } from 'primereact/tag';
import { Knob } from 'primereact/knob';
import { Dialog } from 'primereact/dialog';
import { TabView, TabPanel } from 'primereact/tabview';
import { updateCourseProgress } from '../../services/employeeApi.js';

export default function LmsModule({ employee, courses = [], toast, onRefresh }) {
  const [certCourse, setCertCourse] = useState(null);
  const [updatingId, setUpdatingId] = useState(null);

  const completedCount = courses.filter((c) => c.status === 'Completed').length;
  const overallPct = courses.length ? Math.round((completedCount / courses.length) * 100) : 0;

  const handleAdvanceCourse = async (course, targetProgress) => {
    setUpdatingId(course.id);
    try {
      await updateCourseProgress(course.id, targetProgress);
      toast.current?.show({
        severity: 'success',
        summary: targetProgress === 100 ? 'Certification Earned!' : 'Progress Saved',
        detail: targetProgress === 100 ? `Completed "${course.title}"` : `Updated to ${targetProgress}%`,
        life: 3500
      });
      await onRefresh();
    } catch (err) {
      toast.current?.show({ severity: 'error', summary: 'LMS Update Failed', detail: err.message, life: 4000 });
    } finally {
      setUpdatingId(null);
    }
  };

  const renderCourseGrid = (list) => (
    <div className="grid">
      {list.map((c) => (
        <div key={c.id} className="col-12 md:col-6">
          <div className="p-4 border-round-xl border-1 theme-card-border bg-white h-full flex flex-column justify-content-between gap-3">
            <div>
              <div className="flex align-items-center justify-content-between gap-2 mb-2">
                <div className="flex gap-1">
                  <Tag value={c.category} className="theme-soft-pill font-bold" />
                  {c.mandatory && <Tag value="Mandatory Compliance" severity="danger" />}
                </div>
                <span className="text-xs font-semibold text-600">
                  <i className="pi pi-clock mr-1" />{c.duration}
                </span>
              </div>
              <h3 className="m-0 text-base font-bold text-900">{c.title}</h3>
            </div>

            <div className="flex flex-column gap-2">
              <div className="flex justify-content-between text-xs font-bold">
                <span>{c.status}</span>
                <span className="theme-soft-text">{c.progress}%</span>
              </div>
              <ProgressBar value={c.progress} showValue={false} style={{ height: '8px' }} />

              <div className="flex flex-wrap justify-content-between align-items-center gap-2 pt-2">
                {c.status === 'Completed' ? (
                  <Button
                    label="View Certificate"
                    icon="pi pi-verified"
                    outlined
                    size="small"
                    className="theme-btn-outlined font-bold"
                    onClick={() => setCertCourse(c)}
                  />
                ) : (
                  <div className="flex gap-2">
                    {c.progress < 50 && (
                      <Button
                        label="Start (50%)"
                        size="small"
                        outlined
                        loading={updatingId === c.id}
                        className="theme-btn-outlined"
                        onClick={() => handleAdvanceCourse(c, 50)}
                      />
                    )}
                    <Button
                      label="Complete & Certify"
                      icon="pi pi-check"
                      size="small"
                      loading={updatingId === c.id}
                      className="btn-primary-emerald"
                      onClick={() => handleAdvanceCourse(c, 100)}
                    />
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      ))}
    </div>
  );

  return (
    <div className="flex flex-column gap-4 animate-fade-up">
      <div className="hrms-page-banner">
        <div className="flex align-items-center gap-3">
          <div className="hrms-banner-icon">
            <i className="pi pi-graduation-cap text-xl" />
          </div>
          <div>
            <h2 className="m-0 text-2xl font-black text-900">Learning &amp; Compliance (LMS)</h2>
            <p className="m-0 text-xs text-600 mt-1">Role-based courses, mandatory compliance training &amp; verified certifications</p>
          </div>
        </div>
      </div>

      {/* Compliance Progress Summary Banner */}
      <Card className="hrms-card">
        <div className="flex flex-wrap align-items-center justify-content-between gap-4">
          <div className="flex align-items-center gap-4">
            <Knob value={overallPct} size={82} readOnly valueTemplate="{value}%" valueColor="var(--theme-primary)" rangeColor="#e2e8f0" />
            <div>
              <h3 className="m-0 text-lg font-black text-900">Training &amp; Certification Completion</h3>
              <p className="m-0 text-xs text-600 mt-1">
                {completedCount} of {courses.length} assigned courses completed &bull; {courses.filter((c) => c.certificateId).length} certificates issued
              </p>
            </div>
          </div>
          <Tag value={overallPct === 100 ? '100% Compliant' : 'Training Active'} severity={overallPct === 100 ? 'success' : 'info'} rounded className="font-bold px-3 py-2" />
        </div>
      </Card>

      <Card className="hrms-card">
        <TabView>
          <TabPanel header="All Courses" leftIcon="pi pi-book mr-2">
            {renderCourseGrid(courses)}
          </TabPanel>
          <TabPanel header="Mandatory Compliance" leftIcon="pi pi-shield mr-2">
            {renderCourseGrid(courses.filter((c) => c.mandatory))}
          </TabPanel>
          <TabPanel header="My Certifications" leftIcon="pi pi-verified mr-2">
            {renderCourseGrid(courses.filter((c) => c.certificateId))}
          </TabPanel>
        </TabView>
      </Card>

      {/* Digital Certificate Modal */}
      <Dialog visible={Boolean(certCourse)} onHide={() => setCertCourse(null)} header="Verified Course Certificate" style={{ width: '480px', maxWidth: '94vw' }} modal>
        {certCourse && (
          <div className="p-4 border-round-2xl border-2 theme-card-border text-center flex flex-column align-items-center gap-3" style={{ background: 'var(--theme-soft-bg)' }}>
            <div className="w-4rem h-4rem border-circle flex align-items-center justify-content-center theme-logo-box text-white shadow-2">
              <i className="pi pi-verified text-3xl" />
            </div>
            <div className="text-xs font-bold uppercase tracking-wider theme-soft-text">Certificate of Completion</div>
            <h3 className="m-0 text-xl font-black text-900">{employee?.name}</h3>
            <p className="m-0 text-xs text-700">
              has successfully completed <strong>{certCourse.title}</strong> ({certCourse.category} Track)
            </p>
            <Tag value={`Credential ID: ${certCourse.certificateId}`} className="theme-soft-pill font-bold" />
          </div>
        )}
      </Dialog>
    </div>
  );
}
