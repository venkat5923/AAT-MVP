import express, { Request, Response } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { rateLimit } from 'express-rate-limit';
import { config } from '@aat/config';
import { getDatabase, closeDatabase, runMigrations, seedDatabase } from '@aat/database';
import { logger } from '@aat/observability';
import { correlationMiddleware } from './middleware/correlation';
import { authMiddleware } from './middleware/auth';
import { errorMiddleware } from './middleware/error';

import authRoutes from './routes/auth.routes';
import catalogRoutes from './routes/catalog.routes';
import farmerRoutes from './routes/farmer.routes';
import providerRoutes from './routes/provider.routes';
import operationsRoutes from './routes/operations.routes';
import bookingRoutes from './routes/booking.routes';
import commerceRoutes from './routes/commerce.routes';
import supportRoutes from './routes/support.routes';

const app = express();

// Trust reverse proxy (Render / Railway / Fly.io) for rate limiting and client IP
app.set('trust proxy', 1);

// Security Headers & CORS Allowlist
app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || !config.isProduction || config.corsOrigins.includes(origin)) {
        callback(null, true);
      } else {
        callback(new Error('CORS origin not allowed'));
      }
    },
    credentials: true,
  })
);
app.use(express.json({ limit: '1mb' }));
app.use(correlationMiddleware);

// Global Rate Limit
app.use(
  '/api/',
  rateLimit({
    windowMs: 60 * 1000,
    max: 300,
    standardHeaders: true,
    legacyHeaders: false,
  })
);

app.use(authMiddleware);

// Uploaded images (validated & isolated dir)
app.use('/uploads', express.static(config.uploadDir));

// Health Check Endpoint
app.get('/health', async (req: Request, res: Response) => {
  try {
    const db = getDatabase();
    await db.query('SELECT 1 as healthy');
    res.status(200).json({
      status: 'UP',
      service: 'aat-api',
      environment: config.nodeEnv,
      timestamp: new Date().toISOString(),
      database: db.isPostgres() ? 'postgresql' : 'sqlite-wal',
      correlationId: req.correlationId,
    });
  } catch (err) {
    logger.error('Health check database failure', err, { correlationId: req.correlationId });
    res.status(503).json({
      status: 'DOWN',
      service: 'aat-api',
      database: 'DISCONNECTED',
      correlationId: req.correlationId,
    });
  }
});

// Mount API v1 routes
app.use('/api/v1/auth', authRoutes);
app.use('/api/v1', catalogRoutes);
app.use('/api/v1', farmerRoutes);
app.use('/api/v1/provider', providerRoutes);
app.use('/api/v1/operations', operationsRoutes);
app.use('/api/v1', bookingRoutes);
app.use('/api/v1', commerceRoutes);
app.use('/api/v1', supportRoutes);

// 404 Handler
app.use((req: Request, res: Response) => {
  res.status(404).json({
    error: {
      code: 'ROUTE_NOT_FOUND',
      message: `Cannot ${req.method} ${req.url}`,
      details: [],
      correlationId: req.correlationId,
    },
  });
});

// Error Handling Middleware
app.use(errorMiddleware);

async function startServer() {
  const db = getDatabase();
  await runMigrations(db);
  await seedDatabase(db);

  const server = app.listen(config.port, () => {
    logger.info(`Akanksha Agree Tech (AAT) API server running on port ${config.port}`, {
      port: config.port,
      environment: config.nodeEnv,
      dbEngine: db.isPostgres() ? 'postgres' : 'sqlite-wal',
    });
  });

  const shutdown = async (signal: string) => {
    logger.info(`Received ${signal}, shutting down API gracefully...`);
    server.close(async () => {
      await closeDatabase();
      process.exit(0);
    });
  };
  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

if (require.main === module) {
  startServer().catch(err => {
    logger.error('Failed to start AAT API server', err);
    process.exit(1);
  });
}

export default app;
