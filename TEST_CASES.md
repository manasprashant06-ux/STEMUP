# StemUp — Test Cases & Verification Matrix (`TEST_CASES.md`)

All 16 mandatory STEMUP test scenarios from Section 18.8 are automated in `server/tests/booking.test.ts` and executed directly against the real PostgreSQL engine (`@electric-sql/pglite` / `pg`).

> [!IMPORTANT]
> **Run on 2026-12-03:** `npm --prefix server test` → `Tests 32 passed | 3 skipped (35)`; the 3 skipped PostgreSQL tests pass when run with `TEST_DATABASE_URL` against PostgreSQL 16 (`Tests 3 passed (3)`).
>
> Since the December audit, all payment tests (TC-01, 08, 11, 12, 13) go through the real server flow: `initiate` → sandbox gateway → signature-checked `verify` (or `failed`). The old client-trusted `/payments/callback` no longer exists.

| ID | Scenario | Expected Behavior | Status |
|---|---|---|---|
| **TC-01** | Individual booking for 1 seat | Reserves exact seat ID, returns `awaiting_payment`, decrements available count `48 -> 47`, confirms on payment | ✅ PASSING |
| **TC-02** | Individual booking for multiple seats | Reserves 3 selected seats atomically, calculates `3 * unit_price`, decrements `48 -> 45` | ✅ PASSING |
| **TC-03** | Booking the final available seat (48th seat) | Succeeds when `47` seats are occupied; `availableCount` becomes `0`; subsequent request returns `409` | ✅ PASSING |
| **TC-04** | **Two simultaneous attempts for the same seat** | `Promise.all` concurrent requests for the same seat/last seat: **exactly 1 succeeds (`201`) and 1 fails (`409 CONFLICT`)**; total occupied never exceeds 48 | ✅ PASSING |
| **TC-05** | Institutional booking for multiple seats | Locks 20 seats upon confirmation; individual availability shows `28` remaining | ✅ PASSING |
| **TC-06** | Recurring institutional bookings (Mon/Wed/Fri × 2 weeks) | Validates each date individually; flags conflicting date(s) if overlapped; approves & confirms non-conflicting series | ✅ PASSING |
| **TC-07** | Full-room institutional booking | Locks all 48 seats; individual seat availability returns `0` & `isFullRoomBlocked = true` | ✅ PASSING |
| **TC-08** | Weekend event rental | Organizer submits Sat/Sun event -> Admin approves with custom price -> Payment confirms -> All 48 seats blocked; public registration works when published | ✅ PASSING |
| **TC-09** | Full-room reservation conflicting with existing individual booking | Institutional/event full-room approval or creation is rejected (`409`) if any individual seat booking overlaps | ✅ PASSING |
| **TC-10** | Individual booking conflicting with institutional reservation | Individual booking attempting to pick institution-reserved seats or exceeding remaining capacity returns `409` | ✅ PASSING |
| **TC-11** | Booking cancellation & capacity release | Cancelling a confirmed booking sets `status = 'cancelled'`, records refund, and immediately frees all seats | ✅ PASSING |
| **TC-12** | Payment failure | Gateway decline reported via `/payments/failed` records failed payment and does NOT confirm booking | ✅ PASSING |
| **TC-13** | Duplicate payment callback | Replaying the same signed gateway response to `/payments/verify` (and re-using the `idempotencyKey`) returns the existing confirmed payment & booking without double-charging or erroring | ✅ PASSING |
| **TC-14** | Pending approval & hold expiry | Expired `awaiting_payment` booking transitions to `expired` during expiry sweep, releasing its seats; unapproved `pending_approval` respects `hold_pending_approval` setting | ✅ PASSING |
| **TC-15** | Food pre-ordering (Karnataka menu) | Attaches Ragi Mudde & Sambar order to booking, decrements dish `daily_remaining`, adds to `food_subtotal_inr`, and **does not alter 48-seat capacity** | ✅ PASSING |
| **TC-16** | Administrative schedule blocking | Creating a blackout slot blocks both individual and full-room bookings during that window; deleting it restores availability | ✅ PASSING |


## Security regression tests (`server/tests/security.test.ts`)

| ID | Scenario | Expected | Status |
|---|---|---|---|
| SEC-01 | Legacy `/payments/callback` | `404` — endpoint removed | ✅ PASSING |
| SEC-02 | Pay / sandbox-confirm / verify another user's booking | `403` at every step | ✅ PASSING |
| SEC-03 | Forged gateway signature | `400 INVALID_PAYMENT_SIGNATURE`; booking stays `awaiting_payment` | ✅ PASSING |
| SEC-04 | Pay a request still `pending_approval` | `400 NOT_PAYABLE` (no approval bypass) | ✅ PASSING |
| SEC-05 | Demo OTP / demo Google for the admin account | `403 ADMIN_PASSWORD_REQUIRED` | ✅ PASSING |
| SEC-06 | OTP request with demo mode off and no SMS provider | `503`, no code returned | ✅ PASSING |
| SEC-07 | Booking that starts in the past | `400 START_IN_PAST` | ✅ PASSING |
| SEC-08 | 7 OTP requests in a row | First 5 accepted, 7th `429` | ✅ PASSING |
| SEC-09 | Razorpay webhook: bad signature, then valid signature twice | `400`, then confirmed once; exactly one `paid` payment | ✅ PASSING |
| SEC-10 | Event deposit then balance | ₹4,000 → `deposit_paid` + `confirmed`; ₹8,000 → `paid`; third attempt `400 NOTHING_DUE` | ✅ PASSING |
| SEC-11 | Payment arrives after hold expired | `409 BOOKING_NO_LONGER_PAYABLE`, booking stays `expired`, refund flagged in audit log | ✅ PASSING |
| SEC-12 | Fresh DB without demo data | Only the env-bootstrapped admin exists; 48 seats seeded | ✅ PASSING |
| SEC-13 | Direct SQL double-booking of a seat | DB rejects with `23P01`; allowed again after cancellation | ✅ PASSING |

## Real PostgreSQL tests (`server/tests/postgres.integration.test.ts`, needs `TEST_DATABASE_URL`)

| ID | Scenario | Status |
|---|---|---|
| PG-01 | 10 concurrent requests for the same seat → exactly 1 succeeds, 9 × `409` | ✅ PASSING (PostgreSQL 16) |
| PG-02 | `booking_seats_no_overlap` constraint exists after (repeated) migrations | ✅ PASSING |
| PG-03 | Initiate → sandbox gateway → verify confirms booking | ✅ PASSING |
