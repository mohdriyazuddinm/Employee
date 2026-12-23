import { Resend } from 'resend';
import { sendViaSmtp } from './smtpClient.js';

async function trySendResend({ apiKey, fromEmail, to, subject, html }) {
  try {
    const resend = new Resend(apiKey);
    const { data, error } = await resend.emails.send({
      from: fromEmail,
      to,
      subject,
      html
    });
    if (!error) {
      return { sent: true, provider: 'Resend', id: data?.id };
    }
    return { sent: false, warning: `Resend failed: ${error.message}` };
  } catch (err) {
    return { sent: false, warning: `Resend exception: ${err.message}` };
  }
}

async function trySendSmtp({ to, subject, html }) {
  const smtpUser = process.env.SMTP_USER;
  const smtpPass = process.env.SMTP_PASS;
  if (!smtpUser || !smtpPass || smtpUser.startsWith('your_')) {
    return { sent: false, warning: 'SMTP credentials not configured.' };
  }
  try {
    const smtpResult = await sendViaSmtp({
      host: process.env.SMTP_HOST || 'smtp.gmail.com',
      port: process.env.SMTP_PORT ? parseInt(process.env.SMTP_PORT, 10) : 465,
      user: smtpUser,
      pass: smtpPass,
      fromName: process.env.SMTP_FROM_NAME || 'Employee Portal',
      to,
      subject,
      html
    });
    if (smtpResult.success) {
      return { sent: true, provider: 'SMTP' };
    }
    console.warn('[SMTP] Delivery failed:', smtpResult.message);
    return { sent: false, warning: smtpResult.message };
  } catch (smtpErr) {
    console.warn('[SMTP] Connection exception:', smtpErr.message);
    return { sent: false, warning: smtpErr.message };
  }
}

async function dispatchHtmlEmail({ to, subject, html }) {
  const apiKey = process.env.RESEND_API_KEY;
  const fromEmail = process.env.RESEND_FROM_EMAIL || 'onboarding@resend.dev';
  const hasResend = Boolean(apiKey && !apiKey.startsWith('re_your_'));
  const hasVerifiedCustomDomain = hasResend && !fromEmail.includes('onboarding@resend.dev');

  // 1. Prefer Resend HTTPS API first when a verified domain sender is configured (works reliably on Render)
  if (hasVerifiedCustomDomain) {
    const resendResult = await trySendResend({ apiKey, fromEmail, to, subject, html });
    if (resendResult.sent) return resendResult;
    console.warn('[Resend] Falling back to SMTP:', resendResult.warning);
  }

  // 2. Try native TLS SMTP (works locally or when custom domain Resend isn't configured)
  const smtpResult = await trySendSmtp({ to, subject, html });
  if (smtpResult.sent) return smtpResult;

  // 3. Final fallback: Resend even with default/sandbox sender
  if (hasResend && !hasVerifiedCustomDomain) {
    const resendFallback = await trySendResend({ apiKey, fromEmail, to, subject, html });
    if (resendFallback.sent) return resendFallback;
    return resendFallback;
  }

  return {
    sent: false,
    warning: smtpResult.warning || 'Email service credentials (Resend or SMTP) are not configured.'
  };
}

/**
 * Sends a 6-digit OTP email verification code directly to the recipient inbox.
 */
export async function sendOtpEmail({ to, name, otp }) {
  const recipientName = name && name.trim() ? name.trim() : 'Team Member';
  const html = `
    <!DOCTYPE html>
    <html lang="en">
      <head>
        <meta charset="UTF-8" />
        <style>
          body { font-family: 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background: #f4f6fb; margin: 0; padding: 24px; color: #1e293b; }
          .card { max-width: 520px; margin: 0 auto; background: #ffffff; border-radius: 14px; overflow: hidden; border: 1px solid #e2e8f0; box-shadow: 0 8px 24px rgba(15, 23, 42, 0.06); }
          .header { background: linear-gradient(135deg, #4f46e5 0%, #10b981 100%); color: #ffffff; padding: 24px 28px; text-align: center; }
          .header h1 { margin: 0; font-size: 20px; font-weight: 700; }
          .body { padding: 28px; line-height: 1.6; font-size: 14px; }
          .otp-box { margin: 22px 0; background: #eef2ff; border: 2px dashed #4f46e5; border-radius: 12px; padding: 18px; text-align: center; }
          .otp-code { font-size: 32px; font-weight: 800; letter-spacing: 6px; color: #312e81; margin: 4px 0; font-family: monospace; }
          .footer { background: #f8fafc; padding: 14px 24px; font-size: 12px; color: #64748b; border-top: 1px solid #e2e8f0; text-align: center; }
        </style>
      </head>
      <body>
        <div class="card">
          <div class="header">
            <h1>Email Verification Code</h1>
          </div>
          <div class="body">
            <p>Hi <strong>${recipientName}</strong>,</p>
            <p>Use the 6-digit verification code below to verify your email address for onboarding on the <strong>Employee Directory &amp; Onboarding Portal</strong>:</p>
            <div class="otp-box">
              <div style="font-size:11px; text-transform:uppercase; font-weight:700; color:#4338ca;">6-Digit Verification OTP</div>
              <div class="otp-code">${otp}</div>
              <div style="font-size:11px; color:#6366f1;">Valid for 10 minutes</div>
            </div>
            <p style="font-size:12px; color:#64748b;">If you did not request this code, you can safely ignore this email.</p>
          </div>
          <div class="footer">Employee Directory &amp; Onboarding Portal</div>
        </div>
      </body>
    </html>
  `;

  return dispatchHtmlEmail({
    to,
    subject: `${otp} is your Employee Portal verification code`,
    html
  });
}

/**
 * Sends a styled HTML onboarding welcome email.
 * Never throws; returns { sent, warning? } so DB creation is never rolled back.
 */
export async function sendWelcomeEmail(employee) {
  const formattedDate = new Date(employee.dateOfJoining).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric'
  });

  const html = `
    <!DOCTYPE html>
    <html lang="en">
      <head>
        <meta charset="UTF-8" />
        <style>
          body { font-family: 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background: #f4f6fb; margin: 0; padding: 24px; color: #1e293b; }
          .card { max-width: 560px; margin: 0 auto; background: #ffffff; border-radius: 14px; overflow: hidden; border: 1px solid #e2e8f0; box-shadow: 0 8px 24px rgba(15, 23, 42, 0.06); }
          .header { background: linear-gradient(135deg, #4f46e5 0%, #3730a3 100%); color: #ffffff; padding: 28px 32px; }
          .header h1 { margin: 0; font-size: 22px; font-weight: 700; }
          .header p { margin: 6px 0 0; font-size: 13px; color: #e0e7ff; }
          .body { padding: 28px 32px; line-height: 1.6; font-size: 14px; }
          .details { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; padding: 16px 20px; margin: 20px 0; }
          .row { margin: 6px 0; }
          .label { font-weight: 600; color: #475569; display: inline-block; width: 140px; }
          .footer { background: #f8fafc; padding: 16px 32px; font-size: 12px; color: #64748b; border-top: 1px solid #e2e8f0; text-align: center; }
        </style>
      </head>
      <body>
        <div class="card">
          <div class="header">
            <h1>Welcome to the Team, ${employee.name}!</h1>
            <p>Employee Onboarding Confirmation</p>
          </div>
          <div class="body">
            <p>Hi <strong>${employee.name}</strong>,</p>
            <p>We are thrilled to welcome you aboard! Your employee profile has been registered in our Employee Directory &amp; Onboarding Portal.</p>
            <div class="details">
              ${employee.userId ? `<div class="row"><span class="label">User ID:</span> <strong>${employee.userId}</strong></div>` : ''}
              <div class="row"><span class="label">Designation:</span> <strong>${employee.designation}</strong></div>
              <div class="row"><span class="label">Department:</span> <strong>${employee.department}</strong></div>
              <div class="row"><span class="label">Date of Joining:</span> <strong>${formattedDate}</strong></div>
            </div>
            <p>You can sign in anytime on the TeamPulse Portal using your User ID and password.</p>
            <p>Best regards,<br/><strong>People Operations &amp; HR Team</strong></p>
          </div>
          <div class="footer">
            TeamPulse Employee Portal &bull; Automated Onboarding Notification
          </div>
        </div>
      </body>
    </html>
  `;

  return dispatchHtmlEmail({
    to: employee.email,
    subject: `Welcome aboard, ${employee.name}! (${employee.department})`,
    html
  });
}

/**
 * Sends a styled HTML password reset link email to an existing employee.
 */
export async function sendPasswordResetEmail({ to, name, userId, resetLink }) {
  const recipientName = name && name.trim() ? name.trim() : 'Team Member';
  const html = `
    <!DOCTYPE html>
    <html lang="en">
      <head>
        <meta charset="UTF-8" />
        <style>
          body { font-family: 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background: #f0fdf4; margin: 0; padding: 24px; color: #1f2937; }
          .card { max-width: 540px; margin: 0 auto; background: #ffffff; border-radius: 16px; overflow: hidden; border: 1px solid #d1fae5; box-shadow: 0 12px 28px rgba(16, 185, 129, 0.12); }
          .header { background: linear-gradient(135deg, #10b981 0%, #047857 100%); color: #ffffff; padding: 28px 32px; text-align: center; }
          .header h1 { margin: 0; font-size: 21px; font-weight: 700; }
          .header p { margin: 6px 0 0; font-size: 13px; color: #d1fae5; }
          .body { padding: 28px 32px; line-height: 1.6; font-size: 14px; }
          .cta-wrap { text-align: center; margin: 26px 0; }
          .cta-btn { display: inline-block; background: linear-gradient(135deg, #10b981 0%, #047857 100%); color: #ffffff !important; text-decoration: none; font-weight: 700; padding: 14px 28px; border-radius: 12px; font-size: 15px; box-shadow: 0 6px 16px rgba(16, 185, 129, 0.35); }
          .info-box { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; padding: 12px 16px; font-size: 12px; color: #475569; word-break: break-all; }
          .footer { background: #f8fafc; padding: 14px 24px; font-size: 12px; color: #64748b; border-top: 1px solid #e2e8f0; text-align: center; }
        </style>
      </head>
      <body>
        <div class="card">
          <div class="header">
            <h1>Reset Your Password</h1>
            <p>TeamPulse Employee Access Security</p>
          </div>
          <div class="body">
            <p>Hi <strong>${recipientName}</strong>,</p>
            <p>We received a request to reset the password for your TeamPulse employee account${userId ? ` (User ID: <strong>${userId}</strong>)` : ''}.</p>
            <p>Click the button below to choose a new password. This secure reset link expires in <strong>30 minutes</strong>.</p>
            <div class="cta-wrap">
              <a href="${resetLink}" class="cta-btn">Create New Password</a>
            </div>
            <p style="font-size:12px; color:#64748b; margin-bottom:8px;">If the button doesn't work, copy and paste this link into your browser:</p>
            <div class="info-box">${resetLink}</div>
            <p style="font-size:12px; color:#64748b; margin-top:18px;">If you did not request a password reset, you can safely ignore this email—your current password will remain unchanged.</p>
          </div>
          <div class="footer">TeamPulse Employee Portal &bull; Automated Security Mailer</div>
        </div>
      </body>
    </html>
  `;

  return dispatchHtmlEmail({
    to,
    subject: 'Reset your TeamPulse Employee Portal password',
    html
  });
}

/**
 * Sends a styled HTML leave workflow notification email (non-blocking).
 */
export async function sendLeaveNotificationEmail({
  to,
  subject,
  headline,
  badgeText = 'Leave Update',
  badgeColor = '#4f46e5',
  recipientName = 'Team Member',
  summaryText = '',
  details = []
}) {
  if (!to || !String(to).includes('@')) {
    return { sent: false, warning: 'Recipient email not configured.' };
  }
  const rowsHtml = details
    .map(
      (d) =>
        `<div style="margin:6px 0;"><span style="font-weight:600;color:#475569;display:inline-block;width:135px;">${d.label}:</span> <strong>${d.value}</strong></div>`
    )
    .join('');

  const html = `
    <!DOCTYPE html>
    <html lang="en">
      <head><meta charset="UTF-8" /></head>
      <body style="font-family:'Segoe UI',Roboto,Helvetica,Arial,sans-serif;background:#f4f6fb;margin:0;padding:24px;color:#1e293b;">
        <div style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:14px;overflow:hidden;border:1px solid #e2e8f0;">
          <div style="background:${badgeColor};color:#ffffff;padding:22px 28px;">
            <div style="font-size:11px;text-transform:uppercase;letter-spacing:1px;opacity:0.9;">${badgeText}</div>
            <h1 style="margin:6px 0 0;font-size:20px;font-weight:700;">${headline}</h1>
          </div>
          <div style="padding:24px 28px;line-height:1.6;font-size:14px;">
            <p>Hi <strong>${recipientName}</strong>,</p>
            <p>${summaryText}</p>
            <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;padding:14px 18px;margin:16px 0;">
              ${rowsHtml}
            </div>
            <p style="font-size:12px;color:#64748b;">Sign in to TeamPulse Portal to view full leave balance &amp; ledger details.</p>
          </div>
        </div>
      </body>
    </html>
  `;

  return dispatchHtmlEmail({ to, subject, html });
}
