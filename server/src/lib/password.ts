import bcrypt from 'bcryptjs';
import { env } from '../config/env';

export async function hashPassword(plainText: string): Promise<string> {
  return bcrypt.hash(plainText, env.PASSWORD_HASH_ROUNDS);
}

export async function verifyPassword(plainText: string, passwordHash: string): Promise<boolean> {
  try {
    return await bcrypt.compare(plainText, passwordHash);
  } catch {
    return false;
  }
}

/** Constant-time-ish dummy compare to reduce user-enumeration timing signals. */
export async function burnPasswordCompare(): Promise<void> {
  await bcrypt.compare(
    'invalid-password-value',
    '$2a$12$C6UzMDM.H6dfI/f/IKcEeO7l0nDp1EcJbWJ2h9t4q1oQ2T3bYq0hy',
  );
}
