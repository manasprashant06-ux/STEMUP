# StemUp — PostgreSQL Database Schema

All timestamps are stored as `TIMESTAMPTZ` and evaluated in `Asia/Kolkata`.  
The schema is designed for standard PostgreSQL 15+ (and runs identically on embedded `@electric-sql/pglite` for zero-config local execution).

---

## 1. Entity-Relationship Overview

```mermaid
erDiagram
    ROOMS ||--o{ SEATS : contains_48
    ROOMS ||--o{ OPERATING_HOURS : defines
    ROOMS ||--o{ BLACKOUT_SLOTS : restricts
    USERS ||--o{ BOOKINGS : places
    RECURRING_SERIES ||--o{ BOOKINGS : generates
    BOOKINGS ||--o{ BOOKING_SEATS : reserves
    SEATS ||--o{ BOOKING_SEATS : assigned_to
    BOOKINGS ||--o| EVENT_DETAILS : extends_for_weekend
    EVENT_DETAILS ||--o{ EVENT_REGISTRATIONS : receives_attendees
    BOOKINGS ||--o{ FOOD_ORDERS : optionally_includes
    FOOD_ORDERS ||--o{ FOOD_ORDER_ITEMS : contains
    FOOD_ITEMS ||--o{ FOOD_ORDER_ITEMS : ordered_in
    BOOKINGS ||--o{ PAYMENTS : settled_by
    USERS ||--o{ NOTIFICATIONS : receives
    BOOKINGS ||--o{ AUDIT_LOGS : audited_in
```

---

## 2. Core Tables & Constraints

### `rooms` (Single Designated Room)
- `id` (`SERIAL PRIMARY KEY`, enforced single active room `id = 1`)
- `name` (`TEXT NOT NULL`, `"StemUp Learning & Event Space"`)
- `address` (`TEXT NOT NULL`, `"2nd Floor, Achyuta Nilaya, 705, 34th Cross Road, 4th Block, Jayanagar, Bengaluru, Karnataka – 560011"`)
- `capacity` (`INTEGER NOT NULL CHECK (capacity = 48)`)
- `amenities` (`JSONB NOT NULL`)
- `timezone` (`TEXT NOT NULL DEFAULT 'Asia/Kolkata'`)

### `seats` (48 Individual Seat Records)
- `id` (`SERIAL PRIMARY KEY`)
- `room_id` (`INTEGER REFERENCES rooms(id)`)
- `seat_code` (`TEXT UNIQUE NOT NULL`, e.g., `A1`..`H6`)
- `row_label` (`TEXT NOT NULL`, `A`..`H`)
- `col_number` (`INTEGER NOT NULL CHECK (col_number BETWEEN 1 AND 8)`; the room uses `1`..`6`: seats 1–3, aisle, seats 4–6)
- `zone` (`TEXT NOT NULL`, `'front_focus' | 'center_collaborative' | 'rear_quiet'`)
- `has_ethernet` (`BOOLEAN NOT NULL DEFAULT TRUE`)
- `has_power_outlet` (`BOOLEAN NOT NULL DEFAULT TRUE`)
- `is_active` (`BOOLEAN NOT NULL DEFAULT TRUE`)

### `users`
- `id` (`UUID PRIMARY KEY`)
- `full_name` (`TEXT NOT NULL`)
- `phone` (`TEXT UNIQUE`)
- `email` (`TEXT UNIQUE`)
- `password_hash` (`TEXT`)
- `role` (`TEXT NOT NULL CHECK (role IN ('student', 'professional', 'institution', 'organizer', 'admin'))`)
- `organization_name` (`TEXT`)
- `created_at` (`TIMESTAMPTZ NOT NULL DEFAULT NOW()`)

### `operating_hours` & `blackout_slots` & `pricing_rules` & `system_settings`
- `operating_hours`: `day_of_week` (`0..6`), `open_time` (`TIME`), `close_time` (`TIME`), `is_open` (`BOOLEAN`), `weekend_event_only` (`BOOLEAN`).
- `blackout_slots`: `id`, `room_id`, `title`, `reason`, `start_at` (`TIMESTAMPTZ`), `end_at` (`TIMESTAMPTZ`), `created_by`, `CHECK (end_at > start_at)`.
- `pricing_rules`: `id`, `rule_key` (`UNIQUE`), `label`, `booking_category`, `duration_type` (`hourly | two_hour | three_hour | half_day | full_day | institutional_seat_hour | full_room_hour | weekend_event_half | weekend_event_full`), `price_inr` (`INTEGER NOT NULL`), `discount_percent` (`INTEGER DEFAULT 0`), `is_active` (`BOOLEAN`).
- `system_settings`: `key` (`TEXT PRIMARY KEY`), `value` (`JSONB NOT NULL`) — stores `min_booking_minutes`, `max_booking_minutes`, `buffer_minutes`, `cancellation_cutoff_hours`, `hold_expiry_minutes`, `hold_pending_approval`.

### `recurring_series`
- `id` (`UUID PRIMARY KEY`)
- `user_id` (`UUID REFERENCES users(id)`)
- `organization_name` (`TEXT NOT NULL`)
- `title` (`TEXT NOT NULL`)
- `booking_type` (`TEXT NOT NULL CHECK (booking_type IN ('institutional_bulk', 'institutional_full_room'))`)
- `seat_count` (`INTEGER NOT NULL CHECK (seat_count BETWEEN 1 AND 48)`)
- `days_of_week` (`INTEGER[] NOT NULL`)
- `start_date` (`DATE NOT NULL`)
- `end_date` (`DATE NOT NULL`)
- `start_time` (`TIME NOT NULL`)
- `end_time` (`TIME NOT NULL`)
- `status` (`TEXT NOT NULL`)
- `quoted_total_inr` (`INTEGER`)

### `bookings`
- `id` (`UUID PRIMARY KEY`)
- `booking_code` (`TEXT UNIQUE NOT NULL`, e.g. `SU-2026-0001`)
- `user_id` (`UUID NOT NULL REFERENCES users(id)`)
- `room_id` (`INTEGER NOT NULL DEFAULT 1 REFERENCES rooms(id)`)
- `series_id` (`UUID REFERENCES recurring_series(id)`)
- `booking_type` (`TEXT NOT NULL CHECK (booking_type IN ('individual_seat', 'institutional_bulk', 'institutional_full_room', 'weekend_event'))`)
- `is_full_room` (`BOOLEAN NOT NULL DEFAULT FALSE`)
- `seat_count` (`INTEGER NOT NULL CHECK (seat_count BETWEEN 1 AND 48)`)
- `start_at` (`TIMESTAMPTZ NOT NULL`)
- `end_at` (`TIMESTAMPTZ NOT NULL`)
- `buffer_minutes` (`INTEGER NOT NULL DEFAULT 0`)
- `status` (`TEXT NOT NULL CHECK (status IN ('draft','requested','pending_approval','approved','awaiting_payment','confirmed','cancelled','completed','rejected','expired'))`)
- `approval_status` (`TEXT NOT NULL CHECK (approval_status IN ('not_required','pending','approved','rejected','changes_requested'))`)
- `payment_status` (`TEXT NOT NULL CHECK (payment_status IN ('unpaid','deposit_paid','paid','failed','refunded','partially_refunded'))`)
- `room_subtotal_inr` (`INTEGER NOT NULL DEFAULT 0`)
- `food_subtotal_inr` (`INTEGER NOT NULL DEFAULT 0`)
- `discount_inr` (`INTEGER NOT NULL DEFAULT 0`)
- `total_price_inr` (`INTEGER NOT NULL DEFAULT 0`)
- `deposit_required_inr` (`INTEGER NOT NULL DEFAULT 0`)
- `hold_expires_at` (`TIMESTAMPTZ`)
- `cancellation_reason` (`TEXT`)
- `refund_amount_inr` (`INTEGER DEFAULT 0`)
- `admin_notes` (`TEXT`)
- `purpose` (`TEXT`)
- `created_at`, `updated_at` (`TIMESTAMPTZ`)
- Constraint: `CHECK (end_at > start_at)`

### `booking_seats`
- `id` (`SERIAL PRIMARY KEY`)
- `booking_id` (`UUID NOT NULL REFERENCES bookings(id) ON DELETE CASCADE`)
- `seat_id` (`INTEGER NOT NULL REFERENCES seats(id)`)
- `UNIQUE (booking_id, seat_id)`
- Index on `(seat_id, booking_id)` for fast conflict detection inside transactions.
- `reserved_range` (`TSTZRANGE`, `[start_at, end_at + buffer)`) and `is_active` (`BOOLEAN`), filled by trigger `trg_booking_seats_fill` and kept in sync with the parent booking's status/times by `trg_bookings_sync_seats`. Active statuses: `confirmed`, `approved`, `awaiting_payment`, `requested`, `pending_approval`.
- **`booking_seats_no_overlap`**: `EXCLUDE USING gist (seat_id WITH =, reserved_range WITH &&) WHERE (is_active)` (requires the `btree_gist` extension). The database itself rejects any second active reservation of a seat for an overlapping time (SQLSTATE `23P01`, surfaced by the API as `409 SEAT_ALREADY_BOOKED`).

### `event_details` & `event_registrations`
- `event_details`: `booking_id` (`UUID PRIMARY KEY REFERENCES bookings(id)`), `event_name`, `category`, `description`, `organizer_name`, `organizer_phone`, `organizer_email`, `expected_audience`, `seating_requirements`, `technical_requirements`, `food_requirements`, `is_published` (`BOOLEAN DEFAULT FALSE`), `ticket_price_inr` (`INTEGER DEFAULT 0`), `public_capacity` (`INTEGER DEFAULT 48`).
- `event_registrations`: `id`, `event_booking_id`, `user_id`, `attendee_name`, `attendee_email`, `attendee_phone`, `ticket_code`, `status`, `created_at`.

### `food_items`, `food_orders`, `food_order_items`
- `food_items`: `id`, `name`, `category` (`staple | meal | rice_dish | curry_palya | snack | beverage`), `description`, `price_inr`, `is_vegetarian`, `daily_quota`, `daily_remaining`, `is_available`, `image_url`.
- `food_orders`: `id`, `booking_id` (`UUID REFERENCES bookings(id)`), `user_id` (`UUID REFERENCES users(id)`), `serving_time` (`TIMESTAMPTZ NOT NULL`), `status` (`pending | confirmed | preparing | served | cancelled`), `total_inr`, `notes`.
- `food_order_items`: `id`, `food_order_id`, `food_item_id`, `quantity`, `unit_price_inr`, `line_total_inr`.

### `payments`, `audit_logs`, `notifications`
- `payments`: `id`, `booking_id`, `idempotency_key` (`UNIQUE`), `gateway_order_id`, `gateway_payment_id`, `method` (`upi | card | netbanking | institutional_invoice`), `amount_inr`, `status` (`initiated | paid | failed | refunded`), `invoice_number` (`UNIQUE`), `metadata` (`JSONB`), `created_at`.
- `audit_logs`: `id`, `actor_user_id`, `entity_type`, `entity_id`, `action`, `previous_state` (`JSONB`), `new_state` (`JSONB`), `notes`, `created_at`.
- `notifications`: `id`, `user_id`, `booking_id`, `channel` (`in_app | email | sms | push`), `title`, `message`, `is_read`, `created_at`.
