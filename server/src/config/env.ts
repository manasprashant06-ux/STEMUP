import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

function loadEnvFileIfPresent(): void {
  const candidates = [
    path.resolve(process.cwd(), '.env'),
    path.resolve(process.cwd(), '..', '.env'),
    path.resolve(process.cwd(), 'server', '.env'),
  ];
  for (const filePath of candidates) {
    if (!fs.existsSync(filePath)) continue;
    const raw = fs.readFileSync(filePath, 'utf8');
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eq = trimmed.indexOf('=');
      if (eq <= 0) continue;
      const key = trimmed.slice(0, eq).trim();
      let val = trimmed.slice(eq + 1).trim();
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1);
      }
      if (!process.env[key]) {
        process.env[key] = val;
      }
    }
  }
}

loadEnvFileIfPresent();

function resolveDefaultPgliteDir(): string {
  if (process.env.PGLITE_DIR) return process.env.PGLITE_DIR;
  // OneDrive reparse points on Windows interfere with PGlite WASM filesystem initialization
  if (/onedrive/i.test(process.cwd())) {
    return path.join(os.homedir(), '.stemup-booking', 'stemup-pg');
  }
  return './data/stemup-pg';
}

const nodeEnv = process.env.NODE_ENV ?? 'development';
const isProduction = nodeEnv === 'production';
const isTest = nodeEnv === 'test' || process.env.VITEST === 'true';

const KNOWN_WEAK_SECRETS = new Set(['', 'stemup-jayanagar-secret-key-2026', 'change-me', 'changeme']);

function resolveJwtSecret(): string {
  const raw = process.env.JWT_SECRET ?? '';
  if (isProduction && (KNOWN_WEAK_SECRETS.has(raw) || raw.length < 32)) {
    throw new Error('JWT_SECRET must be set to a random value of at least 32 characters in production.');
  }
  if (!raw || KNOWN_WEAK_SECRETS.has(raw)) {
    if (!isTest) {
      console.warn('[StemUp] JWT_SECRET is not set; using an insecure development-only secret.');
    }
    return 'dev-only-insecure-jwt-secret-do-not-use-in-production';
  }
  return raw;
}

// Demo conveniences (OTP shown on screen, Google sign-in without a real Google account,
// one-click demo accounts) are OFF unless DEMO_MODE=true. They can never be enabled in production.
const demoMode = !isProduction && (process.env.DEMO_MODE === 'true' || isTest);
if (isProduction && process.env.DEMO_MODE === 'true') {
  throw new Error('DEMO_MODE cannot be enabled when NODE_ENV=production.');
}

const razorpayKeyId = process.env.RAZORPAY_KEY_ID ?? '';
const razorpayKeySecret = process.env.RAZORPAY_KEY_SECRET ?? '';

function resolvePaymentProvider(): 'razorpay' | 'test' | 'disabled' {
  const requested = (process.env.PAYMENT_PROVIDER ?? '').toLowerCase();
  if (requested === 'razorpay' || (!requested && razorpayKeyId && razorpayKeySecret)) {
    if (!razorpayKeyId || !razorpayKeySecret) {
      throw new Error('PAYMENT_PROVIDER=razorpay requires RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET.');
    }
    return 'razorpay';
  }
  if (requested === 'test' || (!requested && (isTest || !isProduction))) {
    if (isProduction) {
      throw new Error('PAYMENT_PROVIDER=test (sandbox gateway) cannot be used when NODE_ENV=production.');
    }
    return 'test';
  }
  return 'disabled';
}

export const env = {
  port: Number(process.env.PORT ?? 4000),
  jwtSecret: resolveJwtSecret(),
  databaseUrl: process.env.DATABASE_URL ?? '',
  pgliteDir: resolveDefaultPgliteDir(),
  timezone: 'Asia/Kolkata',
  nodeEnv,
  isProduction,
  isTest,
  demoMode,
  googleClientId: process.env.GOOGLE_CLIENT_ID ?? '',
  allowDemoOtp: demoMode,
  allowDemoGoogle: demoMode && !process.env.GOOGLE_CLIENT_ID,
  smsProvider: process.env.SMS_PROVIDER ?? '',
  corsOrigins: (process.env.CORS_ORIGINS ?? '')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean),
  // Demo accounts use a published password, so they are never seeded in production.
  seedDemoData: !isProduction && (process.env.SEED_DEMO_DATA ? process.env.SEED_DEMO_DATA === 'true' : demoMode),
  seedMinimal: process.env.SEED_MINIMAL === 'true',
  adminBootstrap: {
    email: process.env.ADMIN_EMAIL ?? '',
    password: process.env.ADMIN_PASSWORD ?? '',
    phone: process.env.ADMIN_PHONE ?? '',
    fullName: process.env.ADMIN_NAME ?? 'StemUp Administrator',
  },
  payments: {
    provider: resolvePaymentProvider(),
    razorpayKeyId,
    razorpayKeySecret,
    razorpayWebhookSecret: process.env.RAZORPAY_WEBHOOK_SECRET ?? '',
    // Used only by the local sandbox gateway to sign simulated gateway responses.
    testGatewaySecret: process.env.TEST_GATEWAY_SECRET ?? 'stemup-local-sandbox-gateway',
  },
  rateLimits: {
    enabled: process.env.DISABLE_RATE_LIMITS !== 'true' && !isTest,
  },
  gemini: {
    apiKey: process.env.GEMINI_API_KEY ?? '',
    model: process.env.GEMINI_MODEL ?? 'gemini-3.5-flash-lite',
  },
};
