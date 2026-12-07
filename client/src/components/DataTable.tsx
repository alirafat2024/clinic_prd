import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '../lib/utils';
import { EmptyState, Spinner } from './ui';
import { useLanguage } from '../context/LanguageContext';

export interface DataTableColumn<T> {
  key: string;
  header: ReactNode;
  /** Enables server-side sorting when a `sortBy` key is provided. */
  sortKey?: string;
  render: (row: T) => ReactNode;
  className?: string;
  headerClassName?: string;
}

interface DataTableProps<T> {
  columns: Array<DataTableColumn<T>>;
  rows: T[];
  rowKey: (row: T) => string;
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  emptyTitle?: string;
  emptyDescription?: string;
  emptyAction?: ReactNode;
  sortBy?: string;
  sortDir?: 'asc' | 'desc';
  onSortChange?: (sortBy: string, sortDir: 'asc' | 'desc') => void;
  onRowClick?: (row: T) => void;
  /** Rendered between the table and the pagination strip (e.g. pagination). */
  footer?: ReactNode;
  dense?: boolean;
}

export function DataTable<T>({
  columns,
  rows,
  rowKey,
  loading = false,
  error = null,
  onRetry,
  emptyTitle,
  emptyDescription,
  emptyAction,
  sortBy,
  sortDir,
  onSortChange,
  onRowClick,
  footer,
  dense = false,
}: DataTableProps<T>) {
  const { t } = useLanguage();

  function toggleSort(column: DataTableColumn<T>) {
    if (!column.sortKey || !onSortChange) return;
    const nextDir = sortBy === column.sortKey && sortDir === 'asc' ? 'desc' : 'asc';
    onSortChange(column.sortKey, nextDir);
  }

  return (
    <div className="card overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[640px] border-collapse text-sm">
          <thead>
            <tr className="border-b border-surface-border bg-surface-muted/60 text-slate-500">
              {columns.map((column) => {
                const sortable = Boolean(column.sortKey && onSortChange);
                const active = sortBy === column.sortKey;
                return (
                  <th
                    key={column.key}
                    scope="col"
                    className={cn(
                      'whitespace-nowrap px-4 py-3 text-start font-medium',
                      sortable && 'cursor-pointer select-none hover:text-slate-700',
                      column.headerClassName,
                    )}
                    onClick={() => toggleSort(column)}
                  >
                    <span className="inline-flex items-center gap-1">
                      {column.header}
                      {sortable && active ? (
                        sortDir === 'asc' ? (
                          <ArrowUp className="h-3.5 w-3.5" />
                        ) : (
                          <ArrowDown className="h-3.5 w-3.5" />
                        )
                      ) : null}
                    </span>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr
                key={rowKey(row)}
                onClick={onRowClick ? () => onRowClick(row) : undefined}
                className={cn(
                  'border-b border-surface-border last:border-0 hover:bg-surface-muted/40',
                  onRowClick && 'cursor-pointer',
                )}
              >
                {columns.map((column) => (
                  <td key={column.key} className={cn(dense ? 'px-4 py-2' : 'px-4 py-3', 'text-slate-700', column.className)}>
                    {column.render(row)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {loading ? (
        <div className="flex items-center justify-center gap-3 py-10 text-slate-500">
          <Spinner />
          <span className="text-sm">{t('common.loading')}</span>
        </div>
      ) : null}

      {!loading && error ? (
        <div className="flex flex-col items-center justify-center gap-3 py-10 text-center">
          <p className="text-sm text-danger-700">{error}</p>
          {onRetry ? (
            <button type="button" className="btn-secondary btn-sm" onClick={onRetry}>
              {t('action.retry')}
            </button>
          ) : null}
        </div>
      ) : null}

      {!loading && !error && rows.length === 0 ? (
        <EmptyState title={emptyTitle ?? t('common.noResults')} description={emptyDescription} action={emptyAction} />
      ) : null}

      {footer}
    </div>
  );
}

export function TablePagination({
  page,
  totalPages,
  total,
  onPageChange,
}: {
  page: number;
  totalPages: number;
  total: number;
  onPageChange: (page: number) => void;
}) {
  const { t } = useLanguage();
  const lastPage = Math.max(1, totalPages);

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-surface-border px-4 py-3 text-sm text-slate-600">
      <span>
        {t('common.total')}: <strong>{total}</strong>
      </span>
      <div className="flex items-center gap-2">
        <button
          type="button"
          className="btn-secondary btn-sm"
          onClick={() => onPageChange(page - 1)}
          disabled={page <= 1}
          aria-label={t('action.previous')}
        >
          <ChevronRight className="h-4 w-4 rtl:rotate-180" />
          {t('action.previous')}
        </button>
        <span className="px-1">
          {t('common.page')} {page} {t('common.of')} {lastPage}
        </span>
        <button
          type="button"
          className="btn-secondary btn-sm"
          onClick={() => onPageChange(page + 1)}
          disabled={page >= lastPage}
          aria-label={t('action.next')}
        >
          {t('action.next')}
          <ChevronLeft className="h-4 w-4 rtl:rotate-180" />
        </button>
      </div>
    </div>
  );
}
