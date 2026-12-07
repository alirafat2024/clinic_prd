import { Navigate, Route, Routes } from 'react-router-dom';
import { AppLayout } from './components/layout/AppLayout';
import { ForbiddenScreen, ProtectedRoute } from './components/ProtectedRoute';
import { LoadingBlock } from './components/ui';
import { useAuth } from './context/AuthContext';
import AppointmentsPage from './pages/AppointmentsPage';
import BillingPage from './pages/BillingPage';
import ChangePasswordPage from './pages/ChangePasswordPage';
import DashboardPage from './pages/DashboardPage';
import LoginPage from './pages/LoginPage';
import NotFoundPage from './pages/NotFoundPage';
import PatientDetailPage from './pages/PatientDetailPage';
import PatientsPage from './pages/PatientsPage';
import PharmacyPage from './pages/PharmacyPage';
import ProfilePage from './pages/ProfilePage';
import ReceptionPage from './pages/ReceptionPage';
import RolesPage from './pages/RolesPage';
import SettingsPage from './pages/SettingsPage';
import UsersPage from './pages/UsersPage';
import DoctorPage from './pages/DoctorPage';
import NursePage from './pages/NursePage';
import LaboratoryPage from './pages/LaboratoryPage';
import DiagnosticServicesPage from './pages/DiagnosticServicesPage';
import { LaboratoryReportPrintPage, PrescriptionPrintPage } from './pages/ClinicalPrintPages';

/**
 * Forces users flagged with `mustChangePassword` to rotate their password
 * before reaching the rest of the application, then renders the layout shell.
 */
function LayoutShell() {
  const { user } = useAuth();
  if (user?.mustChangePassword) {
    return <Navigate to="/change-password" replace />;
  }
  return <AppLayout />;
}

export default function App() {
  const { status, user } = useAuth();

  return (
    <Routes>
      <Route
        path="/login"
        element={
          status === 'loading' ? (
            <div className="flex min-h-screen items-center justify-center">
              <LoadingBlock />
            </div>
          ) : status === 'authenticated' ? (
            <Navigate to={user?.mustChangePassword ? '/change-password' : '/'} replace />
          ) : (
            <LoginPage />
          )
        }
      />

      <Route element={<ProtectedRoute />}>
        <Route path="/change-password" element={<ChangePasswordPage />} />

        <Route element={<LayoutShell />}>
          <Route index element={<DashboardPage />} />

          <Route element={<ProtectedRoute permissions={['patients.view']} />}>
            <Route path="patients" element={<PatientsPage />} />
            <Route path="patients/:id" element={<PatientDetailPage />} />
          </Route>

          <Route element={<ProtectedRoute permissions={['appointments.view']} />}>
            <Route path="appointments" element={<AppointmentsPage />} />
          </Route>

          <Route element={<ProtectedRoute permissions={['visits.view', 'visits.create']} any />}>
            <Route path="reception" element={<ReceptionPage />} />
          </Route>

          <Route element={<ProtectedRoute permissions={['examinations.view', 'examinations.create']} any />}>
            <Route path="doctor" element={<DoctorPage />} />
          </Route>

          <Route element={<ProtectedRoute permissions={['nursing.view', 'nursing.create']} any />}>
            <Route path="nurse" element={<NursePage />} />
          </Route>

          <Route element={<ProtectedRoute permissions={['laboratory.view']} />}>
            <Route path="laboratory" element={<LaboratoryPage />} />
          </Route>
          <Route element={<ProtectedRoute permissions={['laboratory.print']} />}>
            <Route path="laboratory/requests/:id/print" element={<LaboratoryReportPrintPage />} />
          </Route>

          <Route element={<ProtectedRoute permissions={['diagnostics.view']} />}>
            <Route path="diagnostics" element={<DiagnosticServicesPage />} />
          </Route>

          <Route
            element={
              <ProtectedRoute
                permissions={['medicines.view', 'inventory.view', 'prescriptions.dispense']}
                any
              />
            }
          >
            <Route path="pharmacy" element={<PharmacyPage />} />
          </Route>
          <Route element={<ProtectedRoute permissions={['prescriptions.print']} />}>
            <Route path="prescriptions/:id/print" element={<PrescriptionPrintPage />} />
          </Route>

          <Route
            element={
              <ProtectedRoute permissions={['billing.view', 'payments.view', 'cash.view']} any />
            }
          >
            <Route path="billing" element={<BillingPage />} />
          </Route>

          <Route element={<ProtectedRoute permissions={['users.view']} />}>
            <Route path="users" element={<UsersPage />} />
          </Route>

          <Route element={<ProtectedRoute permissions={['roles.view']} />}>
            <Route path="roles" element={<RolesPage />} />
          </Route>

          <Route element={<ProtectedRoute permissions={['settings.view']} />}>
            <Route path="settings" element={<SettingsPage />} />
          </Route>

          <Route path="profile" element={<ProfilePage />} />
          <Route path="forbidden" element={<ForbiddenScreen />} />
          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Route>
    </Routes>
  );
}
