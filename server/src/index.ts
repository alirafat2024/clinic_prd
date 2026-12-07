import { createServer } from 'node:http';
import { env } from './config/env';
import { createApp } from './app';
import { logger } from './lib/logger';
import { disconnectPrisma } from './lib/prisma';
import { ensureUploadDir } from './lib/storage';

ensureUploadDir();

const app = createApp();
const httpServer = createServer(app);

httpServer.listen(env.PORT, () => {
  logger.info('API server listening', { port: env.PORT, env: env.NODE_ENV });
});

let shuttingDown = false;
async function shutdown(signal: string): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info('Shutting down', { signal });

  httpServer.close(() => undefined);
  try {
    await disconnectPrisma();
  } catch (error) {
    logger.error('Error during shutdown', { error });
  }
  process.exit(0);
}

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => void shutdown(signal));
}

process.on('unhandledRejection', (reason) => {
  logger.error('Unhandled promise rejection', { reason });
});
