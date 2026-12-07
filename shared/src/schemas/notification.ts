import { z } from 'zod';
import { NOTIFICATION_TYPES } from '../enums';
import { paginationSchema } from './common';

export const notificationListQuerySchema = paginationSchema.extend({
  isRead: z
    .enum(['true', 'false'])
    .optional()
    .transform((value) => (value === undefined ? undefined : value === 'true')),
  type: z.enum(NOTIFICATION_TYPES).optional(),
});

export type NotificationListQuery = z.infer<typeof notificationListQuerySchema>;
