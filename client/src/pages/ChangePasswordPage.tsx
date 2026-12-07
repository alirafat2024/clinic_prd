import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useNavigate } from 'react-router-dom';
import { KeyRound } from 'lucide-react';
import { changePasswordSchema, type ChangePasswordInput } from '@clinic/shared';
import { Button, Field, Input } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { useToast } from '../context/ToastContext';
import { apiPost, getErrorMessage } from '../lib/api';

export default function ChangePasswordPage() {
  const { user, logout } = useAuth();
  const { t } = useLanguage();
  const toast = useToast();
  const navigate = useNavigate();
  const [formError, setFormError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ChangePasswordInput>({
    resolver: zodResolver(changePasswordSchema),
    defaultValues: { currentPassword: '', newPassword: '', confirmPassword: '' },
  });

  async function onSubmit(values: ChangePasswordInput) {
    setFormError(null);
    try {
      await apiPost('/auth/change-password', {
        currentPassword: values.currentPassword,
        newPassword: values.newPassword,
        confirmPassword: values.confirmPassword,
      });
      toast.success(t('profile.passwordChanged'));
      await logout();
      navigate('/login', { replace: true });
    } catch (error) {
      setFormError(getErrorMessage(error));
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-surface-muted p-4">
      <div className="w-full max-w-md">
        <div className="mb-5 flex flex-col items-center gap-2 text-center">
          <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-100 text-brand-700">
            <KeyRound className="h-6 w-6" />
          </span>
          <h1 className="text-lg font-bold text-slate-800">{t('password.title')}</h1>
          {user?.mustChangePassword ? (
            <p className="text-sm text-warning-700">{t('password.mustChange')}</p>
          ) : null}
        </div>

        <div className="card p-6">
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
            {formError ? (
              <div className="rounded-xl border border-danger-500/30 bg-danger-50 px-3 py-2 text-sm text-danger-700">
                {formError}
              </div>
            ) : null}

            <Field label={t('password.current')} htmlFor="currentPassword" error={errors.currentPassword?.message} required>
              <Input id="currentPassword" type="password" autoComplete="current-password" invalid={Boolean(errors.currentPassword)} {...register('currentPassword')} />
            </Field>

            <Field label={t('password.new')} htmlFor="newPassword" error={errors.newPassword?.message} required>
              <Input id="newPassword" type="password" autoComplete="new-password" invalid={Boolean(errors.newPassword)} {...register('newPassword')} />
            </Field>

            <Field label={t('password.confirm')} htmlFor="confirmPassword" error={errors.confirmPassword?.message} required>
              <Input id="confirmPassword" type="password" autoComplete="new-password" invalid={Boolean(errors.confirmPassword)} {...register('confirmPassword')} />
            </Field>

            <Button type="submit" loading={isSubmitting} className="w-full">
              {t('action.changePassword')}
            </Button>
          </form>
        </div>
      </div>
    </div>
  );
}
