import React, { useState, useEffect, useCallback } from 'react';
import { Button } from 'primereact/button';
import { Sidebar } from 'primereact/sidebar';
import { ProgressSpinner } from 'primereact/progressspinner';
import EmployeeAvatar from './EmployeeAvatar.jsx';
import ThemeSwitcher from './ThemeSwitcher.jsx';
import OverviewModule from './hrms/OverviewModule.jsx';
import LeaveModule from './hrms/LeaveModule.jsx';
import AttendanceModule from './hrms/AttendanceModule.jsx';
import PayrollModule from './hrms/PayrollModule.jsx';
import ExpenseModule from './hrms/ExpenseModule.jsx';
import PerformanceModule from './hrms/PerformanceModule.jsx';
import LmsModule from './hrms/LmsModule.jsx';
import EngagementModule from './hrms/EngagementModule.jsx';
import DirectoryOrgModule from './hrms/DirectoryOrgModule.jsx';
import TicketsModule from './hrms/TicketsModule.jsx';
import BankDependentsModule from './hrms/BankDependentsModule.jsx';
import NotificationBell from './hrms/NotificationBell.jsx';
import {
  fetchHrmsWorkspace,
  forgotPassword,
  markEmployeeNotificationRead,
  markAllEmployeeNotificationsRead
} from '../services/employeeApi.js';
import { getInitials } from '../constants/departments.js';

const NAV_ITEMS = [
  { key: 'overview', label: 'Workspace Home', icon: 'pi pi-home' },
  { key: 'leave', label: 'Leave & Time Off', icon: 'pi pi-calendar-times' },
  { key: 'attendance', label: 'Attendance & Shifts', icon: 'pi pi-map-marker' },
  { key: 'payroll', label: 'Payroll & Tax', icon: 'pi pi-wallet' },
  { key: 'bank', label: 'Bank & Dependents', icon: 'pi pi-id-card' },
  { key: 'expenses', label: 'Travel & Expenses', icon: 'pi pi-receipt' },
  { key: 'performance', label: 'Performance & OKRs', icon: 'pi pi-chart-line' },
  { key: 'lms', label: 'Learning & Compliance', icon: 'pi pi-graduation-cap' },
  { key: 'engagement', label: 'Rewards & Pulse', icon: 'pi pi-trophy' },
  { key: 'directory', label: 'Org Chart & Directory', icon: 'pi pi-sitemap' },
  { key: 'tickets', label: 'HR / IT / Finance Desk', icon: 'pi pi-ticket' }
];

export default function EmployeeWorkspacePage({
  employee,
  toast,
  onLogout,
  onOpenAdminPortal,
  themeKey,
  onChangeTheme
}) {
  const [activeTab, setActiveTab] = useState('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [workspaceData, setWorkspaceData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [sendingReset, setSendingReset] = useState(false);

  const loadWorkspace = useCallback(async () => {
    try {
      const res = await fetchHrmsWorkspace();
      setWorkspaceData(res.data);
    } catch (err) {
      toast.current?.show({
        severity: 'error',
        summary: 'Workspace Sync Error',
        detail: err.message || 'Unable to load workspace data.',
        life: 5000
      });
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    loadWorkspace();
  }, [loadWorkspace]);

  const handleSendResetLink = async () => {
    const emailTarget = workspaceData?.employee?.email || employee?.email;
    if (!emailTarget) return;
    setSendingReset(true);
    try {
      const res = await forgotPassword({ identifier: emailTarget });
      toast.current?.show({
        severity: 'success',
        summary: 'Reset Link Dispatched',
        detail: res.message,
        life: 5000
      });
    } catch (err) {
      toast.current?.show({
        severity: 'error',
        summary: 'Could Not Send Link',
        detail: err.message,
        life: 4000
      });
    } finally {
      setSendingReset(false);
    }
  };

  const activeEmployee = workspaceData?.employee || employee;
  const activeNav = NAV_ITEMS.find((n) => n.key === activeTab) || NAV_ITEMS[0];

  const renderSidebarNav = (closeMobile) => (
    <div className="flex flex-column justify-content-between h-full p-3 gap-4">
      <div className="flex flex-column gap-2">
        <div className="flex align-items-center gap-2 px-2 py-2 mb-2">
          <div className="w-2rem h-2rem border-round-lg flex align-items-center justify-content-center theme-logo-box text-white shadow-1" style={{ width: '2.2rem', height: '2.2rem' }}>
            <i className="pi pi-bolt text-sm" />
          </div>
          <div>
            <div className="font-black text-base text-900 line-height-1">TeamPulse</div>
            <div className="text-xs text-500">Enterprise HRMS</div>
          </div>
        </div>

        <nav className="flex flex-column gap-1">
          {NAV_ITEMS.map((item) => {
            const isActive = item.key === activeTab;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => {
                  setActiveTab(item.key);
                  if (closeMobile) setMobileMenuOpen(false);
                }}
                className={`hrms-nav-btn ${isActive ? 'is-active' : ''}`}
              >
                <i className={`${item.icon} text-sm`} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      <div className="p-3 border-round-xl theme-soft-pill flex flex-column gap-2 text-xs">
        <div className="font-bold flex align-items-center gap-2">
          <i className="pi pi-key" />
          <span>Password Security</span>
        </div>
        <Button
          label="Email Reset Link"
          icon="pi pi-send"
          size="small"
          outlined
          loading={sendingReset}
          onClick={handleSendResetLink}
          className="theme-btn-outlined w-full p-button-sm font-semibold"
        />
      </div>
    </div>
  );

  const renderModuleContent = () => {
    if (loading || !workspaceData) {
      return (
        <div className="flex flex-column align-items-center justify-content-center py-8 gap-3">
          <ProgressSpinner style={{ width: '48px', height: '48px' }} strokeWidth="4" />
          <span className="text-sm font-semibold text-700">Loading your enterprise HR workspace...</span>
        </div>
      );
    }

    switch (activeTab) {
      case 'overview':
        return <OverviewModule data={workspaceData} onNavigate={setActiveTab} />;
      case 'leave':
        return (
          <LeaveModule
            employee={workspaceData.employee}
            leaves={workspaceData.leaves}
            holidays={workspaceData.holidays}
            applicableHolidayIds={workspaceData.applicableHolidayIds}
            selectedOptionalHolidayIds={workspaceData.selectedOptionalHolidayIds}
            optionalHolidayQuota={workspaceData.optionalHolidayQuota}
            weeklyOffDays={workspaceData.weeklyOffDays}
            blackoutPeriods={workspaceData.blackoutPeriods}
            leaveQuotas={workspaceData.leaveQuotas}
            leavePolicyRules={workspaceData.leavePolicyRules}
            leavePolicy={workspaceData.leavePolicy}
            leaveBalances={workspaceData.leaveBalances}
            leaveLedger={workspaceData.leaveLedger}
            compOffRequests={workspaceData.compOffRequests}
            wfhRequests={workspaceData.wfhRequests}
            directory={workspaceData.directory}
            toast={toast}
            onRefresh={loadWorkspace}
          />
        );
      case 'attendance':
        return (
          <AttendanceModule
            attendance={workspaceData.attendance}
            shifts={workspaceData.shifts}
            officeCoords={workspaceData.officeCoords}
            toast={toast}
            onRefresh={loadWorkspace}
          />
        );
      case 'payroll':
        return (
          <PayrollModule
            employee={workspaceData.employee}
            payslips={workspaceData.payslips}
            toast={toast}
            onRefresh={loadWorkspace}
            onOpenBank={() => setActiveTab('bank')}
          />
        );
      case 'bank':
        return (
          <BankDependentsModule
            employee={workspaceData.employee}
            dependents={workspaceData.dependents}
            toast={toast}
            onRefresh={loadWorkspace}
          />
        );
      case 'expenses':
        return (
          <ExpenseModule
            expenses={workspaceData.expenses}
            toast={toast}
            onRefresh={loadWorkspace}
          />
        );
      case 'performance':
        return (
          <PerformanceModule
            okrs={workspaceData.okrs}
            toast={toast}
            onRefresh={loadWorkspace}
          />
        );
      case 'lms':
        return (
          <LmsModule
            employee={workspaceData.employee}
            courses={workspaceData.courses}
            toast={toast}
            onRefresh={loadWorkspace}
          />
        );
      case 'engagement':
        return (
          <EngagementModule
            employee={workspaceData.employee}
            recognitions={workspaceData.recognitions}
            surveys={workspaceData.surveys}
            directory={workspaceData.directory}
            toast={toast}
            onRefresh={loadWorkspace}
          />
        );
      case 'directory':
        return <DirectoryOrgModule directory={workspaceData.directory} />;
      case 'tickets':
        return (
          <TicketsModule
            tickets={workspaceData.tickets}
            toast={toast}
            onRefresh={loadWorkspace}
          />
        );
      default:
        return <OverviewModule data={workspaceData} onNavigate={setActiveTab} />;
    }
  };

  return (
    <div className="portal-landing-bg min-h-screen flex">
      {/* Desktop Fixed Sidebar */}
      <aside className="hidden lg:block hrms-sidebar-shell sticky top-0 h-screen overflow-y-auto z-3">
        {renderSidebarNav(false)}
      </aside>

      {/* Mobile Drawer Sidebar */}
      <Sidebar visible={mobileMenuOpen} onHide={() => setMobileMenuOpen(false)} className="hrms-sidebar-drawer p-0" style={{ width: '270px' }}>
        {renderSidebarNav(true)}
      </Sidebar>

      {/* Main Content Shell */}
      <div className="flex-1 min-w-0 flex flex-column">
        {/* Top Sticky Bar */}
        <header className="sticky top-0 z-3 theme-header-bar">
          <div className="px-4 py-3 flex flex-wrap align-items-center justify-content-between gap-3">
            <div className="flex align-items-center gap-2">
              <Button
                icon="pi pi-bars"
                rounded
                text
                className="lg:hidden theme-accent-text"
                onClick={() => setMobileMenuOpen(true)}
                aria-label="Open Navigation Menu"
              />
              <i className={`${activeNav.icon} theme-accent-text text-lg hidden sm:inline`} />
              <span className="text-lg font-extrabold text-900 tracking-tight">{activeNav.label}</span>
            </div>

            <div className="flex flex-wrap align-items-center gap-2">
              <NotificationBell
                notifications={workspaceData?.notifications || []}
                onMarkRead={async (id) => {
                  await markEmployeeNotificationRead(id);
                  await loadWorkspace();
                }}
                onMarkAllRead={async () => {
                  await markAllEmployeeNotificationsRead();
                  await loadWorkspace();
                }}
                onNavigateLeave={() => setActiveTab('leave')}
              />
              <ThemeSwitcher themeKey={themeKey} onChangeTheme={onChangeTheme} />
              <Button
                label="Admin"
                icon="pi pi-shield"
                outlined
                size="small"
                onClick={onOpenAdminPortal}
                className="font-semibold theme-btn-outlined"
              />
              <div className="hidden md:flex align-items-center gap-2 px-2 py-1 border-round-3xl theme-soft-pill">
                <EmployeeAvatar src={activeEmployee?.photoUrl} name={activeEmployee?.name} size="normal" />
                <span className="text-xs font-bold pr-1">{activeEmployee?.name}</span>
              </div>
              <Button
                icon="pi pi-sign-out"
                rounded
                text
                severity="danger"
                size="small"
                onClick={onLogout}
                tooltip="Sign Out"
                tooltipOptions={{ position: 'bottom' }}
              />
            </div>
          </div>
        </header>

        {/* Active Module Content */}
        <main className="p-4 md:p-5 flex-1">
          <div style={{ maxWidth: '1200px', margin: '0 auto' }}>
            {renderModuleContent()}
          </div>
        </main>
      </div>
    </div>
  );
}
