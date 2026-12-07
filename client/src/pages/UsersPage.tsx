import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { KeyRound, Plus, Search, UserCog } from 'lucide-react';
import { type PaginatedResult } from '@clinic/shared';
import { DataTable, TablePagination, type DataTableColumn } from '../components/DataTable';
import { PageHeader } from '../components/PageHeader';
import { Badge, Button, Field, Input, Modal, Select, type BadgeTone } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { useToast } from '../context/ToastContext';
import { apiGet, apiPost, getErrorMessage } from '../lib/api';
import { formatDate } from '../lib/format';

interface UserRow {
  id: string;
  username: string;
  fullName: string;
  email: string | null;
  phone: string | null;
  isActive: boolean;
  mustChangePassword: boolean;
  lastLoginAt: string | null;
  createdAt: string;
  role: { id: string; name: string; label: string };
}

interface RoleRow {
  id: string;
  name: string;
  label: string;
  isSystem: boolean;
  userCount: number;
  permissions: string[];
}

export default function UsersPage() {
  const { t } = useLanguage();
  const { can, user: currentUser } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();

  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [resetTarget, setResetTarget] = useState<UserRow | null>(null);

  const usersQuery = useQuery({
    queryKey: ['users', { page, search }],
    queryFn: () => apiGet<PaginatedResult<UserRow>>('/users', { params: { page, pageSize: 20, search: search || undefined } }),
  });

  const rolesQuery = useQuery({
    queryKey: ['roles'],
    enabled: can('roles.view'),
    queryFn: () => apiGet<RoleRow[]>('/roles'),
  });

  const toggleActive = useMutation({
    mutationFn: ({ id, isActive }: { id: string; isActive: boolean }) => apiPost(`/users/${id}/active`, { isActive }),
    onSuccess: () => {
      toast.success(t('users.updated'));
      queryClient.invalidateQueries({ queryKey: ['users'] });
    },
    onError: (error) => toast.error(getErrorMessage(error)),
  });

  const columns: Array<DataTableColumn<UserRow>> = [
    { key: 'username', header: t('users.username'), render: (row) => <span className="font-mono text-xs">{row.username}</span> },
    { key: 'fullName', header: t('users.fullName'), render: (row) => <span className="font-medium text-slate-800">{row.fullName}</span> },
    { key: 'role', header: t('users.role'), render: (row) => <Badge tone="brand">{row.role.label}</Badge> },
    { key: 'email', header: t('users.email'), render: (row) => row.email ?? '—' },
    { key: 'lastLogin', header: t('common.date'), render: (row) => formatDate(row.lastLoginAt) },
    {
      key: 'status',
      header: t('users.active'),
      render: (row) => {
        const tone: BadgeTone = row.isActive ? 'success' : 'neutral';
        return <Badge tone={tone}>{row.isActive ? t('users.active') : t('users.inactive')}</Badge>;
      },
    },
    {
      key: 'actions',
      header: t('common.actions'),
      render: (row) => (
        <div className="flex items-center gap-1">
          {can('users.cancel') ? (
            <Button
              size="sm"
              variant="ghost"
              disabled={row.id === currentUser?.id}
              onClick={() => toggleActive.mutate({ id: row.id, isActive: !row.isActive })}
            >
              {row.isActive ? t('action.cancel') : t('users.active')}
            </Button>
          ) : null}
          {can('users.edit') ? (
            <Button size="sm" variant="ghost" icon={<KeyRound className="h-3.5 w-3.5" />} onClick={() => setResetTarget(row)}>
              {t('users.resetPassword')}
            </Button>
          ) : null}
        </div>
      ),
    },
  ];

  return (
    <div>
      <PageHeader
        title={t('users.title')}
        actions={
          can('users.create') ? (
            <Button icon={<Plus className="h-4 w-4" />} onClick={() => setFormOpen(true)}>
              {t('users.new')}
            </Button>
          ) : null
        }
      />

      <div className="card mb-4 flex items-center gap-3 p-3">
        <div className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <Input
            className="ps-9"
            placeholder={t('action.searchPlaceholder')}
            onChange={(event) => {
              setSearch(event.target.value);
              setPage(1);
            }}
          />
        </div>
      </div>

      <DataTable
        columns={columns}
        rows={usersQuery.data?.items ?? []}
        rowKey={(row) => row.id}
        loading={usersQuery.isLoading}
        error={usersQuery.error ? getErrorMessage(usersQuery.error) : null}
        onRetry={() => usersQuery.refetch()}
        emptyTitle={t('common.empty')}
        emptyAction={<UserCog className="h-8 w-8" />}
        footer={
          usersQuery.data ? (
            <TablePagination page={usersQuery.data.page} totalPages={usersQuery.data.totalPages} total={usersQuery.data.total} onPageChange={setPage} />
          ) : null
        }
      />

      <CreateUserModal open={formOpen} onClose={() => setFormOpen(false)} roles={rolesQuery.data ?? []} />
      <ResetPasswordModal target={resetTarget} onClose={() => setResetTarget(null)} />
    </div>
  );
}

function CreateUserModal({ open, onClose, roles }: { open: boolean; onClose: () => void; roles: RoleRow[] }) {
  const { t } = useLanguage();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [values, setValues] = useState({ username: '', fullName: '', email: '', phone: '', roleId: '', password: '', mustChangePassword: false });
  const [error, setError] = useState<string | null>(null);

  const mutation = useMutation({
    mutationFn: () =>
      apiPost('/users', {
        username: values.username.trim(),
        fullName: values.fullName.trim(),
        email: values.email.trim() || undefined,
        phone: values.phone.trim() || undefined,
        roleId: values.roleId,
        password: values.password,
        isActive: true,
        mustChangePassword: values.mustChangePassword,
      }),
    onSuccess: () => {
      toast.success(t('users.created'));
      queryClient.invalidateQueries({ queryKey: ['users'] });
      setValues({ username: '', fullName: '', email: '', phone: '', roleId: '', password: '', mustChangePassword: false });
      setError(null);
      onClose();
    },
    onError: (err) => setError(getErrorMessage(err)),
  });

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t('users.new')}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={mutation.isPending}>
            {t('action.cancel')}
          </Button>
          <Button
            loading={mutation.isPending}
            onClick={() => {
              if (!values.username || !values.fullName || !values.roleId || values.password.length < 8) {
                setError(t('common.required'));
                return;
              }
              setError(null);
              mutation.mutate();
            }}
          >
            {t('action.save')}
          </Button>
        </>
      }
    >
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {error ? <div className="rounded-xl border border-danger-500/30 bg-danger-50 px-3 py-2 text-sm text-danger-700 sm:col-span-2">{error}</div> : null}
        <Field label={t('users.username')} required>
          <Input value={values.username} onChange={(event) => setValues((prev) => ({ ...prev, username: event.target.value }))} />
        </Field>
        <Field label={t('users.fullName')} required>
          <Input value={values.fullName} onChange={(event) => setValues((prev) => ({ ...prev, fullName: event.target.value }))} />
        </Field>
        <Field label={t('users.email')}>
          <Input type="email" value={values.email} onChange={(event) => setValues((prev) => ({ ...prev, email: event.target.value }))} />
        </Field>
        <Field label={t('settings.phone')}>
          <Input value={values.phone} onChange={(event) => setValues((prev) => ({ ...prev, phone: event.target.value }))} />
        </Field>
        <Field label={t('users.role')} required>
          <Select value={values.roleId} onChange={(event) => setValues((prev) => ({ ...prev, roleId: event.target.value }))}>
            <option value="">—</option>
            {roles.map((role) => (
              <option key={role.id} value={role.id}>
                {role.label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t('users.newPassword')} required>
          <Input type="password" value={values.password} onChange={(event) => setValues((prev) => ({ ...prev, password: event.target.value }))} />
        </Field>
        <label className="flex items-center gap-2 text-sm text-slate-700 sm:col-span-2">
          <input
            type="checkbox"
            checked={values.mustChangePassword}
            onChange={(event) => setValues((prev) => ({ ...prev, mustChangePassword: event.target.checked }))}
          />
          {t('users.mustChangePassword')}
        </label>
      </div>
    </Modal>
  );
}

function ResetPasswordModal({ target, onClose }: { target: UserRow | null; onClose: () => void }) {
  const { t } = useLanguage();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [password, setPassword] = useState('');
  const [mustChange, setMustChange] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const mutation = useMutation({
    mutationFn: () => apiPost(`/users/${target?.id}/reset-password`, { newPassword: password, mustChangePassword: mustChange }),
    onSuccess: () => {
      toast.success(t('users.updated'));
      queryClient.invalidateQueries({ queryKey: ['users'] });
      setPassword('');
      setMustChange(true);
      setError(null);
      onClose();
    },
    onError: (err) => setError(getErrorMessage(err)),
  });

  return (
    <Modal
      open={Boolean(target)}
      onClose={onClose}
      title={`${t('users.resetPassword')} — ${target?.username ?? ''}`}
      size="sm"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={mutation.isPending}>
            {t('action.cancel')}
          </Button>
          <Button
            loading={mutation.isPending}
            disabled={password.length < 8}
            onClick={() => {
              setError(null);
              mutation.mutate();
            }}
          >
            {t('action.save')}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {error ? <div className="rounded-xl border border-danger-500/30 bg-danger-50 px-3 py-2 text-sm text-danger-700">{error}</div> : null}
        <Field label={t('users.newPassword')} required>
          <Input type="password" value={password} onChange={(event) => setPassword(event.target.value)} />
        </Field>
        <label className="flex items-center gap-2 text-sm text-slate-700">
          <input type="checkbox" checked={mustChange} onChange={(event) => setMustChange(event.target.checked)} />
          {t('users.mustChangePassword')}
        </label>
      </div>
    </Modal>
  );
}
