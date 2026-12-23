export const DEPARTMENTS = [
  'Engineering',
  'HR',
  'Operations',
  'Sales',
  'Finance',
  'Marketing'
];

export const DEPARTMENT_FILTER_OPTIONS = [
  { label: 'All Departments', value: 'ALL' },
  ...DEPARTMENTS.map((dept) => ({ label: dept, value: dept }))
];

export const DEPARTMENT_DROPDOWN_OPTIONS = DEPARTMENTS.map((dept) => ({
  label: dept,
  value: dept
}));

export const ROLE_PRESET_OPTIONS = [
  'Software Engineer',
  'Full-Stack Developer',
  'Cloud Engineer',
  'DevOps Engineer',
  'QA Engineer',
  'UI/UX Designer',
  'Product Manager',
  'HR Specialist',
  'Finance Analyst',
  'Operations Associate',
  'Sales Executive',
  'Marketing Strategist'
];

export const LOCATION_OPTIONS = [
  'Hyderabad HQ',
  'Bengaluru',
  'Mumbai',
  'Remote',
  'All Offices'
];

export const CLIENT_OPTIONS = [
  'Internal',
  'US FinTech Client',
  'UK Retail Client',
  'EU Healthcare Client',
  'APAC Banking Client'
];

const SEVERITY_MAP = {
  Engineering: 'info',
  HR: 'warning',
  Operations: 'success',
  Sales: 'danger',
  Finance: 'secondary',
  Marketing: 'contrast',
  Unassigned: 'warning'
};

export function getDepartmentSeverity(department) {
  return SEVERITY_MAP[department] || 'info';
}

export function getInitials(name = '') {
  const parts = String(name).trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function formatJoiningDate(dateValue) {
  if (!dateValue) return '—';
  const d = new Date(dateValue);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric'
  });
}
