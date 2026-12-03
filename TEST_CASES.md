# StemUp — Test Cases & Verification Matrix (`TEST_CASES.md`)

All 16 mandatory STEMUP test scenarios from Section 18.8 are automated in `server/tests/booking.test.ts` and executed directly against the real PostgreSQL engine (`@electric-sql/pglite` / `pg`).

> [!IMPORTANT]
> **All 16 tests PASS** as of `npm --prefix server test` run on 2026-12-01. `Tests 16 passed (16)` ✅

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
| **TC-12** | Payment failure | Payment callback with `outcome = 'failure'` records failed payment and does NOT confirm booking | ✅ PASSING |
| **TC-13** | Duplicate payment callback | Re-sending the same `idempotencyKey` returns the existing confirmed payment & booking without double-charging or erroring | ✅ PASSING |
| **TC-14** | Pending approval & hold expiry | Expired `awaiting_payment` booking transitions to `expired` during expiry sweep, releasing its seats; unapproved `pending_approval` respects `hold_pending_approval` setting | ✅ PASSING |
| **TC-15** | Food pre-ordering (Karnataka menu) | Attaches Ragi Mudde & Sambar order to booking, decrements dish `daily_remaining`, adds to `food_subtotal_inr`, and **does not alter 48-seat capacity** | ✅ PASSING |
| **TC-16** | Administrative schedule blocking | Creating a blackout slot blocks both individual and full-room bookings during that window; deleting it restores availability | ✅ PASSING |
