import { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { AppError } from '../utils/errors.js';

export interface AuthUser {
  id: string;
  role: 'student' | 'professional' | 'institution' | 'organizer' | 'admin';
  fullName: string;
  email?: string | null;
  phone?: string | null;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

export function signAuthToken(user: AuthUser): string {
  return jwt.sign(user, env.jwtSecret, { expiresIn: '7d' });
}

export function optionalAuth(req: Request, _res: Response, next: NextFunction): void {
  const header = req.headers.authorization;
  if (header && header.startsWith('Bearer ')) {
    const token = header.slice(7);
    try {
      req.user = jwt.verify(token, env.jwtSecret) as AuthUser;
    } catch {
      // Ignore invalid token in optional mode
    }
  }
  next();
}

export function requireAuth(req: Request, _res: Response, next: NextFunction): void {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    throw new AppError(401, 'UNAUTHORIZED', 'Authentication required');
  }
  try {
    req.user = jwt.verify(header.slice(7), env.jwtSecret) as AuthUser;
    next();
  } catch {
    throw new AppError(401, 'INVALID_TOKEN', 'Session expired or invalid token');
  }
}

export function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  requireAuth(req, res, () => {
    if (req.user?.role !== 'admin') {
      throw new AppError(403, 'ADMIN_REQUIRED', 'Administrator privileges required');
    }
    next();
  });
}

export function requireCustomer(req: Request, res: Response, next: NextFunction): void {
  requireAuth(req, res, () => {
    if (req.user?.role === 'admin') {
      throw new AppError(403, 'ADMIN_CANNOT_BOOK', 'Administrator accounts cannot place customer bookings or orders.');
    }
    next();
  });
}
