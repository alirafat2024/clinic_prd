import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, ShieldCheck, Trash2 } from 'lucide-react';
import { ALL_PERMISSIONS, PERMISSION_MODULES, ROLE_TEMPLATES, type PermissionModule } from '@clinic/shared';
import { DataTable, type DataTableColumn } from '../components/DataTable';
import { PageHeader } from '../components/PageHeader';
import { Badge, Button, ConfirmDialog, Field, Input, Modal, Textarea } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { useToast } from '../context/ToastContext';
import { apiDelete, apiGet, apiPatch, apiPost, getErrorMessage } from '../lib/api';

interface RoleRow {
  id: string;
  name: string;
  label: string;
  description: string | null;
  isSystem: boolean;
  userCount: number;
  permissions: string[];
}

export default function RolesPage() {
  const { t } = useLanguage();
  const { can } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState<RoleRow | null>(null);
  const [creating, setCreating] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<RoleRow | null>(null);

  const rolesQuery = useQuery({ queryKey: ['roles'], queryFn: () => apiGet<RoleRow[]>('/roles') });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => apiDelete(`/roles/${id}`),
    onSuccess: () => {
      toast.success(t('roles.updated'));
      queryClient.invalidateQueries({ queryKey: ['roles'] });
      setDeleteTarget(null);
    },
    onError: (error) => toast.error(getErrorMessage(error)),
  });

  const columns: Array<DataTableColumn<RoleRow>> = [
    { key: 'label', header: t('roles.label'), render: (row) => <span className="font-medium text-slate-800">{row.label}</span> },
    { key: 'name', header: t('roles.name'), render: (row) => <span className="font-mono text-xs">{row.name}</span> },
    { key: 'permissions', header: t('roles.permissions'), render: (row) => <Badge tone="brand">{row.permissions.length}</Badge> },
    { key: 'users', header: t('users.title'), render: (row) => row.userCount },
    {
      key: 'system',
      header: t('roles.system'),
      render: (row) => (row.isSystem ? <Badge tone="info">{t('common.yes')}</Badge> : <Badge tone="neutral">{t('common.no')}</Badge>),
    },
    {
      key: 'actions',
      header: t('common.actions'),
      render: (row) => (
        <div className="flex items-center gap-1">
          {can('roles.edit') ? (
            <Button size="sm" variant="secondary" onClick={() => setEditing(row)}>
              {t('action.edit')}
            </Button>
          ) : null}
          {can('roles.cancel') && !row.isSystem ? (
            <button
              type="button"
              className="rounded-lg p-1.5 text-slate-400 hover:bg-danger-50 hover:text-danger-600"
              onClick={() => setDeleteTarget(row)}
              aria-label={t('action.delete')}
            >
              <Trash2 className="h-4 w-4" />
            </button>
          ) : null}
        </div>
      ),
    },
  ];

  return (
    <div>
      <PageHeader
        title={t('roles.title')}
        actions={
          can('roles.create') ? (
            <Button icon={<Plus className="h-4 w-4" />} onClick={() => setCreating(true)}>
              {t('roles.new')}
            </Button>
          ) : null
        }
      />

      <DataTable
        columns={columns}
        rows={rolesQuery.data ?? []}
        rowKey={(row) => row.id}
        loading={rolesQuery.isLoading}
        error={rolesQuery.error ? getErrorMessage(rolesQuery.error) : null}
        onRetry={() => rolesQuery.refetch()}
        emptyTitle={t('common.empty')}
        emptyAction={<ShieldCheck className="h-8 w-8" />}
      />

      <RoleFormModal open={creating || Boolean(editing)} role={editing} onClose={() => { setCreating(false); setEditing(null); }} />
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => deleteTarget && deleteMutation.mutate(deleteTarget.id)}
        title={t('action.delete')}
        message={deleteTarget?.label ?? ''}
        confirmLabel={t('action.confirm')}
        cancelLabel={t('action.cancel')}
        loading={deleteMutation.isPending}
      />
    </div>
  );
}

function RoleFormModal({ open, role, onClose }: { open: boolean; role: RoleRow | null; onClose: () => void }) {
  const { t } = useLanguage();
  const toast = useToast();
  const queryClient = useQueryClient();

  const [name, setName] = useState('');
  const [label, setLabel] = useState('');
  const [description, setDescription] = useState('');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);

  const isEdit = Boolean(role);

  useEffect(() => {
    if (role) {
      setName(role.name);
      setLabel(role.label);
      setDescription(role.description ?? '');
      setSelected(new Set(role.permissions));
    } else if (open) {
      setName('');
      setLabel('');
      setDescription('');
      setSelected(new Set());
    }
  }, [role, open]);

  const grouped = useMemo(() => {
    const map = new Map<PermissionModule, typeof ALL_PERMISSIONS>();
    for (const module of PERMISSION_MODULES) map.set(module, []);
    for (const permission of ALL_PERMISSIONS) {
      map.get(permission.module)?.push(permission);
    }
    return map;
  }, []);

  const mutation = useMutation({
    mutationFn: () => {
      const permissions = [...selected];
      if (isEdit && role) return apiPatch(`/roles/${role.id}`, { label: label.trim(), description: description.trim() || undefined, permissions });
      return apiPost('/roles', { name: name.trim(), label: label.trim(), description: description.trim() || undefined, permissions });
    },
    onSuccess: () => {
      toast.success(isEdit ? t('roles.updated') : t('roles.created'));
      queryClient.invalidateQueries({ queryKey: ['roles'] });
      onClose();
    },
    onError: (err) => setError(getErrorMessage(err)),
  });

  function toggle(key: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={isEdit ? role?.label ?? t('roles.title') : t('roles.new')}
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={mutation.isPending}>
            {t('action.cancel')}
          </Button>
          <Button
            loading={mutation.isPending}
            onClick={() => {
              if (!label.trim() || (!isEdit && !name.trim())) {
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
      <div className="space-y-4">
        {error ? <div className="rounded-xl border border-danger-500/30 bg-danger-50 px-3 py-2 text-sm text-danger-700">{error}</div> : null}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {!isEdit ? (
            <Field label={t('roles.name')} required hint="UPPER_SNAKE_CASE">
              <Input value={name} onChange={(event) => setName(event.target.value.toUpperCase().replace(/[^A-Z0-9_]/g, '_'))} />
            </Field>
          ) : null}
          <Field label={t('roles.label')} required>
            <Input value={label} onChange={(event) => setLabel(event.target.value)} />
          </Field>
        </div>
        <Field label={t('roles.description')}>
          <Textarea value={description} onChange={(event) => setDescription(event.target.value)} />
        </Field>

        {!isEdit ? (
          <div className="flex flex-wrap gap-2">
            {ROLE_TEMPLATES.map((template) => (
              <button
                key={template.name}
                type="button"
                className="btn-secondary btn-sm"
                onClick={() => {
                  setName(template.name);
                  setLabel(template.label);
                  setDescription(template.description);
                  setSelected(new Set(template.permissions === '*' ? ALL_PERMISSIONS.map((p) => p.key) : template.permissions));
                }}
              >
                {template.label}
              </button>
            ))}
          </div>
        ) : null}

        <div>
          <p className="label">{t('roles.permissions')}</p>
          <div className="max-h-80 space-y-3 overflow-y-auto rounded-xl border border-surface-border p-3">
            {[...grouped.entries()].map(([module, permissions]) => (
              <div key={module}>
                <p className="mb-1 text-xs font-semibold uppercase text-slate-400">{module}</p>
                <div className="flex flex-wrap gap-2">
                  {permissions.map((permission) => {
                    const checked = selected.has(permission.key);
                    return (
                      <label
                        key={permission.key}
                        className={
                          checked
                            ? 'flex cursor-pointer items-center gap-1 rounded-lg bg-brand-100 px-2 py-1 text-xs text-brand-800'
                            : 'flex cursor-pointer items-center gap-1 rounded-lg bg-slate-100 px-2 py-1 text-xs text-slate-600'
                        }
                      >
                        <input type="checkbox" className="hidden" checked={checked} onChange={() => toggle(permission.key)} />
                        {permission.action}
                      </label>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </Modal>
  );
}
