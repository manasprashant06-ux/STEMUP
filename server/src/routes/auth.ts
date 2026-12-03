import { Router } from 'express';
import { z } from 'zod';
import { env } from '../config/env.js';
import { DbAdapter } from '../db/client.js';
import { requireAuth } from '../middleware/auth.js';
import {
  authenticateWithGoogle,
  DbUserRow,
  formatUserResponse,
  linkPhoneNumberToUser,
  loginWithEmailPassword,
  registerWithEmailPassword,
  requestPhoneOtp,
  verifyPhoneOtpAndAuth,
} from '../services/auth.js';
import { AppError } from '../utils/errors.js';

export function createAuthRouter(db: DbAdapter) {
  const router = Router();

  router.get('/config', (_req, res) => {
    res.json({
      googleEnabled: Boolean(env.googleClientId),
      googleClientId: env.googleClientId || null,
      demoGoogleEnabled: env.allowDemoGoogle,
      demoOtpEnabled: env.allowDemoOtp,
      demoMode: env.demoMode,
    });
  });

  router.post('/otp/request', async (req, res, next) => {
    try {
      const body = z
        .object({
          phone: z.string().min(8).max(20),
          purpose: z.enum(['auth', 'signup', 'login', 'phone_link']).optional(),
        })
        .parse(req.body);

      const result = await requestPhoneOtp(db, body);
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  router.post('/otp/verify', async (req, res, next) => {
    try {
      const body = z
        .object({
          phone: z.string().min(8).max(20),
          otp: z.string().trim().length(6, 'Please enter the 6-digit OTP code'),
          fullName: z.string().min(2).max(100).optional(),
          email: z.string().email().optional(),
          role: z.enum(['student', 'professional', 'institution', 'organizer']).optional(),
          organizationName: z.string().max(120).optional(),
          purpose: z.enum(['auth', 'signup', 'login']).optional(),
        })
        .parse(req.body);

      const result = await verifyPhoneOtpAndAuth(db, body);
      res.status(result.isNewUser ? 201 : 200).json(result);
    } catch (err) {
      next(err);
    }
  });

  router.post('/google', async (req, res, next) => {
    try {
      const body = z
        .object({
          credential: z.string().min(10).optional(),
          demoProfile: z
            .object({
              email: z.string().email(),
              fullName: z.string().min(2).max(100),
              avatarUrl: z.string().url().optional(),
              sub: z.string().min(3).optional(),
            })
            .optional(),
          role: z.enum(['student', 'professional', 'institution', 'organizer']).optional(),
          organizationName: z.string().max(120).optional(),
          phone: z.string().min(8).max(20).optional(),
        })
        .parse(req.body);

      const result = await authenticateWithGoogle(db, body);
      res.status(result.isNewUser ? 201 : 200).json(result);
    } catch (err) {
      next(err);
    }
  });

  router.post('/phone/link', requireAuth, async (req, res, next) => {
    try {
      const body = z
        .object({
          phone: z.string().min(8).max(20),
          otp: z.string().trim().length(6, 'Please enter the 6-digit OTP code'),
        })
        .parse(req.body);

      const user = await linkPhoneNumberToUser(db, {
        userId: req.user!.id,
        phone: body.phone,
        otp: body.otp,
      });
      res.json({ user });
    } catch (err) {
      next(err);
    }
  });

  router.post('/register', async (req, res, next) => {
    try {
      const body = z
        .object({
          fullName: z.string().min(2).max(100),
          email: z.string().email(),
          phone: z.string().min(8).max(20).optional().or(z.literal('')),
          password: z.string().min(6),
          role: z.enum(['student', 'professional', 'institution', 'organizer']).default('student'),
          organizationName: z.string().max(120).optional(),
        })
        .parse(req.body);

      const result = await registerWithEmailPassword(db, {
        ...body,
        phone: body.phone || undefined,
      });
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  });

  router.post('/login', async (req, res, next) => {
    try {
      const body = z
        .object({
          email: z.string().email(),
          password: z.string().min(1),
        })
        .parse(req.body);

      const result = await loginWithEmailPassword(db, body);
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  router.get('/me', requireAuth, async (req, res, next) => {
    try {
      const uRes = await db.query<DbUserRow>(`SELECT * FROM users WHERE id = $1`, [req.user!.id]);
      if (uRes.rowCount === 0) {
        throw new AppError(404, 'USER_NOT_FOUND', 'User not found');
      }
      res.json(formatUserResponse(uRes.rows[0]));
    } catch (err) {
      next(err);
    }
  });

  router.patch('/me', requireAuth, async (req, res, next) => {
    try {
      const body = z
        .object({
          fullName: z.string().min(2).max(100).optional(),
          email: z.string().email().optional(),
          organizationName: z.string().max(120).optional(),
          role: z.enum(['student', 'professional', 'institution', 'organizer']).optional(),
        })
        .parse(req.body);

      const currentRes = await db.query<DbUserRow>(`SELECT * FROM users WHERE id = $1`, [req.user!.id]);
      if (currentRes.rowCount === 0) {
        throw new AppError(404, 'USER_NOT_FOUND', 'User not found');
      }
      const current = currentRes.rows[0];

      const cleanEmail = body.email?.trim().toLowerCase() ?? null;
      if (cleanEmail && cleanEmail !== current.email?.toLowerCase()) {
        const conflict = await db.query(`SELECT id FROM users WHERE LOWER(email) = $1 AND id <> $2`, [
          cleanEmail,
          req.user!.id,
        ]);
        if (conflict.rowCount > 0) {
          throw new AppError(409, 'EMAIL_EXISTS', 'Email is already in use by another account');
        }
      }

      // Admins keep admin role; regular users can update their public role
      const nextRole = current.role === 'admin' ? 'admin' : (body.role ?? current.role);

      await db.query(
        `UPDATE users
         SET full_name = COALESCE($1, full_name),
             email = COALESCE($2, email),
             organization_name = COALESCE($3, organization_name),
             role = $4,
             updated_at = NOW()
         WHERE id = $5`,
        [
          body.fullName?.trim() ?? null,
          cleanEmail,
          body.organizationName !== undefined ? body.organizationName.trim() : null,
          nextRole,
          req.user!.id,
        ]
      );

      const uRes = await db.query<DbUserRow>(`SELECT * FROM users WHERE id = $1`, [req.user!.id]);
      res.json(formatUserResponse(uRes.rows[0]));
    } catch (err) {
      next(err);
    }
  });

  return router;
}
