import cors from 'cors';
import express, { NextFunction, Request, Response } from 'express';
import rateLimit, { ipKeyGenerator } from 'express-rate-limit';
import helmet from 'helmet';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ZodError } from 'zod';
import { DbAdapter } from './db/client.js';
import { createAdminRouter } from './routes/admin.js';
import { createAuthRouter } from './routes/auth.js';
import { createBookingsRouter } from './routes/bookings.js';
import { createChatRouter } from './routes/chat.js';
import { createEventsRouter } from './routes/events.js';
import { createFoodRouter } from './routes/food.js';
import { createHackathonsRouter } from './routes/hackathons.js';
import { createInstitutionalRouter } from './routes/institutional.js';
import { createNotificationsRouter } from './routes/notifications.js';
import { createPaymentsRouter, createPaymentWebhookRouter } from './routes/payments.js';
import { createServicesRouter } from './routes/services.js';
import { createVenueRouter } from './routes/venue.js';
import { resolveUploadsDir } from './services/hackathons.js';
import { env } from './config/env.js';
import { createRoomRouter } from './routes/room.js';
import { AppError } from './utils/errors.js';

export function createApp(db: DbAdapter) {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'", 'https://checkout.razorpay.com', 'https://accounts.google.com'],
          frameSrc: ["'self'", 'https://api.razorpay.com', 'https://checkout.razorpay.com', 'https://accounts.google.com'],
          connectSrc: ["'self'", 'https://api.razorpay.com', 'https://lumberjack.razorpay.com', 'https://accounts.google.com'],
          imgSrc: ["'self'", 'data:', 'https:'],
          styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com', 'https://accounts.google.com'],
          fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
        },
      },
      crossOriginEmbedderPolicy: false,
    })
  );
  app.use(
    cors({
      // Same-origin web app needs no CORS. Additional origins (staging web, Expo dev) via CORS_ORIGINS.
      origin: env.corsOrigins.length > 0 ? env.corsOrigins : false,
    })
  );

  // Razorpay webhook needs the raw body for signature verification — mount before JSON parsing.
  app.use('/api/payments/webhook', createPaymentWebhookRouter(db));
  // Allow larger JSON bodies strictly on hackathon media/PDF upload endpoint.
  app.use('/api/hackathons/upload', express.json({ limit: '12mb' }));
  app.use(express.json({ limit: '1mb' }));

  if (env.rateLimits.enabled) {
    const authLimiter = rateLimit({
      windowMs: 15 * 60 * 1000,
      limit: 20,
      standardHeaders: 'draft-7',
      legacyHeaders: false,
      message: { error: { code: 'RATE_LIMITED', message: 'Too many attempts. Please wait a few minutes.' } },
    });
    const otpRequestLimiter = rateLimit({
      windowMs: 60 * 60 * 1000,
      limit: 5,
      standardHeaders: 'draft-7',
      legacyHeaders: false,
      keyGenerator: (req) => `${ipKeyGenerator(req.ip ?? '')}:${String((req.body as { phone?: string } | undefined)?.phone ?? '')}`,
      message: { error: { code: 'RATE_LIMITED', message: 'Too many OTP requests. Please try again later.' } },
    });
    app.use(['/api/auth/login', '/api/auth/register', '/api/auth/otp/verify', '/api/auth/google'], authLimiter);
    app.use('/api/auth/otp/request', otpRequestLimiter);
    app.use(
      '/api',
      rateLimit({ windowMs: 60 * 1000, limit: 300, standardHeaders: 'draft-7', legacyHeaders: false })
    );
  }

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
  app.use('/api/hackathons', createHackathonsRouter(db));
  app.use('/api/food', createFoodRouter(db));

  // Safely serve uploaded hackathon banners & problem statement PDFs
  app.get('/api/uploads/:filename', (req, res) => {
    const filename = path.basename(String(req.params.filename ?? ''));
    if (!/^[a-f0-9-]{36}\.(png|jpg|webp|pdf)$/i.test(filename)) {
      res.status(400).json({ error: { code: 'INVALID_FILENAME', message: 'Invalid file name' } });
      return;
    }
    const fullPath = path.join(resolveUploadsDir(), filename);
    if (!fs.existsSync(fullPath)) {
      res.status(404).json({ error: { code: 'FILE_NOT_FOUND', message: 'File not found' } });
      return;
    }
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.sendFile(fullPath);
  });
  app.use('/api/services', createServicesRouter(db));
  app.use('/api/chat', createChatRouter(db));
  app.use('/api/payments', createPaymentsRouter(db));
  app.use('/api/notifications', createNotificationsRouter(db));
  app.use('/api/venue', createVenueRouter(db));
  app.use('/api/admin', createAdminRouter(db));

  // Serve static frontend build if present
  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  const clientDist = path.resolve(__dirname, '../../dist');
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
    const pgCode = typeof err === 'object' && err !== null && 'code' in err ? String((err as { code: unknown }).code) : '';
    if (pgCode === '23P01') {
      // booking_seats_no_overlap exclusion constraint — the database refused a double booking.
      res.status(409).json({
        error: {
          code: 'SEAT_ALREADY_BOOKED',
          message: 'Someone else just booked one of the selected seats. Please choose another seat or try again.',
        },
      });
      return;
    }
    console.error('[LocalHost API Error]', err);
    res.status(500).json({
      error: {
        code: 'INTERNAL_ERROR',
        message: 'Unexpected server error',
      },
    });
  });

  return app;
}
