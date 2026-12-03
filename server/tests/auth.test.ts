import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { env } from '../src/config/env.js';
import { createDbAdapter, DbAdapter, runMigrations } from '../src/db/client.js';
import { seedDatabase } from '../src/db/seed.js';
import { clearGoogleJwksCacheForTests } from '../src/services/auth.js';

describe('StemUp Google & Phone Number Auth + Database Persistence', () => {
  let db: DbAdapter;
  let app: ReturnType<typeof createApp>;
  const origGoogleClientId = env.googleClientId;
  const origAllowDemoGoogle = env.allowDemoGoogle;

  beforeEach(async () => {
    db = await createDbAdapter({ pgliteDir: 'memory://' });
    await runMigrations(db);
    await seedDatabase(db, { minimal: true });
    app = createApp(db);
    clearGoogleJwksCacheForTests();
  });

  afterEach(async () => {
    env.googleClientId = origGoogleClientId;
    env.allowDemoGoogle = origAllowDemoGoogle;
    vi.restoreAllMocks();
    await db.close();
  });

  it('TC-17: Phone OTP normalizes numbers, enforces real OTP records + attempts, signs up new user, and signs in returning user', async () => {
    // 1. Cannot verify OTP without requesting one first
    const blindVerify = await request(app)
      .post('/api/auth/otp/verify')
      .send({ phone: '9845077777', otp: '123456', fullName: 'Darshan Shetty' });
    expect(blindVerify.status).toBe(401);

    // 2. Request OTP with 10-digit Indian format -> normalized to +91
    const reqRes = await request(app).post('/api/auth/otp/request').send({ phone: '9845077777' });
    expect(reqRes.status).toBe(200);
    expect(reqRes.body.normalizedPhone).toBe('+919845077777');
    expect(reqRes.body.isNewUser).toBe(true);

    // 3. Wrong OTP fails
    const badOtp = await request(app)
      .post('/api/auth/otp/verify')
      .send({ phone: '9845077777', otp: '000000', fullName: 'Darshan Shetty' });
    expect(badOtp.status).toBe(401);

    // 4. Valid OTP without fullName on new user is rejected
    const missingName = await request(app)
      .post('/api/auth/otp/verify')
      .send({ phone: '9845077777', otp: reqRes.body.demoOtp });
    expect(missingName.status).toBe(400);
    expect(missingName.body.error.code).toBe('FULL_NAME_REQUIRED');

    // 5. Valid OTP + signup profile creates DB user with auth_provider='phone' & phone_verified=true
    const signupRes = await request(app).post('/api/auth/otp/verify').send({
      phone: '9845077777',
      otp: reqRes.body.demoOtp,
      fullName: 'Darshan Shetty',
      role: 'professional',
      organizationName: 'Indiranagar Labs',
    });
    expect(signupRes.status).toBe(201);
    expect(signupRes.body.isNewUser).toBe(true);
    expect(signupRes.body.user.phone).toBe('+919845077777');
    expect(signupRes.body.user.authProvider).toBe('phone');
    expect(signupRes.body.user.phoneVerified).toBe(true);
    expect(signupRes.body.user.role).toBe('professional');

    // 6. Replaying consumed OTP fails
    const replayRes = await request(app)
      .post('/api/auth/otp/verify')
      .send({ phone: '+919845077777', otp: reqRes.body.demoOtp });
    expect(replayRes.status).toBe(401);

    // 7. Subsequent OTP request with leading 0 format resolves to same existing user
    const loginReq = await request(app).post('/api/auth/otp/request').send({ phone: '09845077777' });
    expect(loginReq.status).toBe(200);
    expect(loginReq.body.isNewUser).toBe(false);

    const loginVerify = await request(app)
      .post('/api/auth/otp/verify')
      .send({ phone: '09845077777', otp: loginReq.body.demoOtp });
    expect(loginVerify.status).toBe(200);
    expect(loginVerify.body.isNewUser).toBe(false);
    expect(loginVerify.body.user.id).toBe(signupRes.body.user.id);
  });

  it('TC-18: Google Sign-Up verifies RS256 Google ID tokens via JWKS, persists google_sub, and links existing email accounts', async () => {
    const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
    const publicJwk = publicKey.export({ format: 'jwk' });
    const kid = 'google-test-kid-1';
    const testClientId = '1234567890-stemuptest.apps.googleusercontent.com';

    env.googleClientId = testClientId;
    env.allowDemoGoogle = false;

    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        headers: new Headers({ 'cache-control': 'max-age=3600' }),
        json: async () => ({ keys: [{ ...publicJwk, kid, alg: 'RS256', use: 'sig' }] }),
      })) as unknown as typeof fetch
    );

    const makeGoogleToken = (claims: Record<string, unknown>) =>
      jwt.sign(claims, privateKey, {
        algorithm: 'RS256',
        keyid: kid,
        issuer: 'https://accounts.google.com',
        audience: testClientId,
        expiresIn: '10m',
      });

    // 1. New user Google signup
    const priyaToken = makeGoogleToken({
      sub: 'google-sub-priya-001',
      email: 'priya.hegde@gmail.com',
      email_verified: true,
      name: 'Priya Hegde',
      picture: 'https://lh3.googleusercontent.com/a/priya',
    });

    const signupRes = await request(app).post('/api/auth/google').send({
      credential: priyaToken,
      role: 'organizer',
      organizationName: 'Jayanagar Makers',
    });
    expect(signupRes.status).toBe(201);
    expect(signupRes.body.isNewUser).toBe(true);
    expect(signupRes.body.user.authProvider).toBe('google');
    expect(signupRes.body.user.email).toBe('priya.hegde@gmail.com');
    expect(signupRes.body.user.emailVerified).toBe(true);
    expect(signupRes.body.user.role).toBe('organizer');

    // 2. Returning Google login matches by google_sub
    const returningRes = await request(app).post('/api/auth/google').send({ credential: priyaToken });
    expect(returningRes.status).toBe(200);
    expect(returningRes.body.isNewUser).toBe(false);
    expect(returningRes.body.user.id).toBe(signupRes.body.user.id);

    // 3. Invalid audience token is rejected
    const badAudToken = jwt.sign(
      { sub: 'x', email: 'x@gmail.com', email_verified: true },
      privateKey,
      { algorithm: 'RS256', keyid: kid, issuer: 'https://accounts.google.com', audience: 'wrong-client-id' }
    );
    const badRes = await request(app).post('/api/auth/google').send({ credential: badAudToken });
    expect(badRes.status).toBe(401);

    // 4. Google login matching existing seeded email (ananya@student.in) links google_sub without duplicating user
    const ananyaGoogleToken = makeGoogleToken({
      sub: 'google-sub-ananya-linked',
      email: 'ananya@student.in',
      email_verified: true,
      name: 'Ananya Rao',
    });
    const linkedRes = await request(app).post('/api/auth/google').send({ credential: ananyaGoogleToken });
    expect(linkedRes.status).toBe(200);
    expect(linkedRes.body.isNewUser).toBe(false);
    expect(linkedRes.body.user.email).toBe('ananya@student.in');
  });

  it('TC-19: Google user in dev mode can sign up and link & verify a mobile number via OTP', async () => {
    env.googleClientId = '';
    env.allowDemoGoogle = true;

    const gRes = await request(app).post('/api/auth/google').send({
      demoProfile: { email: 'kiran.kumar@gmail.com', fullName: 'Kiran Kumar' },
      role: 'student',
    });
    expect(gRes.status).toBe(201);
    expect(gRes.body.user.phoneVerified).toBe(false);
    const token = gRes.body.token;

    // Request phone_link OTP
    const linkReq = await request(app)
      .post('/api/auth/otp/request')
      .send({ phone: '9900088888', purpose: 'phone_link' });
    expect(linkReq.status).toBe(200);

    // Link mobile number
    const linkRes = await request(app)
      .post('/api/auth/phone/link')
      .set('Authorization', `Bearer ${token}`)
      .send({ phone: '9900088888', otp: linkReq.body.demoOtp });
    expect(linkRes.status).toBe(200);
    expect(linkRes.body.user.phone).toBe('+919900088888');
    expect(linkRes.body.user.phoneVerified).toBe(true);

    // Attempting to link a phone already belonging to seeded student (+919845011111) fails with 409
    const conflictReq = await request(app)
      .post('/api/auth/otp/request')
      .send({ phone: '+919845011111', purpose: 'phone_link' });
    const conflictRes = await request(app)
      .post('/api/auth/phone/link')
      .set('Authorization', `Bearer ${token}`)
      .send({ phone: '+919845011111', otp: conflictReq.body.demoOtp });
    expect(conflictRes.status).toBe(409);
    expect(conflictRes.body.error.code).toBe('PHONE_EXISTS');
  });
});
