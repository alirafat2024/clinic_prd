import type { NotificationListQuery, SessionUser } from '@clinic/shared';
import { NotFoundError } from '../../lib/errors';
import { paginate, skipTake } from '../../lib/pagination';
import { prisma } from '../../lib/prisma';

function audienceFilter(user: SessionUser) {
  return {
    OR: [
      { userId: user.id },
      { userId: null, roleName: user.role.name },
      { userId: null, roleName: null },
    ],
  };
}

export async function listNotifications(user: SessionUser, query: NotificationListQuery) {
  const where = {
    ...audienceFilter(user),
    ...(query.isRead !== undefined ? { isRead: query.isRead } : {}),
    ...(query.type ? { type: query.type } : {}),
    ...(query.search ? { title: { contains: query.search, mode: 'insensitive' as const } } : {}),
  };

  const [items, total, unread] = await prisma.$transaction([
    prisma.notification.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      ...skipTake(query.page, query.pageSize),
    }),
    prisma.notification.count({ where }),
    prisma.notification.count({ where: { ...audienceFilter(user), isRead: false } }),
  ]);

  return { ...paginate(items, total, query.page, query.pageSize), unread };
}

export async function markRead(user: SessionUser, id: string) {
  const existing = await prisma.notification.findFirst({
    where: { id, ...audienceFilter(user) },
  });
  if (!existing) throw new NotFoundError('Notification not found');
  return prisma.notification.update({ where: { id }, data: { isRead: true } });
}

export async function markAllRead(user: SessionUser) {
  const result = await prisma.notification.updateMany({
    where: { ...audienceFilter(user), isRead: false },
    data: { isRead: true },
  });
  return { updated: result.count };
}
