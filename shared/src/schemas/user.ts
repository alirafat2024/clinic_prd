import { z } from 'zod';
import { ALL_PERMISSION_KEYS } from '../permissions';
import { optionalTrimmedString } from './common';

export const createUserSchema = z.object({
  username: z
    .string()
    .trim()
    .min(3)
    .max(40)
    .regex(/^[a-zA-Z0-9._-]+$/, 'Only letters, numbers, dot, underscore and dash are allowed'),
  fullName: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(160).optional().or(z.literal('')),
  phone: optionalTrimmedString(30),
  roleId: z.string().trim().min(1),
  password: z.string().min(8).max(200),
  isActive: z.boolean().default(true),
  mustChangePassword: z.boolean().default(false),
});

export type CreateUserInput = z.infer<typeof createUserSchema>;

export const updateUserSchema = z.object({
  fullName: z.string().trim().min(2).max(120).optional(),
  email: z.string().trim().email().max(160).optional().or(z.literal('')),
  phone: optionalTrimmedString(30),
  roleId: z.string().trim().min(1).optional(),
});

export type UpdateUserInput = z.infer<typeof updateUserSchema>;

export const setUserActiveSchema = z.object({
  isActive: z.boolean(),
});

export const resetUserPasswordSchema = z.object({
  newPassword: z.string().min(8).max(200),
  mustChangePassword: z.boolean().default(true),
});

export const createRoleSchema = z.object({
  name: z
    .string()
    .trim()
    .min(3)
    .max(60)
    .regex(/^[A-Z][A-Z0-9_]*$/, 'Use UPPER_SNAKE_CASE, e.g. HEAD_NURSE'),
  label: z.string().trim().min(2).max(120),
  description: optionalTrimmedString(400),
  permissions: z.array(z.enum(ALL_PERMISSION_KEYS as [string, ...string[]])).default([]),
});

export type CreateRoleInput = z.infer<typeof createRoleSchema>;

export const updateRoleSchema = z.object({
  label: z.string().trim().min(2).max(120).optional(),
  description: optionalTrimmedString(400),
  permissions: z.array(z.enum(ALL_PERMISSION_KEYS as [string, ...string[]])).optional(),
});

export type UpdateRoleInput = z.infer<typeof updateRoleSchema>;
