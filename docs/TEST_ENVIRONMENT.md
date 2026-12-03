# StemUp Test & Demo Environment Setup Guide

This document describes the free-tier test and demo environment configured for the StemUp Booking Platform, the verified test results, known caveats, and how to transition to the company's production accounts later.

> **Security notice:** Never commit `.env` files, database connection strings, JWT secrets, admin passwords, or payment API keys to this public repository.

---

## 1. Services & Account Ownership

| Component | Service / Mode | Plan / Cost | Account Owner (Email) | Purpose |
| :--- | :--- | :--- | :--- | :--- |
| **PostgreSQL Database** | Neon Serverless Postgres (`ap-southeast-1`, Asia Pacific Singapore) | Free plan (no credit card) | `amoghb128@gmail.com` | Project `stemup-demo` with default database (`neondb`) for the running demo app, plus a second database (`stemup-test`) reserved exclusively for destructive automated integration tests. |
| **Payments (Active Test Setup)** | StemUp Built-in Local Sandbox Gateway | Free / Built-in | N/A (local server) | Simulates checkout initiation, HMAC-signed payment completion/failure, and verification without real money or external merchant onboarding. |
| **Payments (Optional / Production Path)** | Razorpay (Test Mode or Live Mode) | Free Test Mode (requires PAN during Indian merchant onboarding) | Pending company/owner onboarding | During initial setup on Razorpay India, onboarding required Business or Personal PAN before provisioning Dashboard/Test API key access, so the local sandbox gateway was selected for the initial test environment. |

---

## 2. Step-by-Step Recreation Guide

### Step 1: Clone and Install Dependencies
```bash
git clone https://github.com/manasprashant06-ux/STEMUP.git
cd STEMUP
npm run install:all
```

### Step 2: Provision Free PostgreSQL Databases on Neon
1. Sign up or log in at the Neon Console using the free plan (no credit card required).
2. Create a project named `stemup-demo` in **AWS Asia Pacific (Singapore)** (`ap-southeast-1`) or the closest Asia Pacific region.
3. Copy the pooled PostgreSQL connection string for the default database (`neondb`) with SSL enabled (`sslmode=require`). This is used for `DATABASE_URL`.
4. Inside the same project, create a **second database** (or branch) named `stemup-test`. Copy its separate connection string for `TEST_DATABASE_URL`.
   - **Important:** Never point `TEST_DATABASE_URL` at the demo database (`neondb`), because the integration test suite runs `DROP SCHEMA public CASCADE; CREATE SCHEMA public;` before executing tests.

### Step 3: Payment Provider Configuration
- **Option A — Built-in Sandbox Gateway (currently active):**
  - No external account or PAN/KYC is needed. Set `PAYMENT_PROVIDER` to `test` (requires `NODE_ENV` set to `development`).
- **Option B — Razorpay Test Mode (when an onboarded Razorpay account is available):**
  1. Log in to the Razorpay Dashboard and confirm the top toggle is set to **TEST MODE** (do not switch to Live Mode for test setups).
  2. Navigate to **Account & Settings → API Keys → Generate Test Key**.
  3. Save the Test Key ID and Test Key Secret into `.env`, and set `PAYMENT_PROVIDER` to `razorpay`. Leave `RAZORPAY_WEBHOOK_SECRET` empty for local `localhost` testing unless using a public HTTPS tunnel.

### Step 4: Configure Local `.env`
Copy `.env.example` to `.env` in the repository root and set the required variables listed in Section 3. Generate a strong `JWT_SECRET` locally with:
```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

### Step 5: Build, Test, and Start Locally
```bash
# Run isolated unit tests (see Section 4 note if DATABASE_URL is present in .env)
npm test

# Run PostgreSQL integration tests against the dedicated stemup-test database
TEST_DATABASE_URL="<stemup-test connection string>" npm test

# Build server and client
npm run build

# Start production-built server serving http://localhost:4000
npm start
```

---

## 3. Required `.env` Variables (Names Only)

Configure these keys in your local `.env` (never commit values):

- `PORT` (e.g., `4000`)
- `NODE_ENV` (`development` for test/demo)
- `DEMO_MODE` (`true` for demo OTP & role logins; `false` in production)
- `JWT_SECRET` (random 48-byte hex string)
- `DATABASE_URL` (Neon `stemup-demo` / `neondb` connection string)
- `PAYMENT_PROVIDER` (`test` for built-in sandbox, or `razorpay` when Razorpay keys are configured)
- `RAZORPAY_KEY_ID` (empty when using `test`; Test/Live Key ID when using `razorpay`)
- `RAZORPAY_KEY_SECRET` (empty when using `test`; Test/Live Key Secret when using `razorpay`)
- `RAZORPAY_WEBHOOK_SECRET` (empty locally; webhook secret in production)
- `ADMIN_EMAIL` (email for bootstrapped admin account)
- `ADMIN_PASSWORD` (at least 12 characters; bootstrapped on server startup)
- `ADMIN_PHONE` (optional)

---

## 4. Verification Results & Observed Issues

### Automated Tests (Vitest)
All **4 test files / 35 tests passed** when executed sequentially (`vitest run --pool=forks --poolOptions.forks.singleFork`) with `TEST_DATABASE_URL` pointing to Neon `stemup-test`:
- `tests/booking.test.ts`: **16 / 16 passed** (weekday/weekend bookings, seat locking, concurrency `409` conflicts, institutional recurring bookings, full-room blocking, food pre-ordering, blackouts, hold expiry, cancellations/refunds)
- `tests/security.test.ts`: **13 / 13 passed** (signature verification, authorization guards, rate limits, past-date rejection, webhook idempotency, DB exclusion constraints)
- `tests/auth.test.ts`: **3 / 3 passed** (phone OTP normalization/verification, Google RS256 JWKS verification, mobile linking)
- `tests/postgres.integration.test.ts` (against Neon `stemup-test`): **3 / 3 passed** (`PG-01` 10-way concurrent seat hold, `PG-02` `booking_seats_no_overlap` exclusion constraint, `PG-03` end-to-end payment verify confirmation)

### Live Application Verification (`http://localhost:4000` on Neon `stemup-demo`)
- **Demo Sign-In & Weekday Seat Booking + Sandbox Checkout:** Signed in as demo student (`Ananya Rao`), booked Seat `B2` for `2026-12-04 10:00–12:00 IST` with `1× Ragi Mudde & Soppu Saaru Meal`, completed sandbox checkout (₹319), and verified status updated to **Confirmed & Paid** (`SU-2026-280499`) with available seats reduced `48 → 47`.
- **Standalone Food Order (`/food`):** Added `1× Neer Majjige` (₹35) to `SU-2026-280499` (`POST /api/food/orders` → HTTP 201), updating total to ₹354.
- **Institutional Room Request (`/book-room`):** Submitted full 48-seat room request (`SU-2026-638762`, status `pending_approval`).
- **Weekend Event Request (`/events`):** Confirmed conflict detection returns HTTP 409 on occupied slots, and submitted `Bengaluru AI Systems Meetup` (`SU-2026-282990`, status `pending_approval`).
- **Admin Dashboard (`/admin`) & Server Restart Persistence:** Bootstrapped `ADMIN_EMAIL` / `ADMIN_PASSWORD`, restarted `npm start`, signed in as admin, verified Overview, Bookings & Approvals, Schedule Blackouts, Pricing Rules, Food & Kitchen, and Audit Trail tabs loaded with 0 console/network errors, and confirmed `SU-2026-280499`, `SU-2026-638762`, and `SU-2026-282990` persisted in Neon across the server restart.

### Issues & Caveats Found
1. **Unit tests read `DATABASE_URL` from `.env`:** `server/src/config/env.ts` loads `../.env` on startup, and `server/src/db/client.ts` falls back to `env.databaseUrl` whenever `createDbAdapter({ pgliteDir: 'memory://' })` is called without an explicit `databaseUrl`. As a result, running `npm test` while `DATABASE_URL` is active in `.env` routes the PGlite unit test suites against `DATABASE_URL` concurrently, causing schema race errors (`duplicate key value violates unique constraint "pg_type_typname_nsp_index"`, `deadlock detected`). Workaround: temporarily comment out `DATABASE_URL` in `.env` while running `npm test` (with `TEST_DATABASE_URL` set for `postgres.integration.test.ts`), then restore `DATABASE_URL` before `npm start`.
2. **Vitest multi-worker virtual memory usage on Windows:** Running all 4 Vitest suites with default parallel workers hit `VirtualAlloc failed` / `Fatal process out of memory: Zone` on an 8 GB RAM Windows host with low free commit memory. Running Vitest sequentially (`--pool=forks --poolOptions.forks.singleFork`) resolved the issue cleanly.
3. **Admin sign-in in `DEMO_MODE`:** By design, `DEMO_MODE=true` does not provide a one-click Demo Admin button and blocks OTP login for admin accounts (`HTTP 403`). Set `ADMIN_EMAIL` and `ADMIN_PASSWORD` (12+ chars) in `.env` so the server bootstraps an email/password admin account on startup.
4. **Razorpay India PAN onboarding gate:** New Indian Razorpay signups require Business or Personal PAN on the onboarding flow before Dashboard/Test Mode API key generation is unlocked.
5. **Minor `/food` UI hydration flicker:** On initial load of `/food`, the UI briefly flashes `"No active bookings found for your account"` before client auth hydration completes.

---

## 5. Switching to the Company's Production Accounts Later

When handing over or deploying to production for the company:

1. **Database (`DATABASE_URL`):** Provision the company's managed PostgreSQL database and replace `DATABASE_URL` with the production connection string (never reuse `stemup-demo` or `stemup-test`).
2. **Payments (`RAZORPAY_*`):**
   - Complete KYC on the company's Razorpay account, switch to **Live Mode**, and generate live API keys.
   - Set `PAYMENT_PROVIDER` to `razorpay`.
   - Set `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET` to the live credentials.
   - Configure a Razorpay Webhook pointing to `https://<your-domain>/api/payments/webhook` and set `RAZORPAY_WEBHOOK_SECRET`.
3. **Production Security & Mode Flags:**
   - Set `NODE_ENV` to `production`.
   - Set `DEMO_MODE` to `false` (note: the server refuses to boot if `DEMO_MODE` is enabled in production).
   - Generate a **brand-new** `JWT_SECRET` (at least 32 characters).
   - Set company `ADMIN_EMAIL`, a strong `ADMIN_PASSWORD` (at least 12 characters), and `ADMIN_PHONE`.
   - Set `CORS_ORIGINS` (and `GOOGLE_CLIENT_ID` / `SMS_PROVIDER` when configured) to match the production domain.
4. **Verify & Deploy:** Run `npm run build` and verify `/api/health` plus a live test booking/admin login against the production environment.
