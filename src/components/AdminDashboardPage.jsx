import React, { useState, useMemo, useEffect, useCallback } from 'react';
import { Button } from 'primereact/button';
import { InputText } from 'primereact/inputtext';
import { Dropdown } from 'primereact/dropdown';
import { SelectButton } from 'primereact/selectbutton';
import { Tag } from 'primereact/tag';
import { Sidebar } from 'primereact/sidebar';
import { Dialog } from 'primereact/dialog';
import EmployeeTable from './EmployeeTable.jsx';
import EmployeeCardGrid from './EmployeeCardGrid.jsx';
import ThemeSwitcher from './ThemeSwitcher.jsx';
import AdminHrmsConsole from './hrms/AdminHrmsConsole.jsx';
import NotificationBell from './hrms/NotificationBell.jsx';
import {
  fetchAdminHrmsOverview,
  adminAssignDepartmentRole,
  markAdminNotificationRead,
  markAllAdminNotificationsRead
} from '../services/employeeApi.js';
import {
  DEPARTMENT_FILTER_OPTIONS,
  DEPARTMENT_DROPDOWN_OPTIONS,
  ROLE_PRESET_OPTIONS,
  LOCATION_OPTIONS,
  CLIENT_OPTIONS,
  getDepartmentSeverity
} from '../constants/departments.js';

const VIEW_OPTIONS = [
  { icon: 'pi pi-table', value: 'table', label: 'Table' },
  { icon: 'pi pi-th-large', value: 'cards', label: 'Cards' }
];

const ADMIN_NAV_ITEMS = [
  { key: 'command', label: 'Command Overview', icon: 'pi pi-sliders-h' },
  { key: 'directory', label: 'Employees & CRUD', icon: 'pi pi-users' },
  { key: 'leave', label: 'Leave & WFH', icon: 'pi pi-calendar-times' },
  { key: 'attendance', label: 'Attendance & Shifts', icon: 'pi pi-map-marker' },
  { key: 'payroll', label: 'Payroll & Tax', icon: 'pi pi-wallet' },
  { key: 'bank', label: 'Bank & Dependents', icon: 'pi pi-id-card' },
  { key: 'expenses', label: 'Travel & Expenses', icon: 'pi pi-receipt' },
  { key: 'performance', label: 'Performance & OKRs', icon: 'pi pi-chart-line' },
  { key: 'lms', label: 'LMS & Compliance', icon: 'pi pi-graduation-cap' },
  { key: 'engagement', label: 'Rewards & Pulse', icon: 'pi pi-trophy' },
  { key: 'orgchart', label: 'Org Chart', icon: 'pi pi-sitemap' },
  { key: 'tickets', label: 'HR / IT / Finance Desk', icon: 'pi pi-ticket' }
];

export default function AdminDashboardPage({
  employees,
  loading,
  toast,
  searchTerm,
  setSearchTerm,
  selectedDepartment,
  setSelectedDepartment,
  onRefresh,
  onOpenCreate,
  onEdit,
  onDelete,
  onNavigateToOnboarding,
  onLogout,
  themeKey,
  onChangeTheme
}) {
  const [activeSection, setActiveSection] = useState('command');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [viewMode, setViewMode] = useState('table');
  const [selectedEmployeeFilter, setSelectedEmployeeFilter] = useState('ALL');
  const [hrmsData, setHrmsData] = useState(null);
  const [hrmsLoading, setHrmsLoading] = useState(true);
  const [hrmsError, setHrmsError] = useState('');

  // Quick Assign Department & Role Modal State
  const [assignTarget, setAssignTarget] = useState(null);
  const [assignDepartment, setAssignDepartment] = useState('');
  const [assignRole, setAssignRole] = useState('');
  const [assignManager, setAssignManager] = useState('');
  const [assignLocation, setAssignLocation] = useState('Hyderabad HQ');
  const [assignClient, setAssignClient] = useState('Internal');
  const [savingAssign, setSavingAssign] = useState(false);

  const loadHrmsOverview = useCallback(async () => {
    setHrmsLoading(true);
    setHrmsError('');
    try {
      const res = await fetchAdminHrmsOverview('ALL');
      setHrmsData(res.data);
    } catch (err) {
      const msg = err.message || 'Unable to load organization-wide HRMS data.';
      setHrmsError(msg);
      toast?.current?.show({
        severity: 'error',
        summary: 'Admin HRMS Sync Error',
        detail: msg,
        life: 5000
      });
    } finally {
      setHrmsLoading(false);
    }
  }, [toast]);

  // Instant 0ms client-side scoping whenever Admin switches employee filter
  const scopedHrmsData = useMemo(() => {
    if (!hrmsData || !selectedEmployeeFilter || selectedEmployeeFilter === 'ALL') {
      return hrmsData;
    }

    const byEmp = (arr = []) => arr.filter((r) => r.employeeId === selectedEmployeeFilter);
    const leaves = byEmp(hrmsData.leaves);
    const attendance = byEmp(hrmsData.attendance);
    const payslips = byEmp(hrmsData.payslips);
    const expenses = byEmp(hrmsData.expenses);
    const okrs = byEmp(hrmsData.okrs);
    const courses = byEmp(hrmsData.courses);
    const recognitions = byEmp(hrmsData.recognitions);
    const surveys = byEmp(hrmsData.surveys);
    const tickets = byEmp(hrmsData.tickets);
    const dependents = byEmp(hrmsData.dependents);

    const avgOkrProgress = okrs.length
      ? Math.round(okrs.reduce((s, o) => s + (o.progress || 0), 0) / okrs.length)
      : 0;
    const mandatoryCourses = courses.filter((c) => c.mandatory);
    const complianceCompletionPct = mandatoryCourses.length
      ? Math.round((mandatoryCourses.filter((c) => c.status === 'Completed').length / mandatoryCourses.length) * 100)
      : 100;
    const matchedEmp = (hrmsData.employees || []).filter((e) => e.id === selectedEmployeeFilter);

    return {
      ...hrmsData,
      leaves,
      attendance,
      payslips,
      expenses,
      okrs,
      courses,
      recognitions,
      surveys,
      tickets,
      dependents,
      summary: {
        totalEmployees: matchedEmp.length,
        pendingLeaves: leaves.filter((l) => l.status === 'Pending').length,
        pendingRegularizations: attendance.filter((a) => a.regularizationStatus === 'Pending').length,
        pendingExpenses: expenses.filter((e) => e.status === 'Pending').length,
        flaggedExpenses: expenses.filter((e) => e.policyCheckStatus === 'Flagged').length,
        openTickets: tickets.filter((t) => t.status !== 'Resolved').length,
        totalExpenseAmount: expenses.reduce((s, e) => s + (e.amount || 0), 0),
        totalNetPayroll: payslips.reduce((s, p) => s + (p.netPay || 0), 0),
        avgOkrProgress,
        complianceCompletionPct,
        bankConfiguredCount: matchedEmp.filter((e) => Boolean(e.bankAccountNumber)).length,
        dependentsCount: dependents.length
      }
    };
  }, [hrmsData, selectedEmployeeFilter]);

  useEffect(() => {
    loadHrmsOverview();
  }, [loadHrmsOverview]);

  const handleFullRefresh = async () => {
    await Promise.all([onRefresh?.(), loadHrmsOverview()]);
  };

  const handleInspectEmployee = (emp) => {
    setSelectedEmployeeFilter(emp.id);
    setActiveSection('leave');
    toast?.current?.show({
      severity: 'info',
      summary: `Inspecting ${emp.name}`,
      detail: 'All Admin tabs now show data for this employee. Select "All Employees" anytime to view everyone.',
      life: 4000
    });
  };

  const openAssignDialog = (emp) => {
    setAssignTarget(emp);
    setAssignDepartment(emp.department === 'Unassigned' ? 'Engineering' : emp.department || '');
    setAssignRole(emp.designation === 'Pending Assignment' ? '' : emp.designation || '');
    setAssignManager(emp.managerName || 'VP of Operations');
    setAssignLocation(emp.location || 'Hyderabad HQ');
    setAssignClient(emp.clientName || 'Internal');
  };

  const handleSaveAssignment = async (e) => {
    e.preventDefault();
    if (!assignTarget) return;
    if (!assignDepartment.trim() || !assignRole.trim()) {
      toast?.current?.show({
        severity: 'warn',
        summary: 'Required Fields',
        detail: 'Please select or enter both Department and Role.',
        life: 3500
      });
      return;
    }

    setSavingAssign(true);
    try {
      await adminAssignDepartmentRole(assignTarget.id, {
        department: assignDepartment.trim(),
        designation: assignRole.trim(),
        managerName: assignManager.trim(),
        location: assignLocation.trim() || 'Hyderabad HQ',
        clientName: assignClient.trim() || 'Internal'
      });
      toast?.current?.show({
        severity: 'success',
        summary: 'Department & Role Assigned',
        detail: `${assignTarget.name} assigned to ${assignDepartment.trim()} (${assignRole.trim()}).`,
        life: 4000
      });
      setAssignTarget(null);
      await handleFullRefresh();
    } catch (err) {
      toast?.current?.show({
        severity: 'error',
        summary: 'Assignment Failed',
        detail: err.message,
        life: 4500
      });
    } finally {
      setSavingAssign(false);
    }
  };

  const dynamicDepartmentFilterOptions = useMemo(() => {
    const known = new Set(DEPARTMENT_FILTER_OPTIONS.map((o) => o.value));
    const extras = [];
    const sourceList = hrmsData?.employees?.length ? hrmsData.employees : employees;
    sourceList.forEach((emp) => {
      if (emp.department && !known.has(emp.department)) {
        known.add(emp.department);
        extras.push({ label: emp.department, value: emp.department });
      }
    });
    return [...DEPARTMENT_FILTER_OPTIONS, ...extras];
  }, [hrmsData, employees]);

  const employeeFilterOptions = useMemo(() => {
    const sourceList = hrmsData?.employees?.length ? hrmsData.employees : employees;
    return [
      { label: `All Employees (${sourceList.length})`, value: 'ALL' },
      ...sourceList.map((emp) => ({
        label: `${emp.name} — ${emp.department}`,
        value: emp.id
      }))
    ];
  }, [hrmsData, employees]);

  const metrics = useMemo(() => {
    const total = employees.length;
    const now = new Date();
    const currentMonth = now.getMonth();
    const currentYear = now.getFullYear();

    const deptMap = {};
    employees.forEach((emp) => {
      const dept = emp.department || 'Other';
      deptMap[dept] = (deptMap[dept] || 0) + 1;
    });

    const activeDepartments = Object.keys(deptMap).length;
    const newJoinersThisMonth = employees.filter((emp) => {
      const d = new Date(emp.dateOfJoining);
      return d.getMonth() === currentMonth && d.getFullYear() === currentYear;
    }).length;
    const latestHire = employees[0] || null;

    return {
      total,
      deptMap,
      activeDepartments,
      newJoinersThisMonth,
      latestHire
    };
  }, [employees]);

  const viewItemTemplate = (option) => (
    <span className="flex align-items-center gap-2 text-sm font-medium">
      <i className={option.icon} />
      <span className="hidden sm:inline">{option.label}</span>
    </span>
  );

  const handleExportCsv = () => {
    if (employees.length === 0) return;
    const headers = ['ID', 'Name', 'Email', 'Designation', 'Department', 'DateOfJoining', 'RegisteredAt'];
    const rows = employees.map((e) => [
      `"${e.id}"`,
      `"${e.name}"`,
      `"${e.email}"`,
      `"${e.designation}"`,
      `"${e.department}"`,
      `"${new Date(e.dateOfJoining).toISOString().split('T')[0]}"`,
      `"${new Date(e.createdAt || e.dateOfJoining).toISOString()}"`
    ]);

    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `registered_employees_${new Date().toISOString().split('T')[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const activeNav = ADMIN_NAV_ITEMS.find((n) => n.key === activeSection) || ADMIN_NAV_ITEMS[0];

  const renderSidebarNav = (closeMobile) => (
    <div className="flex flex-column justify-content-between h-full p-3 gap-4">
      <div className="flex flex-column gap-2">
        <div className="flex align-items-center gap-2 px-2 py-2 mb-2">
          <div className="border-round-lg flex align-items-center justify-content-center theme-logo-box text-white shadow-1" style={{ width: '2.3rem', height: '2.3rem' }}>
            <i className="pi pi-shield text-sm" />
          </div>
          <div>
            <div className="font-black text-base text-900 line-height-1">Admin Portal</div>
            <div className="text-xs text-500">Full Organization Access</div>
          </div>
        </div>

        <nav className="flex flex-column gap-1">
          {ADMIN_NAV_ITEMS.map((item) => {
            const isActive = item.key === activeSection;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => {
                  setActiveSection(item.key);
                  if (closeMobile) setMobileMenuOpen(false);
                }}
                className={`hrms-nav-btn ${isActive ? 'is-active' : ''}`}
              >
                <i className={`${item.icon} text-sm`} />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      <div className="p-3 border-round-xl theme-soft-pill text-xs flex flex-column gap-1">
        <span className="font-bold text-900">Active Data Scope</span>
        <span className="text-600">
          {selectedEmployeeFilter === 'ALL'
            ? `Viewing Everyone (${hrmsData?.summary?.totalEmployees ?? employees.length} staff)`
            : employeeFilterOptions.find((o) => o.value === selectedEmployeeFilter)?.label}
        </span>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen portal-landing-bg flex">
      {/* Desktop Left Sidebar */}
      <aside className="hidden lg:block hrms-sidebar-shell sticky top-0 h-screen overflow-y-auto z-3">
        {renderSidebarNav(false)}
      </aside>

      {/* Mobile Drawer Sidebar */}
      <Sidebar visible={mobileMenuOpen} onHide={() => setMobileMenuOpen(false)} className="hrms-sidebar-drawer p-0" style={{ width: '275px' }}>
        {renderSidebarNav(true)}
      </Sidebar>

      {/* Main Content Shell */}
      <div className="flex-1 min-w-0 flex flex-column">
        {/* Top Admin Sticky Navigation Bar */}
        <header className="sticky top-0 z-3 theme-header-bar">
          <div className="px-4 py-3 flex flex-wrap align-items-center justify-content-between gap-3">
            <div className="flex align-items-center gap-2">
              <Button
                icon="pi pi-bars"
                rounded
                text
                className="lg:hidden theme-accent-text"
                onClick={() => setMobileMenuOpen(true)}
                aria-label="Open Admin Menu"
              />
              <i className={`${activeNav.icon} theme-accent-text text-lg hidden sm:inline`} />
              <span className="text-lg font-extrabold text-900 tracking-tight">{activeNav.label}</span>
            </div>

            <div className="flex flex-wrap align-items-center gap-2">
              <Dropdown
                value={selectedEmployeeFilter}
                options={employeeFilterOptions}
                onChange={(e) => setSelectedEmployeeFilter(e.value)}
                placeholder="Filter by Employee"
                style={{ minWidth: '210px' }}
                className="p-inputtext-sm"
              />
              <NotificationBell
                notifications={hrmsData?.notifications || []}
                onMarkRead={async (id) => {
                  await markAdminNotificationRead(id);
                  await loadHrmsOverview();
                }}
                onMarkAllRead={async () => {
                  await markAllAdminNotificationsRead();
                  await loadHrmsOverview();
                }}
                onNavigateLeave={() => setActiveSection('leave')}
              />
              <ThemeSwitcher themeKey={themeKey} onChangeTheme={onChangeTheme} />
              <Button
                icon="pi pi-refresh"
                rounded
                outlined
                severity="secondary"
                size="small"
                onClick={handleFullRefresh}
                tooltip="Sync All Employee Data"
                tooltipOptions={{ position: 'bottom' }}
              />
              <Button
                label="Add Employee"
                icon="pi pi-plus"
                onClick={onOpenCreate}
                className="btn-primary-emerald p-button-sm font-semibold shadow-2"
              />
              <Button
                label="Portal Home"
                icon="pi pi-arrow-left"
                outlined
                severity="secondary"
                onClick={onNavigateToOnboarding}
                className="p-button-sm font-semibold theme-btn-outlined"
              />
              <Button
                icon="pi pi-sign-out"
                rounded
                text
                severity="danger"
                size="small"
                onClick={onLogout}
                tooltip="Log Out of Admin Portal"
                tooltipOptions={{ position: 'bottom' }}
              />
            </div>
          </div>
        </header>

        {/* Active Admin Content Area */}
        <main className="p-4 md:p-5 flex-1">
          <div style={{ maxWidth: '1240px', margin: '0 auto' }} className="flex flex-column gap-4">
            {activeSection === 'directory' ? (
              <>
                {/* 4 Registered Metrics KPI Cards */}
                <section className="grid">
                  <div className="col-12 sm:col-6 lg:col-3">
                    <div className="hrms-kpi-card h-full flex align-items-center justify-content-between">
                      <div>
                        <span className="text-600 text-xs font-bold uppercase tracking-wider block">
                          Total Registered
                        </span>
                        <div className="text-4xl font-black text-900 mt-2 theme-soft-text">
                          {metrics.total}
                        </div>
                        <span className="text-xs text-500 font-medium mt-1 block">
                          Live database records
                        </span>
                      </div>
                      <div className="w-3rem h-3rem border-round-xl flex align-items-center justify-content-center flex-shrink-0 shadow-1 theme-soft-pill">
                        <i className="pi pi-users text-2xl font-bold" />
                      </div>
                    </div>
                  </div>

                  <div className="col-12 sm:col-6 lg:col-3">
                    <div className="hrms-kpi-card h-full flex align-items-center justify-content-between">
                      <div>
                        <span className="text-600 text-xs font-bold uppercase tracking-wider block">
                          Active Departments
                        </span>
                        <div className="text-4xl font-black text-900 mt-2 theme-accent-text">
                          {metrics.activeDepartments}
                        </div>
                        <span className="text-xs text-500 font-medium mt-1 block">
                          Across registered staff
                        </span>
                      </div>
                      <div className="w-3rem h-3rem border-round-xl flex align-items-center justify-content-center flex-shrink-0 shadow-1 theme-soft-pill">
                        <i className="pi pi-sitemap text-2xl font-bold" />
                      </div>
                    </div>
                  </div>

                  <div className="col-12 sm:col-6 lg:col-3">
                    <div className="hrms-kpi-card h-full flex align-items-center justify-content-between">
                      <div>
                        <span className="text-600 text-xs font-bold uppercase tracking-wider block">
                          Joined This Month
                        </span>
                        <div className="text-4xl font-black text-900 mt-2 text-amber-700">
                          {metrics.newJoinersThisMonth}
                        </div>
                        <span className="text-xs text-500 font-medium mt-1 block">
                          Current calendar cycle
                        </span>
                      </div>
                      <div
                        className="w-3rem h-3rem border-round-xl flex align-items-center justify-content-center flex-shrink-0 shadow-1"
                        style={{ background: '#fef3c7', color: '#b45309' }}
                      >
                        <i className="pi pi-calendar-plus text-2xl font-bold" />
                      </div>
                    </div>
                  </div>

                  <div className="col-12 sm:col-6 lg:col-3">
                    <div className="hrms-kpi-card h-full flex align-items-center justify-content-between">
                      <div className="min-w-0 pr-2">
                        <span className="text-600 text-xs font-bold uppercase tracking-wider block">
                          Latest Registration
                        </span>
                        <div className="text-lg font-black text-900 mt-2 white-space-nowrap overflow-hidden text-overflow-ellipsis">
                          {metrics.latestHire ? metrics.latestHire.name : '—'}
                        </div>
                        <div className="text-xs text-500 mt-1">
                          {metrics.latestHire ? metrics.latestHire.department : 'No registrations yet'}
                        </div>
                      </div>
                      <div className="w-3rem h-3rem border-round-xl flex align-items-center justify-content-center flex-shrink-0 shadow-1 theme-soft-pill">
                        <i className="pi pi-star text-2xl font-bold" />
                      </div>
                    </div>
                  </div>
                </section>

                {/* Department Distribution Pill Breakdown */}
                {metrics.total > 0 && (
                  <section className="hrms-card p-4 flex flex-column gap-3">
                    <div className="flex align-items-center justify-content-between flex-wrap gap-2">
                      <span className="text-xs font-bold uppercase text-700 tracking-wider flex align-items-center gap-2">
                        <i className="pi pi-chart-bar theme-accent-text" />
                        <span>Department Breakdown ({metrics.total} Registered)</span>
                      </span>
                      <span className="text-xs text-500">Click the eye icon on any row to inspect all HRMS data</span>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      {Object.entries(metrics.deptMap).map(([dept, count]) => {
                        const pct = Math.round((count / metrics.total) * 100);
                        return (
                          <div
                            key={dept}
                            className="flex align-items-center gap-2 px-3 py-2 border-round-xl text-xs theme-soft-pill"
                          >
                            <strong className="text-900">{dept}:</strong>
                            <Tag
                              value={`${count} (${pct}%)`}
                              severity={getDepartmentSeverity(dept)}
                            />
                          </div>
                        );
                      })}
                    </div>
                  </section>
                )}

                {/* Search, Filter & Toolbar Bar */}
                <section className="hrms-card p-3 flex flex-wrap align-items-center justify-content-between gap-3">
                  <div className="flex flex-wrap align-items-center gap-3 flex-1">
                    <span className="p-input-icon-left flex-1" style={{ minWidth: '240px', maxWidth: '420px' }}>
                      <i className="pi pi-search theme-accent-text font-bold" />
                      <InputText
                        value={searchTerm}
                        onChange={(e) => setSearchTerm(e.target.value)}
                        placeholder="Search registered staff by name, email, or role..."
                        className="w-full custom-input"
                      />
                    </span>

                    <Dropdown
                      value={selectedDepartment}
                      options={dynamicDepartmentFilterOptions}
                      onChange={(e) => setSelectedDepartment(e.value)}
                      placeholder="Filter Department"
                      style={{ minWidth: '190px' }}
                    />
                  </div>

                  <div className="flex align-items-center gap-2">
                    {employees.length > 0 && (
                      <Button
                        icon="pi pi-download"
                        rounded
                        outlined
                        severity="success"
                        onClick={handleExportCsv}
                        tooltip="Export CSV"
                        tooltipOptions={{ position: 'top' }}
                      />
                    )}
                    <SelectButton
                      value={viewMode}
                      options={VIEW_OPTIONS}
                      onChange={(e) => e.value && setViewMode(e.value)}
                      itemTemplate={viewItemTemplate}
                    />
                  </div>
                </section>

                {/* Registered Employees Table or Card Grid */}
                {viewMode === 'table' ? (
                  <EmployeeTable
                    employees={employees}
                    loading={loading}
                    onEdit={onEdit}
                    onDelete={onDelete}
                    onInspect={handleInspectEmployee}
                    onAssign={openAssignDialog}
                  />
                ) : (
                  <EmployeeCardGrid
                    employees={employees}
                    loading={loading}
                    onEdit={onEdit}
                    onDelete={onDelete}
                    onAssign={openAssignDialog}
                  />
                )}
              </>
            ) : (
              <AdminHrmsConsole
                activeSection={activeSection}
                hrmsData={scopedHrmsData}
                loading={hrmsLoading && !hrmsData}
                error={hrmsError}
                toast={toast}
                onReloadHrms={loadHrmsOverview}
                onNavigateSection={setActiveSection}
                selectedEmployeeFilter={selectedEmployeeFilter}
                onClearEmployeeFilter={() => setSelectedEmployeeFilter('ALL')}
              />
            )}
          </div>
        </main>
      </div>

      {/* Quick Assign Department & Role Modal */}
      <Dialog
        header={`Assign Department & Role — ${assignTarget?.name || ''}`}
        visible={Boolean(assignTarget)}
        onHide={() => setAssignTarget(null)}
        style={{ width: '460px', maxWidth: '94vw' }}
      >
        <form onSubmit={handleSaveAssignment} className="flex flex-column gap-3 pt-2">
          <div>
            <label className="text-xs font-bold block mb-1">Department (Select or Type Custom) *</label>
            <Dropdown
              value={assignDepartment}
              options={DEPARTMENT_DROPDOWN_OPTIONS}
              editable
              onChange={(e) => setAssignDepartment(e.value || '')}
              placeholder="e.g. Engineering, DevOps, Cloud Support"
              className="w-full"
            />
          </div>
          <div>
            <label className="text-xs font-bold block mb-1">Role / Designation (Select or Type Custom) *</label>
            <Dropdown
              value={assignRole}
              options={ROLE_PRESET_OPTIONS}
              editable
              onChange={(e) => setAssignRole(e.value || '')}
              placeholder="e.g. Senior Cloud Engineer"
              className="w-full"
            />
          </div>
          <div>
            <label className="text-xs font-bold block mb-1">Reporting Manager</label>
            <InputText
              value={assignManager}
              onChange={(e) => setAssignManager(e.target.value)}
              placeholder="e.g. VP of Operations"
              className="w-full custom-input"
            />
          </div>
          <div className="grid">
            <div className="col-12 sm:col-6">
              <label className="text-xs font-bold block mb-1">Office Location</label>
              <Dropdown
                value={assignLocation}
                options={LOCATION_OPTIONS.map((l) => ({ label: l, value: l }))}
                editable
                onChange={(e) => setAssignLocation(e.value || 'Hyderabad HQ')}
                className="w-full"
              />
            </div>
            <div className="col-12 sm:col-6">
              <label className="text-xs font-bold block mb-1">Client Holiday Calendar</label>
              <Dropdown
                value={assignClient}
                options={CLIENT_OPTIONS.map((c) => ({ label: c, value: c }))}
                editable
                onChange={(e) => setAssignClient(e.value || 'Internal')}
                className="w-full"
              />
            </div>
          </div>
          <div className="flex justify-content-end gap-2 pt-2">
            <Button type="button" label="Cancel" text severity="secondary" onClick={() => setAssignTarget(null)} />
            <Button type="submit" label="Save Assignment" icon="pi pi-check" loading={savingAssign} className="btn-primary-emerald" />
          </div>
        </form>
      </Dialog>
    </div>
  );
}
