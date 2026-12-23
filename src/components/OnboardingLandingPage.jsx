import React, { useState, useEffect, useRef } from 'react';
import { Card } from 'primereact/card';
import { InputText } from 'primereact/inputtext';
import { Password } from 'primereact/password';
import { Calendar } from 'primereact/calendar';
import { Dropdown } from 'primereact/dropdown';
import { FileUpload } from 'primereact/fileupload';
import { Avatar } from 'primereact/avatar';
import { Button } from 'primereact/button';
import { Tag } from 'primereact/tag';
import { Steps } from 'primereact/steps';
import { Message } from 'primereact/message';
import ThemeSwitcher from './ThemeSwitcher.jsx';
import {
  getInitials,
  formatJoiningDate,
  LOCATION_OPTIONS,
  CLIENT_OPTIONS
} from '../constants/departments.js';
import {
  createEmployee,
  employeeLogin,
  activateEmployeeOtp,
  resendActivationOtp,
  forgotPassword,
  verifyResetToken,
  resetPassword
} from '../services/employeeApi.js';

const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024; // 5MB

const STEP_ITEMS = [
  { label: 'Register Account' },
  { label: 'Verify OTP' },
  { label: 'Active Status' }
];

export default function OnboardingLandingPage({
  toast,
  resetTokenFromUrl,
  onClearResetToken,
  onEmployeeAuthenticated,
  onAdminAuthenticated,
  onOnboardingComplete,
  onOpenAdminPortal,
  themeKey,
  onChangeTheme
}) {
  const fileUploadRef = useRef(null);

  // Auth / Page Mode: 'login' | 'signup' | 'forgot' | 'reset'
  const [authMode, setAuthMode] = useState(resetTokenFromUrl ? 'reset' : 'login');

  // Existing Employee Login State
  const [loginIdentifier, setLoginIdentifier] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginLoading, setLoginLoading] = useState(false);
  const [loginError, setLoginError] = useState('');

  // Forgot Password State
  const [forgotIdentifier, setForgotIdentifier] = useState('');
  const [forgotLoading, setForgotLoading] = useState(false);
  const [forgotError, setForgotError] = useState('');
  const [forgotSuccessInfo, setForgotSuccessInfo] = useState(null);

  // Reset Password (from Email Link) State
  const [resetCheckLoading, setResetCheckLoading] = useState(false);
  const [resetUserMeta, setResetUserMeta] = useState(null);
  const [resetTokenError, setResetTokenError] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [resetSubmitting, setResetSubmitting] = useState(false);
  const [resetDone, setResetDone] = useState(false);

  // New Employee OTP Sign-Up Form State
  const [name, setName] = useState('');
  const [designation, setDesignation] = useState('');
  const [userId, setUserId] = useState('');
  const [signupPassword, setSignupPassword] = useState('');
  const [email, setEmail] = useState('');
  const [location, setLocation] = useState('Hyderabad HQ');
  const [clientName, setClientName] = useState('Internal');
  const [dateOfJoining, setDateOfJoining] = useState(new Date());
  const [photoFile, setPhotoFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState('');

  // OTP verification state
  const [otpSent, setOtpSent] = useState(false);
  const [otpChallenge, setOtpChallenge] = useState('');
  const [verifiedTargetEmail, setVerifiedTargetEmail] = useState('');
  const [otpDigits, setOtpDigits] = useState(['', '', '', '', '', '']);
  const [otpError, setOtpError] = useState('');
  const [isEmailVerified, setIsEmailVerified] = useState(false);
  const [emailVerificationToken, setEmailVerificationToken] = useState('');
  const [sendingOtp, setSendingOtp] = useState(false);
  const [verifyingOtp, setVerifyingOtp] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);

  // Refs for 6 OTP input boxes
  const otp0Ref = useRef(null);
  const otp1Ref = useRef(null);
  const otp2Ref = useRef(null);
  const otp3Ref = useRef(null);
  const otp4Ref = useRef(null);
  const otp5Ref = useRef(null);
  const otpRefs = [otp0Ref, otp1Ref, otp2Ref, otp3Ref, otp4Ref, otp5Ref];

  // Sign-Up Submission & Activation State
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [registeredEmployee, setRegisteredEmployee] = useState(null);
  const [completedSignup, setCompletedSignup] = useState(null);
  const [pendingLoginActivation, setPendingLoginActivation] = useState(null);

  // Validate resetToken when present in URL
  useEffect(() => {
    if (!resetTokenFromUrl) return;
    setAuthMode('reset');
    setResetCheckLoading(true);
    setResetTokenError('');
    setResetDone(false);

    verifyResetToken(resetTokenFromUrl)
      .then((res) => {
        setResetUserMeta({
          name: res.name,
          email: res.email,
          userId: res.userId
        });
      })
      .catch((err) => {
        setResetTokenError(err.message || 'This reset link is invalid or has expired.');
      })
      .finally(() => {
        setResetCheckLoading(false);
      });
  }, [resetTokenFromUrl]);

  useEffect(() => {
    if (resendCooldown <= 0) return undefined;
    const timer = setInterval(() => {
      setResendCooldown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [resendCooldown]);

  useEffect(() => {
    return () => {
      if (previewUrl && previewUrl.startsWith('blob:')) {
        URL.revokeObjectURL(previewUrl);
      }
    };
  }, [previewUrl]);

  const activeStepIndex = completedSignup ? 2 : registeredEmployee ? 1 : 0;

  // --- EXISTING EMPLOYEE LOGIN ---
  const handleEmployeeLoginSubmit = async (e) => {
    e.preventDefault();
    setLoginError('');
    setPendingLoginActivation(null);

    if (!loginIdentifier.trim() || !loginPassword) {
      setLoginError('Please enter your User ID (or Email) and Password.');
      return;
    }

    setLoginLoading(true);
    try {
      const res = await employeeLogin({
        identifier: loginIdentifier.trim(),
        password: loginPassword
      });

      if (res.role === 'admin' && res.adminToken) {
        sessionStorage.setItem('admin_token', res.adminToken);
        sessionStorage.setItem('admin_email', res.admin?.email || '');
        toast.current?.show({
          severity: 'success',
          summary: 'Admin Signed In',
          detail: res.message,
          life: 3500
        });
        onAdminAuthenticated?.(res.admin);
        return;
      }

      sessionStorage.setItem('employee_token', res.employeeToken);
      toast.current?.show({
        severity: 'success',
        summary: 'Signed In',
        detail: res.message,
        life: 3500
      });
      onEmployeeAuthenticated?.(res.employee);
    } catch (err) {
      setLoginError(err.message || 'Sign-in failed. Please check your credentials.');
      if (err.data?.needsOtpActivation && err.data?.email) {
        setPendingLoginActivation({
          email: err.data.email,
          name: err.data.name || 'Employee'
        });
      }
    } finally {
      setLoginLoading(false);
    }
  };

  const handleStartPendingActivation = async (identifierOverride) => {
    const targetId = identifierOverride || pendingLoginActivation?.email || loginIdentifier.trim();
    if (!targetId) return;
    setSendingOtp(true);
    setFormError('');
    setOtpError('');
    try {
      const res = await resendActivationOtp({ identifier: targetId });
      setRegisteredEmployee({
        name: pendingLoginActivation?.name || 'Employee',
        email: res.email,
        status: 'Registered',
        userId: loginIdentifier.trim()
      });
      setOtpChallenge(res.otpChallenge);
      setVerifiedTargetEmail(res.email);
      setOtpDigits(['', '', '', '', '', '']);
      setOtpSent(true);
      setResendCooldown(60);
      setPendingLoginActivation(null);
      setAuthMode('signup');
      toast.current?.show({
        severity: 'info',
        summary: 'Activation OTP Sent',
        detail: res.message,
        life: 5000
      });
      setTimeout(() => otp0Ref.current?.focus(), 150);
    } catch (err) {
      toast.current?.show({
        severity: 'error',
        summary: 'OTP Failed',
        detail: err.message,
        life: 4500
      });
    } finally {
      setSendingOtp(false);
    }
  };

  // --- FORGOT PASSWORD: SEND RESET LINK ---
  const handleForgotSubmit = async (e) => {
    e.preventDefault();
    setForgotError('');
    setForgotSuccessInfo(null);

    if (!forgotIdentifier.trim()) {
      setForgotError('Please enter your registered Email ID or User ID.');
      return;
    }

    setForgotLoading(true);
    try {
      const res = await forgotPassword({ identifier: forgotIdentifier.trim() });
      setForgotSuccessInfo({
        maskedEmail: res.maskedEmail,
        message: res.message
      });
      toast.current?.show({
        severity: 'success',
        summary: 'Reset Link Sent',
        detail: res.message,
        life: 5000
      });
    } catch (err) {
      setForgotError(err.message || 'Unable to send reset link.');
    } finally {
      setForgotLoading(false);
    }
  };

  // --- RESET PASSWORD FROM EMAIL LINK ---
  const handleResetPasswordSubmit = async (e) => {
    e.preventDefault();
    setResetTokenError('');

    if (!newPassword || newPassword.length < 6) {
      setResetTokenError('Password must be at least 6 characters long.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setResetTokenError('Passwords do not match. Please confirm your new password.');
      return;
    }

    setResetSubmitting(true);
    try {
      const res = await resetPassword({
        token: resetTokenFromUrl,
        newPassword
      });
      setResetDone(true);
      setLoginIdentifier(res.userId || res.email || '');
      toast.current?.show({
        severity: 'success',
        summary: 'Password Reset Complete',
        detail: res.message,
        life: 5000
      });
    } catch (err) {
      setResetTokenError(err.message || 'Failed to update password.');
    } finally {
      setResetSubmitting(false);
    }
  };

  // --- NEW EMPLOYEE SIGN-UP: OTP HANDLERS ---
  const handleSuggestUserId = () => {
    const baseSource = name.trim() || email.split('@')[0] || 'emp';
    const cleanBase = baseSource
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '.')
      .replace(/^\.+|\.+$/g, '')
      .slice(0, 14);
    const num = Math.floor(10 + Math.random() * 89);
    setUserId(`${cleanBase || 'emp'}${num}`);
  };

  const handleResendActivationOtp = async () => {
    const targetEmail = registeredEmployee?.email || verifiedTargetEmail || email.trim().toLowerCase();
    if (!targetEmail) return;
    setOtpError('');
    setSendingOtp(true);
    try {
      const res = await resendActivationOtp({ identifier: targetEmail });
      setOtpChallenge(res.otpChallenge);
      setOtpDigits(['', '', '', '', '', '']);
      setResendCooldown(60);
      toast.current?.show({
        severity: 'info',
        summary: 'Activation OTP Resent',
        detail: res.message,
        life: 5000
      });
      setTimeout(() => otp0Ref.current?.focus(), 150);
    } catch (err) {
      setOtpError(err.message || 'Could not resend OTP.');
    } finally {
      setSendingOtp(false);
    }
  };

  const handleOtpDigitChange = (index, val) => {
    setOtpError('');
    const numeric = val.replace(/\D/g, '');

    if (numeric.length > 1) {
      const newDigits = [...otpDigits];
      for (let i = 0; i < 6; i++) {
        newDigits[i] = numeric[i] || '';
      }
      setOtpDigits(newDigits);
      const nextFocus = Math.min(numeric.length, 5);
      otpRefs[nextFocus]?.current?.focus();
      return;
    }

    const single = numeric.slice(-1);
    const newDigits = [...otpDigits];
    newDigits[index] = single;
    setOtpDigits(newDigits);

    if (single && index < 5) {
      otpRefs[index + 1]?.current?.focus();
    }
  };

  const handleOtpKeyDown = (index, e) => {
    if (e.key === 'Backspace') {
      if (!otpDigits[index] && index > 0) {
        otpRefs[index - 1]?.current?.focus();
      }
    } else if (e.key === 'ArrowLeft' && index > 0) {
      otpRefs[index - 1]?.current?.focus();
    } else if (e.key === 'ArrowRight' && index < 5) {
      otpRefs[index + 1]?.current?.focus();
    } else if (e.key === 'Enter') {
      e.preventDefault();
      e.stopPropagation();
      handleVerifyOtp();
    }
  };

  const handleOtpPaste = (e) => {
    e.preventDefault();
    setOtpError('');
    const pasteData = e.clipboardData.getData('text') || '';
    const numeric = pasteData.replace(/\D/g, '').slice(0, 6);
    if (!numeric) return;

    const newDigits = ['', '', '', '', '', ''];
    for (let i = 0; i < numeric.length; i++) {
      newDigits[i] = numeric[i];
    }
    setOtpDigits(newDigits);
    const focusTarget = Math.min(numeric.length, 5);
    otpRefs[focusTarget]?.current?.focus();
  };

  const handleVerifyOtp = async () => {
    setFormError('');
    setOtpError('');

    const cleanOtp = otpDigits.join('').replace(/\D/g, '').trim();
    if (!cleanOtp || cleanOtp.length !== 6) {
      setOtpError('Please enter the full 6-digit activation code.');
      return;
    }

    const targetEmail = registeredEmployee?.email || verifiedTargetEmail || email.trim().toLowerCase();
    if (!targetEmail) {
      setOtpError('Registration email missing. Please register again.');
      return;
    }

    setVerifyingOtp(true);
    try {
      const res = await activateEmployeeOtp({
        email: targetEmail,
        otp: cleanOtp,
        otpChallenge
      });

      if (res.employeeToken) {
        sessionStorage.setItem('employee_token', res.employeeToken);
      }

      setIsEmailVerified(true);
      setRegisteredEmployee(null);
      setCompletedSignup({
        employee: res.employee,
        token: res.employeeToken
      });
      setOtpError('');
      onOnboardingComplete?.();
      toast.current?.show({
        severity: 'success',
        summary: 'Account Active!',
        detail: res.message || 'Status updated from Registered to Active.',
        life: 5000
      });
    } catch (err) {
      const msg = err.message || 'Invalid or expired OTP code.';
      setOtpError(msg);
      toast.current?.show({
        severity: 'error',
        summary: 'Activation Failed',
        detail: msg,
        life: 5000
      });
    } finally {
      setVerifyingOtp(false);
    }
  };

  const handleResetEmail = () => {
    setIsEmailVerified(false);
    setEmailVerificationToken('');
    setOtpSent(false);
    setOtpChallenge('');
    setVerifiedTargetEmail('');
    setOtpDigits(['', '', '', '', '', '']);
    setOtpError('');
    setResendCooldown(0);
    setRegisteredEmployee(null);
  };

  const handleFileSelect = (event) => {
    const file = event.files?.[0];
    if (!file) return;

    if (file.size > MAX_FILE_SIZE_BYTES) {
      setFormError('Profile photo must be 5MB or smaller.');
      fileUploadRef.current?.clear();
      return;
    }

    setFormError('');
    setPhotoFile(file);
    setPreviewUrl(URL.createObjectURL(file));
  };

  const handleClearPhoto = () => {
    setPhotoFile(null);
    setPreviewUrl('');
    fileUploadRef.current?.clear();
  };

  const handleSignupSubmit = async (e) => {
    e.preventDefault();
    setFormError('');

    if (!name.trim()) {
      setFormError('Please enter your full name.');
      return;
    }
    const cleanUid = userId.trim().toLowerCase().replace(/\s+/g, '');
    if (!cleanUid || cleanUid.length < 3 || !/^[a-z0-9._-]+$/.test(cleanUid)) {
      setFormError('Please choose a User ID (at least 3 characters: letters, numbers, ".", "_", or "-").');
      return;
    }
    if (!signupPassword || signupPassword.length < 6) {
      setFormError('Please create a password with at least 6 characters.');
      return;
    }
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setFormError('Please enter a valid email address.');
      return;
    }
    if (!dateOfJoining) {
      setFormError('Please select your Date of Joining.');
      return;
    }

    setSubmitting(true);
    try {
      const result = await createEmployee({
        name: name.trim(),
        email: cleanEmail,
        userId: cleanUid,
        password: signupPassword,
        designation: designation.trim(),
        department: '',
        location: location || 'Hyderabad HQ',
        clientName: clientName || 'Internal',
        dateOfJoining,
        photoFile,
        onboardingMode: true
      });

      setRegisteredEmployee(result.data);
      setOtpChallenge(result.otpChallenge);
      setVerifiedTargetEmail(result.data.email);
      setOtpDigits(['', '', '', '', '', '']);
      setOtpSent(true);
      setResendCooldown(60);

      toast.current?.show({
        severity: 'info',
        summary: 'Registered — Verify OTP',
        detail: result.message,
        life: 5500
      });

      if (Array.isArray(result.warnings) && result.warnings.length > 0) {
        result.warnings.forEach((warning) => {
          toast.current?.show({
            severity: 'warn',
            summary: 'Notice',
            detail: warning,
            life: 6000
          });
        });
      }

      onOnboardingComplete?.();
      setTimeout(() => otp0Ref.current?.focus(), 180);
    } catch (err) {
      setFormError(err.message || 'Registration failed.');
      toast.current?.show({
        severity: 'error',
        summary: 'Registration Error',
        detail: err.message,
        life: 5000
      });
    } finally {
      setSubmitting(false);
    }
  };

  // Switch active mode helper
  const switchMode = (targetMode) => {
    setAuthMode(targetMode);
    setLoginError('');
    setForgotError('');
    setFormError('');
    if (targetMode !== 'reset') {
      onClearResetToken?.();
    }
  };

  return (
    <div className="portal-landing-bg flex flex-column justify-content-between min-h-screen">
      {/* Ambient Luminous Floating Orbs */}
      <div className="orb-glow-1" />
      <div className="orb-glow-2" />

      {/* Minimal Professional Header */}
      <header className="sticky top-0 z-3 theme-header-bar">
        <div className="portal-shell px-4 py-3 flex flex-wrap align-items-center justify-content-between gap-3">
          <div className="flex align-items-center gap-3">
            <div className="w-2rem h-2rem border-round-xl flex align-items-center justify-content-center shadow-2 theme-logo-box" style={{ width: '2.4rem', height: '2.4rem' }}>
              <i className="pi pi-lock text-white text-base" />
            </div>
            <div>
              <div className="text-lg font-extrabold text-900 tracking-tight line-height-1">
                TeamPulse
              </div>
              <div className="text-xs text-600 font-medium mt-1">
                Employee Portal
              </div>
            </div>
          </div>

          <div className="flex flex-wrap align-items-center gap-2">
            <ThemeSwitcher themeKey={themeKey} onChangeTheme={onChangeTheme} />
            <Button
              label="Admin"
              icon="pi pi-shield"
              outlined
              severity="secondary"
              onClick={onOpenAdminPortal}
              className="p-button-sm font-semibold theme-btn-outlined"
              tooltip="Admin access only"
              tooltipOptions={{ position: 'bottom' }}
            />
          </div>
        </div>
      </header>

      {/* Centered Single-Card Layout (Unified 520px Dimensions for Both Tabs) */}
      <main className="flex-1 flex align-items-center justify-content-center px-3 py-5 relative z-2">
        <div className="w-full animate-fade-up" style={{ maxWidth: '520px' }}>
          <Card className="onboarding-card shadow-4" style={{ minHeight: '520px' }}>
            <div className="flex flex-column justify-content-between" style={{ minHeight: '460px' }}>
              {/* Top Mode Switcher Tabs (Shown for login / signup / forgot) */}
              {authMode !== 'reset' && !completedSignup && (
                <div className="auth-tab-switcher mb-4">
                  <button
                    type="button"
                    className={`auth-tab-btn ${authMode === 'login' || authMode === 'forgot' ? 'active' : ''}`}
                    onClick={() => switchMode('login')}
                  >
                    <i className="pi pi-sign-in" />
                    <span>Sign In</span>
                  </button>
                  <button
                    type="button"
                    className={`auth-tab-btn ${authMode === 'signup' ? 'active' : ''}`}
                    onClick={() => switchMode('signup')}
                  >
                    <i className="pi pi-user-plus" />
                    <span>New Employee</span>
                  </button>
                </div>
              )}

              <div className="flex-1 flex flex-column justify-content-center">

              {/* ============================================================
                  MODE 1: EXISTING EMPLOYEE SIGN-IN (User ID + Password)
                 ============================================================ */}
              {authMode === 'login' && (
                <div className="flex flex-column gap-4 animate-fade-up">
                  <div className="flex align-items-center justify-content-between gap-2">
                    <div>
                      <h2 className="m-0 text-2xl font-black text-900 tracking-tight">
                        Employee Sign In
                      </h2>
                      <p className="m-0 text-xs text-600 mt-1">
                        Access your account with your User ID &amp; Password
                      </p>
                    </div>
                    <span className="w-3rem h-3rem border-round-xl flex align-items-center justify-content-center theme-soft-pill">
                      <i className="pi pi-lock-open auto-float text-xl font-bold" />
                    </span>
                  </div>

                  {loginError && (
                    <div className="flex flex-column gap-2">
                      <Message severity="error" text={loginError} className="w-full text-xs" />
                      {pendingLoginActivation && (
                        <Button
                          type="button"
                          label={`Verify OTP & Activate (${pendingLoginActivation.email})`}
                          icon="pi pi-shield"
                          size="small"
                          loading={sendingOtp}
                          className="btn-verify-otp w-full"
                          onClick={() => handleStartPendingActivation(pendingLoginActivation.email)}
                        />
                      )}
                    </div>
                  )}

                  <form onSubmit={handleEmployeeLoginSubmit} className="flex flex-column gap-3">
                    <div className="flex flex-column gap-2">
                      <label htmlFor="login-uid" className="font-semibold text-xs text-800 flex align-items-center gap-2">
                        <i className="pi pi-id-card theme-accent-text font-bold" />
                        <span>User ID or Registered Email</span>
                        <span className="text-red-500">*</span>
                      </label>
                      <InputText
                        id="login-uid"
                        value={loginIdentifier}
                        onChange={(e) => setLoginIdentifier(e.target.value)}
                        placeholder="e.g. tariq.rahman or name@company.com"
                        required
                        className="w-full custom-input"
                      />
                    </div>

                    <div className="flex flex-column gap-2">
                      <div className="flex align-items-center justify-content-between">
                        <label htmlFor="login-pass" className="font-semibold text-xs text-800 flex align-items-center gap-2">
                          <i className="pi pi-key theme-accent-text font-bold" />
                          <span>Password</span>
                          <span className="text-red-500">*</span>
                        </label>
                        <button
                          type="button"
                          onClick={() => {
                            setForgotIdentifier(loginIdentifier);
                            setForgotSuccessInfo(null);
                            switchMode('forgot');
                          }}
                          className="text-xs font-bold theme-soft-text bg-transparent border-none cursor-pointer p-0 flex align-items-center gap-1 hover:underline"
                        >
                          <i className="pi pi-refresh text-xs" />
                          <span>Forgot Password?</span>
                        </button>
                      </div>
                      <Password
                        inputId="login-pass"
                        value={loginPassword}
                        onChange={(e) => setLoginPassword(e.target.value)}
                        placeholder="Enter your password"
                        feedback={false}
                        toggleMask
                        required
                        inputClassName="custom-input"
                      />
                    </div>

                    <Button
                      type="submit"
                      label="Sign In to Workspace"
                      icon="pi pi-arrow-right"
                      iconPos="right"
                      loading={loginLoading}
                      className="btn-primary-emerald w-full mt-2"
                    />
                  </form>

                  {/* Helpful Quick Switch & Recovery Hint */}
                  <div
                    className="p-3 border-round-xl border-1 theme-card-border flex flex-column gap-2 text-xs text-700"
                    style={{ background: 'var(--theme-subtle-bg)' }}
                  >
                    <div className="flex align-items-center justify-content-between flex-wrap gap-2">
                      <span className="flex align-items-center gap-2">
                        <i className="pi pi-sparkles theme-accent-text font-bold" />
                        <span>New employee joining today?</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => switchMode('signup')}
                        className="text-xs font-bold theme-soft-text bg-transparent border-none cursor-pointer p-0 hover:underline"
                      >
                        Sign up with Email OTP &rarr;
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* ============================================================
                  MODE 2: FORGOT PASSWORD (Send Reset Link to Email)
                 ============================================================ */}
              {authMode === 'forgot' && (
                <div className="flex flex-column gap-4 animate-fade-up">
                  <div className="flex align-items-center justify-content-between gap-2">
                    <div>
                      <h2 className="m-0 text-2xl font-black text-900 tracking-tight">
                        Reset Your Password
                      </h2>
                      <p className="m-0 text-xs text-600 mt-1">
                        We&apos;ll email you a secure link to create a new password
                      </p>
                    </div>
                    <span className="w-3rem h-3rem border-round-xl flex align-items-center justify-content-center theme-soft-pill">
                      <i className="pi pi-send auto-float text-xl font-bold" />
                    </span>
                  </div>

                  {forgotError && (
                    <Message severity="error" text={forgotError} className="w-full text-xs" />
                  )}

                  {forgotSuccessInfo ? (
                    <div
                      className="p-4 border-round-2xl border-1 theme-card-border flex flex-column align-items-center text-center gap-3 animate-fade-up"
                      style={{ background: 'var(--theme-soft-bg)' }}
                    >
                      <div className="w-4rem h-4rem border-circle flex align-items-center justify-content-center verified-pulse shadow-1 theme-soft-pill">
                        <i className="pi pi-envelope text-2xl font-bold" />
                      </div>
                      <div>
                        <h3 className="m-0 text-lg font-black text-900">
                          Reset Link Dispatched!
                        </h3>
                        <p className="m-0 text-xs text-700 mt-2 line-height-3">
                          {forgotSuccessInfo.message}
                        </p>
                      </div>
                      <div className="flex flex-wrap justify-content-center gap-2 mt-1">
                        <Button
                          type="button"
                          label="Back to Sign In"
                          icon="pi pi-arrow-left"
                          className="btn-primary-emerald p-button-sm"
                          onClick={() => switchMode('login')}
                        />
                        <Button
                          type="button"
                          label="Send Another Link"
                          icon="pi pi-refresh"
                          outlined
                          size="small"
                          className="theme-btn-outlined"
                          onClick={() => setForgotSuccessInfo(null)}
                        />
                      </div>
                    </div>
                  ) : (
                    <form onSubmit={handleForgotSubmit} className="flex flex-column gap-3">
                      <div className="flex flex-column gap-2">
                        <label htmlFor="forgot-id" className="font-semibold text-xs text-800 flex align-items-center gap-2">
                          <i className="pi pi-envelope theme-accent-text font-bold" />
                          <span>Registered Email ID or User ID</span>
                          <span className="text-red-500">*</span>
                        </label>
                        <InputText
                          id="forgot-id"
                          value={forgotIdentifier}
                          onChange={(e) => setForgotIdentifier(e.target.value)}
                          placeholder="e.g. tariq@company.com or tariq.rahman"
                          required
                          className="w-full custom-input"
                        />
                      </div>

                      <Button
                        type="submit"
                        label="Send Password Reset Link"
                        icon="pi pi-send"
                        iconPos="right"
                        loading={forgotLoading}
                        className="btn-primary-emerald w-full mt-1"
                      />

                      <Button
                        type="button"
                        label="Back to Employee Sign In"
                        icon="pi pi-arrow-left"
                        text
                        severity="secondary"
                        className="w-full font-semibold text-xs"
                        onClick={() => switchMode('login')}
                      />
                    </form>
                  )}
                </div>
              )}

              {/* ============================================================
                  MODE 3: CREATE NEW PASSWORD (Opened via Email Reset Link)
                 ============================================================ */}
              {authMode === 'reset' && (
                <div className="flex flex-column gap-4 animate-fade-up">
                  <div className="flex align-items-center justify-content-between gap-2">
                    <div>
                      <h2 className="m-0 text-2xl font-black text-900 tracking-tight">
                        Set New Password
                      </h2>
                      <p className="m-0 text-xs text-600 mt-1">
                        Create a fresh password for your TeamPulse account
                      </p>
                    </div>
                    <span className="w-3rem h-3rem border-round-xl flex align-items-center justify-content-center theme-soft-pill">
                      <i className="pi pi-key text-xl font-bold" />
                    </span>
                  </div>

                  {resetCheckLoading ? (
                    <div className="py-5 text-center flex flex-column align-items-center gap-3">
                      <i className="pi pi-cog pi-spin text-4xl theme-accent-text" />
                      <span className="text-sm font-semibold text-700">
                        Verifying your secure reset link...
                      </span>
                    </div>
                  ) : resetDone ? (
                    <div
                      className="p-4 border-round-2xl border-1 theme-card-border text-center flex flex-column align-items-center gap-3 animate-fade-up"
                      style={{ background: 'var(--theme-soft-bg)' }}
                    >
                      <div className="w-4rem h-4rem border-circle flex align-items-center justify-content-center verified-pulse theme-soft-pill">
                        <i className="pi pi-check text-2xl font-bold" />
                      </div>
                      <h3 className="m-0 text-xl font-black text-900">
                        Password Updated!
                      </h3>
                      <p className="m-0 text-xs text-700 line-height-3">
                        Your new password has been saved. You can now sign in with your User ID or Email.
                      </p>
                      <Button
                        label="Sign In Now"
                        icon="pi pi-sign-in"
                        className="btn-primary-emerald mt-1"
                        onClick={() => switchMode('login')}
                      />
                    </div>
                  ) : resetTokenError && !resetUserMeta ? (
                    <div className="flex flex-column gap-3">
                      <Message severity="error" text={resetTokenError} className="w-full text-xs" />
                      <div className="flex gap-2">
                        <Button
                          label="Request New Reset Link"
                          icon="pi pi-send"
                          className="btn-primary-emerald flex-1"
                          onClick={() => switchMode('forgot')}
                        />
                        <Button
                          label="Back to Login"
                          outlined
                          severity="secondary"
                          onClick={() => switchMode('login')}
                        />
                      </div>
                    </div>
                  ) : (
                    <form onSubmit={handleResetPasswordSubmit} className="flex flex-column gap-3">
                      {resetUserMeta && (
                        <div className="p-3 border-round-xl theme-soft-pill text-xs flex align-items-center gap-2">
                          <i className="pi pi-verified theme-accent-text text-base font-bold" />
                          <span>
                            Resetting password for <strong>{resetUserMeta.name}</strong> ({resetUserMeta.userId || resetUserMeta.email})
                          </span>
                        </div>
                      )}

                      {resetTokenError && (
                        <Message severity="error" text={resetTokenError} className="w-full text-xs" />
                      )}

                      <div className="flex flex-column gap-2">
                        <label htmlFor="reset-new-pass" className="font-semibold text-xs text-800 flex align-items-center gap-2">
                          <i className="pi pi-lock theme-accent-text font-bold" />
                          <span>New Password (min 6 characters)</span>
                          <span className="text-red-500">*</span>
                        </label>
                        <Password
                          inputId="reset-new-pass"
                          value={newPassword}
                          onChange={(e) => setNewPassword(e.target.value)}
                          placeholder="Enter new password"
                          toggleMask
                          required
                          inputClassName="custom-input"
                        />
                      </div>

                      <div className="flex flex-column gap-2">
                        <label htmlFor="reset-confirm-pass" className="font-semibold text-xs text-800 flex align-items-center gap-2">
                          <i className="pi pi-check-circle theme-accent-text font-bold" />
                          <span>Confirm New Password</span>
                          <span className="text-red-500">*</span>
                        </label>
                        <Password
                          inputId="reset-confirm-pass"
                          value={confirmPassword}
                          onChange={(e) => setConfirmPassword(e.target.value)}
                          placeholder="Re-enter new password"
                          feedback={false}
                          toggleMask
                          required
                          inputClassName="custom-input"
                        />
                      </div>

                      <Button
                        type="submit"
                        label="Save New Password"
                        icon="pi pi-check"
                        iconPos="right"
                        loading={resetSubmitting}
                        className="btn-primary-emerald w-full mt-2"
                      />
                    </form>
                  )}
                </div>
              )}

              {/* ============================================================
                  MODE 4: NEW EMPLOYEE OTP SIGN-UP
                 ============================================================ */}
              {authMode === 'signup' && completedSignup ? (
                <div className="text-center py-4 px-2 flex flex-column align-items-center gap-3 animate-fade-up">
                  <div className="w-5rem h-5rem border-circle flex align-items-center justify-content-center verified-pulse shadow-2 theme-soft-pill">
                    <i className="pi pi-check text-3xl font-bold" />
                  </div>
                  <h2 className="m-0 text-2xl font-black text-900">
                    Account Activated!
                  </h2>
                  <p className="m-0 text-sm text-600" style={{ maxWidth: '420px' }}>
                    Welcome aboard, <strong>{completedSignup.employee.name}</strong>. Your status is now <strong>Active</strong> and your workspace is ready.
                  </p>

                  {/* Summary Profile Badge */}
                  <div
                    className="w-full p-4 border-round-2xl border-1 theme-card-border flex flex-column gap-3 text-left my-2"
                    style={{ background: 'var(--theme-soft-bg)' }}
                  >
                    <div className="flex align-items-center gap-3">
                      {completedSignup.employee.photoUrl ? (
                        <Avatar
                          image={completedSignup.employee.photoUrl}
                          size="large"
                          shape="circle"
                          className="shadow-2"
                        />
                      ) : (
                        <Avatar
                          label={getInitials(completedSignup.employee.name)}
                          size="large"
                          shape="circle"
                          style={{ background: 'var(--theme-gradient)', color: '#ffffff', fontWeight: 'bold' }}
                        />
                      )}
                      <div>
                        <div className="font-bold text-base text-900">{completedSignup.employee.name}</div>
                        <div className="text-xs text-700">{completedSignup.employee.designation}</div>
                      </div>
                    </div>

                    <div className="grid text-xs text-800 pt-2 border-top-1 theme-card-border">
                      <div className="col-6">
                        <span className="text-600 block mb-1">User ID</span>
                        <strong className="theme-soft-text">@{completedSignup.employee.userId}</strong>
                      </div>
                      <div className="col-6">
                        <span className="text-600 block mb-1">Account Status</span>
                        <Tag value={completedSignup.employee.status || 'Active'} severity="success" />
                      </div>
                      <div className="col-6 mt-2">
                        <span className="text-600 block mb-1">Department</span>
                        <strong className="theme-soft-text">{completedSignup.employee.department}</strong>
                      </div>
                      <div className="col-6 mt-2">
                        <span className="text-600 block mb-1">Date of Joining</span>
                        <strong className="theme-soft-text">
                          {formatJoiningDate(completedSignup.employee.dateOfJoining)}
                        </strong>
                      </div>
                      <div className="col-6 mt-2">
                        <span className="text-600 block mb-1">Verified Email</span>
                        <div className="flex align-items-center gap-1">
                          <i className="pi pi-check-circle theme-accent-text font-bold" />
                          <span className="font-semibold text-900 text-overflow-ellipsis overflow-hidden">
                            {completedSignup.employee.email}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap justify-content-center gap-2 mt-2 w-full">
                    <Button
                      label="Enter My Workspace"
                      icon="pi pi-arrow-right"
                      iconPos="right"
                      className="btn-primary-emerald font-semibold"
                      onClick={() => onEmployeeAuthenticated?.(completedSignup.employee)}
                    />
                    <Button
                      label="Register Another User"
                      icon="pi pi-user-plus"
                      outlined
                      className="font-semibold theme-btn-outlined"
                      onClick={() => {
                        setCompletedSignup(null);
                        setName('');
                        setDesignation('');
                        setUserId('');
                        setSignupPassword('');
                        setEmail('');
                        handleResetEmail();
                        handleClearPhoto();
                      }}
                    />
                  </div>
                </div>
              ) : authMode === 'signup' ? (
                <div className="flex flex-column gap-4 animate-fade-up">
                  {/* Card Title & Header */}
                  <div className="flex flex-wrap align-items-center justify-content-between gap-2">
                    <div>
                      <h2 className="m-0 text-2xl font-black text-900 tracking-tight">
                        {registeredEmployee ? 'Verify OTP to Activate' : 'New Employee Sign-Up'}
                      </h2>
                      <p className="m-0 text-xs text-600 mt-1">
                        {registeredEmployee
                          ? 'Your account is Registered — enter the 6-digit OTP to switch status to Active'
                          : 'Step 1: Register your profile, then verify your email OTP to become Active'}
                      </p>
                    </div>
                    {registeredEmployee && (
                      <Tag
                        value={`Status: ${registeredEmployee.status || 'Registered'}`}
                        severity="warning"
                        icon="pi pi-clock"
                      />
                    )}
                  </div>

                  {/* Visual Step Progress */}
                  <Steps
                    model={STEP_ITEMS}
                    activeIndex={activeStepIndex}
                    readOnly
                    className="emerald-steps"
                  />

                  {formError && (
                    <Message severity="error" text={formError} className="w-full text-xs" />
                  )}

                  {registeredEmployee ? (
                    <div className="flex flex-column gap-3 animate-fade-up">
                      {/* Registered Status Summary Card */}
                      <div
                        className="p-3 border-round-xl border-1 theme-card-border flex flex-wrap align-items-center justify-content-between gap-2"
                        style={{ background: 'var(--theme-soft-bg)' }}
                      >
                        <div>
                          <div className="font-bold text-sm text-900">{registeredEmployee.name}</div>
                          <div className="text-xs text-700">
                            @{registeredEmployee.userId} &bull; {registeredEmployee.email}
                          </div>
                        </div>
                        <div className="flex align-items-center gap-2 text-xs font-bold">
                          <Tag value="Registered" severity="warning" />
                          <i className="pi pi-arrow-right text-600" />
                          <Tag value="Verify OTP -> Active" severity="info" />
                        </div>
                      </div>

                      {/* 6-Digit Activation OTP Drawer */}
                      <div
                        className="p-3 border-round-xl border-1 theme-card-border flex flex-column gap-3 shadow-2"
                        style={{ background: '#ffffff' }}
                      >
                        <div className="flex align-items-center justify-content-between flex-wrap gap-2">
                          <div className="text-xs text-700 flex align-items-center gap-2">
                            <i className="pi pi-inbox theme-accent-text font-bold" />
                            <span>
                              Enter 6-digit activation code sent to <strong>{registeredEmployee.email}</strong>:
                            </span>
                          </div>
                          <span className="text-xs font-semibold theme-soft-text">(Paste or type code)</span>
                        </div>

                        <div className="flex flex-wrap align-items-center justify-content-between gap-3">
                          <div className="flex align-items-center gap-2" onPaste={handleOtpPaste}>
                            {otpDigits.map((digit, idx) => (
                              <input
                                key={idx}
                                ref={otpRefs[idx]}
                                type="text"
                                inputMode="numeric"
                                pattern="[0-9]*"
                                maxLength={1}
                                value={digit}
                                onChange={(e) => handleOtpDigitChange(idx, e.target.value)}
                                onKeyDown={(e) => handleOtpKeyDown(idx, e)}
                                className="text-center font-bold text-xl border-round-xl border-1 text-900 transition-all shadow-1"
                                style={{
                                  width: '2.65rem',
                                  height: '3rem',
                                  borderColor: digit ? 'var(--theme-primary)' : '#cbd5e1',
                                  backgroundColor: digit ? 'var(--theme-soft-bg)' : '#ffffff',
                                  color: 'var(--theme-soft-text)',
                                  outline: 'none',
                                  fontSize: '1.2rem'
                                }}
                              />
                            ))}
                          </div>

                          <Button
                            type="button"
                            label="Verify OTP & Activate"
                            icon="pi pi-check-circle"
                            className="btn-verify-otp"
                            loading={verifyingOtp}
                            onClick={handleVerifyOtp}
                          />
                        </div>

                        {otpError && (
                          <div className="p-2 border-round-lg bg-red-50 border-1 border-red-200 text-red-700 text-xs font-semibold flex align-items-center gap-2 animate-fade-up">
                            <i className="pi pi-exclamation-triangle text-sm flex-shrink-0" />
                            <span>{otpError}</span>
                          </div>
                        )}

                        <div className="text-xs text-500 flex align-items-center justify-content-between flex-wrap gap-2 pt-1 border-top-1 border-100">
                          <span>Check spam/junk if not in inbox.</span>
                          {resendCooldown > 0 ? (
                            <span className="font-semibold">Resend available in {resendCooldown}s</span>
                          ) : (
                            <button
                              type="button"
                              disabled={sendingOtp}
                              onClick={handleResendActivationOtp}
                              className="text-xs theme-soft-text font-bold bg-transparent border-none cursor-pointer hover:underline p-0"
                            >
                              {sendingOtp ? 'Sending...' : 'Resend Activation OTP'}
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="flex justify-content-between align-items-center text-xs pt-1">
                        <button
                          type="button"
                          onClick={handleResetEmail}
                          className="text-600 bg-transparent border-none cursor-pointer hover:underline p-0"
                        >
                          &larr; Register another account
                        </button>
                        <button
                          type="button"
                          onClick={() => switchMode('login')}
                          className="theme-soft-text font-bold bg-transparent border-none cursor-pointer hover:underline p-0"
                        >
                          Go to Sign In
                        </button>
                      </div>
                    </div>
                  ) : (
                    <form onSubmit={handleSignupSubmit} className="flex flex-column gap-3">
                      {/* Full Name & Designation */}
                      <div className="grid">
                        <div className="col-12 md:col-6 flex flex-column gap-2">
                          <label htmlFor="onboard-name" className="font-semibold text-xs text-800 flex align-items-center gap-2">
                            <i className="pi pi-user theme-accent-text font-bold" />
                            <span>Full Name</span>
                            <span className="text-red-500">*</span>
                          </label>
                          <InputText
                            id="onboard-name"
                            value={name}
                            onChange={(e) => setName(e.target.value)}
                            placeholder="e.g. Tariq Rahman"
                            required
                            className="w-full custom-input"
                          />
                        </div>

                        <div className="col-12 md:col-6 flex flex-column gap-2">
                          <label htmlFor="onboard-role" className="font-semibold text-xs text-800 flex align-items-center gap-2">
                            <i className="pi pi-briefcase theme-accent-text font-bold" />
                            <span>Designation / Role (Optional)</span>
                          </label>
                          <InputText
                            id="onboard-role"
                            value={designation}
                            onChange={(e) => setDesignation(e.target.value)}
                            placeholder="Assigned by Admin if blank"
                            className="w-full custom-input"
                          />
                        </div>
                      </div>

                      {/* Choose User ID & Password for Future Logins */}
                      <div className="grid">
                        <div className="col-12 md:col-6 flex flex-column gap-2">
                          <div className="flex align-items-center justify-content-between">
                            <label htmlFor="onboard-uid" className="font-semibold text-xs text-800 flex align-items-center gap-2">
                              <i className="pi pi-id-card theme-accent-text font-bold" />
                              <span>Create User ID</span>
                              <span className="text-red-500">*</span>
                            </label>
                            <button
                              type="button"
                              onClick={handleSuggestUserId}
                              className="text-xs font-bold theme-soft-text bg-transparent border-none cursor-pointer p-0 flex align-items-center gap-1 hover:underline"
                            >
                              <i className="pi pi-bolt text-xs" />
                              <span>Suggest</span>
                            </button>
                          </div>
                          <InputText
                            id="onboard-uid"
                            value={userId}
                            onChange={(e) => setUserId(e.target.value)}
                            placeholder="e.g. tariq.rahman"
                            required
                            className="w-full custom-input"
                          />
                        </div>

                        <div className="col-12 md:col-6 flex flex-column gap-2">
                          <label htmlFor="onboard-pass" className="font-semibold text-xs text-800 flex align-items-center gap-2">
                            <i className="pi pi-lock theme-accent-text font-bold" />
                            <span>Create Password</span>
                            <span className="text-red-500">*</span>
                          </label>
                          <Password
                            inputId="onboard-pass"
                            value={signupPassword}
                            onChange={(e) => setSignupPassword(e.target.value)}
                            placeholder="Min 6 characters"
                            toggleMask
                            required
                            inputClassName="custom-input"
                          />
                        </div>
                      </div>

                      {/* Email Address Input (OTP sent right upon Registration) */}
                      <div className="flex flex-column gap-2">
                        <label htmlFor="onboard-email" className="font-semibold text-xs text-800 flex align-items-center gap-2">
                          <i className="pi pi-envelope theme-accent-text font-bold" />
                          <span>Work / Personal Email Address</span>
                          <span className="text-red-500">*</span>
                        </label>
                        <InputText
                          id="onboard-email"
                          type="email"
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          placeholder="your.email@company.com"
                          required
                          className="w-full custom-input"
                        />
                        <small className="text-500 text-xs">
                          An activation OTP will be emailed here right after registration.
                        </small>
                      </div>

                      {/* Joining Date + Location / Client Holiday Calendar */}
                      <div className="grid">
                        <div className="col-12 md:col-4 flex flex-column gap-2">
                          <label htmlFor="onboard-doj" className="font-semibold text-xs text-800 flex align-items-center gap-2">
                            <i className="pi pi-calendar theme-accent-text font-bold" />
                            <span>Date of Joining</span>
                            <span className="text-red-500">*</span>
                          </label>
                          <Calendar
                            inputId="onboard-doj"
                            value={dateOfJoining}
                            onChange={(e) => setDateOfJoining(e.value)}
                            showIcon
                            dateFormat="M dd, yy"
                            className="w-full"
                          />
                        </div>
                        <div className="col-12 md:col-4 flex flex-column gap-2">
                          <label htmlFor="onboard-loc" className="font-semibold text-xs text-800 flex align-items-center gap-2">
                            <i className="pi pi-map-marker theme-accent-text font-bold" />
                            <span>Office Location</span>
                          </label>
                          <Dropdown
                            inputId="onboard-loc"
                            value={location}
                            options={LOCATION_OPTIONS.map((l) => ({ label: l, value: l }))}
                            editable
                            onChange={(e) => setLocation(e.value || 'Hyderabad HQ')}
                            className="w-full"
                          />
                        </div>
                        <div className="col-12 md:col-4 flex flex-column gap-2">
                          <label htmlFor="onboard-client" className="font-semibold text-xs text-800 flex align-items-center gap-2">
                            <i className="pi pi-briefcase theme-accent-text font-bold" />
                            <span>Client Calendar</span>
                          </label>
                          <Dropdown
                            inputId="onboard-client"
                            value={clientName}
                            options={CLIENT_OPTIONS.map((c) => ({ label: c, value: c }))}
                            editable
                            onChange={(e) => setClientName(e.value || 'Internal')}
                            className="w-full"
                          />
                        </div>
                      </div>
                      <small className="text-500 text-xs">
                        Opening leave balances (Privilege, Casual, Sick) and Location/Client holidays are credited automatically on joining.
                      </small>

                      {/* Profile Image Upload Box */}
                      <div
                        className="border-1 theme-card-border border-round-xl p-3 flex flex-wrap align-items-center justify-content-between gap-3"
                        style={{ background: '#f8fafc' }}
                      >
                        <div className="flex align-items-center gap-3">
                          {previewUrl ? (
                            <Avatar image={previewUrl} size="xlarge" shape="circle" className="shadow-2" />
                          ) : (
                            <Avatar
                              label={getInitials(name || 'User')}
                              size="xlarge"
                              shape="circle"
                              style={{ background: 'var(--theme-gradient)', color: '#ffffff', fontWeight: 'bold' }}
                            />
                          )}
                          <div>
                            <div className="font-bold text-sm text-900">Profile Photograph</div>
                            <div className="text-xs text-600 mt-1">
                              .jpg, .jpeg, .png, .webp (max 5MB)
                            </div>
                          </div>
                        </div>

                        <div className="flex align-items-center gap-2 btn-upload-emerald">
                          <FileUpload
                            ref={fileUploadRef}
                            mode="basic"
                            name="photo"
                            accept=".jpg,.jpeg,.png,.webp"
                            maxFileSize={MAX_FILE_SIZE_BYTES}
                            auto={false}
                            customUpload
                            onSelect={handleFileSelect}
                            chooseLabel={previewUrl ? 'Replace Image' : 'Upload Image'}
                            chooseOptions={{
                              icon: 'pi pi-cloud-upload',
                              className: 'p-button-sm'
                            }}
                          />
                          {photoFile && (
                            <Button
                              type="button"
                              icon="pi pi-times"
                              rounded
                              text
                              severity="danger"
                              onClick={handleClearPhoto}
                              tooltip="Remove photo"
                            />
                          )}
                        </div>
                      </div>

                      {/* Main Register Submit Button */}
                      <Button
                        type="submit"
                        label="Register & Send Activation OTP"
                        icon="pi pi-arrow-right"
                        iconPos="right"
                        loading={submitting}
                        disabled={submitting}
                        className="btn-primary-emerald w-full mt-2"
                      />
                    </form>
                  )}
                </div>
              ) : null}
              </div>
            </div>
          </Card>
        </div>
      </main>

      {/* Minimal Clean Footer */}
      <footer className="py-3 text-center text-xs text-600 relative z-2">
        &copy; 2026 TeamPulse Employee Portal &bull; Secure Enterprise Access
      </footer>
    </div>
  );
}
