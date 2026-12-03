# StemUp — Existing Project Audit (`PROJECT_AUDIT.md`)

**Audit date:** 3 December 2026 · **Audited copy:** `Booking_App/` (no Git history present)
**Method:** full source read of `server/` and `client/`, clean `npm ci` of both packages on Linux, server test suite run, TypeScript check, production client build, live server run with browser screenshots at 1440 px and 390 px, plus targeted security probes written as automated tests.

Status legend: **COMPLETE** (implemented and verified) · **PARTIALLY COMPLETE** · **NOT IMPLEMENTED** · **BROKEN** · **NEEDS IMPROVEMENT**

---

## Executive summary

The earlier session built a working **single-app** booking system (Vite + React web client, Express + PostgreSQL API) with a genuinely solid core: one room, 48 seat records, a centralized availability engine that serializes writes, recurring institutional requests, weekend event requests, food pre-orders, an admin dashboard and 19 passing automated tests.

It is **not production-safe today**. Four verified defects allow anyone to confirm bookings without paying or to sign in as the administrator:

| # | Severity | Finding (verified by probe test) |
|---|---|---|
| S1 | Critical | `POST /api/payments/callback` trusts `outcome: "success"` sent by the browser. Any logged-in user can mark **any** booking (including someone else's) as paid and confirmed. |
| S2 | Critical | The same endpoint confirms bookings still in `pending_approval`, so an institution can bypass admin approval and pricing. |
| S3 | Critical | "Demo" auth is on whenever `NODE_ENV` ≠ `production` (the default for `npm start`): OTP is always `123456`, and demo Google sign-in accepts any email — both returned an **admin** session for `admin@stemup.in` / `+919845099999`. |
| S4 | Critical | Seeded admin account with password `StemUp@2026` is created on every fresh database, and the password ships in the public JS bundle behind a one-click "Quick Switch → Admin" button in the top bar. |
| S5 | High | Hard-coded fallback JWT secret (`stemup-jayanagar-secret-key-2026`), also present in `.env.example`. |
| S6 | High | No rate limiting on OTP request/verify or password login (8/8 rapid OTP requests accepted). |
| S7 | Medium | Bookings can be created for dates in the past. |
| S8 | Medium | `cors()` allows every origin; no security headers. |

Everything else is architecture and completeness work (no mobile apps, no Next.js/monorepo, no real payment gateway, no DB-level overlap constraint, food stock not per-day, paid event tickets not charged, light/dark design mismatch with the spec).

---

## 1. Current technology stack

| Layer | Spec preference | What exists | Verdict |
|---|---|---|---|
| Web frontend | Next.js (App Router), TS, Tailwind, TanStack Query | **Vite 6 + React 18 + React Router 7**, TS, Tailwind 3, `lucide-react`; hand-rolled `fetch` + `useEffect` state | NEEDS IMPROVEMENT (works; not Next.js, no query cache) |
| Mobile | Expo + React Native + Expo Router | None | NOT IMPLEMENTED |
| Monorepo / shared packages | `apps/*`, `packages/*` | Two sibling npm projects (`server/`, `client/`) + root scripts; types duplicated in `client/src/types` | NOT IMPLEMENTED |
| Backend | NestJS + TS | **Express 4 + TS**, Zod validation, layered routes → services | Suitable — keep (see §8) |
| Database | PostgreSQL + Prisma | **PostgreSQL via raw SQL**: `pg` pool when `DATABASE_URL` is set, otherwise embedded **PGlite** (WASM Postgres) on disk | Suitable; Prisma absent |
| Migrations | Prisma migrations | One idempotent `schema.sql` executed at boot (`CREATE … IF NOT EXISTS`, `ALTER … ADD COLUMN IF NOT EXISTS`) | NEEDS IMPROVEMENT |
| Auth | Supabase Auth or equivalent | Custom: JWT (7-day), bcrypt email/password, phone OTP (DB-stored codes, attempt limit), Google ID-token verification via JWKS | PARTIALLY COMPLETE (no SMS sender, no password reset) |
| Payments | Razorpay | Simulated only; no gateway SDK/API calls | BROKEN (see S1/S2) |
| Notifications | FCM, email, SMS | In-app `notifications` table only | PARTIALLY COMPLETE |
| Tests | Unit, integration, E2E | Vitest + Supertest integration tests (19) against in-memory PGlite | PARTIALLY COMPLETE |
| Infra | Docker, staging/prod | None (no Dockerfile, no CI, no Git) | NOT IMPLEMENTED |

## 2. Existing folder structure

```
Booking_App/
├── package.json            root convenience scripts (install:all, test, build, start)
├── .env.example            PORT, JWT_SECRET (hard-coded value), GOOGLE_CLIENT_ID
├── *.md                    8 docs from the first session (README, RESEARCH_NOTES, BOOKING_ARCHITECTURE, …)
├── data/stemup-pg/         PGlite on-disk database (local data; should not be committed)
├── server/
│   ├── src/app.ts, index.ts            Express app + boot (migrate → seed → listen, 60 s hold sweeper)
│   ├── src/config/env.ts               .env loader + config (OneDrive-aware PGlite path)
│   ├── src/db/{client.ts,schema.sql,seed.ts}
│   ├── src/middleware/auth.ts          JWT requireAuth / requireAdmin / optionalAuth
│   ├── src/routes/*.ts                 9 routers (auth, room, bookings, institutional, events, food, payments, notifications, admin)
│   ├── src/services/*.ts               availability, booking, institutional, events, catering, payment, auth, audit
│   └── tests/{booking,auth}.test.ts
└── client/
    ├── public/images/                  room-hero.jpg (actual room photo) + 3 illustrative SVGs
    └── src/{App.tsx, pages/*, components/*, context/AuthContext.tsx, lib/api.ts, types/index.ts}
```

Note: the room photo is `client/public/images/room-hero.jpg` (not `public/images/stemup-room-reference.png`). It is the actual StemUp room and is used as the hero image.

## 3. Completed features (verified)

| Feature | Evidence | Status |
|---|---|---|
| Single room + exactly 48 seat records (A1–F8) | `rooms.id CHECK (id = 1)`, `capacity CHECK (= 48)`, seeded 6×8 | COMPLETE |
| Centralized availability engine (seats, full-room, blackouts, buffers, holds) | `services/availability.ts`; TC-01…TC-10, TC-16 | COMPLETE |
| Concurrency: same final seat requested twice → exactly one succeeds | Transactions + `pg_advisory_xact_lock(1)` + SERIALIZABLE (pg) / in-process queue (PGlite); TC-04 | COMPLETE (app-level; see §9 for DB-level gap) |
| Full-room ↔ seat-level mutual conflict checks | TC-07, TC-09, TC-10 | COMPLETE |
| Recurring institutional requests, per-date conflict preview, skip-conflicting option | `services/institutional.ts`; TC-06 | COMPLETE |
| Admin approval with custom quotation & deposit; rejection | `routes/admin.ts`; TC-05, TC-08 | COMPLETE |
| Payment holds (15 min) + expiry sweep releasing seats | TC-14 | COMPLETE |
| Cancellation with capacity release and refund amount calc | TC-11 | COMPLETE (refund is recorded, not executed — see §5) |
| Admin blackouts | TC-16 | COMPLETE |
| Idempotent duplicate payment callbacks | TC-13 | COMPLETE (logic), but callback itself is insecure (S1) |
| Audit log for approvals, rejections, payments, cancellations, pricing | `services/audit.ts`, `audit_logs` | COMPLETE |
| Email/password auth, phone OTP verification logic with attempt limits, Google ID-token verification | TC-17…TC-19 | COMPLETE (logic) |
| Server type-check and production client build | `tsc --noEmit` clean; `vite build` 323 kB JS / 90 kB gzip | COMPLETE |

## 4. Partially implemented features

| Feature | What's missing | Status |
|---|---|---|
| Payments | No Razorpay order creation, no signature verification, no webhook, no real refunds; UI has "Simulate Decline" | PARTIALLY COMPLETE / BROKEN |
| Event deposits / milestones | Paying the deposit sets the booking `confirmed`; there is no path to collect the balance | PARTIALLY COMPLETE |
| Event attendee registration | Works for free events; paid tickets (e.g. ₹199) register **without payment** | PARTIALLY COMPLETE |
| Food pre-ordering | Works and is optional, but `daily_remaining` is one global counter (never resets, not per serving date); no ordering deadline; serving time not checked against the booking window | NEEDS IMPROVEMENT |
| Notifications | In-app only; no email/SMS/push; OTP is never actually sent by SMS | PARTIALLY COMPLETE |
| Role-based access | Admin routes enforced server-side; but any user can self-assign `institution`/`organizer` via `PATCH /auth/me`, and institutional/event endpoints don't check role | NEEDS IMPROVEMENT |
| Configurable seat layout | Seats are a fixed 6×8 grid with an aisle after column 4; no coordinates; not verified against the physical room | PARTIALLY COMPLETE |
| Reports | Revenue/utilisation endpoints exist; no date-range filters or export | PARTIALLY COMPLETE |
| Booking modification (change time/seats) | Only cancel; no modify | NOT IMPLEMENTED |

## 5. Missing features

Android/iOS apps · Next.js web app · shared monorepo packages · Prisma schema/migrations · Razorpay integration and webhooks · executed refunds · password reset · SMS/email/FCM delivery · waitlist · QR check-in scanning · Docker/Compose · CI · staging/production configs · E2E tests · per-date food inventory · admin seat-layout editor · booking modification · invoices as downloadable PDFs.

## 6. Broken features and errors

| ID | Issue | Reproduction | Status |
|---|---|---|---|
| S1 | Client-asserted payment success, no ownership check | Student creates booking; professional calls `/payments/callback {outcome:'success'}` → `200 confirmed` | BROKEN |
| S2 | Approval bypass | Institution submits request (`pending_approval`) then calls callback → `200 confirmed` | BROKEN |
| S3 | Demo OTP / demo Google active by default | `/auth/otp/verify {phone:+919845099999, otp:123456}` → admin token; `/auth/google {demoProfile:{email:'admin@stemup.in'}}` → admin token | BROKEN |
| S4 | Public admin backdoor | Top bar "Quick Switch: Admin" logs in with bundled password | BROKEN |
| S7 | Past-dated bookings accepted | `POST /bookings/individual` for 6 Jan 2025 → `201` | BROKEN |
| UI-1 | Horizontal overflow on mobile Book-a-Seat page | At 390 px, `scrollWidth` = 590 px; cards cut off on the right | BROKEN |
| — | No runtime errors observed; only external font requests failed in the sandbox | — | — |

## 7. Frontend design assessment — NEEDS IMPROVEMENT

* **Quality:** clean, consistent and above "college project" level; good information hierarchy on Home; the real room photo is used correctly; seat map shows screen position, aisle, legend, and per-seat `title`.
* **Divergence from spec §16:** the UI is a **dark charcoal theme with amber CTAs** (`#111214`, `#F59E0B`) and Space Grotesk. The spec asks for warm-white backgrounds, muted earthy/pastel surfaces, Deep Brown / Muted Blue / Forest Green accents and Manrope/Inter. A re-theme via semantic tokens is needed.
* No token layer: colours are inline Tailwind arbitrary values (`bg-[#17191D]`) repeated across pages.
* Large page files (Profile 903 lines, Admin 510) mixing data fetching, state and markup.
* No TanStack Query: every page refetches on mount; no caching, retries or optimistic states; few skeletons.
* Accessibility: seat buttons expose status only through `title` (no `aria-label`/`aria-pressed`); colour-only legend; reduced-motion not handled.
* The "Quick Switch" demo bar is visible to the public (S4).

## 8. Backend architecture assessment — NEEDS IMPROVEMENT (keep, don't rewrite)

Strengths: clear routes → services split; Zod on every input; centralized `AppError` handler; all writes in transactions; audit log; idempotency keys; IST handling centralized in `utils/time.ts`.

Weaknesses: role from JWT claims (stale after role change); no rate limiting, helmet, request logging or request IDs; payment logic is a simulator; no API docs generated from code (OpenAPI); some admin routes do raw SQL inline in the router.

**Recommendation:** keep Express. A NestJS rewrite would touch every file for no measurable gain at this scale; the module boundaries already map 1:1 to NestJS modules if a migration is ever justified. Add OpenAPI generation from the Zod schemas instead.

## 9. Database architecture assessment — NEEDS IMPROVEMENT

Strengths: sensible normalized schema (rooms, seats, bookings, booking_seats, recurring_series, event_details, event_registrations, food_*, payments, audit_logs, notifications, blackout_slots, pricing_rules, system_settings); CHECK constraints for every status enum; capacity checks; idempotency key unique.

Gaps:
1. **No database-level overlap protection.** Double-booking prevention depends entirely on the application lock. A second app instance with a different driver, a manual SQL write or a future code path could still double-book. Fix: `btree_gist` exclusion constraint on seat × time range.
2. No migration history (single DDL file re-run at boot); Prisma not used.
3. Seats lack layout coordinates.
4. Food inventory is not dated.
5. Money as integer rupees (fine) but Razorpay needs paise — convert at the gateway boundary.

## 10. Security and performance issues

Security: S1–S8 above; JWT stored in `localStorage` (XSS-exposed — acceptable for MVP with strict CSP, revisit with httpOnly cookies on web); no password reset; OTP codes stored in plaintext.

Performance: `listUserBookings` does N+1 queries (4 queries per booking); `getRoomAvailability` runs `expireStaleHolds` (a write) on every read; client bundle is a single 323 kB chunk (no route splitting); room photo is a 462 kB JPEG served without responsive sizes. All acceptable for one room but cheap to fix.

## 11. Mobile compatibility assessment

* Web is responsive on most pages; **Book-a-Seat overflows at 390 px** (UI-1). Seat map forces `min-w-[540px]` and scrolls horizontally.
* No Android/iOS apps. The Express API is already platform-neutral REST + bearer tokens, so an Expo app can consume it unchanged.

## 12. Dependencies and purpose

Server: `express` (HTTP), `cors`, `zod` (validation), `jsonwebtoken`, `bcryptjs`, `pg` (Postgres), `@electric-sql/pglite` (embedded Postgres for zero-setup local dev/tests), `uuid`; dev: `typescript`, `tsx`, `vitest`, `supertest`.
Client: `react`, `react-dom`, `react-router-dom`, `lucide-react`; dev: `vite`, `@vitejs/plugin-react`, `tailwindcss`, `postcss`, `autoprefixer`, `typescript`.
All are permissively licensed (MIT/ISC/Apache-2.0). Note: the `node_modules` folders in the project were installed on Windows; on other OSes run `npm ci` again.

## 13. Open-source opportunities (summary — detail in `OPEN_SOURCE_RESEARCH.md`)

* Seatsurfing: per-location advisory lock + half-open overlap query (StemUp already matches), **x/y/width/height/rotation on each space** for an editable floor plan.
* LibreBooking: rule-chain validation, "skip conflicting dates and retry" for series, series edit scope (this / future / all), buffers, waitlist.
* pretix: quota-based ticket availability, pending orders with expiry, payment objects with provider state machine, check-in lists.
* Libraries to adopt: `helmet`, `express-rate-limit` (MIT), Razorpay REST API via `fetch` (no SDK needed), `btree_gist` (PostgreSQL contrib).

## 14. Technical debt

Duplicated types between client and server · inline colours instead of tokens · very large page components · schema-at-boot instead of versioned migrations · simulated payments wired into the UI · seed data always loaded · `data/` folder inside the project · no Git repository.

## 15. Recommended improvements (ordered)

1. Fix S1–S8 (Phase 1 — **done in this session**, see roadmap).
2. Add DB-level seat overlap exclusion constraint (Phase 2 — **done in this session**).
3. Real Razorpay flow end-to-end with test keys; refunds via API; balance payments for deposits.
4. Initialise Git; add Docker Compose (Postgres) and CI running tests + builds.
5. Monorepo (`apps/web`, `apps/mobile`, `apps/api`, `packages/types|api|validation|ui`), move shared Zod schemas into `packages/validation`.
6. Re-theme web to the spec palette via semantic tokens; add TanStack Query; split large pages.
7. Configurable seat coordinates + admin layout editor; verify against the physical room.
8. Per-date food inventory, ordering cut-off, serving window validation.
9. Expo app consuming the same API.
10. Decide on Next.js migration for web (SEO for Home/Events) once the monorepo exists.
