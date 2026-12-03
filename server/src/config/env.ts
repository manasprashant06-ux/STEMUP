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

export const env = {
  port: Number(process.env.PORT ?? 4000),
  jwtSecret: process.env.JWT_SECRET ?? 'stemup-jayanagar-secret-key-2026',
  databaseUrl: process.env.DATABASE_URL ?? '',
  pgliteDir: resolveDefaultPgliteDir(),
  timezone: 'Asia/Kolkata',
  nodeEnv: process.env.NODE_ENV ?? 'development',
  googleClientId: process.env.GOOGLE_CLIENT_ID ?? '',
  allowDemoOtp: process.env.ALLOW_DEMO_OTP ? process.env.ALLOW_DEMO_OTP === 'true' : (process.env.NODE_ENV ?? 'development') !== 'production',
  allowDemoGoogle: process.env.ALLOW_DEMO_GOOGLE
    ? process.env.ALLOW_DEMO_GOOGLE === 'true'
    : !process.env.GOOGLE_CLIENT_ID && (process.env.NODE_ENV ?? 'development') !== 'production',
};
