# StemUp — Booking Workflows

Every user journey interacts with the same 48-seat room at **2nd Floor, Achyuta Nilaya, Jayanagar, Bengaluru** in `Asia/Kolkata`.

---

## 1. Weekday Individual Seat Booking (Student / Young Professional)

```mermaid
sequenceDiagram
    actor U as Student / Professional
    participant UI as BookSeatPage
    participant API as Booking Engine (Express + PG)
    participant PAY as Payment Service (UPI/Card)

    U->>UI: Select Date (Mon-Fri), Start Time & Duration (1h/2h/3h/Half-day/Full-day)
    UI->>API: GET /api/room/availability?startAt=...&endAt=...
    API-->>UI: 48 seats with live status + availableCount + quote
    U->>UI: Pick 1..N available seats (e.g. A3, A4) + optional Karnataka food add-on
    U->>UI: Click "Reserve & Pay"
    UI->>API: POST /api/bookings/individual
    API->>API: Transaction Lock -> Re-check 48-seat capacity -> Lock seats (15 min hold)
    API-->>UI: Booking (status: awaiting_payment, holdExpiresAt)
    U->>PAY: Choose UPI / Debit Card / Credit Card
    PAY->>API: POST /api/payments/verify (order_id, payment_id, HMAC signature) + Razorpay webhook
    API-->>UI: Booking confirmed + Invoice + Digital Pass + Notification
```

**Cancellation & Capacity Release:**
- Users can cancel a booking from **My Bookings**.
- If cancelled before the configured `cancellation_cutoff_hours` (default 4 hours before `startAt`), full refund is calculated; otherwise partial/policy refund applies.
- Status transitions to `cancelled` and seats become immediately available in `GET /api/room/availability`.

---

## 2. Institutional & Recurring Booking (Tutors / Coaching Centres / Colleges)

**Example Scenario:** Programming class every Mon/Wed/Fri from 09:00 to 12:00 IST for 4 weeks (12 occurrences) for 20 seats (or full 48-seat room).

1. Institution opens **Book the Room** -> selects **Bulk Seats** (`1..47`) or **Full Room (`48 seats`)**, single date or **Recurring Weekly** pattern (`daysOfWeek`, `startDate`, `endDate`, `startTime`, `endTime`).
2. UI calls `POST /api/institutional/check-conflicts` -> engine evaluates **every individual date** against existing bookings, full-room locks, and blackouts.
3. Institution submits `POST /api/institutional/requests` -> creates `recurring_series` + per-occurrence `bookings` in `pending_approval`.
4. **Admin Dashboard -> Approvals:** Admin reviews requested dates, sets custom institutional quotation (`quotedPriceInr`) and optional deposit, and clicks **Approve**.
5. Institution sees `awaiting_payment` quotation in **My Bookings** and settles via UPI / Card / Invoice payment -> all non-conflicting occurrences transition to `confirmed` and block those seats/room on the shared calendar.

---

## 3. Weekend Event Rental & Attendee Registration

1. Event organizer opens **Events -> Host a Weekend Event**.
2. Fills out: Event Name, Category (Tech Talk, Workshop, Seminar, Startup Meetup, etc.), Description, Organizer Details, Expected Audience (`<= 48`), Saturday/Sunday Date & Start/End Time, Seating Requirements, Technical Requirements (AV/Ethernet/Mic), Food Requirements.
3. Submits `POST /api/events/requests` -> `pending_approval` (full-room 48-seat scope).
4. **Admin Dashboard -> Events:** Admin verifies weekend availability, sets event rental price + deposit milestone, and approves (`awaiting_payment`).
5. Organizer completes payment -> booking transitions to `confirmed` and blocks all 48 seats for the weekend slot.
6. Admin toggles **Publish to Public Events** (`is_published = true`) -> event appears on the **Home** and **Events** pages where students/community members can register (`POST /api/events/:bookingId/register`) and receive an attendee pass code.

---

## 4. Optional Karnataka-Style Homemade Food Pre-Ordering

1. Users can browse the daily Karnataka homemade menu (Ragi Mudde Meal, Anna & Sambar Combo, Bisi Bele Bath, Akki Rotti with Chutney, Maddur Vada, Filter Coffee / Buttermilk) either:
   - Inline during Step 3 of **Book a Seat**, OR
   - From the dedicated **Food** page linked to any upcoming `confirmed` or `awaiting_payment` booking.
2. User selects items, quantities, and preferred serving time within their booking window.
3. Backend verifies `daily_remaining >= quantity`, decrements daily prep stock atomically, attaches `food_orders` to `booking_id`, and updates `food_subtotal_inr` without touching room seat inventory.
4. Admin tracks preparation totals by dish and updates order status (`confirmed` -> `preparing` -> `served`).
