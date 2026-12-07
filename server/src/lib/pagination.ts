import type { PaginatedResult } from '@clinic/shared';

export function paginate<T>(
  items: T[],
  total: number,
  page: number,
  pageSize: number,
): PaginatedResult<T> {
  return {
    items,
    page,
    pageSize,
    total,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
  };
}

export function skipTake(page: number, pageSize: number) {
  return { skip: (page - 1) * pageSize, take: pageSize };
}

/**
 * Builds a Prisma orderBy from user input using a whitelist so arbitrary
 * column names from the client can never reach the database.
 */
export function buildOrderBy<TFallback extends Record<string, 'asc' | 'desc'>>(
  sortBy: string | undefined,
  sortDir: 'asc' | 'desc',
  allowed: Record<string, string>,
  fallback: TFallback,
): Record<string, 'asc' | 'desc'> {
  if (sortBy && allowed[sortBy]) {
    return { [allowed[sortBy] as string]: sortDir };
  }
  return fallback;
}
