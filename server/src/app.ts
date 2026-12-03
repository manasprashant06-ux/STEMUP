import cors from 'cors';
import express, { NextFunction, Request, Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ZodError } from 'zod';
import { DbAdapter } from './db/client.js';
import { createAdminRouter } from './routes/admin.js';
import { createAuthRouter } from './routes/auth.js';
import { createBookingsRouter } from './routes/bookings.js';
import { createEventsRouter } from './routes/events.js';
import { createFoodRouter } from './routes/food.js';
import { createInstitutionalRouter } from './routes/institutional.js';
import { createNotificationsRouter } from './routes/notifications.js';
import { createPaymentsRouter } from './routes/payments.js';
import { createRoomRouter } from './routes/room.js';
import { AppError } from './utils/errors.js';

export function createApp(db: DbAdapter) {
  const app = express();
  app.use(cors());
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'stemup-booking-engine',
      roomCapacity: 48,
      timezone: 'Asia/Kolkata',
      dbDriver: db.driver,
    });
  });

  app.use('/api/auth', createAuthRouter(db));
  app.use('/api/room', createRoomRouter(db));
  app.use('/api/bookings', createBookingsRouter(db));
  app.use('/api/institutional', createInstitutionalRouter(db));
  app.use('/api/events', createEventsRouter(db));
  app.use('/api/food', createFoodRouter(db));
  app.use('/api/payments', createPaymentsRouter(db));
  app.use('/api/notifications', createNotificationsRouter(db));
  app.use('/api/admin', createAdminRouter(db));

  // Serve static frontend build if present
  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  const clientDist = path.resolve(__dirname, '../../client/dist');
  if (fs.existsSync(clientDist)) {
    app.use(express.static(clientDist));
    app.get(/^(?!\/api).*/, (_req, res) => {
      res.sendFile(path.join(clientDist, 'index.html'));
    });
  }

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof AppError) {
      res.status(err.statusCode).json({
        error: {
          code: err.code,
          message: err.message,
          details: err.details,
        },
      });
      return;
    }
    if (err instanceof ZodError) {
      res.status(400).json({
        error: {
          code: 'VALIDATION_ERROR',
          message: err.issues[0]?.message ?? 'Invalid request payload',
          details: err.issues,
        },
      });
      return;
    }
    console.error('[StemUp API Error]', err);
    res.status(500).json({
      error: {
        code: 'INTERNAL_ERROR',
        message: 'Unexpected server error',
      },
    });
  });

  return app;
}
