import React, { useState } from 'react';
import { Dialog } from 'primereact/dialog';
import { InputText } from 'primereact/inputtext';
import { Password } from 'primereact/password';
import { Button } from 'primereact/button';
import { Message } from 'primereact/message';
import { adminLogin } from '../services/employeeApi.js';

export default function AdminLoginDialog({
  visible,
  onHide,
  onLoginSuccess
}) {
  const [email, setEmail] = useState('admin@company.com');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  const handleLogin = async (e) => {
    e.preventDefault();
    setErrorMessage('');

    if (!email.trim() || !password) {
      setErrorMessage('Please enter both admin email and password.');
      return;
    }

    setLoading(true);
    try {
      const res = await adminLogin({
        email: email.trim().toLowerCase(),
        password
      });

      sessionStorage.setItem('admin_token', res.adminToken);
      sessionStorage.setItem('admin_email', res.admin.email);

      onLoginSuccess?.(res.admin);
      onHide?.();
    } catch (err) {
      setErrorMessage(err.message || 'Invalid admin credentials.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog
      visible={visible}
      onHide={onHide}
      header={
        <div className="flex align-items-center gap-3">
          <div className="w-2rem h-2rem border-round-lg flex align-items-center justify-content-center theme-soft-pill">
            <i className="pi pi-lock text-base font-bold" />
          </div>
          <div>
            <div className="font-extrabold text-lg text-900 line-height-1">Admin Portal Access</div>
            <div className="text-xs text-500 mt-1">Authorized personnel only</div>
          </div>
        </div>
      }
      style={{ width: '420px', maxWidth: '92vw' }}
      className="p-fluid border-round-2xl shadow-6"
    >
      <form onSubmit={handleLogin} className="flex flex-column gap-3 pt-2">
        {errorMessage && (
          <Message severity="error" text={errorMessage} className="w-full text-xs" />
        )}

        <div className="flex flex-column gap-2">
          <label htmlFor="admin-email" className="font-semibold text-xs text-800 flex align-items-center gap-2">
            <i className="pi pi-envelope theme-accent-text font-bold" />
            <span>Admin Email</span>
          </label>
          <InputText
            id="admin-email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="admin@company.com"
            required
            className="custom-input"
          />
        </div>

        <div className="flex flex-column gap-2">
          <label htmlFor="admin-pass" className="font-semibold text-xs text-800 flex align-items-center gap-2">
            <i className="pi pi-key theme-accent-text font-bold" />
            <span>Admin Password</span>
          </label>
          <Password
            inputId="admin-pass"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Enter admin password"
            feedback={false}
            toggleMask
            required
            className="w-full"
            inputClassName="w-full custom-input"
          />
        </div>

        {/* Quick Credentials Info Box for Admin */}
        <div className="p-2 border-round-lg theme-soft-pill text-xs flex flex-column gap-1">
          <div className="font-bold flex align-items-center gap-1">
            <i className="pi pi-shield text-xs" />
            <span>Configured Admin Credentials (.env):</span>
          </div>
          <div className="text-600">
            Email: <strong>admin@company.com</strong>
          </div>
          <div className="text-600">
            Password: <strong>AdminPassword2026!</strong>
          </div>
        </div>

        <div className="flex justify-content-end gap-2 pt-2">
          <Button
            type="button"
            label="Cancel"
            text
            severity="secondary"
            onClick={onHide}
          />
          <Button
            type="submit"
            label="Enter Admin Portal"
            icon="pi pi-arrow-right"
            iconPos="right"
            loading={loading}
            className="btn-primary-emerald"
          />
        </div>
      </form>
    </Dialog>
  );
}
