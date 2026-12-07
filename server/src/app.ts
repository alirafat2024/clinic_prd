import cookieParser from 'cookie-parser';
import cors from 'cors';
import express, { type Express } from 'express';
import { env } from './config/env';
import { errorHandler, notFoundHandler } from './middleware/errorHandler';
import { apiLimiter } from './middleware/rateLimit';
import { requestContext } from './middleware/requestContext';
import { httpsRedirect, securityHeaders } from './middleware/security';
import { apiRouter } from './routes';
import { logger } from './lib/logger';

export function createApp(): Express {
  const app = express();

  // Behind Replit / a reverse proxy: trust the forwarded protocol for rate limiting.
  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  app.use(securityHeaders);
  app.use(httpsRedirect);

  app.use(
    cors({
      origin(origin, callback) {
        if (!origin || env.corsOrigins.includes(origin)) {
          callback(null, true);
          return;
        }
        callback(new Error(`Origin ${origin} is not allowed by CORS`));
      },
      credentials: true,
    }),
  );

  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: true, limit: '1mb' }));
  app.use(cookieParser());
  app.use(requestContext);

  // All API traffic is rate limited and versioned under /api.
  app.use('/api', apiLimiter, apiRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  logger.info('Express application initialised', {
    corsOrigins: env.corsOrigins,
    env: env.NODE_ENV,
  });

  return app;
}
