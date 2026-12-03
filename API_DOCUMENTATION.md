# StemUp — REST API Documentation

Base URL: `/api`  
Time Zone: `Asia/Kolkata` (`+05:30` ISO-8601 timestamps)  
Auth: Bearer JWT (`Authorization: Bearer <token>`)

---

## 1. Authentication (`/api/auth`)

| Method | Endpoint | Description |
|---|---|---|
| `POST` | `/api/auth/otp/request` | Request 6-digit OTP for mobile number (`{ phone }`) |
| `POST` | `/api/auth/otp/verify` | Verify OTP & sign in / auto-register (`{ phone, otp, fullName?, role? }`) |
| `POST` | `/api/auth/register` | Email + password registration (`{ fullName, email, phone?, password, role, organizationName? }`) |
| `POST` | `/api/auth/login` | Email + password login |
| `GET` | `/api/auth/me` | Get authenticated user profile & role |
| `PATCH` | `/api/auth/me` | Update user profile (`fullName`, `organizationName`, `email`) |

---

## 2. Room, Seats & Availability (`/api/room`)

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/room` | Get designated room info, Jayanagar address, 48-seat capacity, facilities, photos, operating hours & pricing rules |
| `GET` | `/api/room/availability?startAt=...&endAt=...` | Live 48-seat availability map: returns `totalSeats: 48`, `availableCount`, `occupiedCount`, `isFullRoomBlocked`, `blockReason`, `seats[]` with per-seat status (`available | booked | institutional | full_room | blackout`), and `quote` |
| `GET` | `/api/room/schedule?date=YYYY-MM-DD` | Day timeline slots, occupancy summary, blackouts & active sessions |

---

## 3. Individual & User Bookings (`/api/bookings`)

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/bookings/my` | Authenticated user's bookings (with seats, payments, food orders, event details) |
| `GET` | `/api/bookings/:id` | Single booking detail + invoice metadata |
| `POST` | `/api/bookings/individual` | Create transactional individual weekday seat booking (`{ startAt, endAt, durationType, seatIds[], foodOrder? }`) -> returns `awaiting_payment` booking with 15-min hold |
| `POST` | `/api/bookings/:id/cancel` | Cancel booking, apply cancellation cutoff policy, release capacity, record refund if paid |

---

## 4. Institutional & Recurring Bookings (`/api/institutional`)

| Method | Endpoint | Description |
|---|---|---|
| `POST` | `/api/institutional/check-conflicts` | Dry-run conflict check for single or recurring dates (`{ startDate, endDate, startTime, endTime, daysOfWeek[], seatCount, isFullRoom, seatIds? }`) |
| `POST` | `/api/institutional/requests` | Submit institutional bulk/full-room or recurring request -> creates `pending_approval` request / series |
| `GET` | `/api/institutional/my` | List institutional user's requests & recurring series |

---

## 5. Weekend Events & Attendee Registration (`/api/events`)

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/events` | Public list of approved & published upcoming weekend events with remaining attendee spots |
| `POST` | `/api/events/requests` | Organizer submits weekend event rental request (event details, audience, seating/tech/food requirements, start/end) |
| `GET` | `/api/events/my-requests` | Organizer's submitted event rental requests |
| `POST` | `/api/events/:bookingId/register` | Public user registers for a published weekend event (`{ attendeeName, attendeeEmail, attendeePhone }`) -> returns QR ticket code |

---

## 6. Karnataka Homemade Food Pre-Ordering (`/api/food`)

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/food/menu` | Available Karnataka homemade dishes, categories, prices & daily remaining quantities |
| `GET` | `/api/food/my-orders` | User's food orders attached to bookings |
| `POST` | `/api/food/orders` | Add a Karnataka food pre-order to an existing booking (`{ bookingId, servingTime, items: [{ foodItemId, quantity }], notes? }`) |

---

## 7. Payments & Invoices (`/api/payments`)

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/payments/config` | `{ provider: 'razorpay' \| 'test' \| 'disabled', keyId, isSandbox }` |
| `POST` | `/api/payments/initiate` | Owner only. `{ bookingId, method, idempotencyKey, payDepositOnly? }`. Server computes the amount due (full, deposit, or remaining balance), creates the gateway order and returns `{ id, gateway_order_id, amount_inr, amountPaise, currency, provider, keyId }`. Same `idempotencyKey` → same payment. Errors: `403 FORBIDDEN`, `400 NOT_PAYABLE` (e.g. pending approval), `409 HOLD_EXPIRED`, `400 NOTHING_DUE`, `503 PAYMENTS_NOT_CONFIGURED` |
| `POST` | `/api/payments/verify` | Owner only. `{ gatewayOrderId, gatewayPaymentId, signature }` from Razorpay Checkout. Signature = HMAC-SHA256(`order_id\|payment_id`, key secret). On success: `{ idempotentReplay, payment, booking }`, booking → `confirmed`, payment status `paid` or `deposit_paid`. Errors: `400 INVALID_PAYMENT_SIGNATURE`, `409 BOOKING_NO_LONGER_PAYABLE` (money recorded and flagged for refund) |
| `POST` | `/api/payments/failed` | Owner only. `{ gatewayOrderId, reason? }` — records a failed attempt; can never confirm a booking |
| `POST` | `/api/payments/webhook` | Razorpay server-to-server webhook (`payment.captured`, `order.paid`, `payment.failed`). Requires `X-Razorpay-Signature` = HMAC-SHA256(raw body, `RAZORPAY_WEBHOOK_SECRET`). Idempotent |
| `POST` | `/api/payments/sandbox/checkout` | **Development only** (`PAYMENT_PROVIDER=test`, refused in production): simulates the gateway and returns a signed response to pass to `/verify`. 404 otherwise |
| ~~`POST`~~ | ~~`/api/payments/callback`~~ | **Removed** (Dec 2026 audit): it trusted a client-sent `outcome: success` |
| `GET` | `/api/payments/my` | User payment & invoice history |

---

## 8. Notifications (`/api/notifications`)

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/notifications` | Fetch user's notifications |
| `POST` | `/api/notifications/:id/read` | Mark notification read |

---

## 9. Administrator Dashboard (`/api/admin`) — `role = 'admin'` required

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/admin/overview` | Today's seats, total bookings, revenue breakdown (individual/institutional/events/food), pending approvals, upcoming events |
| `GET` | `/api/admin/bookings` | Filterable list of all bookings & recurring series |
| `POST` | `/api/admin/bookings/:id/approve` | Approve institutional or event request + set custom `quotedPriceInr` & `depositRequiredInr` -> transitions to `awaiting_payment` |
| `POST` | `/api/admin/bookings/:id/reject` | Reject request with reason |
| `POST` | `/api/admin/bookings/:id/cancel` | Admin cancel any booking & trigger refund |
| `POST` | `/api/admin/events/:bookingId/publish` | Toggle `is_published` for an approved/confirmed weekend event |
| `GET` | `/api/admin/blackouts` | List blackout slots |
| `POST` | `/api/admin/blackouts` | Create administrative blackout slot (`{ title, reason, startAt, endAt }`) |
| `DELETE` | `/api/admin/blackouts/:id` | Remove blackout slot |
| `PUT` | `/api/admin/pricing` | Update room/seat/event pricing rules |
| `PUT` | `/api/admin/settings` | Update operating hours, min/max duration, buffer minutes, hold expiry, pending-hold policy |
| `POST` | `/api/admin/food` | Add food item |
| `PATCH` | `/api/admin/food/:id` | Update food price, availability, or daily prep quota |
| `GET` | `/api/admin/food/orders` | View all food orders & kitchen prep summary |
| `PATCH` | `/api/admin/food/orders/:id` | Update food order status (`confirmed | preparing | served`) |
| `GET` | `/api/admin/reports` | Daily/monthly revenue, slot utilization, booking mix, food & event sales |
| `GET` | `/api/admin/audit-logs` | Full immutable administrative audit trail |
