import express from 'express';
import crypto from 'crypto';
import prisma from '../lib/prisma.js';
import {
  normalizeEmail,
  generateSixDigitOtp,
  createOtpChallenge,
  verifyOtpChallenge
} from '../lib/otpStore.js';
import { sendOtpEmail, sendPasswordResetEmail, sendWelcomeEmail } from '../lib/email.js';
import {
  normalizeUserId,
  hashPassword,
  verifyPassword,
  hashResetToken,
  sanitizeEmployee,
  EMPLOYEE_SUMMARY_SELECT,
  signSessionToken,
  verifySessionToken,
  verifyAdminToken
} from '../lib/password.js';

const router = express.Router();

// Simple in-memory per-email rate limit (6 requests per 5 minutes)
const rateBuckets = new Map();

function checkOtpRateLimit(key) {
  const now = Date.now();
  const entry = rateBuckets.get(key);
  if (!entry || now > entry.resetAt) {
    rateBuckets.set(key, { count: 1, resetAt: now + 5 * 60 * 1000 });
    return true;
  }
  if (entry.count >= 6) return false;
  entry.count += 1;
  return true;
}

// POST /api/auth/send-otp
router.post('/send-otp', async (req, res) => {
  try {
    const { email, name = '' } = req.body || {};
    const normalized = normalizeEmail(email);

    if (!normalized || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)) {
      return res.status(400).json({
        success: false,
        message: 'Please enter a valid email address.'
      });
    }

    const existingEmployee = await prisma.employee.findUnique({
      where: { email: normalized }
    });
    if (existingEmployee) {
      return res.status(409).json({
        success: false,
        message: 'This email is already registered. Please sign in on the Existing Employee tab or use Forgot Password.'
      });
    }

    if (!checkOtpRateLimit(normalized)) {
      return res.status(429).json({
        success: false,
        message: 'Too many OTP requests. Please wait a few minutes before trying again.'
      });
    }

    const otp = generateSixDigitOtp();
    const otpChallenge = createOtpChallenge(normalized, otp);
    console.log(`\n========================================\n[AUTH] Verification OTP for ${normalized}: [ ${otp} ]\n========================================\n`);

    const emailResult = await sendOtpEmail({
      to: normalized,
      name,
      otp
    });

    if (!emailResult.sent) {
      return res.status(400).json({
        success: false,
        message: emailResult.warning || 'Failed to deliver OTP email.'
      });
    }

    // Never expose OTP in the JSON payload
    res.json({
      success: true,
      otpChallenge,
      provider: emailResult.provider,
      message: `6-digit verification code sent to ${normalized}. Please check your inbox.`
    });
  } catch (err) {
    console.error('[POST /api/auth/send-otp]', err);
    res.status(500).json({
      success: false,
      message: err.message || 'Failed to send verification code.'
    });
  }
});

// POST /api/auth/verify-otp
router.post('/verify-otp', (req, res) => {
  try {
    const { email, otp, otpChallenge } = req.body || {};
    const result = verifyOtpChallenge(email, otp, otpChallenge);
    console.log(`[AUTH] Verifying OTP for ${email}: entered [${otp}] -> Valid: ${result.valid}`);

    if (!result.valid) {
      return res.status(400).json({
        success: false,
        message: result.message
      });
    }

    res.json({
      success: true,
      emailVerificationToken: result.emailVerificationToken,
      message: 'Email verified successfully!'
    });
  } catch (err) {
    console.error('[POST /api/auth/verify-otp]', err);
    res.status(500).json({
      success: false,
      message: 'Verification failed.'
    });
  }
});

// POST /api/auth/activate-otp (Verifies OTP for a newly Registered employee and flips status -> Active)
router.post('/activate-otp', async (req, res) => {
  try {
    const { email, otp, otpChallenge } = req.body || {};
    const normalized = normalizeEmail(email);
    const result = verifyOtpChallenge(normalized, otp, otpChallenge);

    if (!result.valid) {
      return res.status(400).json({
        success: false,
        message: result.message
      });
    }

    const existing = await prisma.employee.findUnique({
      where: { email: normalized },
      select: EMPLOYEE_SUMMARY_SELECT
    });

    if (!existing) {
      return res.status(404).json({
        success: false,
        message: 'Employee registration record not found.'
      });
    }

    const updated =
      existing.status === 'Active'
        ? existing
        : await prisma.employee.update({
            where: { id: existing.id },
            data: { status: 'Active' },
            select: EMPLOYEE_SUMMARY_SELECT
          });

    // Send Welcome email once activated (non-blocking if email fails)
    await sendWelcomeEmail(updated);

    const employeeToken = signSessionToken({
      role: 'employee',
      id: updated.id,
      userId: updated.userId,
      email: updated.email
    });

    res.json({
      success: true,
      employeeToken,
      employee: sanitizeEmployee(updated),
      message: `Account activated! Status changed from Registered to Active.`
    });
  } catch (err) {
    console.error('[POST /api/auth/activate-otp]', err);
    res.status(500).json({
      success: false,
      message: err.message || 'Failed to activate account.'
    });
  }
});

// POST /api/auth/resend-activation-otp (Sends a fresh OTP to a Registered but unactivated employee)
router.post('/resend-activation-otp', async (req, res) => {
  try {
    const { identifier } = req.body || {};
    const cleanId = String(identifier || '').trim().toLowerCase();

    if (!cleanId) {
      return res.status(400).json({ success: false, message: 'Email or User ID is required.' });
    }

    const employee = await prisma.employee.findFirst({
      where: {
        OR: [
          { email: normalizeEmail(cleanId) },
          { userId: normalizeUserId(cleanId) }
        ]
      },
      select: EMPLOYEE_SUMMARY_SELECT
    });

    if (!employee) {
      return res.status(404).json({ success: false, message: 'No registered employee found.' });
    }

    if (employee.status === 'Active') {
      return res.status(400).json({ success: false, message: 'Account is already Active. Please sign in normally.' });
    }

    if (!checkOtpRateLimit(`activate:${employee.email}`)) {
      return res.status(429).json({
        success: false,
        message: 'Too many OTP requests. Please wait a few minutes.'
      });
    }

    const otp = generateSixDigitOtp();
    const otpChallenge = createOtpChallenge(employee.email, otp);
    console.log(`\n========================================\n[AUTH] Resent Activation OTP for ${employee.email}: [ ${otp} ]\n========================================\n`);

    const emailResult = await sendOtpEmail({
      to: employee.email,
      name: employee.name,
      otp
    });

    if (!emailResult.sent) {
      return res.status(500).json({
        success: false,
        message: emailResult.warning || 'Failed to deliver activation OTP email.'
      });
    }

    res.json({
      success: true,
      otpChallenge,
      email: employee.email,
      message: `Fresh 6-digit activation OTP sent to ${employee.email}.`
    });
  } catch (err) {
    console.error('[POST /api/auth/resend-activation-otp]', err);
    res.status(500).json({ success: false, message: 'Failed to resend activation OTP.' });
  }
});

// Shared helper for signing Admin HMAC session tokens
function createAdminSessionPayload(email) {
  const expiresAt = Date.now() + 12 * 60 * 60 * 1000;
  const signature = crypto
    .createHmac('sha256', process.env.OTP_SECRET || 'admin_secret_key_2026')
    .update(`admin:${email}:${expiresAt}`)
    .digest('hex');

  return {
    adminToken: Buffer.from(
      JSON.stringify({ role: 'admin', email, expiresAt, signature })
    ).toString('base64url'),
    admin: { email, role: 'Administrator' }
  };
}

// POST /api/auth/employee-login (Supports both Existing Employees and Admin credentials)
router.post('/employee-login', async (req, res) => {
  try {
    const { identifier, password } = req.body || {};
    const cleanId = String(identifier || '').trim().toLowerCase();

    if (!cleanId || !password) {
      return res.status(400).json({
        success: false,
        message: 'Please enter both your User ID (or Email) and Password.'
      });
    }

    // Check if signing in with configured Administrator credentials
    const configuredAdminEmail = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
    const configuredAdminPassword = process.env.ADMIN_PASSWORD || '';
    if (configuredAdminEmail && configuredAdminPassword && cleanId === configuredAdminEmail) {
      if (String(password) !== configuredAdminPassword) {
        return res.status(401).json({
          success: false,
          message: 'Incorrect Admin password. Please verify your administrator credentials.'
        });
      }
      const { adminToken, admin } = createAdminSessionPayload(configuredAdminEmail);
      return res.json({
        success: true,
        role: 'admin',
        adminToken,
        admin,
        message: 'Welcome back, Administrator! Full portal unlocked.'
      });
    }

    const employee = await prisma.employee.findFirst({
      where: {
        OR: [
          { userId: normalizeUserId(cleanId) },
          { email: normalizeEmail(cleanId) }
        ]
      },
      select: {
        ...EMPLOYEE_SUMMARY_SELECT,
        passwordHash: true
      }
    });

    if (!employee) {
      return res.status(401).json({
        success: false,
        message: 'No employee found with that User ID or Email.'
      });
    }

    if (!employee.passwordHash) {
      return res.status(401).json({
        success: false,
        needsPasswordSetup: true,
        message: 'No password has been set for this account yet. Click "Forgot Password?" to create one via email reset link.'
      });
    }

    if (!verifyPassword(password, employee.passwordHash)) {
      return res.status(401).json({
        success: false,
        message: 'Incorrect password. Please try again or use "Forgot Password?".'
      });
    }

    if (employee.status === 'Registered') {
      return res.status(403).json({
        success: false,
        needsOtpActivation: true,
        email: employee.email,
        name: employee.name,
        message: 'Your account is currently in Registered status. Please verify your email OTP to become Active.'
      });
    }

    const employeeToken = signSessionToken({
      role: 'employee',
      id: employee.id,
      userId: employee.userId,
      email: employee.email
    });

    res.json({
      success: true,
      employeeToken,
      employee: sanitizeEmployee(employee),
      message: `Welcome back, ${employee.name}!`
    });
  } catch (err) {
    console.error('[POST /api/auth/employee-login]', err);
    res.status(500).json({
      success: false,
      message: 'Sign-in failed. Please try again.'
    });
  }
});

// POST /api/auth/employee-verify
router.post('/employee-verify', async (req, res) => {
  try {
    const { token } = req.body || {};
    const decoded = verifySessionToken(token);
    if (!decoded || decoded.role !== 'employee' || !decoded.id) {
      return res.status(401).json({ success: false, message: 'Employee session expired.' });
    }

    const employee = await prisma.employee.findUnique({
      where: { id: decoded.id },
      select: EMPLOYEE_SUMMARY_SELECT
    });
    if (!employee) {
      return res.status(401).json({ success: false, message: 'Employee account not found.' });
    }

    res.json({
      success: true,
      employee: sanitizeEmployee(employee)
    });
  } catch {
    res.status(401).json({ success: false, message: 'Invalid employee session.' });
  }
});

// POST /api/auth/forgot-password (Sends password reset link to registered email)
router.post('/forgot-password', async (req, res) => {
  try {
    const { identifier } = req.body || {};
    const cleanId = String(identifier || '').trim().toLowerCase();

    if (!cleanId) {
      return res.status(400).json({
        success: false,
        message: 'Please enter your registered Email ID or User ID.'
      });
    }

    const employee = await prisma.employee.findFirst({
      where: {
        OR: [
          { email: normalizeEmail(cleanId) },
          { userId: normalizeUserId(cleanId) }
        ]
      }
    });

    if (!employee) {
      return res.status(404).json({
        success: false,
        message: 'No employee account found matching that Email ID or User ID.'
      });
    }

    if (!checkOtpRateLimit(`reset:${employee.email}`)) {
      return res.status(429).json({
        success: false,
        message: 'Too many reset requests. Please check your inbox or wait a few minutes.'
      });
    }

    const rawToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = hashResetToken(rawToken);
    const expiresAt = new Date(Date.now() + 30 * 60 * 1000); // 30 minutes

    await prisma.employee.update({
      where: { id: employee.id },
      data: {
        resetTokenHash: tokenHash,
        resetTokenExpiresAt: expiresAt
      }
    });

    const originHeader = req.headers.origin || process.env.APP_URL || 'http://localhost:5173';
    const baseUrl = originHeader.replace(/\/+$/, '');
    const resetLink = `${baseUrl}/?resetToken=${rawToken}`;

    console.log(`\n========================================\n[AUTH] Password Reset Link for ${employee.email}:\n${resetLink}\n========================================\n`);

    const emailResult = await sendPasswordResetEmail({
      to: employee.email,
      name: employee.name,
      userId: employee.userId,
      resetLink
    });

    if (!emailResult.sent) {
      return res.status(500).json({
        success: false,
        message: emailResult.warning || 'Could not dispatch password reset email.'
      });
    }

    const [localPart, domainPart] = employee.email.split('@');
    const maskedEmail = `${localPart.slice(0, 2)}***@${domainPart}`;

    res.json({
      success: true,
      maskedEmail,
      message: `Password reset link sent to ${maskedEmail}. Please check your inbox (expires in 30 minutes).`
    });
  } catch (err) {
    console.error('[POST /api/auth/forgot-password]', err);
    res.status(500).json({
      success: false,
      message: err.message || 'Failed to initiate password reset.'
    });
  }
});

// GET /api/auth/verify-reset-token?token=...
router.get('/verify-reset-token', async (req, res) => {
  try {
    const token = String(req.query.token || '').trim();
    if (!token) {
      return res.status(400).json({ success: false, message: 'Missing reset token.' });
    }

    const tokenHash = hashResetToken(token);
    const employee = await prisma.employee.findFirst({
      where: {
        resetTokenHash: tokenHash,
        resetTokenExpiresAt: { gt: new Date() }
      }
    });

    if (!employee) {
      return res.status(400).json({
        success: false,
        message: 'This password reset link is invalid or has expired. Please request a new link.'
      });
    }

    res.json({
      success: true,
      email: employee.email,
      name: employee.name,
      userId: employee.userId
    });
  } catch (err) {
    console.error('[GET /api/auth/verify-reset-token]', err);
    res.status(500).json({ success: false, message: 'Could not validate reset link.' });
  }
});

// POST /api/auth/reset-password
router.post('/reset-password', async (req, res) => {
  try {
    const { token, newPassword } = req.body || {};
    const cleanToken = String(token || '').trim();

    if (!cleanToken) {
      return res.status(400).json({ success: false, message: 'Reset token is missing.' });
    }
    if (!newPassword || String(newPassword).length < 6) {
      return res.status(400).json({
        success: false,
        message: 'New password must be at least 6 characters long.'
      });
    }

    const tokenHash = hashResetToken(cleanToken);
    const employee = await prisma.employee.findFirst({
      where: {
        resetTokenHash: tokenHash,
        resetTokenExpiresAt: { gt: new Date() }
      }
    });

    if (!employee) {
      return res.status(400).json({
        success: false,
        message: 'This password reset link is invalid or has expired. Please request a fresh link.'
      });
    }

    await prisma.employee.update({
      where: { id: employee.id },
      data: {
        passwordHash: hashPassword(newPassword),
        resetTokenHash: null,
        resetTokenExpiresAt: null
      }
    });

    res.json({
      success: true,
      userId: employee.userId,
      email: employee.email,
      message: 'Your new password has been saved! You can now sign in.'
    });
  } catch (err) {
    console.error('[POST /api/auth/reset-password]', err);
    res.status(500).json({
      success: false,
      message: err.message || 'Failed to update password.'
    });
  }
});

// POST /api/auth/admin-login
router.post('/admin-login', (req, res) => {
  try {
    const { email, password } = req.body || {};
    const configuredAdminEmail = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
    const configuredAdminPassword = process.env.ADMIN_PASSWORD || '';

    if (!configuredAdminEmail || !configuredAdminPassword) {
      return res.status(503).json({
        success: false,
        message: 'Admin authentication is not configured on the server (set ADMIN_EMAIL and ADMIN_PASSWORD).'
      });
    }

    const inputEmail = String(email || '').trim().toLowerCase();
    const inputPassword = String(password || '');

    if (!inputEmail || !inputPassword) {
      return res.status(400).json({
        success: false,
        message: 'Admin email and password are required.'
      });
    }

    if (inputEmail !== configuredAdminEmail || inputPassword !== configuredAdminPassword) {
      return res.status(401).json({
        success: false,
        message: 'Invalid admin credentials. Please check your email and password.'
      });
    }

    const { adminToken, admin } = createAdminSessionPayload(inputEmail);

    res.json({
      success: true,
      adminToken,
      admin,
      message: 'Admin authentication successful.'
    });
  } catch (err) {
    console.error('[POST /api/auth/admin-login]', err);
    res.status(500).json({
      success: false,
      message: 'Authentication service error.'
    });
  }
});

// POST /api/auth/admin-verify
router.post('/admin-verify', (req, res) => {
  const { token } = req.body || {};
  if (!token) {
    return res.status(401).json({ success: false, message: 'No admin token provided.' });
  }

  const decoded = verifyAdminToken(token);
  if (!decoded) {
    return res.status(401).json({ success: false, message: 'Admin session expired or invalid.' });
  }

  return res.json({
    success: true,
    admin: {
      email: decoded.email,
      role: 'Administrator'
    }
  });
});

export default router;
