import React, { useState, useEffect, useRef } from 'react';
import { Card } from 'primereact/card';
import { InputText } from 'primereact/inputtext';
import { Password } from 'primereact/password';
import { Dropdown } from 'primereact/dropdown';
import { Calendar } from 'primereact/calendar';
import { FileUpload } from 'primereact/fileupload';
import { Avatar } from 'primereact/avatar';
import { Button } from 'primereact/button';
import { Tag } from 'primereact/tag';
import { Steps } from 'primereact/steps';
import { Message } from 'primereact/message';
import ThemeSwitcher from './ThemeSwitcher.jsx';
import {
  DEPARTMENT_DROPDOWN_OPTIONS,
  getInitials,
  formatJoiningDate
} from '../constants/departments.js';
import {
  sendEmailOtp,
  verifyEmailOtp,
  createEmployee,
  employeeLogin,
  forgotPassword,
  verifyResetToken,
  resetPassword
} from '../services/employeeApi.js';

const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024; // 5MB

const STEP_ITEMS = [
  { label: 'Details & ID' },
  { label: 'Verify OTP' },
  { label: 'Dept & Photo' }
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
  const [department, setDepartment] = useState('Engineering');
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

  // Sign-Up Submission State
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [completedSignup, setCompletedSignup] = useState(null);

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

  const activeStepIndex = isEmailVerified ? 2 : otpSent ? 1 : 0;

  // --- EXISTING EMPLOYEE LOGIN ---
  const handleEmployeeLoginSubmit = async (e) => {
    e.preventDefault();
    setLoginError('');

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
        sessionStorage.setItem('admin_email', res.admin?.email || 'admin@company.com');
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
    } finally {
      setLoginLoading(false);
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

  const handleSendOtp = async () => {
    setFormError('');
    setOtpError('');
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setFormError('Please enter a valid email address before requesting an OTP.');
      return;
    }

    setSendingOtp(true);
    try {
      const res = await sendEmailOtp({ email: cleanEmail, name: name.trim() });
      setOtpChallenge(res.otpChallenge);
      setVerifiedTargetEmail(cleanEmail);
      setOtpDigits(['', '', '', '', '', '']);
      setOtpSent(true);
      setResendCooldown(60);
      toast.current?.show({
        severity: 'info',
        summary: 'OTP Sent to Inbox',
        detail: res.message,
        life: 5000
      });
      setTimeout(() => {
        otp0Ref.current?.focus();
      }, 150);
    } catch (err) {
      setFormError(err.message || 'Could not send verification email.');
      toast.current?.show({
        severity: 'error',
        summary: 'OTP Dispatch Failed',
        detail: err.message,
        life: 5000
      });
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
      setOtpError('Please enter the full 6-digit verification code.');
      return;
    }

    const targetEmail = verifiedTargetEmail || email.trim().toLowerCase();
    if (!targetEmail) {
      setOtpError('Please enter your email address first.');
      return;
    }

    setVerifyingOtp(true);
    try {
      const res = await verifyEmailOtp({
        email: targetEmail,
        otp: cleanOtp,
        otpChallenge
      });
      setEmailVerificationToken(res.emailVerificationToken);
      setIsEmailVerified(true);
      setOtpError('');
      toast.current?.show({
        severity: 'success',
        summary: 'Email Verified',
        detail: 'Email verified! Complete your User ID, department, and photo to finish sign-up.',
        life: 4000
      });
    } catch (err) {
      const msg = err.message || 'Invalid or expired OTP code.';
      setOtpError(msg);
      toast.current?.show({
        severity: 'error',
        summary: 'Verification Failed',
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
    if (!isEmailVerified || !emailVerificationToken) {
      setFormError('Please verify your email address with the 6-digit OTP first.');
      return;
    }
    if (!department) {
      setFormError('Please select your department.');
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
        email: email.trim().toLowerCase(),
        userId: cleanUid,
        password: signupPassword,
        designation: designation.trim() || `${department} Specialist`,
        department,
        dateOfJoining,
        photoFile,
        onboardingMode: true,
        emailVerificationToken
      });

      if (result.employeeToken) {
        sessionStorage.setItem('employee_token', result.employeeToken);
      }

      toast.current?.show({
        severity: 'success',
        summary: 'Account Created!',
        detail: `Welcome ${result.data.name}! Your User ID "${result.data.userId}" is active.`,
        life: 5000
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

      setCompletedSignup({
        employee: result.data,
        token: result.employeeToken
      });
      onOnboardingComplete?.();
    } catch (err) {
      setFormError(err.message || 'Onboarding submission failed.');
      toast.current?.show({
        severity: 'error',
        summary: 'Sign-Up Error',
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
                    <Message severity="error" text={loginError} className="w-full text-xs" />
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
                    Registration Complete!
                  </h2>
                  <p className="m-0 text-sm text-600" style={{ maxWidth: '420px' }}>
                    Welcome aboard, <strong>{completedSignup.employee.name}</strong>. Your verified account and login credentials are active.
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
                        New Employee Sign-Up
                      </h2>
                      <p className="m-0 text-xs text-600 mt-1">
                        Verify your email with OTP &amp; create your User ID &amp; Password
                      </p>
                    </div>
                    {isEmailVerified && (
                      <Tag
                        value="Email Verified"
                        icon="pi pi-check-circle"
                        className="verified-pulse font-bold theme-soft-pill"
                        rounded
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
                          <span>Designation / Role</span>
                          <span className="text-red-500">*</span>
                        </label>
                        <InputText
                          id="onboard-role"
                          value={designation}
                          onChange={(e) => setDesignation(e.target.value)}
                          placeholder="e.g. Full-Stack Engineer"
                          required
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

                    {/* Email Verification Box */}
                    <div
                      className="p-3 border-round-xl flex flex-column gap-3"
                      style={{
                        backgroundColor: isEmailVerified ? 'var(--theme-soft-bg)' : '#f8fafc',
                        border: isEmailVerified ? '1.5px solid var(--theme-primary)' : '1.5px solid #e2e8f0'
                      }}
                    >
                      <div className="flex align-items-center justify-content-between gap-2">
                        <label htmlFor="onboard-email" className="font-semibold text-xs text-900 flex align-items-center gap-2">
                          <i className="pi pi-envelope theme-accent-text font-bold" />
                          <span>Work / Personal Email Address</span>
                          <span className="text-red-500">*</span>
                        </label>
                        {isEmailVerified && (
                          <Button
                            type="button"
                            label="Change Email"
                            link
                            size="small"
                            className="p-0 text-xs font-semibold theme-soft-text"
                            onClick={handleResetEmail}
                          />
                        )}
                      </div>

                      <div className="flex flex-column sm:flex-row gap-2">
                        <InputText
                          id="onboard-email"
                          type="email"
                          value={email}
                          disabled={isEmailVerified}
                          onChange={(e) => {
                            setEmail(e.target.value);
                            if (otpSent) setOtpSent(false);
                          }}
                          placeholder="your.email@company.com"
                          required
                          className="flex-1 custom-input"
                        />
                        {!isEmailVerified && (
                          <Button
                            type="button"
                            label={
                              resendCooldown > 0
                                ? `Resend (${resendCooldown}s)`
                                : otpSent
                                ? 'Resend OTP'
                                : 'Send Email OTP'
                            }
                            icon="pi pi-send"
                            loading={sendingOtp}
                            disabled={sendingOtp || resendCooldown > 0}
                            className="btn-otp-action"
                            onClick={handleSendOtp}
                          />
                        )}
                      </div>

                      {/* Interactive 6-Digit OTP Drawer */}
                      {otpSent && !isEmailVerified && (
                        <div
                          className="p-3 border-round-xl border-1 theme-card-border flex flex-column gap-3 animate-fade-up shadow-2"
                          style={{ background: '#ffffff' }}
                        >
                          <div className="flex align-items-center justify-content-between flex-wrap gap-2">
                            <div className="text-xs text-700 flex align-items-center gap-2">
                              <i className="pi pi-inbox theme-accent-text font-bold" />
                              <span>
                                Enter 6-digit code sent to <strong>{verifiedTargetEmail || email}</strong>:
                              </span>
                            </div>
                            <span className="text-xs font-semibold theme-soft-text">
                              (Paste or type code)
                            </span>
                          </div>

                          <div className="flex flex-wrap align-items-center justify-content-between gap-3">
                            {/* 6 Digit Input Boxes */}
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

                            {/* Verify OTP Button */}
                            <Button
                              type="button"
                              label="Verify OTP"
                              icon="pi pi-check-circle"
                              className="btn-verify-otp"
                              loading={verifyingOtp}
                              onClick={handleVerifyOtp}
                            />
                          </div>

                          {/* Direct Inline OTP Error Message */}
                          {otpError && (
                            <div className="p-2 border-round-lg bg-red-50 border-1 border-red-200 text-red-700 text-xs font-semibold flex align-items-center gap-2 animate-fade-up">
                              <i className="pi pi-exclamation-triangle text-sm flex-shrink-0" />
                              <span>{otpError}</span>
                            </div>
                          )}

                          <div className="text-xs text-500 flex align-items-center justify-content-between flex-wrap gap-2 pt-1 border-top-1 border-100">
                            <span>Didn&apos;t receive the email? Check your spam/junk folder.</span>
                            {resendCooldown === 0 && (
                              <button
                                type="button"
                                onClick={handleSendOtp}
                                className="text-xs theme-soft-text font-bold bg-transparent border-none cursor-pointer hover:underline p-0"
                              >
                                Click here to resend code
                              </button>
                            )}
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Department Dropdown & PrimeReact Calendar */}
                    <div className="grid">
                      <div className="col-12 md:col-6 flex flex-column gap-2">
                        <label htmlFor="onboard-dept" className="font-semibold text-xs text-800 flex align-items-center gap-2">
                          <i className="pi pi-building theme-accent-text font-bold" />
                          <span>Department</span>
                          <span className="text-red-500">*</span>
                        </label>
                        <Dropdown
                          inputId="onboard-dept"
                          value={department}
                          options={DEPARTMENT_DROPDOWN_OPTIONS}
                          onChange={(e) => setDepartment(e.value)}
                          placeholder="Select Department"
                          className="w-full"
                        />
                      </div>

                      <div className="col-12 md:col-6 flex flex-column gap-2">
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
                    </div>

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

                    {/* Main Submit Button */}
                    <Button
                      type="submit"
                      label={
                        isEmailVerified
                          ? 'Complete Sign-Up & Create Account'
                          : 'Verify Email OTP to Continue'
                      }
                      icon={isEmailVerified ? 'pi pi-arrow-right' : 'pi pi-lock'}
                      iconPos="right"
                      loading={submitting}
                      disabled={submitting || !isEmailVerified}
                      className={isEmailVerified ? 'btn-primary-emerald w-full mt-2' : 'w-full mt-2 p-button-secondary'}
                      style={!isEmailVerified ? { borderRadius: '12px', padding: '0.9rem' } : {}}
                    />
                  </form>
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
