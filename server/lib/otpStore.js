import crypto from 'crypto';

const OTP_SECRET = process.env.OTP_SECRET || process.env.AUTH_SECRET || 'employee_portal_otp_secret_2026';

// In-memory active OTP store by normalized email
// Ensures OTP verification succeeds even if client session/challenge token gets lost or refreshed
const activeOtpMap = new Map();

export function normalizeEmail(email = '') {
  return String(email).trim().toLowerCase();
}

export function generateSixDigitOtp() {
  return crypto.randomInt(100000, 999999).toString();
}

function hmacDigest(payload) {
  return crypto.createHmac('sha256', OTP_SECRET).update(payload).digest('hex');
}

function safeEqualHex(a, b) {
  if (!a || !b || a.length !== b.length) return false;
  return crypto.timingSafeEqual(Buffer.from(a, 'utf8'), Buffer.from(b, 'utf8'));
}

/**
 * Creates a stateless HMAC challenge token that binds (email, otp, expiresAt)
 * and records it in activeOtpMap for maximum verification reliability.
 */
export function createOtpChallenge(email, otp, ttlMs = 15 * 60 * 1000) {
  const normalized = normalizeEmail(email);
  const cleanOtp = String(otp).trim();
  const expiresAt = Date.now() + ttlMs;
  const nonce = crypto.randomBytes(8).toString('hex');
  const digest = hmacDigest(`otp:${normalized}:${cleanOtp}:${expiresAt}:${nonce}`);

  // Store active OTP in memory
  activeOtpMap.set(normalized, {
    otp: cleanOtp,
    expiresAt,
    nonce,
    digest
  });

  // Clean expired OTPs periodically
  if (activeOtpMap.size > 500) {
    const now = Date.now();
    for (const [k, v] of activeOtpMap.entries()) {
      if (now > v.expiresAt) activeOtpMap.delete(k);
    }
  }

  return Buffer.from(JSON.stringify({ email: normalized, expiresAt, nonce, digest })).toString('base64url');
}

/**
 * Verifies a 6-digit OTP against active in-memory store and fallback HMAC challenge.
 * Returns signed emailVerificationToken valid for 30 minutes.
 */
export function verifyOtpChallenge(email, otp, challengeToken) {
  try {
    const normalized = normalizeEmail(email);
    // Sanitize OTP: strip spaces, dashes, or non-digits
    const cleanOtp = String(otp || '').replace(/\D/g, '').trim();

    if (!cleanOtp || cleanOtp.length !== 6) {
      return { valid: false, message: 'Please enter a complete 6-digit numeric OTP code.' };
    }

    let isMatch = false;

    // Layer 1: In-memory active OTP match
    const memEntry = activeOtpMap.get(normalized);
    if (memEntry) {
      if (Date.now() > memEntry.expiresAt) {
        activeOtpMap.delete(normalized);
        return { valid: false, message: 'Verification code has expired. Please request a new OTP.' };
      }
      if (memEntry.otp === cleanOtp) {
        isMatch = true;
        activeOtpMap.delete(normalized);
      }
    }

    // Layer 2: Stateless HMAC Challenge verification
    if (!isMatch && challengeToken) {
      try {
        const decoded = JSON.parse(Buffer.from(challengeToken, 'base64url').toString('utf8'));
        if (decoded && decoded.email === normalized && Date.now() <= Number(decoded.expiresAt)) {
          const expected = hmacDigest(`otp:${normalized}:${cleanOtp}:${decoded.expiresAt}:${decoded.nonce}`);
          if (safeEqualHex(expected, decoded.digest)) {
            isMatch = true;
          }
        }
      } catch (err) {
        console.warn('[OTP Challenge parse warning]', err.message);
      }
    }

    if (!isMatch) {
      return {
        valid: false,
        message: 'Invalid verification code. Please check your inbox or click Resend OTP.'
      };
    }

    // Issue signed email verification token
    const verifiedExpiresAt = Date.now() + 30 * 60 * 1000;
    const verifiedSig = hmacDigest(`verified:${normalized}:${verifiedExpiresAt}`);
    const emailVerificationToken = Buffer.from(
      JSON.stringify({ email: normalized, expiresAt: verifiedExpiresAt, sig: verifiedSig })
    ).toString('base64url');

    return { valid: true, emailVerificationToken };
  } catch (err) {
    console.error('[verifyOtpChallenge exception]', err);
    return { valid: false, message: 'Verification failed. Please request a new OTP code.' };
  }
}

/**
 * Validates that an emailVerificationToken was issued for the given email.
 */
export function verifyEmailToken(email, token) {
  try {
    const normalized = normalizeEmail(email);
    const decoded = JSON.parse(Buffer.from(token, 'base64url').toString('utf8'));
    if (!decoded || decoded.email !== normalized) return false;
    if (Date.now() > Number(decoded.expiresAt)) return false;
    const expected = hmacDigest(`verified:${normalized}:${decoded.expiresAt}`);
    return safeEqualHex(expected, decoded.sig);
  } catch {
    return false;
  }
}
