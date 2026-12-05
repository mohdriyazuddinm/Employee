import React, { useState, useEffect, useRef, useCallback, lazy, Suspense } from 'react';
import { Toast } from 'primereact/toast';
import { ConfirmDialog, confirmDialog } from 'primereact/confirmdialog';
import { ProgressSpinner } from 'primereact/progressspinner';
import EmployeeFormDialog from './components/EmployeeFormDialog.jsx';
import OnboardingLandingPage from './components/OnboardingLandingPage.jsx';
import AdminLoginDialog from './components/AdminLoginDialog.jsx';

const AdminDashboardPage = lazy(() => import('./components/AdminDashboardPage.jsx'));
const EmployeeWorkspacePage = lazy(() => import('./components/EmployeeWorkspacePage.jsx'));
import {
  DEFAULT_THEME_KEY,
  THEME_STORAGE_KEY,
  isValidThemeKey
} from './constants/themes.js';
import {
  fetchEmployees,
  createEmployee,
  updateEmployee,
  deleteEmployee,
  adminVerifySession,
  employeeVerifySession
} from './services/employeeApi.js';

export default function App() {
  const toast = useRef(null);
  const [themeKey, setThemeKey] = useState(() => {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    return isValidThemeKey(saved) ? saved : DEFAULT_THEME_KEY;
  });

  const [resetTokenFromUrl, setResetTokenFromUrl] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('resetToken') || '';
  });

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', themeKey);
    localStorage.setItem(THEME_STORAGE_KEY, themeKey);
  }, [themeKey]);

  const handleChangeTheme = (nextKey) => {
    if (isValidThemeKey(nextKey)) {
      setThemeKey(nextKey);
    }
  };

  const [pageView, setPageView] = useState('onboarding'); // 'onboarding' | 'workspace' | 'admin'
  const [employees, setEmployees] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedDepartment, setSelectedDepartment] = useState('ALL');

  // Employee Session State
  const [authenticatedEmployee, setAuthenticatedEmployee] = useState(null);

  // Admin authentication state
  const [isAdminAuthenticated, setIsAdminAuthenticated] = useState(() => {
    return Boolean(sessionStorage.getItem('admin_token'));
  });
  const [adminLoginVisible, setAdminLoginVisible] = useState(false);

  const [dialogVisible, setDialogVisible] = useState(false);
  const [editingEmployee, setEditingEmployee] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  // Verify stored sessions on load (skip auto-redirecting if user opened a password reset link)
  useEffect(() => {
    const adminToken = sessionStorage.getItem('admin_token');
    if (adminToken) {
      adminVerifySession(adminToken)
        .then(() => {
          setIsAdminAuthenticated(true);
        })
        .catch(() => {
          sessionStorage.removeItem('admin_token');
          sessionStorage.removeItem('admin_email');
          setIsAdminAuthenticated(false);
        });
    }

    const empToken = sessionStorage.getItem('employee_token');
    if (empToken && !resetTokenFromUrl) {
      employeeVerifySession(empToken)
        .then((res) => {
          if (res.employee) {
            setAuthenticatedEmployee(res.employee);
            setPageView('workspace');
          }
        })
        .catch(() => {
          sessionStorage.removeItem('employee_token');
          setAuthenticatedEmployee(null);
        });
    }
  }, [resetTokenFromUrl]);

  const handleClearResetToken = () => {
    setResetTokenFromUrl('');
    const url = new URL(window.location.href);
    if (url.searchParams.has('resetToken')) {
      url.searchParams.delete('resetToken');
      window.history.replaceState({}, document.title, url.pathname + url.search);
    }
  };

  const loadEmployees = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchEmployees({
        search: searchTerm,
        department: selectedDepartment
      });
      setEmployees(res.data || []);
    } catch (err) {
      toast.current?.show({
        severity: 'error',
        summary: 'Database Sync Notice',
        detail: err.message || 'Check MongoDB connection and API server.',
        life: 5000
      });
    } finally {
      setLoading(false);
    }
  }, [searchTerm, selectedDepartment]);

  useEffect(() => {
    if (pageView !== 'admin') return undefined;
    const delay = searchTerm.trim() ? 220 : 0;
    const timer = setTimeout(() => {
      loadEmployees();
    }, delay);
    return () => clearTimeout(timer);
  }, [loadEmployees, pageView, searchTerm]);

  const handleEmployeeAuthenticated = (emp) => {
    setAuthenticatedEmployee(emp);
    setPageView('workspace');
  };

  const handleEmployeeLogout = () => {
    sessionStorage.removeItem('employee_token');
    setAuthenticatedEmployee(null);
    setPageView('onboarding');
    toast.current?.show({
      severity: 'info',
      summary: 'Signed Out',
      detail: 'You have been signed out cleanly.',
      life: 3000
    });
  };

  const handleRequestAdminPortal = () => {
    if (isAdminAuthenticated) {
      setPageView('admin');
    } else {
      setAdminLoginVisible(true);
    }
  };

  const handleAdminLoginSuccess = () => {
    setIsAdminAuthenticated(true);
    setPageView('admin');
    toast.current?.show({
      severity: 'success',
      summary: 'Admin Verified',
      detail: 'Welcome to the Admin Portal! Full workforce directory unlocked.',
      life: 4000
    });
  };

  const handleAdminLogout = () => {
    sessionStorage.removeItem('admin_token');
    sessionStorage.removeItem('admin_email');
    setIsAdminAuthenticated(false);
    setPageView(authenticatedEmployee ? 'workspace' : 'onboarding');
    toast.current?.show({
      severity: 'info',
      summary: 'Signed Out',
      detail: 'Logged out of Admin Portal successfully.',
      life: 3000
    });
  };

  const handleOpenCreate = () => {
    setEditingEmployee(null);
    setDialogVisible(true);
  };

  const handleOpenEdit = (emp) => {
    setEditingEmployee(emp);
    setDialogVisible(true);
  };

  const handleSaveEmployee = async (payload) => {
    setSubmitting(true);
    try {
      const result = editingEmployee
        ? await updateEmployee(editingEmployee.id, payload)
        : await createEmployee(payload);

      toast.current?.show({
        severity: 'success',
        summary: editingEmployee ? 'Employee Updated' : 'Employee Registered',
        detail: editingEmployee
          ? `${result.data.name}'s profile has been updated.`
          : `${result.data.name} saved to MongoDB Atlas database.`,
        life: 4000
      });

      if (Array.isArray(result.warnings) && result.warnings.length > 0) {
        result.warnings.forEach((warning) => {
          toast.current?.show({
            severity: 'warn',
            summary: 'Service Notice',
            detail: warning,
            life: 6000
          });
        });
      }

      setDialogVisible(false);
      await loadEmployees();
    } catch (err) {
      toast.current?.show({
        severity: 'error',
        summary: 'Operation Failed',
        detail: err.message || 'Unable to save employee record.',
        life: 5000
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteRequest = (emp) => {
    confirmDialog({
      message: `Are you sure you want to remove ${emp.name} (${emp.designation}) from the database? This will also remove any photo from storage.`,
      header: 'Confirm Employee Removal',
      icon: 'pi pi-exclamation-triangle',
      acceptClassName: 'p-button-danger',
      accept: async () => {
        try {
          await deleteEmployee(emp.id);
          toast.current?.show({
            severity: 'success',
            summary: 'Employee Removed',
            detail: `${emp.name} has been removed from MongoDB Atlas.`,
            life: 3500
          });
          await loadEmployees();
        } catch (err) {
          toast.current?.show({
            severity: 'error',
            summary: 'Delete Failed',
            detail: err.message,
            life: 5000
          });
        }
      }
    });
  };

  return (
    <div className="min-h-screen">
      <Toast ref={toast} />
      <ConfirmDialog />

      {pageView === 'admin' && isAdminAuthenticated ? (
        <Suspense fallback={<div className="min-h-screen flex align-items-center justify-content-center"><ProgressSpinner style={{ width: '44px', height: '44px' }} strokeWidth="4" /></div>}>
          <AdminDashboardPage
            employees={employees}
            loading={loading}
            toast={toast}
            searchTerm={searchTerm}
            setSearchTerm={setSearchTerm}
            selectedDepartment={selectedDepartment}
            setSelectedDepartment={setSelectedDepartment}
            onRefresh={loadEmployees}
            onOpenCreate={handleOpenCreate}
            onEdit={handleOpenEdit}
            onDelete={handleDeleteRequest}
            onNavigateToOnboarding={() => setPageView(authenticatedEmployee ? 'workspace' : 'onboarding')}
            onLogout={handleAdminLogout}
            themeKey={themeKey}
            onChangeTheme={handleChangeTheme}
          />
        </Suspense>
      ) : pageView === 'workspace' && authenticatedEmployee ? (
        <Suspense fallback={<div className="min-h-screen flex align-items-center justify-content-center"><ProgressSpinner style={{ width: '44px', height: '44px' }} strokeWidth="4" /></div>}>
          <EmployeeWorkspacePage
            employee={authenticatedEmployee}
            toast={toast}
            onLogout={handleEmployeeLogout}
            onOpenAdminPortal={handleRequestAdminPortal}
            themeKey={themeKey}
            onChangeTheme={handleChangeTheme}
          />
        </Suspense>
      ) : (
        <OnboardingLandingPage
          toast={toast}
          resetTokenFromUrl={resetTokenFromUrl}
          onClearResetToken={handleClearResetToken}
          onEmployeeAuthenticated={handleEmployeeAuthenticated}
          onAdminAuthenticated={handleAdminLoginSuccess}
          onOnboardingComplete={() => {}}
          onOpenAdminPortal={handleRequestAdminPortal}
          themeKey={themeKey}
          onChangeTheme={handleChangeTheme}
        />
      )}

      {/* Admin Credential Authentication Gate Dialog */}
      <AdminLoginDialog
        visible={adminLoginVisible}
        onHide={() => setAdminLoginVisible(false)}
        onLoginSuccess={handleAdminLoginSuccess}
      />

      {/* Create / Edit Employee Modal for Admin */}
      <EmployeeFormDialog
        visible={dialogVisible}
        employee={editingEmployee}
        onHide={() => setDialogVisible(false)}
        onSave={handleSaveEmployee}
        submitting={submitting}
      />
    </div>
  );
}
