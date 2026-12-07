import { Router } from 'express';
import { authRouter } from './modules/auth/auth.routes';
import { usersRouter } from './modules/users/users.routes';
import { rolesRouter } from './modules/roles/roles.routes';
import { patientsRouter } from './modules/patients/patients.routes';
import { appointmentsRouter } from './modules/appointments/appointments.routes';
import { visitsRouter } from './modules/visits/visits.routes';
import { examinationsRouter } from './modules/examinations/examinations.routes';
import { prescriptionsRouter } from './modules/prescriptions/prescriptions.routes';
import { laboratoryRouter } from './modules/laboratory/laboratory.routes';
import { pharmacyRouter } from './modules/pharmacy/pharmacy.routes';
import { billingRouter } from './modules/billing/billing.routes';
import { staffRouter } from './modules/staff/staff.routes';
import { dashboardRouter } from './modules/dashboard/dashboard.routes';
import { settingsRouter } from './modules/settings/settings.routes';
import { notificationsRouter } from './modules/notifications/notifications.routes';
import { diagnosticsRouter } from './modules/diagnostics/diagnostics.routes';

export const apiRouter = Router();

apiRouter.get('/health', (_req, res) => {
  res.json({ data: { status: 'ok', uptime: process.uptime() } });
});

apiRouter.use('/auth', authRouter);
apiRouter.use('/dashboard', dashboardRouter);
apiRouter.use('/users', usersRouter);
apiRouter.use('/roles', rolesRouter);
apiRouter.use('/patients', patientsRouter);
apiRouter.use('/appointments', appointmentsRouter);
apiRouter.use('/visits', visitsRouter);
apiRouter.use('/examinations', examinationsRouter);
apiRouter.use('/prescriptions', prescriptionsRouter);
apiRouter.use('/laboratory', laboratoryRouter);
apiRouter.use('/diagnostics', diagnosticsRouter);
apiRouter.use('/pharmacy', pharmacyRouter);
apiRouter.use('/billing', billingRouter);
apiRouter.use('/staff', staffRouter);
apiRouter.use('/settings', settingsRouter);
apiRouter.use('/notifications', notificationsRouter);
