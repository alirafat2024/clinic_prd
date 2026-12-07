import { Router, type CookieOptions } from 'express';
import { changePasswordSchema, loginSchema, type LoginInput } from '@clinic/shared';
import { env } from '../../config/env';
import { asyncHandler, sendOk } from '../../lib/http';
import { UnauthorizedError } from '../../lib/errors';
import { REFRESH_COOKIE_NAME } from '../../lib/session';
import { authenticate } from '../../middleware/auth';
import { authLimiter } from '../../middleware/rateLimit';
import { validateBody } from '../../middleware/validate';
import * as authService from './auth.service';

export const authRouter = Router();

const refreshCookieOptions: CookieOptions = {
  httpOnly: true,
  sameSite: 'lax',
  secure: env.isProduction,
  path: '/api/auth',
  maxAge: env.refreshTokenTtlSeconds * 1000,
};

authRouter.post(
  '/login',
  authLimiter,
  validateBody(loginSchema),
  asyncHandler(async (req, res) => {
    const { username, password, roleName } = req.body as LoginInput;
    const result = await authService.login(req, username, password, roleName);
    res.cookie(REFRESH_COOKIE_NAME, result.refreshToken, refreshCookieOptions);
    sendOk(res, {
      user: result.user,
      accessToken: result.accessToken,
      accessTokenExpiresAt: result.accessTokenExpiresAt,
    });
  }),
);

authRouter.post(
  '/refresh',
  authLimiter,
  asyncHandler(async (req, res) => {
    const token = req.cookies?.[REFRESH_COOKIE_NAME] as string | undefined;
    if (!token) throw new UnauthorizedError('No active session');
    const result = await authService.refreshSession(req, token);
    sendOk(res, result);
  }),
);

authRouter.post(
  '/logout',
  authenticate,
  asyncHandler(async (req, res) => {
    if (req.sessionId) await authService.logout(req, req.sessionId);
    res.clearCookie(REFRESH_COOKIE_NAME, { ...refreshCookieOptions, maxAge: undefined });
    sendOk(res, { success: true });
  }),
);

authRouter.post(
  '/logout-all',
  authenticate,
  asyncHandler(async (req, res) => {
    const revoked = await authService.logoutEverywhere(req, req.user!.id);
    res.clearCookie(REFRESH_COOKIE_NAME, { ...refreshCookieOptions, maxAge: undefined });
    sendOk(res, { success: true, revoked });
  }),
);

authRouter.get(
  '/me',
  authenticate,
  asyncHandler(async (req, res) => {
    sendOk(res, await authService.getProfile(req.user!.id));
  }),
);

authRouter.get(
  '/sessions',
  authenticate,
  asyncHandler(async (req, res) => {
    sendOk(res, await authService.listSessions(req.user!.id));
  }),
);

authRouter.post(
  '/change-password',
  authenticate,
  authLimiter,
  validateBody(changePasswordSchema),
  asyncHandler(async (req, res) => {
    const body = req.body as { currentPassword: string; newPassword: string };
    await authService.changePassword(req, req.user!.id, body.currentPassword, body.newPassword);
    res.clearCookie(REFRESH_COOKIE_NAME, { ...refreshCookieOptions, maxAge: undefined });
    sendOk(res, { success: true, reauthenticate: true });
  }),
);
