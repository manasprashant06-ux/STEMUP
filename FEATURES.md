# StemUp — Feature Registry (`FEATURES.md`)

Every feature of the platform has a permanent ID. Use the ID to scope work: one branch, one pull request and one owner per feature ID. This file is the single source of truth for **what exists**; [`IMPLEMENTATION_ROADMAP.md`](./IMPLEMENTATION_ROADMAP.md) explains **when and why** each item is scheduled.

Last updated: 3 December 2026.

---

## How IDs work

* **Format:** `AREA-NN`, for example `PAY-07`. The area says which part of the product the feature belongs to; the number is its order of registration within that area.
* **IDs are permanent.** A feature keeps its ID when it changes status, and an ID is never renumbered or reused, even if the feature is dropped (mark it `Dropped`).
* **New feature:** take the next free number in its area and add a row here in the same pull request that starts the work.
* **Too big for one pull request:** split it into new IDs (for example `PAY-07` becomes `PAY-07` + `PAY-12`) and note the split in both rows.
* **Test IDs are separate:** `TC-xx`, `SEC-xx` and `PG-xx` name automated tests (see [`TEST_CASES.md`](./TEST_CASES.md)). A feature lists the tests that prove it.
* **Roadmap numbers** such as `1.12` refer to task rows in `IMPLEMENTATION_ROADMAP.md`.

### Status values

| Status | Meaning |
|---|---|
| **Done** | Implemented, covered by tests, merged to `main` |
| **Partial** | Works, but a documented part is missing (see Notes) |
| **In progress** | Being built on a branch |
| **Parked** | Work started on a branch, paused on purpose |
| **Planned** | Not started |
| **Blocked** | Waiting on something from StemUp (account, decision, information) |
| **Dropped** | Will not be built; row kept so the ID is not reused |

### Areas

| Code | Area | Main code |
|---|---|---|
| `CORE` | Room, seats and availability engine | `server/src/services/availability.ts`, `server/src/db/schema.sql`, `server/src/routes/room.ts` |
| `AUTH` | Accounts, sign-in and roles | `server/src/services/auth.ts`, `server/src/routes/auth.ts`, `server/src/middleware/auth.ts`, `client/src/context/AuthContext.tsx`, `client/src/pages/ProfilePage.tsx` |
| `SEAT` | Individual weekday seat bookings | `server/src/services/booking.ts`, `server/src/routes/bookings.ts`, `client/src/pages/BookSeatPage.tsx`, `client/src/components/SeatMap48.tsx`, `client/src/pages/MyBookingsPage.tsx` |
| `INST` | Institutional and recurring bookings | `server/src/services/institutional.ts`, `server/src/routes/institutional.ts`, `client/src/pages/BookRoomPage.tsx` |
| `EVT` | Weekend events and attendees | `server/src/services/events.ts`, `server/src/routes/events.ts`, `client/src/pages/EventsPage.tsx` |
| `FOOD` | Veg lunch and hi-tea pre-orders | `server/src/services/catering.ts`, `server/src/routes/food.ts`, `client/src/pages/ServicesPage.tsx` |
| `PAY` | Payments, refunds and invoices | `server/src/services/payment.ts`, `server/src/routes/payments.ts`, `client/src/components/PaymentModal.tsx` |
| `NOTIF` | Notifications | `server/src/services/audit.ts` (`createNotification`), `server/src/routes/notifications.ts` |
| `ADM` | Administrator dashboard | `server/src/routes/admin.ts`, `client/src/pages/AdminDashboardPage.tsx` |
| `UI` | Web design and front-end quality | `client/src/**`, `client/tailwind.config.js`, `DESIGN_SYSTEM.md` |
| `MOB` | Android and iOS apps | (not created yet) |
| `PLAT` | Platform: security, testing, CI, deployment | `server/src/app.ts`, `server/src/config/env.ts`, `server/tests/**`, `docs/**` |

---

## CORE — Room, seats and availability

| ID | Feature | Status | Roadmap | Code | Tests | Notes |
|---|---|---|---|---|---|---|
| CORE-01 | One room with exactly 48 seats (A1–H6: 8 rows, 3 seats each side of a centre aisle, matching the real room) | Done | — | `schema.sql` (`rooms`, `seats` checks), `db/seed.ts` | SEC-12 | Room id fixed to 1, capacity fixed to 48 |
| CORE-02 | Availability engine: operating hours, weekday/weekend rules, min/max duration, buffers, blackouts, seat vs full-room conflicts, no bookings in the past | Done | 1.9 | `services/availability.ts` | TC-01…TC-10, TC-16, SEC-07 | Half-open time ranges; 15-minute grace for "past" |
| CORE-03 | Concurrency-safe writes (advisory lock + serializable transactions) | Done | — | `services/availability.ts`, `db/client.ts` | TC-04, PG-01 | |
| CORE-04 | Database-level double-booking guard (`btree_gist` exclusion constraint) | Done | 2.1 | `schema.sql` (`booking_seats_no_overlap`, triggers) | SEC-13, PG-02 | Violation `23P01` returned as `409` |
| CORE-05 | Payment holds (15 min) and expiry sweep every 60 s | Done | — | `availability.ts` (`expireStaleHolds`), `server/src/index.ts` | TC-14 | |
| CORE-06 | Day schedule endpoint (`GET /api/room/schedule`) | Done | — | `routes/room.ts` | — | API only; no web screen uses it yet |
| CORE-07 | Configurable seat layout (coordinates per seat) and admin layout editor | Planned | 2.4, 7.4 | `schema.sql`, `SeatMap48.tsx`, admin page | LAYOUT-01, LAYOUT-02 | Real arrangement confirmed from the room photo (8 rows × 3 + 3); the fixed map now matches it. Per-seat coordinates and the editor are still to do |
| CORE-08 | Rule-chain booking validation with explainable error codes | Planned | 2.5 | `services/availability.ts` | — | |
| CORE-09 | Read-path performance (remove N+1 in "my bookings", no writes during availability reads) | Planned | 2.6 | `services/booking.ts`, `services/availability.ts` | — | |
| CORE-10 | Waitlist when a slot is full | Planned | — | — | — | From open-source research; low priority |

## AUTH — Accounts, sign-in and roles

| ID | Feature | Status | Roadmap | Code | Tests | Notes |
|---|---|---|---|---|---|---|
| AUTH-01 | Email + password sign-up and sign-in (bcrypt, 7-day JWT) | Done | — | `services/auth.ts`, `routes/auth.ts` | — | |
| AUTH-02 | Phone number + OTP sign-in (hashed codes, attempt limit, rate limit) | Partial | 1.5 | `services/auth.ts` | TC-17, SEC-06, SEC-08 | No SMS sending yet → AUTH-09 |
| AUTH-03 | Google sign-in (ID token checked against Google keys) and account linking by email | Done | — | `services/auth.ts`, `AuthContext.tsx` | TC-18 | Needs `GOOGLE_CLIENT_ID` outside demo mode |
| AUTH-04 | Link and verify a mobile number on an existing account | Done | — | `routes/auth.ts` (`/phone/link`) | TC-19 | |
| AUTH-05 | Demo mode (`DEMO_MODE=true`): demo accounts and demo OTP, never for admins, refused in production | Done | 1.5, 1.6 | `config/env.ts`, `db/seed.ts`, `Navbar.tsx` | SEC-05, SEC-12 | |
| AUTH-06 | First administrator created from `ADMIN_EMAIL` / `ADMIN_PASSWORD` | Done | 1.6 | `db/seed.ts` | SEC-12 | |
| AUTH-07 | Profile editing (name, organisation, email) | Done | — | `routes/auth.ts` (`PATCH /me`), `ProfilePage.tsx` | — | |
| AUTH-08 | Role verification: institution/organizer roles need admin approval; role checked on institutional and event endpoints; role read from the database, not the token | Planned | 4.1 | `routes/auth.ts`, `middleware/auth.ts`, `routes/institutional.ts`, `routes/events.ts`, admin page | — | **Audit gap:** today any user can make themselves institution/organizer |
| AUTH-09 | SMS delivery for OTP (MSG91 or Twilio behind `SMS_PROVIDER`) | Planned | 9.1 | `services/auth.ts` | — | |
| AUTH-10 | Password reset by email | Planned | 9.2 | `services/auth.ts` | — | Depends on NOTIF-02 |

## SEAT — Individual weekday seat bookings

| ID | Feature | Status | Roadmap | Code | Tests | Notes |
|---|---|---|---|---|---|---|
| SEAT-01 | Interactive 48-seat map with legend, screen position, aisle and screen-reader labels | Done | 1.10, 1.11 | `SeatMap48.tsx`, `BookSeatPage.tsx` | — | |
| SEAT-02 | Weekday seat booking with passes (1 h, 2 h, 3 h, half-day, full-day) and server-side pricing | Done | — | `services/booking.ts`, `availability.ts` (`calculateIndividualSeatPrice`) | TC-01, TC-02, TC-03 | |
| SEAT-03 | Cancellation with cut-off policy, seat release and refund amount | Done | — | `services/booking.ts` (`cancelBooking`) | TC-11 | Refund is recorded, not sent → PAY-07 |
| SEAT-04 | "My Bookings" with booking code, pass code and invoice number | Done | — | `MyBookingsPage.tsx`, `routes/bookings.ts` | — | |
| SEAT-05 | Change the time or seats of an existing booking | Planned | 3.4 | `services/booking.ts` | — | Depends on PAY-07 |

## INST — Institutional and recurring bookings

| ID | Feature | Status | Roadmap | Code | Tests | Notes |
|---|---|---|---|---|---|---|
| INST-01 | Bulk seat (2–47) and full-room (48) requests | Done | — | `services/institutional.ts`, `BookRoomPage.tsx` | TC-05, TC-07, TC-09, TC-10 | |
| INST-02 | Recurring weekly schedules with per-date conflict preview and "skip conflicting dates" | Done | — | `services/institutional.ts` (`checkInstitutionalConflicts`) | TC-06 | |
| INST-03 | Admin approval with custom quote and deposit, or rejection with reason | Done | — | `institutional.ts` (`approveBookingRequest`, `rejectBookingRequest`), `routes/admin.ts` | TC-05, TC-08 | Shared with ADM-02 |
| INST-04 | Edit or cancel one session, future sessions, or the whole series | Planned | 4.2 | `services/institutional.ts` | — | |
| INST-05 | Release provisional seats when "hold pending approval" is switched off | Planned | 4.3 | `services/availability.ts` | — | |

## EVT — Weekend events and attendees

| ID | Feature | Status | Roadmap | Code | Tests | Notes |
|---|---|---|---|---|---|---|
| EVT-01 | Weekend (Sat/Sun) full-room event rental requests | Done | — | `services/events.ts`, `EventsPage.tsx` | TC-08 | |
| EVT-02 | Publishing events and the public events list | Done | — | `routes/admin.ts` (`/events/:id/publish`), `events.ts` (`listPublishedEvents`) | TC-08 | |
| EVT-03 | Attendee registration with ticket code (free events) | Done | — | `events.ts` (`registerForPublishedEvent`) | TC-08 | |
| EVT-04 | Paid attendee tickets: registration is issued only after a verified payment | Planned | 5.1 | `services/events.ts`, `services/payment.ts`, `EventsPage.tsx` | — | **Audit gap:** paid tickets currently register without payment |
| EVT-05 | QR check-in page for organizers and admins | Planned | 5.2 | — | — | |

## FOOD — Veg lunch and hi-tea pre-orders

| ID | Feature | Status | Roadmap | Code | Tests | Notes |
|---|---|---|---|---|---|---|
| FOOD-01 | Menu and optional pre-order while booking a seat | Done | — | `services/catering.ts`, `BookSeatPage.tsx` | TC-15 | Never affects seat capacity |
| FOOD-02 | Add lunch or hi-tea to an existing booking (Services page) | Done | — | `catering.ts` (`addFoodOrderToBooking`), `ServicesPage.tsx` | SVC-05 | All items are vegetarian |
| FOOD-03 | Per-day stock (`food_daily_stock`), so Tuesday orders do not reduce Wednesday | Planned | 6.1 | `schema.sql`, `services/catering.ts` | — | **Audit gap:** stock is one global counter that never resets |
| FOOD-04 | Ordering cut-off (for example 9 pm the day before) and serving time inside the booking window | Planned | 6.2 | `services/catering.ts`, admin settings | — | **Audit gap** |

## PAY — Payments, refunds and invoices

| ID | Feature | Status | Roadmap | Code | Tests | Notes |
|---|---|---|---|---|---|---|
| PAY-01 | Server-verified payments: server-computed amount, gateway order, signature check, owner and status checks | Done | 1.1, 1.2 | `services/payment.ts`, `routes/payments.ts`, `PaymentModal.tsx` | TC-01, TC-12, TC-13, SEC-01…SEC-04 | |
| PAY-02 | Built-in sandbox gateway for development (`PAYMENT_PROVIDER=test`) | Done | — | `payment.ts` (`sandboxGatewayCheckout`) | PG-03 | Refused in production |
| PAY-03 | Razorpay webhook with signature check, idempotent | Done | 1.1 | `payment.ts` (`handleRazorpayWebhook`) | SEC-09 | |
| PAY-04 | Deposit and balance payments for approved requests | Done | 1.4 | `services/payment.ts` | SEC-10 | |
| PAY-05 | Payment arriving after the hold expired is recorded and flagged for refund | Done | 1.3 | `services/payment.ts` | SEC-11 | Refund queue → ADM-10 |
| PAY-06 | Payment history (`GET /api/payments/my`) | Done | — | `routes/payments.ts` | — | API only |
| PAY-07 | Refunds sent through the Razorpay Refunds API (`refunds` table, `refund.processed` webhook) | Planned | 3.2 | `services/payment.ts`, `schema.sql` | — | |
| PAY-08 | Downloadable receipts / invoices with GST fields | Planned | 3.3 | — | — | |
| PAY-09 | Razorpay test and live keys configured | Blocked | 3.1 | `.env` only | — | Needs StemUp's Razorpay account (PAN / KYC) |

## NOTIF — Notifications

| ID | Feature | Status | Roadmap | Code | Tests | Notes |
|---|---|---|---|---|---|---|
| NOTIF-01 | In-app notifications (list, mark as read) | Done | — | `audit.ts` (`createNotification`), `routes/notifications.ts`, `ProfilePage.tsx` | — | |
| NOTIF-02 | Email notifications (confirmations, reminders) | Planned | 9.3 | — | — | |

## ADM — Administrator dashboard

| ID | Feature | Status | Roadmap | Code | Tests | Notes |
|---|---|---|---|---|---|---|
| ADM-01 | Overview KPIs: today's seats, bookings, revenue by category, pending approvals | Done | — | `routes/admin.ts` (`/overview`) | — | |
| ADM-02 | Bookings and approvals: list, approve with quote, reject, cancel | Done | — | `routes/admin.ts` | TC-05, TC-08 | |
| ADM-03 | Schedule blackouts | Done | — | `routes/admin.ts` (`/blackouts`) | TC-16 | |
| ADM-04 | Pricing rules editor | Done | — | `routes/admin.ts` (`/pricing`) | — | |
| ADM-05 | Room settings: hours, min/max duration, buffers, hold expiry, pending-hold policy | Partial | — | `routes/admin.ts` (`/settings`) | — | API only; no dashboard screen yet |
| ADM-06 | Food menu management and kitchen preparation queue | Done | — | `routes/admin.ts` (`/food`, `/food/orders`) | — | |
| ADM-07 | Audit trail | Done | — | `services/audit.ts`, `routes/admin.ts` (`/audit-logs`) | — | |
| ADM-08 | Reports: revenue, utilisation, booking mix, top dishes | Partial | 7.3 | `routes/admin.ts` (`/reports`) | — | No date ranges or CSV export yet |
| ADM-09 | Calendar (day / week) view of seat occupancy | Planned | 7.1 | — | — | Can use CORE-06 |
| ADM-10 | Refund queue, including late payments | Planned | 7.2 | — | — | Depends on PAY-07 |

## UI — Web design and front-end quality

| ID | Feature | Status | Roadmap | Code | Tests | Notes |
|---|---|---|---|---|---|---|
| UI-01 | Responsive web app with 7 main routes plus Admin, mobile menu | Done | 1.10 | `client/src/App.tsx`, `Navbar.tsx`, `Footer.tsx` | — | |
| UI-02 | Web app redesign from a fresh design plan, built on colour tokens | Planned | 8.2 | `client/src/**`, `client/tailwind.config.js`, `DESIGN_SYSTEM.md` | — | Starts after the remaining features are built. Begin with a new design plan to agree first; spec §16 (warm white, earthy accents) is a reference, not a constraint. `DESIGN_SYSTEM.md` still describes the current dark theme |
| UI-03 | Shared data layer with caching (TanStack Query) | Planned | 8.1 | `client/src/lib/api.ts` | — | |
| UI-04 | Split the largest pages (Profile ~900 lines, Admin ~500 lines) into components | Planned | — | `ProfilePage.tsx`, `AdminDashboardPage.tsx` | — | Technical debt from the audit |
| UI-05 | Route-level code splitting and responsive room images | Planned | 9.6 | `client/src/App.tsx`, `client/public/images` | — | |
| UI-06 | Evaluate moving the web app to Next.js | Planned | 8.4 | — | — | After PLAT-08 |

## MOB — Android and iOS apps

| ID | Feature | Status | Roadmap | Code | Tests | Notes |
|---|---|---|---|---|---|---|
| MOB-01 | Expo app (Android + iOS) using the existing API: booking, seat map, payments | Planned | 8.3 | `apps/mobile` (to be created) | — | Testable free with Expo Go; depends on PLAT-08 |
| MOB-02 | Push notifications (`expo-notifications` / FCM) | Planned | 8.3 | — | — | |

## PLAT — Platform, security, testing and deployment

| ID | Feature | Status | Roadmap | Code | Tests | Notes |
|---|---|---|---|---|---|---|
| PLAT-01 | Rate limiting, security headers (CSP) and CORS allow-list | Done | 1.8 | `server/src/app.ts` | SEC-08 | |
| PLAT-02 | Production start-up guards (strong `JWT_SECRET`, demo mode refused) | Done | 1.7 | `server/src/config/env.ts` | — | |
| PLAT-03 | Automated tests: embedded PostgreSQL suites plus real-PostgreSQL integration suite | Done | 2.2 | `server/tests/**`, `server/vitest.config.ts` | all | Integration suite needs `TEST_DATABASE_URL` (Neon `stemup-test` only) |
| PLAT-04 | Free test environment (Neon) and setup guide | Done | — | `docs/TEST_ENVIRONMENT.md` | — | |
| PLAT-05 | CI: GitHub Actions running tests and builds on every push and pull request | Planned | 1.12 | `.github/workflows/` | — | Git repository part of 1.12 is done |
| PLAT-06 | Docker Compose (API + PostgreSQL 16) | Planned | 1.13 | `docker-compose.yml` | — | |
| PLAT-07 | Versioned database migrations | Planned | 2.3 | `server/src/db/` | — | |
| PLAT-08 | Monorepo (npm workspaces: `apps/api`, `apps/web`, `apps/mobile`, shared `packages/*`) | Planned | 8.1 | repository layout | — | Needed by MOB-01 |
| PLAT-09 | Structured logging, request IDs, error monitoring | Planned | 9.4 | `server/src/app.ts` | — | |
| PLAT-10 | Staging and production environments, backups, HTTPS | Planned | 9.5 | — | — | |
| PLAT-11 | End-to-end browser tests for the main journeys | Planned | 9.7 | — | — | |
| PLAT-12 | Upgrade server dependencies with known vulnerabilities (`zod`, `vitest` / `tinypool`, `esbuild`) | Planned | 9.8 | `server/package.json` | — | Found by `npm audit` on 3 Dec 2026; `zod` is used at runtime |

---

## Build order

1. **Correctness gaps from the audit:** EVT-04 → FOOD-03 → FOOD-04 → AUTH-08
2. **Dependency fixes (suggested, not yet scheduled):** PLAT-12
3. **Automation:** PLAT-05 → PLAT-06
4. **Cross-platform:** PLAT-08 → MOB-01
5. **Design, once the features are complete:** UI-02, starting from a fresh design plan

How to pick up a feature: see [`CONTRIBUTING.md`](./CONTRIBUTING.md).
