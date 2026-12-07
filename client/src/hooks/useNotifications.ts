import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiGet, apiPost } from '../lib/api';
import type { PaginatedResult } from '@clinic/shared';

export interface NotificationItem {
  id: string;
  type: string;
  title: string;
  body: string | null;
  link: string | null;
  isRead: boolean;
  createdAt: string;
}

export type NotificationListResponse = PaginatedResult<NotificationItem> & { unread: number };

const QUERY_KEY = ['notifications'] as const;

export function useNotifications(options?: { pageSize?: number; enabled?: boolean }) {
  const queryClient = useQueryClient();
  const pageSize = options?.pageSize ?? 10;

  const query = useQuery({
    queryKey: [...QUERY_KEY, pageSize],
    enabled: options?.enabled ?? true,
    refetchInterval: 60_000,
    queryFn: () => apiGet<NotificationListResponse>('/notifications', { params: { page: 1, pageSize } }),
  });

  function invalidate() {
    queryClient.invalidateQueries({ queryKey: QUERY_KEY });
  }

  const markRead = useMutation({
    mutationFn: (id: string) => apiPost(`/notifications/${id}/read`),
    onSuccess: invalidate,
  });

  const markAllRead = useMutation({
    mutationFn: () => apiPost('/notifications/read-all'),
    onSuccess: invalidate,
  });

  return {
    notifications: query.data?.items ?? [],
    unread: query.data?.unread ?? 0,
    isLoading: query.isLoading,
    error: query.error,
    refetch: query.refetch,
    markRead,
    markAllRead,
  };
}
