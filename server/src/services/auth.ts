import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { v4 as uuidv4 } from 'uuid';
import { env } from '../config/env.js';
import { DbAdapter, DbClient } from '../db/client.js';
import { signAuthToken } from '../middleware/auth.js';
import { AppError } from '../utils/errors.js';
import { createNotification, writeAuditLog } from './audit.js';

export type PublicUserRole = 'student' | 'professional' | 'institution' | 'organizer';
export type UserRole = PublicUserRole | 'admin';

export interface DbUserRow {
  id: string;
  full_name: string;
  phone: string | null;
  email: string | null;
  password_hash: string | null;
  auth_provider: 'phone' | 'google' | 'email' | 'local';
  google_sub: string | null;
  avatar_url: string | null;
  phone_verified: boolean;
  email_verified: boolean;
  role: UserRole;
  organization_name: string | null;
  last_login_at: string | null;
  created_at: string;
}

export interface AuthUserResponse {
  id: string;
  fullName: string;
  phone: string | null;
  email: string | null;
  role: UserRole;
  organizationName: string | null;
  authProvider: string;
  avatarUrl: string | null;
  phoneVerified: boolean;
  emailVerified: boolean;
  createdAt: string;
}

export interface VerifiedGoogleProfile {
  sub: string;
  email: string;
  emailVerified: boolean;
  fullName: string;
  avatarUrl: string | null;
}

export function formatUserResponse(u: DbUserRow): AuthUserResponse {
  return {
    id: u.id,
    fullName: u.full_name,
    phone: u.phone,
    email: u.email,
    role: u.role,
    organizationName: u.organization_name,
    authProvider: u.auth_provider ?? 'local',
    avatarUrl: u.avatar_url ?? null,
    phoneVerified: Boolean(u.phone_verified),
    emailVerified: Boolean(u.email_verified),
    createdAt: u.created_at,
  };
}

export function normalizePhoneNumber(raw: string): string {
  const cleaned = raw.trim().replace(/[\s\-().]/g, '');
  let normalized = cleaned;

  if (/^[6-9]\d{9}$/.test(cleaned)) {
    normalized = `+91${cleaned}`;
  } else if (/^0[6-9]\d{9}$/.test(cleaned)) {
    normalized = `+91${cleaned.slice(1)}`;
  } else if (/^91[6-9]\d{9}$/.test(cleaned)) {
    normalized = `+${cleaned}`;
  }

  if (!/^\+[1-9]\d{7,14}$/.test(normalized)) {
    throw new AppError(
      400,
      'INVALID_PHONE',
      'Please enter a valid mobile number (e.g., +919845011111 or a 10-digit Indian mobile number)'
    );
  }
  return normalized;
}

function buildAuthResult(u: DbUserRow, isNewUser = false) {
  const token = signAuthToken({
    id: u.id,
    role: u.role,
    fullName: u.full_name,
    email: u.email,
    phone: u.phone,
  });
  return {
    token,
    user: formatUserResponse(u),
    isNewUser,
  };
}

// Cached Google JWKS keys for verifying Google Identity Services ID tokens
interface GoogleJwk extends crypto.JsonWebKey {
  kid: string;
  alg?: string;
}

let cachedJwks: { keys: GoogleJwk[]; expiresAt: number } | null = null;

async function fetchGoogleJwks(): Promise<GoogleJwk[]> {
  if (cachedJwks && Date.now() < cachedJwks.expiresAt) {
    return cachedJwks.keys;
  }
  const res = await fetch('https://www.googleapis.com/oauth2/v3/certs');
  if (!res.ok) {
    throw new AppError(502, 'GOOGLE_AUTH_UNAVAILABLE', 'Unable to reach Google certificate service');
  }
  const data = (await res.json()) as { keys?: GoogleJwk[] };
  const keys = data.keys ?? [];
  const cacheControl = res.headers.get('cache-control') ?? '';
  const maxAgeMatch = /max-age=(\d+)/i.exec(cacheControl);
  const ttlMs = maxAgeMatch ? Number(maxAgeMatch[1]) * 1000 : 3600 * 1000;
  cachedJwks = { keys, expiresAt: Date.now() + ttlMs };
  return keys;
}

export function clearGoogleJwksCacheForTests(): void {
  cachedJwks = null;
}

export async function verifyGoogleIdToken(idToken: string, expectedClientId: string): Promise<VerifiedGoogleProfile> {
  const decodedHeader = jwt.decode(idToken, { complete: true });
  if (!decodedHeader || typeof decodedHeader === 'string' || !decodedHeader.header.kid) {
    throw new AppError(401, 'INVALID_GOOGLE_TOKEN', 'Malformed Google ID token');
  }

  const keys = await fetchGoogleJwks();
  const jwk = keys.find((k) => k.kid === decodedHeader.header.kid);
  if (!jwk) {
    cachedJwks = null;
    const refreshed = await fetchGoogleJwks();
    const retryJwk = refreshed.find((k) => k.kid === decodedHeader.header.kid);
    if (!retryJwk) {
      throw new AppError(401, 'INVALID_GOOGLE_TOKEN', 'Google signing key not recognized');
    }
    return verifyTokenWithJwk(idToken, retryJwk, expectedClientId);
  }
  return verifyTokenWithJwk(idToken, jwk, expectedClientId);
}

function verifyTokenWithJwk(idToken: string, jwk: GoogleJwk, expectedClientId: string): VerifiedGoogleProfile {
  try {
    const keyObj = crypto.createPublicKey({ key: jwk, format: 'jwk' });
    const payload = jwt.verify(idToken, keyObj, {
      algorithms: ['RS256'],
      audience: expectedClientId,
      issuer: ['https://accounts.google.com', 'accounts.google.com'],
    }) as jwt.JwtPayload & {
      email?: string;
      email_verified?: boolean;
      name?: string;
      picture?: string;
    };

    if (!payload.sub || !payload.email) {
      throw new AppError(401, 'INVALID_GOOGLE_TOKEN', 'Google token is missing required user claims');
    }
    if (!payload.email_verified) {
      throw new AppError(401, 'GOOGLE_EMAIL_UNVERIFIED', 'Your Google email address must be verified');
    }

    return {
      sub: payload.sub,
      email: payload.email.toLowerCase(),
      emailVerified: true,
      fullName: (payload.name && payload.name.trim()) || payload.email.split('@')[0],
      avatarUrl: payload.picture ?? null,
    };
  } catch (err) {
    if (err instanceof AppError) throw err;
    throw new AppError(401, 'INVALID_GOOGLE_TOKEN', 'Google ID token verification failed');
  }
}

function hashOtp(normalizedPhone: string, code: string): string {
  return crypto.createHmac('sha256', env.jwtSecret).update(`${normalizedPhone}:${code}`).digest('hex');
}

export async function requestPhoneOtp(
  db: DbClient,
  params: { phone: string; purpose?: 'auth' | 'signup' | 'login' | 'phone_link' }
) {
  const normalizedPhone = normalizePhoneNumber(params.phone);
  const purpose = params.purpose ?? 'auth';

  // Consume any active prior OTPs for this phone/purpose so only the newest code is valid
  await db.query(
    `UPDATE otp_codes SET consumed = TRUE WHERE phone = $1 AND purpose = $2 AND consumed = FALSE`,
    [normalizedPhone, purpose]
  );

  if (!env.allowDemoOtp && !env.smsProvider) {
    throw new AppError(
      503,
      'OTP_DELIVERY_NOT_CONFIGURED',
      'Mobile OTP sign-in is not available yet. Please sign in with email or Google.'
    );
  }

  const code = String(crypto.randomInt(100000, 1000000));
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000);

  await db.query(
    `INSERT INTO otp_codes (id, phone, code, purpose, attempts, expires_at, consumed)
     VALUES ($1, $2, $3, $4, 0, $5, FALSE)`,
    [uuidv4(), normalizedPhone, hashOtp(normalizedPhone, code), purpose, expiresAt.toISOString()]
  );
  // TODO(Phase 9): deliver `code` through the configured SMS provider (SMS_PROVIDER) when not in demo mode.

  const existingUser = await db.query<{ id: string; full_name: string }>(
    `SELECT id, full_name FROM users WHERE phone = $1`,
    [normalizedPhone]
  );

  const isNewUser = existingUser.rowCount === 0;
  return {
    normalizedPhone,
    isNewUser,
    expiresAt: expiresAt.toISOString(),
    ...(env.allowDemoOtp ? { demoOtp: code } : {}),
    message: env.allowDemoOtp
      ? `OTP sent to ${normalizedPhone} (Demo OTP: ${code})`
      : `OTP sent to ${normalizedPhone}`,
  };
}

async function consumeAndValidateOtp(
  tx: DbClient,
  normalizedPhone: string,
  otp: string,
  purpose: 'auth' | 'signup' | 'login' | 'phone_link'
): Promise<void> {
  const otpRes = await tx.query<{ id: string; code: string; attempts: number }>(
    `SELECT id, code, attempts
     FROM otp_codes
     WHERE phone = $1
       AND purpose IN ($2, 'auth')
       AND consumed = FALSE
       AND expires_at > NOW()
     ORDER BY created_at DESC
     LIMIT 1`,
    [normalizedPhone, purpose]
  );

  if (otpRes.rowCount === 0) {
    throw new AppError(401, 'INVALID_OTP', 'Invalid or expired OTP. Please request a new OTP.');
  }

  const row = otpRes.rows[0];
  if (row.attempts >= 5) {
    await tx.query(`UPDATE otp_codes SET consumed = TRUE WHERE id = $1`, [row.id]);
    throw new AppError(429, 'OTP_ATTEMPTS_EXCEEDED', 'Too many failed OTP attempts. Request a new code.');
  }

  const expected = Buffer.from(row.code);
  const actual = Buffer.from(hashOtp(normalizedPhone, otp.trim()));
  if (expected.length !== actual.length || !crypto.timingSafeEqual(expected, actual)) {
    await tx.query(`UPDATE otp_codes SET attempts = attempts + 1 WHERE id = $1`, [row.id]);
    throw new AppError(401, 'INVALID_OTP', 'Incorrect OTP code');
  }

  await tx.query(`UPDATE otp_codes SET consumed = TRUE WHERE id = $1`, [row.id]);
}

export async function verifyPhoneOtpAndAuth(
  db: DbAdapter,
  params: {
    phone: string;
    otp: string;
    fullName?: string;
    email?: string;
    role?: PublicUserRole;
    organizationName?: string;
    purpose?: 'auth' | 'signup' | 'login';
  }
) {
  const normalizedPhone = normalizePhoneNumber(params.phone);
  const purpose = params.purpose ?? 'auth';

  return db.withTransaction(async (tx) => {
    await consumeAndValidateOtp(tx, normalizedPhone, params.otp, purpose);

    const existingRes = await tx.query<DbUserRow>(`SELECT * FROM users WHERE phone = $1`, [normalizedPhone]);

    if (existingRes.rowCount > 0 && existingRes.rows[0].role === 'admin' && env.allowDemoOtp) {
      throw new AppError(
        403,
        'ADMIN_PASSWORD_REQUIRED',
        'Administrator accounts must sign in with email and password.'
      );
    }

    if (existingRes.rowCount > 0) {
      const existing = existingRes.rows[0];
      await tx.query(
        `UPDATE users
         SET phone_verified = TRUE,
             last_login_at = NOW(),
             updated_at = NOW()
         WHERE id = $1`,
        [existing.id]
      );
      const updatedRes = await tx.query<DbUserRow>(`SELECT * FROM users WHERE id = $1`, [existing.id]);
      return buildAuthResult(updatedRes.rows[0], false);
    }

    // New user registration via phone number
    const cleanName = params.fullName?.trim();
    if (!cleanName || cleanName.length < 2) {
      throw new AppError(400, 'FULL_NAME_REQUIRED', 'Full name is required to create a new account');
    }

    const cleanEmail = params.email?.trim().toLowerCase() || null;
    if (cleanEmail) {
      const emailOwner = await tx.query(`SELECT id FROM users WHERE LOWER(email) = $1`, [cleanEmail]);
      if (emailOwner.rowCount > 0) {
        throw new AppError(409, 'EMAIL_EXISTS', 'An account with this email already exists. Sign in with email or Google.');
      }
    }

    const newId = uuidv4();
    const role: PublicUserRole = params.role ?? 'student';
    await tx.query(
      `INSERT INTO users (
        id, full_name, phone, email, auth_provider, phone_verified, email_verified,
        role, organization_name, last_login_at, updated_at
      ) VALUES ($1, $2, $3, $4, 'phone', TRUE, FALSE, $5, $6, NOW(), NOW())`,
      [newId, cleanName, normalizedPhone, cleanEmail, role, params.organizationName?.trim() || null]
    );

    await writeAuditLog(tx, {
      actorUserId: newId,
      entityType: 'user',
      entityId: newId,
      action: 'user_registered_phone',
      newState: { phone: normalizedPhone, role },
    });

    await createNotification(tx, {
      userId: newId,
      title: 'Welcome to LocalHost Jayanagar!',
      message: 'Your mobile number is verified. You can now book seats, recurring room blocks, or weekend events.',
    });

    const createdRes = await tx.query<DbUserRow>(`SELECT * FROM users WHERE id = $1`, [newId]);
    return buildAuthResult(createdRes.rows[0], true);
  });
}

export async function linkPhoneNumberToUser(
  db: DbAdapter,
  params: { userId: string; phone: string; otp: string }
) {
  const normalizedPhone = normalizePhoneNumber(params.phone);

  return db.withTransaction(async (tx) => {
    await consumeAndValidateOtp(tx, normalizedPhone, params.otp, 'phone_link');

    const conflict = await tx.query<{ id: string }>(
      `SELECT id FROM users WHERE phone = $1 AND id <> $2`,
      [normalizedPhone, params.userId]
    );
    if (conflict.rowCount > 0) {
      throw new AppError(409, 'PHONE_EXISTS', 'This mobile number is already linked to another LocalHost account');
    }

    await tx.query(
      `UPDATE users SET phone = $1, phone_verified = TRUE, updated_at = NOW() WHERE id = $2`,
      [normalizedPhone, params.userId]
    );

    const updatedRes = await tx.query<DbUserRow>(`SELECT * FROM users WHERE id = $1`, [params.userId]);
    if (updatedRes.rowCount === 0) {
      throw new AppError(404, 'USER_NOT_FOUND', 'User not found');
    }
    return formatUserResponse(updatedRes.rows[0]);
  });
}

export async function authenticateWithGoogle(
  db: DbAdapter,
  params: {
    credential?: string;
    demoProfile?: {
      email: string;
      fullName: string;
      avatarUrl?: string;
      sub?: string;
    };
    role?: PublicUserRole;
    organizationName?: string;
    phone?: string;
  },
  googleVerifier: (idToken: string, clientId: string) => Promise<VerifiedGoogleProfile> = verifyGoogleIdToken
) {
  let profile: VerifiedGoogleProfile;

  if (env.googleClientId) {
    if (!params.credential) {
      throw new AppError(400, 'GOOGLE_CREDENTIAL_REQUIRED', 'Google ID token credential is required');
    }
    profile = await googleVerifier(params.credential, env.googleClientId);
  } else if (env.allowDemoGoogle && params.demoProfile) {
    const cleanEmail = params.demoProfile.email.trim().toLowerCase();
    profile = {
      sub: params.demoProfile.sub ?? `demo_google_${crypto.createHash('sha256').update(cleanEmail).digest('hex').slice(0, 20)}`,
      email: cleanEmail,
      emailVerified: true,
      fullName: params.demoProfile.fullName.trim(),
      avatarUrl: params.demoProfile.avatarUrl ?? null,
    };
  } else if (params.credential && env.allowDemoGoogle) {
    // Allow unverified JWT decode ONLY if explicitly testing without GOOGLE_CLIENT_ID? No: reject malformed unless demoProfile used.
    throw new AppError(400, 'GOOGLE_NOT_CONFIGURED', 'Set GOOGLE_CLIENT_ID on the server or provide demoProfile in dev mode');
  } else {
    throw new AppError(503, 'GOOGLE_NOT_CONFIGURED', 'Google Sign-In is not configured on this server');
  }

  const normalizedPhone = params.phone?.trim() ? normalizePhoneNumber(params.phone) : null;

  return db.withTransaction(async (tx) => {
    // 1. Existing account matched by immutable Google subject ID
    let userRes = await tx.query<DbUserRow>(`SELECT * FROM users WHERE google_sub = $1`, [profile.sub]);

    // 2. Link by verified email if user previously signed up via email or phone
    if (userRes.rowCount === 0) {
      const byEmail = await tx.query<DbUserRow>(`SELECT * FROM users WHERE LOWER(email) = $1`, [profile.email]);
      if (byEmail.rowCount > 0) {
        const existing = byEmail.rows[0];
        await tx.query(
          `UPDATE users
           SET google_sub = $1,
               avatar_url = COALESCE($2, avatar_url),
               auth_provider = CASE WHEN auth_provider = 'local' THEN 'google' ELSE auth_provider END,
               email_verified = TRUE,
               last_login_at = NOW(),
               updated_at = NOW()
           WHERE id = $3`,
          [profile.sub, profile.avatarUrl, existing.id]
        );
        userRes = await tx.query<DbUserRow>(`SELECT * FROM users WHERE id = $1`, [existing.id]);
      }
    }

    if (userRes.rowCount > 0) {
      const existing = userRes.rows[0];
      if (existing.role === 'admin' && !env.googleClientId) {
        throw new AppError(
          403,
          'ADMIN_PASSWORD_REQUIRED',
          'Administrator accounts must sign in with email and password.'
        );
      }
      await tx.query(
        `UPDATE users
         SET avatar_url = COALESCE($1, avatar_url),
             email_verified = TRUE,
             last_login_at = NOW(),
             updated_at = NOW()
         WHERE id = $2`,
        [profile.avatarUrl, existing.id]
      );
      const refreshed = await tx.query<DbUserRow>(`SELECT * FROM users WHERE id = $1`, [existing.id]);
      return buildAuthResult(refreshed.rows[0], false);
    }

    // 3. Brand new user via Google Sign-Up
    if (normalizedPhone) {
      const phoneOwner = await tx.query(`SELECT id FROM users WHERE phone = $1`, [normalizedPhone]);
      if (phoneOwner.rowCount > 0) {
        throw new AppError(409, 'PHONE_EXISTS', 'This mobile number is already linked to another account');
      }
    }

    const newId = uuidv4();
    const role: PublicUserRole = params.role ?? 'student';
    await tx.query(
      `INSERT INTO users (
        id, full_name, phone, email, auth_provider, google_sub, avatar_url,
        phone_verified, email_verified, role, organization_name, last_login_at, updated_at
      ) VALUES ($1, $2, $3, $4, 'google', $5, $6, FALSE, TRUE, $7, $8, NOW(), NOW())`,
      [
        newId,
        profile.fullName,
        normalizedPhone,
        profile.email,
        profile.sub,
        profile.avatarUrl,
        role,
        params.organizationName?.trim() || null,
      ]
    );

    await writeAuditLog(tx, {
      actorUserId: newId,
      entityType: 'user',
      entityId: newId,
      action: 'user_registered_google',
      newState: { email: profile.email, role },
    });

    await createNotification(tx, {
      userId: newId,
      title: 'Welcome to LocalHost Jayanagar!',
      message: 'Signed in with Google. You can reserve study seats, rooms, weekend events, and Karnataka meals.',
    });

    const created = await tx.query<DbUserRow>(`SELECT * FROM users WHERE id = $1`, [newId]);
    return buildAuthResult(created.rows[0], true);
  });
}

export async function registerWithEmailPassword(
  db: DbAdapter,
  params: {
    fullName: string;
    email: string;
    phone?: string;
    password: string;
    role: PublicUserRole;
    organizationName?: string;
  }
) {
  const email = params.email.trim().toLowerCase();
  const normalizedPhone = params.phone?.trim() ? normalizePhoneNumber(params.phone) : null;

  return db.withTransaction(async (tx) => {
    const existingEmail = await tx.query(`SELECT id FROM users WHERE LOWER(email) = $1`, [email]);
    if (existingEmail.rowCount > 0) {
      throw new AppError(409, 'EMAIL_EXISTS', 'An account with this email already exists');
    }

    if (normalizedPhone) {
      const existingPhone = await tx.query(`SELECT id FROM users WHERE phone = $1`, [normalizedPhone]);
      if (existingPhone.rowCount > 0) {
        throw new AppError(409, 'PHONE_EXISTS', 'An account with this mobile number already exists');
      }
    }

    const hash = await bcrypt.hash(params.password, 8);
    const id = uuidv4();
    await tx.query(
      `INSERT INTO users (
        id, full_name, email, phone, password_hash, auth_provider,
        phone_verified, email_verified, role, organization_name, last_login_at, updated_at
      ) VALUES ($1, $2, $3, $4, $5, 'email', FALSE, FALSE, $6, $7, NOW(), NOW())`,
      [id, params.fullName.trim(), email, normalizedPhone, hash, params.role, params.organizationName?.trim() || null]
    );

    const created = await tx.query<DbUserRow>(`SELECT * FROM users WHERE id = $1`, [id]);
    return buildAuthResult(created.rows[0], true);
  });
}

export async function loginWithEmailPassword(
  db: DbAdapter,
  params: { email: string; password: string }
) {
  const email = params.email.trim().toLowerCase();
  const userRes = await db.query<DbUserRow>(`SELECT * FROM users WHERE LOWER(email) = $1`, [email]);
  if (userRes.rowCount === 0) {
    throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password');
  }
  const u = userRes.rows[0];
  if (!u.password_hash) {
    throw new AppError(
      401,
      'PASSWORD_NOT_SET',
      `This account uses ${u.auth_provider === 'google' ? 'Google Sign-In' : 'Phone OTP'}. Please sign in with that method.`
    );
  }
  const ok = await bcrypt.compare(params.password, u.password_hash);
  if (!ok) {
    throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password');
  }

  await db.query(`UPDATE users SET last_login_at = NOW(), updated_at = NOW() WHERE id = $1`, [u.id]);
  return buildAuthResult(u, false);
}
