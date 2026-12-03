# StemUp — Implementation Roadmap (`IMPLEMENTATION_ROADMAP.md`)

Last updated: 3 December 2026 (after the audit in `PROJECT_AUDIT.md`; feature IDs added).

Each task carries its feature ID from [`FEATURES.md`](./FEATURES.md) (for example `PAY-07`). Use the ID for branch names, pull request titles and commit trailers — see [`CONTRIBUTING.md`](./CONTRIBUTING.md).
Statuses: **DONE** (implemented and tested) · **IN PROGRESS** · **PARKED** (started on a branch, paused on purpose) · **TODO** · **BLOCKED** (needs something from StemUp).
Priority: **P0** must ship before any public launch · **P1** launch scope · **P2** soon after · **P3** later.

Guiding rules: build on the existing Express + PostgreSQL + React code; do not rebuild what works; every task ships with tests.

---

## Phase 1 — Fix existing issues and stabilize  ✅ core items DONE

| # | Task | Existing status | Required changes | Deps | Pri | Acceptance criteria | Tests | Status |
|---|---|---|---|---|---|---|---|---|
| 1.1 | `PAY-01` Server-verified payments | BROKEN (client sent `outcome: success`) | Removed `/payments/callback`. New `/payments/initiate` (server-computed amount, gateway order), `/payments/verify` (HMAC signature), `/payments/failed`, `/payments/webhook` (raw-body signature), sandbox gateway for dev only | — | P0 | No API call without a valid gateway signature can confirm a booking | SEC-01, 02, 03, 09; TC-01…13 | **DONE** |
| 1.2 | `PAY-01` Ownership + status checks on payment | BROKEN | Only the booking owner can pay; only `awaiting_payment`/`approved` (or balance after deposit) are payable | 1.1 | P0 | Paying another user's or a pending request → 403/400 | SEC-02, SEC-04 | **DONE** |
| 1.3 | `PAY-05` Late payments after hold expiry | Not handled | Expire holds inside settlement; record money, flag `late_payment_requires_refund`, never re-confirm released seats | 1.1 | P0 | Booking stays `expired`; audit row written | SEC-11 | **DONE** |
| 1.4 | `PAY-04` Deposit + balance payments | PARTIAL | Amount due = total − paid; `deposit_paid` → balance payable → `paid` | 1.1 | P1 | Deposit ₹4,000 then balance ₹8,000 on ₹12,000 | SEC-10 | **DONE** |
| 1.5 | `AUTH-05` Gate demo auth | BROKEN (on by default) | `DEMO_MODE=true` required (refused in production); random OTP, stored as HMAC; OTP refused if no SMS provider; demo OTP/Google can never sign in an admin | — | P0 | Admin session impossible via OTP/demo Google | SEC-05, SEC-06; TC-17…19 | **DONE** |
| 1.6 | `AUTH-06` Remove admin backdoor | BROKEN | Admin removed from client demo list & bundle; demo data seeded only in demo mode and never in production; admin created from `ADMIN_EMAIL`/`ADMIN_PASSWORD`; logged-out form submits no longer auto-login as demo users | 1.5 | P0 | `admin@stemup.in` absent from built JS; fresh DB has no demo users | SEC-12 + bundle grep | **DONE** |
| 1.7 | `PLAT-02` JWT secret | High risk | Boot fails in production without a ≥32-char secret; weak default removed from `.env.example` | — | P0 | Production start without secret exits with error | manual | **DONE** |
| 1.8 | `PLAT-01` Rate limiting, headers, CORS | Missing | `express-rate-limit` (auth 20/15 min, OTP 5/h per IP+phone, API 300/min), `helmet` with CSP allowing Razorpay/Google, CORS allow-list via `CORS_ORIGINS` | — | P0 | 6th OTP request in an hour → 429 | SEC-08 | **DONE** |
| 1.9 | `CORE-02` Reject past bookings | BROKEN | `START_IN_PAST` rule (15-min grace) | — | P1 | Past slot → 400 | SEC-07 | **DONE** |
| 1.10 | `UI-01` Mobile overflow on Book-a-Seat | BROKEN | `min-w-0` on grid columns | — | P1 | `scrollWidth` = 390 at 390 px | Playwright check | **DONE** |
| 1.11 | `SEAT-01` Seat-button accessibility | NEEDS IMPROVEMENT | `aria-label`, `aria-pressed` | — | P1 | Screen reader announces seat + state | manual | **DONE** |
| 1.12 | `PLAT-05` Git repository + CI | Missing | `git init`, `.gitignore` (node_modules, dist, data, .env), GitHub Actions: `npm ci`, tests, builds, Postgres service running `TEST_DATABASE_URL` suite | — | P0 | Green pipeline on every push | CI | TODO (Git repository done; CI not started) |
| 1.13 | `PLAT-06` Docker Compose | Missing | `api` + `postgres:16` services, healthcheck, volume | 1.12 | P1 | `docker compose up` serves app on :4000 | smoke test | TODO |

## Phase 2 — Database and booking architecture

| # | Task | Existing | Required changes | Deps | Pri | Acceptance | Tests | Status |
|---|---|---|---|---|---|---|---|---|
| 2.1 | `CORE-04` DB-level no-overlap guarantee | App-level only | `btree_gist` `EXCLUDE (seat_id =, reserved_range &&) WHERE is_active` on `booking_seats`, kept in sync by triggers; 23P01 → 409 | — | P0 | Direct SQL cannot double-book a seat | SEC-13, PG-01, PG-02 | **DONE** |
| 2.2 | `PLAT-03` Real-PostgreSQL test suite | Missing | `tests/postgres.integration.test.ts` (10 concurrent requests, constraint present, pay flow) | 2.1 | P0 | Passes against Postgres 16 | PG-01…03 | **DONE** (run in CI → 1.12) |
| 2.3 | `PLAT-07` Versioned migrations | Single DDL at boot | Introduce numbered SQL migrations (or Prisma Migrate with raw SQL for constraints/triggers) + `schema_migrations` table | 1.12 | P1 | Fresh and upgraded DBs identical | migration test | TODO |
| 2.4 | `CORE-07` Configurable seat layout | Fixed 6×8 grid | Add `pos_x, pos_y, rotation, label` to `seats` (Seatsurfing pattern); render map from data; admin editor | **StemUp to confirm the physical arrangement** | P1 | Layout matches the real room; still exactly 48 active seats | unit + visual | BLOCKED |
| 2.5 | `CORE-08` Rule-chain validation | Single function | LibreBooking-style ordered rules with codes | — | P2 | Each rule unit-tested | unit | TODO |
| 2.6 | `CORE-09` Read-path performance | N+1 in `listUserBookings`; write inside availability read | Single aggregated query; move hold expiry to sweeper + settlement only | — | P2 | ≤3 queries for "My bookings" | integration | TODO |

## Phase 3 — Individual seat booking & payments

| # | Task | Existing | Required changes | Deps | Pri | Acceptance | Tests | Status |
|---|---|---|---|---|---|---|---|---|
| 3.1 | `PAY-09` Razorpay live/test keys | Code ready | StemUp creates Razorpay account; set `RAZORPAY_KEY_ID/SECRET/WEBHOOK_SECRET`; configure webhook URL | Razorpay KYC | P0 | Test-mode UPI + card payment confirms booking via checkout and webhook | manual test-mode run + SEC-09 | BLOCKED (credentials) |
| 3.2 | `PAY-07` Executed refunds | Amount recorded only | `refunds` table; call Razorpay Refunds API on cancellation; webhook `refund.processed` | 3.1 | P1 | Refund visible in Razorpay and in booking history | integration (mocked gateway) | TODO |
| 3.3 | `PAY-08` Invoices / receipts | Invoice number only | PDF/HTML receipt with GST fields | 3.1 | P2 | Downloadable receipt per payment | snapshot | TODO |
| 3.4 | `SEAT-05` Booking modification | NOT IMPLEMENTED | Change time/seats within policy, re-price, pay difference or refund | 3.2 | P2 | Seats swap atomically | integration | TODO |

## Phase 4 — Institutional & recurring bookings

| # | Task | Existing | Required changes | Pri | Acceptance | Status |
|---|---|---|---|---|---|---|
| 4.1 | `AUTH-08` Role verification | Users self-assign `institution`/`organizer` | Role request → admin verification; enforce roles on `/institutional/*`, `/events/requests`; read role from DB (not stale JWT) | P1 | Unverified student cannot submit institutional request | TODO |
| 4.2 | `INST-04` Series edit scope | Cancel only | Cancel/modify this / future / all occurrences | P1 | Cancelling "future" frees only later dates | TODO |
| 4.3 | `INST-05` Provisional seat cleanup | — | When `hold_pending_approval` is switched off, release provisional seats | P2 | Constraint never blocks seats the UI shows free | TODO |

## Phase 5 — Weekend events

| # | Task | Existing | Required changes | Pri | Acceptance | Status |
|---|---|---|---|---|---|---|
| 5.1 | `EVT-04` Paid attendee tickets | Paid events register **without payment** | Registration order → Razorpay → ticket issued after verified payment (pretix pattern) | P1 | ₹199 ticket requires payment | TODO |
| 5.2 | `EVT-05` Check-in | Ticket codes exist | QR scan page for organizers/admin | P2 | Ticket can be checked in once | TODO |

## Phase 6 — Karnataka food pre-orders

| # | Task | Existing | Required changes | Pri | Acceptance | Status |
|---|---|---|---|---|---|---|
| 6.1 | `FOOD-03` Per-date inventory | One global counter that never resets | `food_daily_stock(item_id, date, quota, remaining)` | P1 | Ordering for Tuesday doesn't reduce Wednesday | TODO |
| 6.2 | `FOOD-04` Ordering cut-off & serving window | None | Admin-set cut-off (e.g. 9 pm previous day); serving time within booking window | P1 | Late orders rejected with clear message | TODO |

## Phase 7 — Admin dashboard

| # | Task | Pri | Status |
|---|---|---|---|
| 7.1 | `ADM-09` Calendar (day/week) view of seat occupancy | P1 | TODO |
| 7.2 | `ADM-10` Refund queue (incl. `late_payment_requires_refund`) | P1 | TODO |
| 7.3 | `ADM-08` Reports with date ranges + CSV export | P2 | TODO |
| 7.4 | `CORE-07` Seat layout editor (needs 2.4) | P1 | BLOCKED |

## Phase 8 — Cross-platform

| # | Task | Required changes | Pri | Acceptance | Status |
|---|---|---|---|---|---|
| 8.1 | `PLAT-08` Monorepo | npm workspaces: `apps/api` (current server), `apps/web` (current client), `packages/types`, `packages/validation` (shared Zod), `packages/api` (typed client + TanStack Query hooks), `packages/ui` (tokens) | P1 | Web + API build from root; no duplicated types | TODO |
| 8.2 | `UI-02` Design re-theme | Spec §16 palette (warm white, charcoal text, deep brown / muted blue / forest green accents), Manrope/Inter, semantic tokens in `packages/ui` | P1 | Token-only colours; WCAG AA contrast | PARKED (branch `feature/warm-white-redesign`) |
| 8.3 | `MOB-01` Expo app (Android + iOS) | Expo Router, bottom tabs, seat map, Razorpay React Native SDK, push via `expo-notifications`/FCM | P1 | Book + pay on a physical Android and iPhone | TODO |
| 8.4 | `UI-06` Next.js migration (web) | Evaluate after 8.1; SSR for Home/Events SEO | P3 | Lighthouse ≥ 90 mobile | TODO |

## Phase 9 — Security, performance, production readiness

| # | Task | Pri | Status |
|---|---|---|---|
| 9.1 | `AUTH-09` SMS OTP delivery (MSG91 / Twilio) behind `SMS_PROVIDER` | P1 | TODO |
| 9.2 | `AUTH-10` Password reset by email | P1 | TODO |
| 9.3 | `NOTIF-02` Email notifications (confirmation, reminders) | P1 | TODO |
| 9.4 | `PLAT-09` Structured logging, request IDs, error monitoring | P1 | TODO |
| 9.5 | `PLAT-10` Staging + production environments, backups, HTTPS | P0 | TODO |
| 9.6 | `UI-05` Route-level code splitting; responsive room images (WebP/AVIF) | P2 | TODO |
| 9.7 | `PLAT-11` E2E tests (Playwright) for the mandatory journeys | P1 | TODO |
| 9.8 | `PLAT-12` Upgrade vulnerable server dependencies (`zod`, `vitest`/`tinypool`, `esbuild`) | P1 | TODO |

---

## Next up (in order)

1. **Audit correctness gaps:** `EVT-04` paid tickets (5.1) → `FOOD-03` per-day stock (6.1) → `FOOD-04` ordering cut-off (6.2) → `AUTH-08` role verification (4.1).
2. **Dependency fixes (suggested):** `PLAT-12` (9.8).
3. **Automation:** `PLAT-05` CI (1.12) → `PLAT-06` Docker Compose (1.13).
4. **Cross-platform:** `PLAT-08` monorepo (8.1) → `MOB-01` Expo app (8.3).
5. **Design, once the features are complete:** `UI-02` warm-white redesign (8.2), resuming branch `feature/warm-white-redesign`.

Blocked on StemUp: `PAY-09` Razorpay keys (3.1, needs PAN/KYC) and `CORE-07` real seating arrangement (2.4).
