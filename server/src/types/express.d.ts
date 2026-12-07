import type { SessionUser } from '@clinic/shared';

declare global {
  namespace Express {
    interface Request {
      user?: SessionUser;
      sessionId?: string;
      requestId?: string;
    }
  }
}

export {};
