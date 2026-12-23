import express from 'express';
import multer from 'multer';
import prisma from '../lib/prisma.js';
import { formatDbErrorMessage } from '../lib/dbError.js';
import { uploadEmployeePhoto, deleteEmployeePhoto } from '../lib/s3.js';
import { sendWelcomeEmail, sendOtpEmail } from '../lib/email.js';
import {
  calculateJoiningLeaveCredits,
  createJoiningLeaveLedgerAndNotifications
} from '../lib/hrmsSeed.js';
import {
  generateSixDigitOtp,
  createOtpChallenge
} from '../lib/otpStore.js';
import {
  normalizeUserId,
  hashPassword,
  generateFallbackUserId,
  sanitizeEmployee,
  sanitizeDirectoryEmployee,
  EMPLOYEE_SUMMARY_SELECT,
  signSessionToken
} from '../lib/password.js';

const router = express.Router();

const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp'
]);

// Vercel-compatible in-memory storage (5MB max)
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (ALLOWED_MIME_TYPES.has(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error('Only .jpg, .jpeg, .png, and .webp image files are allowed.'));
    }
  }
});

// GET /api/employees?search=&department=
router.get('/', async (req, res) => {
  try {
    const { search = '', department = '' } = req.query;
    const where = {};

    if (department && department !== 'ALL') {
      where.department = String(department);
    }

    if (search && String(search).trim()) {
      const q = String(search).trim();
      where.OR = [
        { name: { contains: q, mode: 'insensitive' } },
        { email: { contains: q, mode: 'insensitive' } },
        { userId: { contains: q, mode: 'insensitive' } },
        { designation: { contains: q, mode: 'insensitive' } }
      ];
    }

    const employees = await prisma.employee.findMany({
      where,
      select: EMPLOYEE_SUMMARY_SELECT,
      orderBy: { createdAt: 'desc' }
    });

    res.json({ success: true, data: employees.map(sanitizeDirectoryEmployee) });
  } catch (err) {
    console.error('[GET /api/employees]', err);
    res.status(500).json({ success: false, message: formatDbErrorMessage(err, 'Failed to fetch employees') });
  }
});

// GET /api/employees/admin-stats
router.get('/admin-stats', async (_req, res) => {
  try {
    const totalRegistered = await prisma.employee.count();

    const deptGroups = await prisma.employee.groupBy({
      by: ['department'],
      _count: { _all: true }
    });

    const departmentCounts = {};
    deptGroups.forEach((g) => {
      departmentCounts[g.department] = g._count._all;
    });

    const now = new Date();
    const firstDayOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    const newJoinersThisMonth = await prisma.employee.count({
      where: {
        dateOfJoining: {
          gte: firstDayOfMonth
        }
      }
    });

    const latestRegistered = await prisma.employee.findFirst({
      select: EMPLOYEE_SUMMARY_SELECT,
      orderBy: { createdAt: 'desc' }
    });

    res.json({
      success: true,
      stats: {
        totalRegistered,
        departmentCounts,
        activeDepartments: Object.keys(departmentCounts).length,
        newJoinersThisMonth,
        latestRegistered: sanitizeEmployee(latestRegistered)
      }
    });
  } catch (err) {
    console.error('[GET /api/employees/admin-stats]', err);
    res.status(500).json({ success: false, message: err.message || 'Failed to fetch admin stats' });
  }
});

// GET /api/employees/:id/photo — streams DB-stored image bytes with browser caching
router.get('/:id/photo', async (req, res) => {
  try {
    const employee = await prisma.employee.findUnique({
      where: { id: req.params.id },
      select: { photoUrl: true, updatedAt: true }
    });

    if (!employee?.photoUrl) {
      return res.status(404).end();
    }

    if (employee.photoUrl.startsWith('data:')) {
      const match = employee.photoUrl.match(/^data:([^;]+);base64,(.+)$/);
      if (!match) {
        return res.status(404).end();
      }
      const mimeType = match[1];
      const buffer = Buffer.from(match[2], 'base64');
      res.set('Content-Type', mimeType);
      res.set('Cache-Control', 'public, max-age=86400');
      return res.send(buffer);
    }

    return res.redirect(employee.photoUrl);
  } catch {
    return res.status(404).end();
  }
});

// GET /api/employees/:id
router.get('/:id', async (req, res) => {
  try {
    const employee = await prisma.employee.findUnique({
      where: { id: req.params.id }
    });

    if (!employee) {
      return res.status(404).json({ success: false, message: 'Employee not found' });
    }

    res.json({ success: true, data: sanitizeEmployee(employee) });
  } catch (err) {
    console.error('[GET /api/employees/:id]', err);
    res.status(400).json({ success: false, message: err.message || 'Invalid employee ID' });
  }
});

// POST /api/employees
router.post('/', upload.single('photo'), async (req, res) => {
  try {
    const {
      name,
      email,
      userId,
      password,
      designation,
      department,
      dateOfJoining,
      location,
      clientName,
      leaveCreditMode,
      onboardingMode,
      emailVerificationToken
    } = req.body;

    const normalizedEmail = String(email || '').trim().toLowerCase();
    const isOnboarding = onboardingMode === 'true';

    if (!name || !normalizedEmail || !dateOfJoining || (!isOnboarding && (!designation || !department))) {
      return res.status(400).json({
        success: false,
        message: isOnboarding
          ? 'Name, email, and date of joining are required.'
          : 'Name, email, designation, department, and dateOfJoining are required.'
      });
    }

    if (isOnboarding) {
      const rawUserId = normalizeUserId(userId);
      if (!rawUserId || rawUserId.length < 3 || !/^[a-z0-9._-]+$/.test(rawUserId)) {
        return res.status(400).json({
          success: false,
          message: 'Please choose a User ID (at least 3 characters: letters, numbers, ".", "_", or "-").'
        });
      }
      if (!password || String(password).length < 6) {
        return res.status(400).json({
          success: false,
          message: 'Please create a password with at least 6 characters.'
        });
      }
    }

    const existingEmail = await prisma.employee.findUnique({
      where: { email: normalizedEmail }
    });
    if (existingEmail) {
      if (existingEmail.status === 'Registered') {
        return res.status(409).json({
          success: false,
          needsOtpActivation: true,
          email: existingEmail.email,
          message: 'This email is already registered (pending OTP activation). Sign in or resend activation OTP to activate your account.'
        });
      }
      return res.status(409).json({
        success: false,
        message: 'An employee with this email address already exists.'
      });
    }

    let finalUserId = userId ? normalizeUserId(userId) : generateFallbackUserId(normalizedEmail, name);
    const existingUserId = await prisma.employee.findFirst({
      where: { userId: finalUserId }
    });
    if (existingUserId) {
      if (userId) {
        return res.status(409).json({
          success: false,
          message: 'This User ID is already taken. Please pick a different User ID.'
        });
      }
      finalUserId = generateFallbackUserId(normalizedEmail + Date.now(), name);
    }

    const uploadResult = await uploadEmployeePhoto(req.file);

    const finalDesignation = String(designation || '').trim() || 'Pending Assignment';
    const finalDepartment = String(department || '').trim() || 'Unassigned';
    const finalLocation = String(location || '').trim() || 'Hyderabad HQ';
    const finalClientName = String(clientName || '').trim() || 'Internal';
    const joiningCredits = calculateJoiningLeaveCredits(dateOfJoining, leaveCreditMode || 'prorata');

    const employee = await prisma.employee.create({
      data: {
        name: String(name).trim(),
        email: normalizedEmail,
        userId: finalUserId,
        passwordHash: password ? hashPassword(password) : null,
        designation: finalDesignation,
        department: finalDepartment,
        location: finalLocation,
        clientName: finalClientName,
        status: isOnboarding ? 'Registered' : 'Active',
        dateOfJoining: new Date(dateOfJoining),
        photoUrl: uploadResult.photoUrl,
        photoKey: uploadResult.photoKey,
        annualLeaveBalance: joiningCredits.annualLeaveBalance,
        plannedLeaveBalance: joiningCredits.plannedLeaveBalance,
        casualLeaveBalance: joiningCredits.casualLeaveBalance,
        sickLeaveBalance: joiningCredits.sickLeaveBalance,
        bereavementLeaveBalance: joiningCredits.bereavementLeaveBalance,
        maternalLeaveBalance: joiningCredits.maternalLeaveBalance,
        paternalLeaveBalance: joiningCredits.paternalLeaveBalance,
        compOffBalance: joiningCredits.compOffBalance,
        wfhBalance: joiningCredits.wfhBalance
      }
    });

    await createJoiningLeaveLedgerAndNotifications(employee);

    const warnings = [];
    if (uploadResult.warning) warnings.push(uploadResult.warning);

    if (isOnboarding) {
      const otp = generateSixDigitOtp();
      const otpChallenge = createOtpChallenge(normalizedEmail, otp);
      console.log(`\n========================================\n[AUTH] Activation OTP for ${normalizedEmail}: [ ${otp} ]\n========================================\n`);

      const otpEmailResult = await sendOtpEmail({
        to: normalizedEmail,
        name: employee.name,
        otp
      });
      if (otpEmailResult.warning) warnings.push(otpEmailResult.warning);

      return res.status(201).json({
        success: true,
        data: sanitizeEmployee(employee),
        otpChallenge,
        emailSent: otpEmailResult.sent,
        warnings,
        message: otpEmailResult.sent
          ? `Account registered! Enter the 6-digit OTP sent to ${normalizedEmail} to activate your account.`
          : 'Account registered! Email delivery failed — please check email settings or resend OTP.'
      });
    }

    // Admin-created account starts Active immediately; send welcome email
    const emailResult = await sendWelcomeEmail(employee);
    if (emailResult.warning) warnings.push(emailResult.warning);

    res.status(201).json({
      success: true,
      data: sanitizeEmployee(employee),
      emailSent: emailResult.sent,
      warnings
    });
  } catch (err) {
    console.error('[POST /api/employees]', err);
    res.status(500).json({ success: false, message: err.message || 'Failed to create employee' });
  }
});

// PUT /api/employees/:id
router.put('/:id', upload.single('photo'), async (req, res) => {
  try {
    const existing = await prisma.employee.findUnique({
      where: { id: req.params.id }
    });

    if (!existing) {
      return res.status(404).json({ success: false, message: 'Employee not found' });
    }

    const { name, email, userId, password, designation, department, dateOfJoining, location, clientName } = req.body;
    const normalizedEmail = email ? String(email).trim().toLowerCase() : existing.email;

    if (normalizedEmail !== existing.email) {
      const duplicate = await prisma.employee.findUnique({
        where: { email: normalizedEmail }
      });
      if (duplicate) {
        return res.status(409).json({
          success: false,
          message: 'Another employee already uses this email address.'
        });
      }
    }

    let nextUserId = existing.userId;
    if (userId && normalizeUserId(userId) !== existing.userId) {
      const normalizedUid = normalizeUserId(userId);
      const dupUid = await prisma.employee.findFirst({
        where: { userId: normalizedUid }
      });
      if (dupUid) {
        return res.status(409).json({
          success: false,
          message: 'Another employee already uses this User ID.'
        });
      }
      nextUserId = normalizedUid;
    }

    let photoUrl = existing.photoUrl;
    let photoKey = existing.photoKey;
    const warnings = [];

    if (req.file) {
      const uploadResult = await uploadEmployeePhoto(req.file);
      if (uploadResult.warning) {
        warnings.push(uploadResult.warning);
      } else {
        // Delete previous S3 object after new upload succeeds
        if (existing.photoKey) {
          await deleteEmployeePhoto(existing.photoKey);
        }
        photoUrl = uploadResult.photoUrl;
        photoKey = uploadResult.photoKey;
      }
    }

    const updated = await prisma.employee.update({
      where: { id: req.params.id },
      data: {
        name: name ? String(name).trim() : existing.name,
        email: normalizedEmail,
        userId: nextUserId,
        passwordHash: password && String(password).length >= 6 ? hashPassword(password) : existing.passwordHash,
        designation: designation ? String(designation).trim() : existing.designation,
        department: department ? String(department).trim() : existing.department,
        location: location ? String(location).trim() : existing.location,
        clientName: clientName ? String(clientName).trim() : existing.clientName,
        dateOfJoining: dateOfJoining ? new Date(dateOfJoining) : existing.dateOfJoining,
        photoUrl,
        photoKey
      }
    });

    res.json({
      success: true,
      data: sanitizeEmployee(updated),
      warnings
    });
  } catch (err) {
    console.error('[PUT /api/employees/:id]', err);
    res.status(500).json({ success: false, message: err.message || 'Failed to update employee' });
  }
});

// DELETE /api/employees/:id
router.delete('/:id', async (req, res) => {
  try {
    const existing = await prisma.employee.findUnique({
      where: { id: req.params.id }
    });

    if (!existing) {
      return res.status(404).json({ success: false, message: 'Employee not found' });
    }

    if (existing.photoKey) {
      await deleteEmployeePhoto(existing.photoKey);
    }

    await prisma.employee.delete({
      where: { id: req.params.id }
    });

    res.json({ success: true, message: 'Employee deleted successfully' });
  } catch (err) {
    console.error('[DELETE /api/employees/:id]', err);
    res.status(500).json({ success: false, message: err.message || 'Failed to delete employee' });
  }
});

export default router;
