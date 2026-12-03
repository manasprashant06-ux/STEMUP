# StemUp — Unified Booking & Availability Architecture

## 1. Core Architectural Principle

StemUp manages **one designated 48-seat room** at 2nd Floor, Achyuta Nilaya, Jayanagar, Bengaluru.  
Although users interact with three distinct booking experiences—**Individual Seat Booking**, **Institutional / Group Booking (including recurring)**, and **Weekend Event Rental**—plus **Karnataka Homemade Food Pre-Ordering**, **every reservation is governed by one centralized server-side availability and capacity engine** in `Asia/Kolkata` (`IST`, UTC+05:30).

---

## 2. Booking Types & Capacity Impact

| Booking Type | Typical Window | Capacity Impact | Approval Flow |
|---|---|---|---|
| `individual_seat` | Mon–Fri (1h, 2h, 3h, Half-day, Full-day) | Locks selected seat IDs (`1..N` out of 48) | Instant checkout -> `awaiting_payment` -> `confirmed` |
| `institutional_bulk` | Mon–Fri (or custom) | Locks exact requested seat count/IDs (`< 48`) | `requested` -> `pending_approval` -> Admin quotes & approves -> `awaiting_payment` -> `confirmed` |
| `institutional_full_room` | Mon–Fri (single or recurring) | Locks **all 48 seats** (exclusive room lock) | `requested` -> `pending_approval` -> Admin quotes & approves -> `awaiting_payment` -> `confirmed` |
| `weekend_event` | Sat–Sun | Locks **all 48 seats** (exclusive room lock) | `requested` -> `pending_approval` -> Admin approves & sets deposit/price -> `awaiting_payment` -> `confirmed` |
| `catering_addon` | Attached to any active booking | **Zero seating impact** (checks daily dish prep stock) | Confirmed alongside booking or paid as food add-on |

---

## 3. Centralized Availability Engine Rules

Given a requested interval `[startTime, endTime)` in `Asia/Kolkata`:

1. **Operating Hours Validation:**
   - Weekday vs Weekend operating windows are loaded from `operating_hours` (default 07:00–22:00 IST, configurable by Admin).
   - Minimum duration (default 60 min) and maximum duration (configurable) are enforced.
   - Category alignment: Individual weekday durations (`1h`, `2h`, `3h`, `half_day`, `full_day`) are validated against system rules; Weekend (`Sat`/`Sun`) defaults to Event rentals unless Admin enables weekend individual slots.

2. **Buffer Time Expansion:**
   - System `buffer_minutes` (default `0` or configurable e.g. `15` min between full-room/event sessions) expands effective overlap checks cleanly on the server so back-to-back sessions respect changeover time.

3. **Administrative Blackouts (`blackout_slots`):**
   - Any overlapping blackout blocks both individual seats and full-room bookings immediately.

4. **Active Capacity-Holding Statuses:**
   - `confirmed`, `approved` (when configured), and non-expired `awaiting_payment` bookings **always hold capacity**.
   - **Pending Hold Policy (`hold_pending_approval` setting):**
     - Admin can toggle whether `requested` / `pending_approval` institutional or event requests temporarily hold seats (`true`) or remain non-blocking requests until approved (`false`, default—prevents unvetted requests from locking out paying students).
   - `draft`, `cancelled`, `rejected`, `expired`, and `completed` (past) bookings never block future slots.

5. **Conflict & Exclusivity Matrix:**
   - **Full-Room / Event Request** conflicts if **any** active seat-level booking, institutional booking, full-room booking, or blackout overlaps `[start, end)`.
   - **Individual / Institutional Seat Request** conflicts if **any** full-room booking, weekend event booking, or blackout overlaps `[start, end)`, OR if **any requested seat ID** is already held in an overlapping booking, OR if `occupied_seats + requested_seats > 48`.

6. **Recurring Series Validation:**
   - Every occurrence date in a recurring request (e.g., Mon/Wed/Fri for 4 weeks = 12 occurrences) is individually checked against operating hours, blackouts, and existing reservations. The API returns a per-date conflict report before submission and re-verifies inside a transaction at approval/confirmation time.

---

## 4. Transactional Concurrency & Double-Booking Prevention

Frontend availability checks are advisory only. Every mutation (`POST /api/bookings/individual`, `POST /api/admin/bookings/:id/approve`, `POST /api/payments/confirm`) executes inside a **PostgreSQL `SERIALIZABLE` transaction** (with automatic retry on `40001` serialization conflict) combined with an **advisory lock on the single room (`pg_advisory_xact_lock(1)`)** in standard PostgreSQL and serialized transaction queue in embedded PGlite:

1. Acquire room-level transaction lock.
2. Re-query all overlapping active bookings and blackouts for the requested interval(s).
3. Verify `occupied_seats + requested_seats <= 48`, zero seat ID collisions, and zero full-room collisions.
4. Insert `bookings` and `booking_seats` rows atomically.
5. For `awaiting_payment` holds, assign `hold_expires_at = NOW() + 15 minutes`.
6. Commit transaction; if a second concurrent request arrives for the same last seat, it waits on the lock, sees the newly committed row, and deterministically receives `409 CONFLICT` (`SEAT_ALREADY_BOOKED` or `CAPACITY_EXCEEDED`).

---

## 5. Explicit Booking Lifecycle

```
[draft] --> [requested] --> [pending_approval] --> [approved] --> [awaiting_payment] --> [confirmed] --> [completed]
   |             |                 |                    |                 |                   |
   +--> [cancelled] <--------------+--------------------+-----------------+-------------------+
                                   |                                      |
                               [rejected]                             [expired]
```

- **Approval ≠ Payment:** Admin approval moves an institutional or event booking to `approved` / `awaiting_payment` with a custom quotation or deposit milestone; seats are confirmed only when payment is verified (`confirmed`).
- **Automatic Expiry Sweeper:** A background timer (and pre-check on availability queries) transitions any `awaiting_payment` booking past `hold_expires_at` to `expired`, immediately freeing its seats.

---

## 6. Idempotent Payments & Catering Isolation

- **Payments:** Bookings are confirmed only after the server verifies the gateway's HMAC signature (`/payments/verify`) or a signed Razorpay webhook — never on the browser's word. Every payment initiation carries an `idempotency_key`. Duplicate callbacks return the existing `payment` and `booking` state without double-charging or duplicating invoices.
- **Payment Failure:** Failed payment records an entry in `payments` (`status = 'failed'`) and keeps or releases the hold cleanly without confirming the booking.
- **Catering Isolation:** `food_orders` link to a `booking_id` and decrement `food_items.daily_available_qty` inside a transaction without touching `booking_seats` or the 48-seat capacity calculation.
