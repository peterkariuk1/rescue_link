import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { lazy, Suspense, type ReactNode } from 'react';
import { AuthProvider, useAuth, getDashboardPath } from '@/context/AuthContext';
import { ToastProvider } from '@/components/ui/Toast';
import { AppShell } from '@/components/layout/AppShell';
import { Logo } from '@/components/ui/Logo';

import { LoginPage } from '@/pages/auth/LoginPage';
import { RegisterPage, PendingApprovalPage } from '@/pages/auth/RegisterPage';
import { AccessDeniedPage } from '@/pages/auth/AccessDeniedPage';

import { SuperAdminDashboard } from '@/pages/admin/SuperAdminDashboard';
import { HealthPartnersPage, AddHealthPartnerPage } from '@/pages/admin/HealthPartnersPage';
import { HospitalDetailsPage, EditHospitalPage } from '@/pages/admin/HospitalDetailsPage';
import { ParamedicApprovalsPage } from '@/pages/admin/ParamedicApprovalsPage';
import { UserManagementPage } from '@/pages/admin/UserManagementPage';
import { ActivityLogsPage } from '@/pages/admin/ActivityLogsPage';

import { HospitalDashboard } from '@/pages/hospital/HospitalDashboard';
import { HospitalProfilePage } from '@/pages/hospital/HospitalProfilePage';
import { ServicesPage } from '@/pages/hospital/ServicesPage';
import { BedAvailabilityPage } from '@/pages/hospital/BedAvailabilityPage';
import { HospitalEmergenciesPage, HospitalEmergencyDetailsPage } from '@/pages/hospital/HospitalEmergenciesPage';

const DispatchDashboard = lazy(() => import('@/pages/dispatch/DispatchDashboard').then((module) => ({ default: module.DispatchDashboard })));
const EmergencyCasesPage = lazy(() => import('@/pages/dispatch/EmergencyCasesPage').then((module) => ({ default: module.EmergencyCasesPage })));
const NewEmergencyCasePage = lazy(() => import('@/pages/dispatch/NewEmergencyCasePage').then((module) => ({ default: module.NewEmergencyCasePage })));
const HospitalMatchingPage = lazy(() => import('@/pages/dispatch/HospitalMatchingPage').then((module) => ({ default: module.HospitalMatchingPage })));
const HospitalComparisonPage = lazy(() => import('@/pages/dispatch/HospitalComparisonPage').then((module) => ({ default: module.HospitalComparisonPage })));
const HospitalConfirmationPage = lazy(() => import('@/pages/dispatch/HospitalConfirmationPage').then((module) => ({ default: module.HospitalConfirmationPage })));
const ActiveDispatchesPage = lazy(() => import('@/pages/dispatch/ActiveDispatchesPage').then((module) => ({ default: module.ActiveDispatchesPage })));
const DispatchNavigationPage = lazy(() => import('@/pages/dispatch/DispatchNavigationPage').then((module) => ({ default: module.DispatchNavigationPage })));
const DispatchDetailsPage = lazy(() => import('@/pages/dispatch/DispatchDetailsPage').then((module) => ({ default: module.DispatchDetailsPage })));
const DispatchHistoryPage = lazy(() => import('@/pages/dispatch/DispatchHistoryPage').then((module) => ({ default: module.DispatchHistoryPage })));

import type { UserRole } from '@/types';

function ProtectedRoute({ children, roles }: { children: ReactNode; roles?: UserRole[] }) {
  const { user, isLoading, associationStatus, associatedHospital, authError } = useAuth();
  const location = useLocation();

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-bg">
        <div className="flex flex-col items-center gap-4">
          <Logo size="md" />
          <div className="w-8 h-8 border-2 border-accent border-t-transparent rounded-full animate-spin" />
        </div>
      </div>
    );
  }

  if (!user) {
    if (authError) {
      return <div className="min-h-screen flex items-center justify-center bg-bg p-6"><div className="card max-w-lg p-6 text-center"><Logo size="md" /><h1 className="mt-5 text-xl font-semibold text-navy-900">Sign-in check unavailable</h1><p className="mt-3 text-sm text-navy-600" role="alert">{authError}</p><button type="button" className="btn-primary mt-5" onClick={() => window.location.reload()}>Retry</button></div></div>;
    }
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  if (roles && !roles.includes(user.role)) {
    return <AccessDeniedPage />;
  }

  if (user.role === 'healthpartner' && associationStatus !== 'ready') {
    const message = associationStatus === 'missing'
      ? 'Your approved account does not have a hospital association yet.'
      : associationStatus === 'invalid'
        ? 'Your hospital association could not be verified against the trusted hospital record.'
        : 'The hospital association could not be loaded. Check your connection and reload this page.';
    return <div className="min-h-screen flex items-center justify-center bg-bg p-6"><div className="card max-w-lg p-6 text-center"><Logo size="md" /><h1 className="mt-5 text-xl font-semibold text-navy-900">Health Partner association unavailable</h1><p className="mt-3 text-sm text-navy-600" role="alert">{message}</p>{associatedHospital && <p className="mt-2 text-sm text-navy-700">Associated partner: {associatedHospital.name}</p>}<p className="mt-2 text-xs text-navy-500">Ask a Super Admin to verify the hospital and account association.</p><button type="button" className="btn-primary mt-5" onClick={() => window.location.reload()}>Retry</button></div></div>;
  }

  return <>{authError && <div className="border-b border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-900" role="status">{authError}</div>}{children}</>;
}

function RoleRedirect() {
  const { user } = useAuth();
  if (!user) return <Navigate to="/login" replace />;
  return <Navigate to={getDashboardPath(user.role)} replace />;
}

function AppRoutes() {
  return (
    <Routes>
      {/* Public routes */}
      <Route path="/login" element={<LoginPage />} />
      <Route path="/register" element={<RegisterPage />} />
      <Route path="/pending-approval" element={<PendingApprovalPage />} />

      {/* Super Admin routes */}
      <Route path="/admin" element={<ProtectedRoute roles={['superadmin']}><AppShell /></ProtectedRoute>}>
        <Route index element={<Navigate to="/admin/dashboard" replace />} />
        <Route path="dashboard" element={<SuperAdminDashboard />} />
        <Route path="hospitals" element={<HealthPartnersPage />} />
        <Route path="hospitals/new" element={<AddHealthPartnerPage />} />
        <Route path="hospitals/:id" element={<HospitalDetailsPage />} />
        <Route path="hospitals/:id/edit" element={<EditHospitalPage />} />
        <Route path="approvals" element={<ParamedicApprovalsPage />} />
        <Route path="users" element={<UserManagementPage />} />
        <Route path="activity" element={<ActivityLogsPage />} />
      </Route>

      {/* Health Partner routes */}
      <Route path="/hospital" element={<ProtectedRoute roles={['healthpartner']}><AppShell /></ProtectedRoute>}>
        <Route index element={<Navigate to="/hospital/dashboard" replace />} />
        <Route path="dashboard" element={<HospitalDashboard />} />
        <Route path="profile" element={<HospitalProfilePage />} />
        <Route path="services" element={<ServicesPage />} />
        <Route path="beds" element={<BedAvailabilityPage />} />
        <Route path="emergencies" element={<HospitalEmergenciesPage />} />
        <Route path="emergencies/:caseId" element={<HospitalEmergencyDetailsPage />} />
      </Route>

      {/* Paramedic Dispatch routes */}
      <Route path="/dispatch" element={<ProtectedRoute roles={['paramedic']}><Suspense fallback={<div className="flex min-h-64 items-center justify-center text-sm text-navy-500" role="status">Loading dispatch workspace…</div>}><AppShell /></Suspense></ProtectedRoute>}>
        <Route index element={<Navigate to="/dispatch/new-case" replace />} />
        <Route path="dashboard" element={<DispatchDashboard />} />
        <Route path="cases" element={<EmergencyCasesPage />} />
        <Route path="cases/:caseId" element={<DispatchDetailsPage />} />
        <Route path="new-case" element={<NewEmergencyCasePage />} />
        <Route path="matching/:caseId" element={<HospitalMatchingPage />} />
        <Route path="compare/:caseId" element={<HospitalComparisonPage />} />
        <Route path="confirm/:caseId" element={<HospitalConfirmationPage />} />
        <Route path="active" element={<ActiveDispatchesPage />} />
        <Route path="active/:caseId" element={<DispatchNavigationPage />} />
        <Route path="history" element={<DispatchHistoryPage />} />
      </Route>

      {/* Default redirect */}
      <Route path="/" element={<RoleRedirect />} />
      <Route path="*" element={<RoleRedirect />} />
    </Routes>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <ToastProvider>
          <AppRoutes />
        </ToastProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}
