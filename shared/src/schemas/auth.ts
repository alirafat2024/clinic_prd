import { z } from 'zod';
import { SYSTEM_ROLE_NAMES } from '../permissions';

export const loginSchema = z.object({
  username: z.string().trim().min(1, 'Username is required').max(80),
  password: z.string().min(1, 'Password is required').max(200),
  roleName: z.enum(SYSTEM_ROLE_NAMES, { required_error: 'Choose a user type' }),
});

export type LoginInput = z.infer<typeof loginSchema>;

export const passwordPolicy = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(200)
  .refine((value) => /[A-Za-z]/.test(value), 'Password must contain a letter')
  .refine((value) => /[0-9]/.test(value), 'Password must contain a number');

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1).max(200),
    newPassword: passwordPolicy,
    confirmPassword: z.string().min(1).max(200),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });

export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;

export interface SessionUser {
  id: string;
  username: string;
  fullName: string;
  email: string | null;
  phone: string | null;
  avatarPath: string | null;
  role: {
    id: string;
    name: string;
    label: string;
  };
  permissions: string[];
  mustChangePassword: boolean;
}

export interface LoginResponse {
  user: SessionUser;
  accessToken: string;
  accessTokenExpiresAt: string;
}
