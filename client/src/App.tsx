import React, { useEffect } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { useAuthStore } from './store/auth';
import Layout from './components/Layout';
import { ToastContainer } from './components/ui';
import { LoginPage, SignupPage, ForgotPasswordPage, ResetPasswordPage } from './pages/Auth';
import Dashboard from './pages/Dashboard';
import JobsPage from './pages/Jobs';
import JobDetail from './pages/JobDetail';
import ReportsPage from './pages/Reports';
import ReportDetail from './pages/ReportDetail';
import ReportWizard from './pages/ReportWizard';
import { ClientsPage } from './pages/Clients';
import ClientDetail from './pages/ClientDetail';
import TeamPage from './pages/Team';
import LibraryPage from './pages/Library';
import ReportPrint from './pages/ReportPrint';
import EquipmentPage from './pages/Equipment';
import CertificationsPage from './pages/Certifications';
import { SettingsPage } from './pages/Settings';
import SharePage from './pages/SharePage';
import TimesheetsPage from './pages/Timesheets';
import TimesheetDetail from './pages/TimesheetDetail';
import TimesheetPrint from './pages/TimesheetPrint';

function Protected({ children, roles }: { children: React.ReactNode; roles?: string[] }) {
  const { user } = useAuthStore();
  if (!user) return <Navigate to="/login" replace />;
  if (roles && !roles.includes(user.role)) return <Navigate to="/" replace />;
  return <Layout>{children}</Layout>;
}

export default function App() {
  const { user, refreshUser } = useAuthStore();
  useEffect(() => { if (user && localStorage.getItem('ndt_token')) refreshUser(); }, []);
  const staff = ['admin', 'supervisor', 'technician'];
  const manager = ['admin', 'supervisor'];

  return (
    <BrowserRouter>
      <ToastContainer />
      <Routes>
        <Route path="/login" element={user ? <Navigate to="/" replace /> : <LoginPage />} />
        <Route path="/signup" element={user ? <Navigate to="/" replace /> : <SignupPage />} />
        <Route path="/accept-invite/:token" element={<SignupPage invite />} />
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />
        <Route path="/reset-password/:token" element={<ResetPasswordPage />} />
        <Route path="/share/:token" element={<SharePage />} />
        <Route path="/reports/:id/print" element={user ? <ReportPrint /> : <Navigate to="/login" replace />} />
        <Route path="/timesheets/:id/print" element={user ? <TimesheetPrint /> : <Navigate to="/login" replace />} />

        <Route path="/" element={<Protected><Dashboard /></Protected>} />
        <Route path="/jobs" element={<Protected roles={staff}><JobsPage /></Protected>} />
        <Route path="/jobs/:id" element={<Protected roles={staff}><JobDetail /></Protected>} />
        <Route path="/reports" element={<Protected><ReportsPage /></Protected>} />
        <Route path="/reports/new" element={<Protected roles={staff}><ReportWizard /></Protected>} />
        <Route path="/reports/:id" element={<Protected><ReportDetail /></Protected>} />
        <Route path="/timesheets" element={<Protected roles={staff}><TimesheetsPage /></Protected>} />
        <Route path="/timesheets/:id" element={<Protected roles={staff}><TimesheetDetail /></Protected>} />
        <Route path="/clients" element={<Protected roles={manager}><ClientsPage /></Protected>} />
        <Route path="/clients/:id" element={<Protected roles={manager}><ClientDetail /></Protected>} />
        <Route path="/library" element={<Protected roles={manager}><LibraryPage /></Protected>} />
        <Route path="/team" element={<Protected roles={['admin']}><TeamPage /></Protected>} />
        <Route path="/equipment" element={<Protected roles={staff}><EquipmentPage /></Protected>} />
        <Route path="/certifications" element={<Protected roles={staff}><CertificationsPage /></Protected>} />
        <Route path="/settings" element={<Protected><SettingsPage /></Protected>} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}
