const BASE_URL = '/api/employees';
const AUTH_BASE_URL = '/api/auth';

async function parseResponse(res) {
  let text = '';
  try {
    text = await res.text();
    const json = text ? JSON.parse(text) : {};
    if (!res.ok || json.success === false) {
      const apiErr = new Error(json.message || `Request failed (${res.status})`);
      apiErr.data = json;
      apiErr.status = res.status;
      throw apiErr;
    }
    return json;
  } catch (err) {
    if (err.message && !err.message.startsWith('Unexpected') && !err.message.startsWith('JSON')) {
      throw err;
    }
    throw new Error(
      text && text.length < 150
        ? text
        : `Server communication notice (${res.status}). Please check API connection.`
    );
  }
}

export async function sendEmailOtp({ email, name }) {
  const res = await fetch(`${AUTH_BASE_URL}/send-otp`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, name })
  });
  return parseResponse(res);
}

export async function verifyEmailOtp({ email, otp, otpChallenge }) {
  const res = await fetch(`${AUTH_BASE_URL}/verify-otp`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, otp, otpChallenge })
  });
  return parseResponse(res);
}

export async function activateEmployeeOtp({ email, otp, otpChallenge }) {
  const res = await fetch(`${AUTH_BASE_URL}/activate-otp`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, otp, otpChallenge })
  });
  return parseResponse(res);
}

export async function resendActivationOtp({ identifier }) {
  const res = await fetch(`${AUTH_BASE_URL}/resend-activation-otp`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ identifier })
  });
  return parseResponse(res);
}

export async function adminLogin({ email, password }) {
  const res = await fetch(`${AUTH_BASE_URL}/admin-login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password })
  });
  return parseResponse(res);
}

export async function adminVerifySession(token) {
  const res = await fetch(`${AUTH_BASE_URL}/admin-verify`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token })
  });
  return parseResponse(res);
}

export async function employeeLogin({ identifier, password }) {
  const res = await fetch(`${AUTH_BASE_URL}/employee-login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ identifier, password })
  });
  return parseResponse(res);
}

export async function employeeVerifySession(token) {
  const res = await fetch(`${AUTH_BASE_URL}/employee-verify`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token })
  });
  return parseResponse(res);
}

export async function forgotPassword({ identifier }) {
  const res = await fetch(`${AUTH_BASE_URL}/forgot-password`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ identifier })
  });
  return parseResponse(res);
}

export async function verifyResetToken(token) {
  const params = new URLSearchParams({ token });
  const res = await fetch(`${AUTH_BASE_URL}/verify-reset-token?${params.toString()}`);
  return parseResponse(res);
}

export async function resetPassword({ token, newPassword }) {
  const res = await fetch(`${AUTH_BASE_URL}/reset-password`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token, newPassword })
  });
  return parseResponse(res);
}

export async function fetchEmployees({ search = '', department = 'ALL' } = {}) {
  const params = new URLSearchParams();
  if (search.trim()) params.set('search', search.trim());
  if (department && department !== 'ALL') params.set('department', department);
  const query = params.toString();
  const res = await fetch(query ? `${BASE_URL}?${query}` : BASE_URL);
  return parseResponse(res);
}

export async function fetchAdminStats() {
  const res = await fetch(`${BASE_URL}/admin-stats`);
  return parseResponse(res);
}

export async function createEmployee(payload) {
  const formData = buildEmployeeFormData(payload);
  const res = await fetch(BASE_URL, {
    method: 'POST',
    body: formData
  });
  return parseResponse(res);
}

export async function updateEmployee(id, payload) {
  const formData = buildEmployeeFormData(payload);
  const res = await fetch(`${BASE_URL}/${id}`, {
    method: 'PUT',
    body: formData
  });
  return parseResponse(res);
}

export async function deleteEmployee(id) {
  const res = await fetch(`${BASE_URL}/${id}`, {
    method: 'DELETE'
  });
  return parseResponse(res);
}

function buildEmployeeFormData({
  name,
  email,
  userId,
  password,
  designation,
  department,
  location,
  clientName,
  leaveCreditMode,
  dateOfJoining,
  photoFile,
  onboardingMode,
  emailVerificationToken
}) {
  const formData = new FormData();
  formData.append('name', name.trim());
  formData.append('email', email.trim());
  if (userId) {
    formData.append('userId', userId.trim());
  }
  if (password) {
    formData.append('password', password);
  }
  formData.append('designation', String(designation || '').trim());
  formData.append('department', String(department || '').trim());
  if (location) {
    formData.append('location', String(location).trim());
  }
  if (clientName) {
    formData.append('clientName', String(clientName).trim());
  }
  if (leaveCreditMode) {
    formData.append('leaveCreditMode', String(leaveCreditMode).trim());
  }
  formData.append(
    'dateOfJoining',
    dateOfJoining instanceof Date ? dateOfJoining.toISOString() : new Date(dateOfJoining).toISOString()
  );
  if (onboardingMode) {
    formData.append('onboardingMode', 'true');
  }
  if (emailVerificationToken) {
    formData.append('emailVerificationToken', emailVerificationToken);
  }
  if (photoFile) {
    formData.append('photo', photoFile);
  }
  return formData;
}

// =========================================================================
// ENTERPRISE HRMS EMPLOYEE SELF-SERVICE APIs
// =========================================================================
const HRMS_BASE_URL = '/api/hrms';

async function hrmsFetch(path, options = {}) {
  const token = sessionStorage.getItem('employee_token') || '';
  const headers = {
    ...(options.headers || {}),
    Authorization: `Bearer ${token}`
  };
  const res = await fetch(`${HRMS_BASE_URL}${path}`, {
    ...options,
    headers
  });
  return parseResponse(res);
}

export function fetchHrmsWorkspace() {
  return hrmsFetch('/workspace');
}

function buildLeaveFormData({
  leaveType,
  daySession = 'Full Day',
  startSession,
  endSession,
  startDate,
  endDate,
  startDateLabel,
  endDateLabel,
  reason,
  contactNumber = '',
  notifyEmails = [],
  medicalFile,
  submissionMode = 'submit'
}) {
  const fd = new FormData();
  fd.append('leaveType', leaveType);
  fd.append('daySession', startSession || daySession);
  fd.append('startSession', startSession || daySession);
  fd.append('endSession', endSession || daySession);
  if (startDate) fd.append('startDate', startDate);
  if (endDate) fd.append('endDate', endDate);
  if (startDateLabel) fd.append('startDateLabel', startDateLabel);
  if (endDateLabel) fd.append('endDateLabel', endDateLabel);
  fd.append('reason', reason);
  if (contactNumber) fd.append('contactNumber', contactNumber);
  if (Array.isArray(notifyEmails) && notifyEmails.length > 0) {
    fd.append('notifyEmails', JSON.stringify(notifyEmails));
  }
  fd.append('submissionMode', submissionMode);
  if (medicalFile) fd.append('medicalDocument', medicalFile);
  return fd;
}

export function previewLeaveRequest(payload) {
  return hrmsFetch('/leaves/preview', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
}

export function applyLeaveRequest(payload) {
  return hrmsFetch('/leaves', {
    method: 'POST',
    body: buildLeaveFormData(payload)
  });
}

export function updateLeaveDraft(id, payload) {
  return hrmsFetch(`/leaves/${id}`, {
    method: 'PUT',
    body: buildLeaveFormData(payload)
  });
}

export function submitLeaveDraft(id) {
  return hrmsFetch(`/leaves/${id}/submit`, { method: 'POST' });
}

export function withdrawLeaveRequest(id) {
  return hrmsFetch(`/leaves/${id}/withdraw`, { method: 'POST' });
}

export function cancelApprovedLeaveRequest(id, reason = '') {
  return hrmsFetch(`/leaves/${id}/cancel`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ reason })
  });
}

export function deleteLeaveDraft(id) {
  return hrmsFetch(`/leaves/${id}`, { method: 'DELETE' });
}

export const cancelLeaveRequest = deleteLeaveDraft;

export function selectOptionalHoliday(holidayId) {
  return hrmsFetch('/holidays/optional/select', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ holidayId })
  });
}

export function fetchLeaveLedger(type = 'ALL') {
  return hrmsFetch(`/leaves/ledger?type=${encodeURIComponent(type)}`);
}

export function submitCompOffRequest(payload) {
  return hrmsFetch('/compoff/requests', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
}

export function submitWfhRequest(payload) {
  return hrmsFetch('/wfh/requests', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
}

export function fetchTeamLeaveCalendar() {
  return hrmsFetch('/team/calendar');
}

export function checkInAttendance({ latitude, longitude, mode, locationLabel, selfieFile }) {
  const fd = new FormData();
  if (latitude !== undefined && latitude !== null) fd.append('latitude', String(latitude));
  if (longitude !== undefined && longitude !== null) fd.append('longitude', String(longitude));
  fd.append('mode', mode || 'Office');
  if (locationLabel) fd.append('locationLabel', locationLabel);
  if (selfieFile) fd.append('selfie', selfieFile);
  return hrmsFetch('/attendance/checkin', { method: 'POST', body: fd });
}

export function checkOutAttendance() {
  return hrmsFetch('/attendance/checkout', { method: 'POST' });
}

export function regularizeAttendance(payload) {
  return hrmsFetch('/attendance/regularize', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
}

export function updateTaxRegime(taxRegime) {
  return hrmsFetch('/payroll/regime', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ taxRegime })
  });
}

export function submitExpenseClaim({ claimType, category, title, destination, amount, expenseDate, receiptFile }) {
  const fd = new FormData();
  fd.append('claimType', claimType);
  fd.append('category', category);
  fd.append('title', title);
  if (destination) fd.append('destination', destination);
  fd.append('amount', String(amount));
  if (expenseDate) {
    fd.append('expenseDate', expenseDate instanceof Date ? expenseDate.toISOString() : new Date(expenseDate).toISOString());
  }
  if (receiptFile) fd.append('receipt', receiptFile);
  return hrmsFetch('/expenses', { method: 'POST', body: fd });
}

export function createGoalOkr(payload) {
  return hrmsFetch('/okrs', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
}

export function updateGoalOkr(id, payload) {
  return hrmsFetch(`/okrs/${id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
}

export function updateCourseProgress(id, progress) {
  return hrmsFetch(`/courses/${id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ progress })
  });
}

export function sendRecognition(payload) {
  return hrmsFetch('/engagement/recognize', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
}

export function submitSurveyResponse(id, payload) {
  return hrmsFetch(`/engagement/survey/${id}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
}

export function createSupportTicket(payload) {
  return hrmsFetch('/tickets', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
}

export function updateSupportTicket(id, payload) {
  return hrmsFetch(`/tickets/${id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
}

export function updateBankDetails(payload) {
  return hrmsFetch('/bank-details', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
}

export function addDependent(payload) {
  return hrmsFetch('/dependents', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
}

export function deleteDependent(id) {
  return hrmsFetch(`/dependents/${id}`, { method: 'DELETE' });
}

export function markEmployeeNotificationRead(id) {
  return hrmsFetch(`/notifications/${id}/read`, { method: 'PATCH' });
}

export function markAllEmployeeNotificationsRead() {
  return hrmsFetch('/notifications/read-all', { method: 'POST' });
}

// =========================================================================
// ADMIN COMMAND CENTER HRMS APIs (ALL-EMPLOYEE DATA & APPROVALS)
// =========================================================================
async function adminHrmsFetch(path, options = {}) {
  const token = sessionStorage.getItem('admin_token') || '';
  const headers = {
    ...(options.headers || {}),
    Authorization: `Bearer ${token}`
  };
  const res = await fetch(`${HRMS_BASE_URL}/admin${path}`, {
    ...options,
    headers
  });
  return parseResponse(res);
}

export function fetchAdminHrmsOverview(employeeId = 'ALL') {
  const query = employeeId && employeeId !== 'ALL' ? `?employeeId=${encodeURIComponent(employeeId)}` : '';
  return adminHrmsFetch(`/overview${query}`);
}

export function adminUpdateLeaveStatus(id, status, comment = '') {
  return adminHrmsFetch(`/leaves/${id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status, comment })
  });
}

export function adminBulkApproveLeaves(ids) {
  return adminHrmsFetch('/leaves/bulk-approve', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ids })
  });
}

export function adminUpdateCompOffStatus(id, status, comment = '') {
  return adminHrmsFetch(`/compoff/${id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status, comment })
  });
}

export function adminUpdateWfhStatus(id, status, comment = '') {
  return adminHrmsFetch(`/wfh/${id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status, comment })
  });
}

export function adminRunLeaveAccrual(mode = 'monthly', periodLabel) {
  return adminHrmsFetch('/leaves/accrual', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ mode, periodLabel })
  });
}

export function adminSetLeaveDelegation(payload) {
  return adminHrmsFetch('/delegation', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
}

export function adminUpdateAttendanceStatus(id, regularizationStatus) {
  return adminHrmsFetch(`/attendance/${id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ regularizationStatus })
  });
}

export function adminUpdateExpenseStatus(id, status) {
  return adminHrmsFetch(`/expenses/${id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status })
  });
}

export function adminUpdateOkrReview(id, payload) {
  return adminHrmsFetch(`/okrs/${id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
}

export function adminUpdateTicket(id, payload) {
  return adminHrmsFetch(`/tickets/${id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
}

export function adminAssignDepartmentRole(id, payload) {
  return adminHrmsFetch(`/employees/${id}/assignment`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
}

export function adminAdjustLeaveBalance(payload) {
  return adminHrmsFetch('/leaves/adjust', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
}

export function adminCreateHoliday(payload) {
  return adminHrmsFetch('/holidays', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
}

export function adminUpdateHoliday(id, payload) {
  return adminHrmsFetch(`/holidays/${id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
}

export function adminDeleteHoliday(id) {
  return adminHrmsFetch(`/holidays/${id}`, { method: 'DELETE' });
}

export function markAdminNotificationRead(id) {
  return adminHrmsFetch(`/notifications/${id}/read`, { method: 'PATCH' });
}

export function markAllAdminNotificationsRead() {
  return adminHrmsFetch('/notifications/read-all', { method: 'POST' });
}
