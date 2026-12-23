import React, { useState, useEffect, useRef } from 'react';
import { Dialog } from 'primereact/dialog';
import { InputText } from 'primereact/inputtext';
import { Dropdown } from 'primereact/dropdown';
import { Calendar } from 'primereact/calendar';
import { FileUpload } from 'primereact/fileupload';
import { Avatar } from 'primereact/avatar';
import { Button } from 'primereact/button';
import {
  DEPARTMENT_DROPDOWN_OPTIONS,
  ROLE_PRESET_OPTIONS,
  LOCATION_OPTIONS,
  CLIENT_OPTIONS,
  getInitials
} from '../constants/departments.js';

const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024; // 5MB

export default function EmployeeFormDialog({
  visible,
  employee,
  onHide,
  onSave,
  submitting
}) {
  const fileUploadRef = useRef(null);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [designation, setDesignation] = useState('');
  const [department, setDepartment] = useState('Engineering');
  const [location, setLocation] = useState('Hyderabad HQ');
  const [clientName, setClientName] = useState('Internal');
  const [leaveCreditMode, setLeaveCreditMode] = useState('prorata');
  const [dateOfJoining, setDateOfJoining] = useState(new Date());
  const [photoFile, setPhotoFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [validationError, setValidationError] = useState('');

  useEffect(() => {
    if (!visible) return;

    if (employee) {
      setName(employee.name || '');
      setEmail(employee.email || '');
      setDesignation(employee.designation || '');
      setDepartment(employee.department || 'Engineering');
      setLocation(employee.location || 'Hyderabad HQ');
      setClientName(employee.clientName || 'Internal');
      setDateOfJoining(employee.dateOfJoining ? new Date(employee.dateOfJoining) : new Date());
      setPreviewUrl(employee.photoUrl || '');
    } else {
      setName('');
      setEmail('');
      setDesignation('');
      setDepartment('Engineering');
      setLocation('Hyderabad HQ');
      setClientName('Internal');
      setLeaveCreditMode('prorata');
      setDateOfJoining(new Date());
      setPreviewUrl('');
    }
    setPhotoFile(null);
    setValidationError('');
    if (fileUploadRef.current) {
      fileUploadRef.current.clear();
    }
  }, [visible, employee]);

  useEffect(() => {
    return () => {
      if (previewUrl && previewUrl.startsWith('blob:')) {
        URL.revokeObjectURL(previewUrl);
      }
    };
  }, [previewUrl]);

  const handleFileSelect = (event) => {
    const file = event.files?.[0];
    if (!file) return;

    if (file.size > MAX_FILE_SIZE_BYTES) {
      setValidationError('Profile photo must be 5MB or smaller.');
      fileUploadRef.current?.clear();
      return;
    }

    setValidationError('');
    setPhotoFile(file);
    setPreviewUrl(URL.createObjectURL(file));
  };

  const handleClearPhoto = () => {
    setPhotoFile(null);
    setPreviewUrl(employee?.photoUrl || '');
    fileUploadRef.current?.clear();
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    setValidationError('');

    if (!name.trim() || !email.trim() || !designation.trim() || !department || !dateOfJoining) {
      setValidationError('Please complete all required fields.');
      return;
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setValidationError('Please enter a valid email address.');
      return;
    }

    onSave({
      name,
      email,
      designation,
      department,
      location: location || 'Hyderabad HQ',
      clientName: clientName || 'Internal',
      leaveCreditMode,
      dateOfJoining,
      photoFile
    });
  };

  const footer = (
    <div className="flex justify-content-end gap-2 pt-2">
      <Button
        type="button"
        label="Cancel"
        icon="pi pi-times"
        outlined
        severity="secondary"
        onClick={onHide}
        disabled={submitting}
      />
      <Button
        type="submit"
        form="employee-form"
        label={employee ? 'Save Changes' : 'Onboard Employee'}
        icon="pi pi-check"
        loading={submitting}
      />
    </div>
  );

  return (
    <Dialog
      visible={visible}
      onHide={onHide}
      header={
        <div className="flex align-items-center gap-2">
          <i className={`pi ${employee ? 'pi-user-edit' : 'pi-user-plus'} text-primary text-xl`} />
          <span>{employee ? 'Update Employee Details' : 'Onboard New Employee'}</span>
        </div>
      }
      footer={footer}
      style={{ width: 'min(94vw, 560px)' }}
      modal
      draggable={false}
    >
      <form id="employee-form" onSubmit={handleSubmit} className="flex flex-column gap-3 pt-2">
        {validationError && (
          <div className="p-3 border-round bg-red-50 text-red-700 border-1 border-red-200 text-sm flex align-items-center gap-2">
            <i className="pi pi-exclamation-triangle" />
            <span>{validationError}</span>
          </div>
        )}

        {/* Photo Preview & Upload */}
        <div className="surface-50 border-1 surface-border border-round p-3 flex flex-wrap align-items-center justify-content-between gap-3">
          <div className="flex align-items-center gap-3">
            {previewUrl ? (
              <Avatar image={previewUrl} size="xlarge" shape="circle" className="shadow-2" />
            ) : (
              <Avatar
                label={getInitials(name || 'New')}
                size="xlarge"
                shape="circle"
                style={{ backgroundColor: '#6366f1', color: '#ffffff' }}
              />
            )}
            <div>
              <div className="font-semibold text-900 text-sm">Profile Photograph</div>
              <div className="text-600 text-xs mt-1">.jpg, .jpeg, .png, .webp (max 5MB)</div>
            </div>
          </div>

          <div className="flex align-items-center gap-2">
            <FileUpload
              ref={fileUploadRef}
              mode="basic"
              name="photo"
              accept=".jpg,.jpeg,.png,.webp"
              maxFileSize={MAX_FILE_SIZE_BYTES}
              auto={false}
              customUpload
              onSelect={handleFileSelect}
              chooseLabel={previewUrl ? 'Replace Photo' : 'Upload Photo'}
              chooseOptions={{ icon: 'pi pi-cloud-upload', className: 'p-button-sm p-button-outlined' }}
            />
            {photoFile && (
              <Button
                type="button"
                icon="pi pi-times"
                rounded
                text
                severity="secondary"
                onClick={handleClearPhoto}
                tooltip="Clear selected file"
              />
            )}
          </div>
        </div>

        <div className="grid">
          <div className="col-12 md:col-6 flex flex-column gap-2">
            <label htmlFor="emp-name" className="font-semibold text-sm text-800">
              Full Name <span className="text-red-500">*</span>
            </label>
            <InputText
              id="emp-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Ayesha Siddiqui"
              required
              className="w-full"
            />
          </div>

          <div className="col-12 md:col-6 flex flex-column gap-2">
            <label htmlFor="emp-email" className="font-semibold text-sm text-800">
              Email Address <span className="text-red-500">*</span>
            </label>
            <InputText
              id="emp-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="ayesha@company.com"
              required
              className="w-full"
            />
          </div>

          <div className="col-12 md:col-6 flex flex-column gap-2">
            <label htmlFor="emp-designation" className="font-semibold text-sm text-800">
              Role / Designation <span className="text-red-500">*</span>
            </label>
            <Dropdown
              inputId="emp-designation"
              value={designation}
              options={ROLE_PRESET_OPTIONS}
              editable
              onChange={(e) => setDesignation(e.value || '')}
              placeholder="Select or type custom role"
              className="w-full"
            />
          </div>

          <div className="col-12 md:col-6 flex flex-column gap-2">
            <label htmlFor="emp-dept" className="font-semibold text-sm text-800">
              Department <span className="text-red-500">*</span>
            </label>
            <Dropdown
              inputId="emp-dept"
              value={department}
              options={DEPARTMENT_DROPDOWN_OPTIONS}
              editable
              onChange={(e) => setDepartment(e.value || '')}
              placeholder="Select or type department"
              className="w-full"
            />
          </div>

          <div className="col-12 md:col-6 flex flex-column gap-2">
            <label htmlFor="emp-loc" className="font-semibold text-sm text-800">
              Office Location
            </label>
            <Dropdown
              inputId="emp-loc"
              value={location}
              options={LOCATION_OPTIONS.map((l) => ({ label: l, value: l }))}
              editable
              onChange={(e) => setLocation(e.value || 'Hyderabad HQ')}
              placeholder="Select office location"
              className="w-full"
            />
          </div>

          <div className="col-12 md:col-6 flex flex-column gap-2">
            <label htmlFor="emp-client" className="font-semibold text-sm text-800">
              Client Holiday Calendar
            </label>
            <Dropdown
              inputId="emp-client"
              value={clientName}
              options={CLIENT_OPTIONS.map((c) => ({ label: c, value: c }))}
              editable
              onChange={(e) => setClientName(e.value || 'Internal')}
              placeholder="Select client calendar"
              className="w-full"
            />
          </div>

          {!employee && (
            <div className="col-12 md:col-6 flex flex-column gap-2">
              <label htmlFor="emp-leave-credit" className="font-semibold text-sm text-800">
                Joining Leave Credit Policy
              </label>
              <Dropdown
                inputId="emp-leave-credit"
                value={leaveCreditMode}
                options={[
                  { label: 'Pro-Rata by Joining Month (Standard)', value: 'prorata' },
                  { label: 'Full Annual Quota Upfront', value: 'full' }
                ]}
                onChange={(e) => setLeaveCreditMode(e.value)}
                className="w-full"
              />
            </div>
          )}

          <div className={`${employee ? 'col-12' : 'col-12 md:col-6'} flex flex-column gap-2`}>
            <label htmlFor="emp-doj" className="font-semibold text-sm text-800">
              Date of Joining <span className="text-red-500">*</span>
            </label>
            <Calendar
              inputId="emp-doj"
              value={dateOfJoining}
              onChange={(e) => setDateOfJoining(e.value)}
              showIcon
              dateFormat="M dd, yy"
              className="w-full"
            />
          </div>
        </div>
      </form>
    </Dialog>
  );
}
