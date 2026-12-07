import { Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider } from './contexts/AuthContext';
import { ProtectedRoute, AdminRoute, DispatcherRoute, AuthRoute, VerifyEmailRoute } from './components/auth/ProtectedRoute';
import { UserLayout } from './layouts/UserLayout';
import { AdminLayout } from './layouts/AdminLayout';
import { DataProvider } from './contexts/DataContext';
import { LoginPage } from './pages/auth/LoginPage';
import { SignupPage } from './pages/auth/SignupPage';
import { ForgotPasswordPage } from './pages/auth/ForgotPasswordPage';
import { VerifyEmailPage } from './pages/auth/VerifyEmailPage';
import { ResetPasswordPage } from './pages/auth/ResetPasswordPage';
import { DashboardRoute } from './pages/DashboardRoute';
import { DriversRoute } from './pages/DriversRoute';
import { DispatchersRoute } from './pages/DispatchersRoute';
import { InvoiceRoute } from './pages/InvoiceRoute';
import { SettingsRoute } from './pages/SettingsRoute';
import { CarrierHistoryRoute } from './pages/CarrierHistoryRoute';
import { AdminDashboardPage } from './pages/admin/AdminDashboardPage';
import { AdminUsersPage } from './pages/admin/AdminUsersPage';
import { DispatcherPortalPage } from './pages/DispatcherPortalPage';
import { PrivacyPolicyPage } from './pages/PrivacyPolicyPage';
import { LandingPage } from './pages/LandingPage';

export function App() {
  return (
    <AuthProvider>
      <Routes>
        <Route path="/login"           element={<AuthRoute><LoginPage /></AuthRoute>} />
        <Route path="/signup"          element={<AuthRoute><SignupPage /></AuthRoute>} />
        <Route path="/forgot-password" element={<AuthRoute><ForgotPasswordPage /></AuthRoute>} />
        <Route path="/verify-email"    element={<VerifyEmailRoute><VerifyEmailPage /></VerifyEmailRoute>} />
        <Route path="/reset-password"  element={<ResetPasswordPage />} />
        <Route path="/privacy"         element={<PrivacyPolicyPage />} />

        <Route element={<ProtectedRoute><UserLayout /></ProtectedRoute>}>
          <Route path="/dashboard"       element={<DashboardRoute />} />
          <Route path="/drivers"         element={<DriversRoute />} />
          <Route path="/dispatchers"     element={<DispatchersRoute />} />
          <Route path="/invoice"         element={<InvoiceRoute />} />
          <Route path="/settings"        element={<SettingsRoute />} />
          <Route path="/carrier-history" element={<CarrierHistoryRoute />} />
        </Route>

        <Route
          path="/dispatcher-portal"
          element={
            <DispatcherRoute>
              <DataProvider>
                <DispatcherPortalPage />
              </DataProvider>
            </DispatcherRoute>
          }
        />

        <Route element={<AdminRoute><AdminLayout /></AdminRoute>}>
          <Route path="/admin"       element={<AdminDashboardPage />} />
          <Route path="/admin/users" element={<AdminUsersPage />} />
        </Route>

        <Route path="/"  element={<LandingPage />} />
        <Route path="*"  element={<Navigate to="/" replace />} />
      </Routes>
    </AuthProvider>
  );
}
