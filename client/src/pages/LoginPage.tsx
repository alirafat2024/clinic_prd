import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useNavigate, useLocation } from 'react-router-dom';
import {
  BriefcaseBusiness,
  ClipboardList,
  FlaskConical,
  Lock,
  Pill,
  ShieldCheck,
  Stethoscope,
  User2,
  UserRound,
  Wallet,
  type LucideIcon,
} from 'lucide-react';
import { loginSchema, type LoginInput, type SystemRoleName } from '@clinic/shared';
import { Button, Field, Input } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { getErrorMessage } from '../lib/api';

const LOGIN_ROLES: Array<{ name: SystemRoleName; label: string; icon: LucideIcon }> = [
  { name: 'SYSTEM_ADMIN', label: 'login.role.admin', icon: ShieldCheck },
  { name: 'RECEPTIONIST', label: 'login.role.reception', icon: ClipboardList },
  { name: 'DOCTOR', label: 'login.role.doctor', icon: Stethoscope },
  { name: 'NURSE', label: 'login.role.nurse', icon: UserRound },
  { name: 'ACCOUNTANT', label: 'login.role.finance', icon: Wallet },
  { name: 'PHARMACIST', label: 'login.role.pharmacy', icon: Pill },
  { name: 'LABORATORY_STAFF', label: 'login.role.lab', icon: FlaskConical },
  { name: 'CLINIC_MANAGER', label: 'login.role.manager', icon: BriefcaseBusiness },
];

export default function LoginPage() {
  const { login } = useAuth();
  const { t, setLanguage, availableLanguages, language } = useLanguage();
  const navigate = useNavigate();
  const location = useLocation();
  const [formError, setFormError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    watch,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<LoginInput>({
    resolver: zodResolver(loginSchema),
    defaultValues: { username: '', password: '' },
  });
  const selectedRole = watch('roleName');

  async function onSubmit(values: LoginInput) {
    setFormError(null);
    try {
      const user = await login(values.username, values.password, values.roleName);
      const redirectTo = (location.state as { from?: string } | null)?.from;
      navigate(user.mustChangePassword ? '/change-password' : redirectTo ?? '/', { replace: true });
    } catch (error) {
      setFormError(getErrorMessage(error));
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-brand-50 via-surface-muted to-surface p-4">
      <div className="w-full max-w-md">
        <div className="mb-6 flex flex-col items-center gap-2 text-center">
          <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-600 text-white shadow-pop">
            <Stethoscope className="h-7 w-7" />
          </span>
          <h1 className="text-xl font-bold text-slate-800">{t('app.name')}</h1>
          <p className="text-sm text-slate-500">{t('login.subtitle')}</p>
        </div>

        <div className="card p-6">
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
            {formError ? (
              <div className="rounded-xl border border-danger-500/30 bg-danger-50 px-3 py-2 text-sm text-danger-700">
                {formError}
              </div>
            ) : null}

            <Field label={t('login.userType')} htmlFor="roleName" error={errors.roleName?.message} required>
              <input type="hidden" {...register('roleName')} />
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {LOGIN_ROLES.map(({ name, label, icon: Icon }) => (
                  <button
                    key={name}
                    type="button"
                    aria-pressed={selectedRole === name}
                    onClick={() => {
                      setValue('roleName', name, { shouldDirty: true, shouldValidate: true });
                      setFormError(null);
                    }}
                    className={
                      selectedRole === name
                        ? 'flex min-h-16 flex-col items-center justify-center gap-1 rounded-xl border border-brand-600 bg-brand-50 px-2 py-2 text-xs font-medium text-brand-700'
                        : 'flex min-h-16 flex-col items-center justify-center gap-1 rounded-xl border border-surface-border px-2 py-2 text-xs text-slate-600 hover:border-brand-300 hover:bg-brand-50'
                    }
                  >
                    <Icon className="h-4 w-4" aria-hidden />
                    {t(label)}
                  </button>
                ))}
              </div>
              <p className="mt-2 text-xs text-slate-500">{t('login.adminCreatesUsers')}</p>
            </Field>

            <Field label={t('login.username')} htmlFor="username" error={errors.username?.message} required>
              <div className="relative">
                <User2 className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <Input
                  id="username"
                  autoComplete="username"
                  className="ps-9"
                  invalid={Boolean(errors.username)}
                  {...register('username')}
                />
              </div>
            </Field>

            <Field label={t('login.password')} htmlFor="password" error={errors.password?.message} required>
              <div className="relative">
                <Lock className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <Input
                  id="password"
                  type="password"
                  autoComplete="current-password"
                  className="ps-9"
                  invalid={Boolean(errors.password)}
                  {...register('password')}
                />
              </div>
            </Field>

            <Button type="submit" loading={isSubmitting} className="w-full">
              {t('login.submit')}
            </Button>
          </form>
        </div>

        <div className="mt-4 flex items-center justify-center gap-1">
          {availableLanguages.map((option) => (
            <button
              key={option.code}
              type="button"
              onClick={() => setLanguage(option.code)}
              className={
                language === option.code
                  ? 'rounded-lg bg-brand-100 px-3 py-1 text-sm font-medium text-brand-700'
                  : 'rounded-lg px-3 py-1 text-sm text-slate-500 hover:bg-slate-100'
              }
            >
              {option.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
