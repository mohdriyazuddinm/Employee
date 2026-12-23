import crypto from 'crypto';

export function normalizeUserId(userId = '') {
  return String(userId).trim().toLowerCase().replace(/\s+/g, '');
}

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derivedKey = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return `${salt}:${derivedKey}`;
}

export function verifyPassword(password, storedHash) {
  if (!password || !storedHash || !storedHash.includes(':')) {
    return false;
  }
  const [salt, keyHex] = storedHash.split(':');
  if (!salt || !keyHex) return false;

  const derivedBuffer = crypto.scryptSync(String(password), salt, 64);
  const storedBuffer = Buffer.from(keyHex, 'hex');
  if (derivedBuffer.length !== storedBuffer.length) return false;
  return crypto.timingSafeEqual(derivedBuffer, storedBuffer);
}

export function hashResetToken(token) {
  return crypto.createHash('sha256').update(String(token)).digest('hex');
}

export function generateFallbackUserId(email = '', name = '') {
  const emailPrefix = String(email).split('@')[0] || '';
  const base = (emailPrefix || name || 'emp')
    .toLowerCase()
    .replace(/[^a-z0-9._-]/g, '')
    .slice(0, 14) || 'emp';
  const suffix = crypto.randomInt(100, 999);
  return `${base}${suffix}`;
}

export const EMPLOYEE_SUMMARY_SELECT = {
  id: true,
  name: true,
  email: true,
  userId: true,
  designation: true,
  department: true,
  status: true,
  dateOfJoining: true,
  photoKey: true,
  location: true,
  clientName: true,
  phone: true,
  managerName: true,
  shiftName: true,
  bankName: true,
  bankAccountNumber: true,
  bankIfsc: true,
  bankAccountHolder: true,
  annualLeaveBalance: true,
  plannedLeaveBalance: true,
  sickLeaveBalance: true,
  casualLeaveBalance: true,
  maternalLeaveBalance: true,
  paternalLeaveBalance: true,
  bereavementLeaveBalance: true,
  compOffBalance: true,
  wfhBalance: true,
  lopDaysUsed: true,
  delegateApproverId: true,
  delegateApproverName: true,
  delegateUntil: true,
  createdAt: true,
  updatedAt: true
};

function resolvePublicPhotoUrl(employee) {
  if (!employee) return null;
  if (
    employee.photoKey === 'db:inline' ||
    (typeof employee.photoUrl === 'string' && employee.photoUrl.startsWith('data:'))
  ) {
    const version = employee.updatedAt ? new Date(employee.updatedAt).getTime() : 1;
    return `/api/employees/${employee.id}/photo?v=${version}`;
  }
  if (
    employee.photoKey &&
    !employee.photoKey.startsWith('local:') &&
    !employee.photoUrl &&
    process.env.AWS_S3_BUCKET_NAME &&
    process.env.AWS_REGION
  ) {
    return `https://${process.env.AWS_S3_BUCKET_NAME}.s3.${process.env.AWS_REGION}.amazonaws.com/${employee.photoKey}`;
  }
  return employee.photoUrl || null;
}

export function sanitizeEmployee(employee) {
  if (!employee) return null;
  const {
    passwordHash,
    resetTokenHash,
    resetTokenExpiresAt,
    photoUrl: _rawPhotoUrl,
    ...safeFields
  } = employee;
  return {
    ...safeFields,
    plannedLeaveBalance: safeFields.plannedLeaveBalance ?? 12,
    maternalLeaveBalance: safeFields.maternalLeaveBalance ?? 180,
    paternalLeaveBalance: safeFields.paternalLeaveBalance ?? 15,
    bereavementLeaveBalance: safeFields.bereavementLeaveBalance ?? 5,
    lopDaysUsed: safeFields.lopDaysUsed ?? 0,
    photoUrl: resolvePublicPhotoUrl(employee),
    hasPassword: Boolean(passwordHash)
  };
}

export function sanitizeDirectoryEmployee(employee) {
  const clean = sanitizeEmployee(employee);
  if (!clean) return null;
  const {
    bankName,
    bankAccountNumber,
    bankIfsc,
    bankAccountHolder,
    ...publicFields
  } = clean;
  return publicFields;
}

const SESSION_SECRET = () =>
  process.env.OTP_SECRET || process.env.AUTH_SECRET || 'employee_portal_session_secret_2026';

export function signSessionToken(payload, ttlMs = 12 * 60 * 60 * 1000) {
  const expiresAt = Date.now() + ttlMs;
  const body = { ...payload, expiresAt };
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET())
    .update(JSON.stringify(body))
    .digest('hex');
  return Buffer.from(JSON.stringify({ ...body, sig })).toString('base64url');
}

export function verifySessionToken(token) {
  try {
    if (!token) return null;
    const decoded = JSON.parse(Buffer.from(token, 'base64url').toString('utf8'));
    if (!decoded || !decoded.sig || Date.now() > Number(decoded.expiresAt)) {
      return null;
    }
    const { sig, ...body } = decoded;
    const expectedSig = crypto
      .createHmac('sha256', SESSION_SECRET())
      .update(JSON.stringify(body))
      .digest('hex');
    if (sig.length !== expectedSig.length) return null;
    const valid = crypto.timingSafeEqual(Buffer.from(sig, 'utf8'), Buffer.from(expectedSig, 'utf8'));
    return valid ? body : null;
  } catch {
    return null;
  }
}

export function verifyAdminToken(token) {
  try {
    if (!token) return null;
    const decoded = JSON.parse(Buffer.from(token, 'base64url').toString('utf8'));
    if (!decoded || decoded.role !== 'admin' || Date.now() > Number(decoded.expiresAt)) {
      return null;
    }

    const expectedSig = crypto
      .createHmac('sha256', process.env.OTP_SECRET || 'admin_secret_key_2026')
      .update(`admin:${decoded.email}:${decoded.expiresAt}`)
      .digest('hex');

    if (!decoded.signature || decoded.signature.length !== expectedSig.length) {
      return null;
    }

    const valid = crypto.timingSafeEqual(
      Buffer.from(decoded.signature, 'utf8'),
      Buffer.from(expectedSig, 'utf8')
    );

    return valid ? decoded : null;
  } catch {
    return null;
  }
}
