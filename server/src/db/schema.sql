-- StemUp Smart Room Booking Platform - PostgreSQL Schema
-- Single Designated Room (48 Seats) | Timezone: Asia/Kolkata

CREATE TABLE IF NOT EXISTS rooms (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  name TEXT NOT NULL,
  tagline TEXT NOT NULL,
  description TEXT NOT NULL,
  address TEXT NOT NULL,
  capacity INTEGER NOT NULL CHECK (capacity = 48),
  timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata',
  amenities JSONB NOT NULL DEFAULT '[]'::jsonb,
  photos JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS seats (
  id INTEGER PRIMARY KEY,
  room_id INTEGER NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  seat_code TEXT UNIQUE NOT NULL,
  row_label TEXT NOT NULL,
  col_number INTEGER NOT NULL CHECK (col_number BETWEEN 1 AND 8), -- room uses 1-6 (3 | aisle | 3)
  zone TEXT NOT NULL CHECK (zone IN ('front_focus', 'center_collaborative', 'rear_quiet')),
  has_ethernet BOOLEAN NOT NULL DEFAULT TRUE,
  has_power_outlet BOOLEAN NOT NULL DEFAULT TRUE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY,
  full_name TEXT NOT NULL,
  phone TEXT UNIQUE,
  email TEXT UNIQUE,
  password_hash TEXT,
  auth_provider TEXT NOT NULL DEFAULT 'local' CHECK (auth_provider IN ('phone', 'google', 'email', 'local')),
  google_sub TEXT UNIQUE,
  avatar_url TEXT,
  phone_verified BOOLEAN NOT NULL DEFAULT FALSE,
  email_verified BOOLEAN NOT NULL DEFAULT FALSE,
  role TEXT NOT NULL CHECK (role IN ('student', 'professional', 'institution', 'organizer', 'admin')),
  organization_name TEXT,
  last_login_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Idempotent column upgrades for existing local/PostgreSQL databases
ALTER TABLE users ADD COLUMN IF NOT EXISTS auth_provider TEXT NOT NULL DEFAULT 'local';
ALTER TABLE users ADD COLUMN IF NOT EXISTS google_sub TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar_url TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS phone_verified BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS email_verified BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS last_login_at TIMESTAMPTZ;
ALTER TABLE users ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_google_sub ON users (google_sub) WHERE google_sub IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email_lower ON users (LOWER(email)) WHERE email IS NOT NULL;

CREATE TABLE IF NOT EXISTS otp_codes (
  id UUID PRIMARY KEY,
  phone TEXT NOT NULL,
  code TEXT NOT NULL,
  purpose TEXT NOT NULL DEFAULT 'auth' CHECK (purpose IN ('auth', 'signup', 'login', 'phone_link')),
  attempts INTEGER NOT NULL DEFAULT 0,
  expires_at TIMESTAMPTZ NOT NULL,
  consumed BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE otp_codes ADD COLUMN IF NOT EXISTS purpose TEXT NOT NULL DEFAULT 'auth';
ALTER TABLE otp_codes ADD COLUMN IF NOT EXISTS attempts INTEGER NOT NULL DEFAULT 0;
CREATE INDEX IF NOT EXISTS idx_otp_codes_phone_created ON otp_codes (phone, created_at DESC);

CREATE TABLE IF NOT EXISTS operating_hours (
  day_of_week INTEGER PRIMARY KEY CHECK (day_of_week BETWEEN 0 AND 6),
  day_name TEXT NOT NULL,
  open_time TEXT NOT NULL,
  close_time TEXT NOT NULL,
  is_open BOOLEAN NOT NULL DEFAULT TRUE,
  weekend_event_only BOOLEAN NOT NULL DEFAULT FALSE
);

CREATE TABLE IF NOT EXISTS blackout_slots (
  id UUID PRIMARY KEY,
  room_id INTEGER NOT NULL DEFAULT 1 REFERENCES rooms(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  reason TEXT,
  start_at TIMESTAMPTZ NOT NULL,
  end_at TIMESTAMPTZ NOT NULL,
  created_by UUID REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (end_at > start_at)
);

CREATE INDEX IF NOT EXISTS idx_blackout_slots_time ON blackout_slots (start_at, end_at);

CREATE TABLE IF NOT EXISTS pricing_rules (
  id SERIAL PRIMARY KEY,
  rule_key TEXT UNIQUE NOT NULL,
  label TEXT NOT NULL,
  booking_category TEXT NOT NULL CHECK (booking_category IN ('individual', 'institutional', 'event')),
  duration_type TEXT NOT NULL,
  price_inr INTEGER NOT NULL CHECK (price_inr >= 0),
  discount_percent INTEGER NOT NULL DEFAULT 0 CHECK (discount_percent BETWEEN 0 AND 100),
  description TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS system_settings (
  key TEXT PRIMARY KEY,
  value JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS recurring_series (
  id UUID PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  organization_name TEXT NOT NULL,
  title TEXT NOT NULL,
  booking_type TEXT NOT NULL CHECK (booking_type IN ('institutional_bulk', 'institutional_full_room')),
  seat_count INTEGER NOT NULL CHECK (seat_count BETWEEN 1 AND 48),
  days_of_week JSONB NOT NULL,
  start_date TEXT NOT NULL,
  end_date TEXT NOT NULL,
  start_time TEXT NOT NULL,
  end_time TEXT NOT NULL,
  status TEXT NOT NULL,
  quoted_total_inr INTEGER NOT NULL DEFAULT 0,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS bookings (
  id UUID PRIMARY KEY,
  booking_code TEXT UNIQUE NOT NULL,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  room_id INTEGER NOT NULL DEFAULT 1 REFERENCES rooms(id),
  series_id UUID REFERENCES recurring_series(id) ON DELETE SET NULL,
  booking_type TEXT NOT NULL CHECK (
    booking_type IN ('individual_seat', 'institutional_bulk', 'institutional_full_room', 'weekend_event')
  ),
  duration_type TEXT,
  is_full_room BOOLEAN NOT NULL DEFAULT FALSE,
  seat_count INTEGER NOT NULL CHECK (seat_count BETWEEN 1 AND 48),
  start_at TIMESTAMPTZ NOT NULL,
  end_at TIMESTAMPTZ NOT NULL,
  buffer_minutes INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL CHECK (
    status IN (
      'draft',
      'requested',
      'pending_approval',
      'approved',
      'awaiting_payment',
      'confirmed',
      'cancelled',
      'completed',
      'rejected',
      'expired'
    )
  ),
  approval_status TEXT NOT NULL CHECK (
    approval_status IN ('not_required', 'pending', 'approved', 'rejected', 'changes_requested')
  ),
  payment_status TEXT NOT NULL CHECK (
    payment_status IN ('unpaid', 'deposit_paid', 'paid', 'failed', 'refunded', 'partially_refunded')
  ),
  room_subtotal_inr INTEGER NOT NULL DEFAULT 0,
  food_subtotal_inr INTEGER NOT NULL DEFAULT 0,
  discount_inr INTEGER NOT NULL DEFAULT 0,
  total_price_inr INTEGER NOT NULL DEFAULT 0,
  deposit_required_inr INTEGER NOT NULL DEFAULT 0,
  hold_expires_at TIMESTAMPTZ,
  cancellation_reason TEXT,
  refund_amount_inr INTEGER NOT NULL DEFAULT 0,
  admin_notes TEXT,
  purpose TEXT,
  qr_pass_code TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (end_at > start_at)
);

CREATE INDEX IF NOT EXISTS idx_bookings_time_status ON bookings (start_at, end_at, status);
CREATE INDEX IF NOT EXISTS idx_bookings_user ON bookings (user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS booking_seats (
  id SERIAL PRIMARY KEY,
  booking_id UUID NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  seat_id INTEGER NOT NULL REFERENCES seats(id),
  UNIQUE (booking_id, seat_id)
);

CREATE INDEX IF NOT EXISTS idx_booking_seats_seat ON booking_seats (seat_id, booking_id);

CREATE TABLE IF NOT EXISTS event_details (
  booking_id UUID PRIMARY KEY REFERENCES bookings(id) ON DELETE CASCADE,
  event_name TEXT NOT NULL,
  category TEXT NOT NULL,
  description TEXT NOT NULL,
  organizer_name TEXT NOT NULL,
  organizer_phone TEXT NOT NULL,
  organizer_email TEXT NOT NULL,
  expected_audience INTEGER NOT NULL CHECK (expected_audience BETWEEN 1 AND 48),
  seating_requirements TEXT,
  technical_requirements TEXT,
  food_requirements TEXT,
  is_published BOOLEAN NOT NULL DEFAULT FALSE,
  ticket_price_inr INTEGER NOT NULL DEFAULT 0,
  public_capacity INTEGER NOT NULL DEFAULT 48 CHECK (public_capacity BETWEEN 1 AND 48)
);

CREATE TABLE IF NOT EXISTS event_registrations (
  id UUID PRIMARY KEY,
  event_booking_id UUID NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  attendee_name TEXT NOT NULL,
  attendee_email TEXT NOT NULL,
  attendee_phone TEXT NOT NULL,
  ticket_code TEXT UNIQUE NOT NULL,
  status TEXT NOT NULL DEFAULT 'registered' CHECK (status IN ('registered', 'checked_in', 'cancelled')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS food_items (
  id UUID PRIMARY KEY,
  name TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('staple', 'meal', 'rice_dish', 'curry_palya', 'snack', 'beverage')),
  description TEXT NOT NULL,
  price_inr INTEGER NOT NULL CHECK (price_inr > 0),
  is_vegetarian BOOLEAN NOT NULL DEFAULT TRUE,
  daily_quota INTEGER NOT NULL DEFAULT 40,
  daily_remaining INTEGER NOT NULL DEFAULT 40,
  is_available BOOLEAN NOT NULL DEFAULT TRUE,
  image_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS food_orders (
  id UUID PRIMARY KEY,
  booking_id UUID NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  serving_time TIMESTAMPTZ NOT NULL,
  status TEXT NOT NULL DEFAULT 'confirmed' CHECK (status IN ('pending', 'confirmed', 'preparing', 'served', 'cancelled')),
  total_inr INTEGER NOT NULL DEFAULT 0,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS food_order_items (
  id UUID PRIMARY KEY,
  food_order_id UUID NOT NULL REFERENCES food_orders(id) ON DELETE CASCADE,
  food_item_id UUID NOT NULL REFERENCES food_items(id),
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  unit_price_inr INTEGER NOT NULL,
  line_total_inr INTEGER NOT NULL
);

ALTER TABLE bookings ADD COLUMN IF NOT EXISTS services_subtotal_inr INTEGER NOT NULL DEFAULT 0;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS custom_requirements TEXT;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS quote_reason TEXT;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS original_room_subtotal_inr INTEGER;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS original_total_price_inr INTEGER;

CREATE TABLE IF NOT EXISTS service_items (
  id UUID PRIMARY KEY,
  name TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('seating', 'decor', 'lighting', 'audio_visual', 'shamiana', 'hospitality')),
  description TEXT NOT NULL,
  price_inr INTEGER NOT NULL CHECK (price_inr > 0),
  unit_label TEXT NOT NULL DEFAULT 'per booking',
  max_quantity INTEGER NOT NULL DEFAULT 20,
  is_available BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS service_orders (
  id UUID PRIMARY KEY,
  booking_id UUID NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'confirmed' CHECK (status IN ('pending', 'confirmed', 'preparing', 'served', 'cancelled')),
  total_inr INTEGER NOT NULL DEFAULT 0,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS service_order_items (
  id UUID PRIMARY KEY,
  service_order_id UUID NOT NULL REFERENCES service_orders(id) ON DELETE CASCADE,
  service_item_id UUID NOT NULL REFERENCES service_items(id),
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  unit_price_inr INTEGER NOT NULL,
  line_total_inr INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS payments (
  id UUID PRIMARY KEY,
  booking_id UUID NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  idempotency_key TEXT UNIQUE NOT NULL,
  gateway_order_id TEXT NOT NULL,
  gateway_payment_id TEXT,
  method TEXT NOT NULL CHECK (method IN ('upi', 'card', 'netbanking', 'institutional_invoice')),
  amount_inr INTEGER NOT NULL CHECK (amount_inr >= 0),
  status TEXT NOT NULL CHECK (status IN ('initiated', 'paid', 'failed', 'refunded')),
  invoice_number TEXT UNIQUE,
  failure_reason TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id UUID PRIMARY KEY,
  actor_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  action TEXT NOT NULL,
  previous_state JSONB,
  new_state JSONB,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS notifications (
  id UUID PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  booking_id UUID REFERENCES bookings(id) ON DELETE CASCADE,
  channel TEXT NOT NULL DEFAULT 'in_app',
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ---------------------------------------------------------------------------
-- Database-level double-booking protection (defence in depth, added Dec 2026).
-- The application already serializes bookings with an advisory lock; this
-- exclusion constraint guarantees that no two *active* reservations can ever
-- hold the same seat for overlapping time ranges, whatever code path writes.
-- Range = [start_at, end_at + buffer) so cleaning buffers are respected.
-- ---------------------------------------------------------------------------
CREATE EXTENSION IF NOT EXISTS btree_gist;

ALTER TABLE booking_seats ADD COLUMN IF NOT EXISTS reserved_range TSTZRANGE;
ALTER TABLE booking_seats ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE;

CREATE OR REPLACE FUNCTION stemup_booking_holds_seats(p_status TEXT) RETURNS BOOLEAN
LANGUAGE sql IMMUTABLE AS $$
  SELECT p_status IN ('confirmed', 'approved', 'awaiting_payment', 'requested', 'pending_approval');
$$;

CREATE OR REPLACE FUNCTION stemup_booking_seats_fill() RETURNS TRIGGER
LANGUAGE plpgsql AS $$
DECLARE
  b RECORD;
BEGIN
  SELECT start_at, end_at, buffer_minutes, status INTO b FROM bookings WHERE id = NEW.booking_id;
  NEW.reserved_range := tstzrange(b.start_at, b.end_at + make_interval(mins => b.buffer_minutes), '[)');
  NEW.is_active := stemup_booking_holds_seats(b.status);
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_booking_seats_fill ON booking_seats;
CREATE TRIGGER trg_booking_seats_fill
  BEFORE INSERT ON booking_seats
  FOR EACH ROW EXECUTE FUNCTION stemup_booking_seats_fill();

CREATE OR REPLACE FUNCTION stemup_bookings_sync_seats() RETURNS TRIGGER
LANGUAGE plpgsql AS $$
BEGIN
  UPDATE booking_seats
  SET reserved_range = tstzrange(NEW.start_at, NEW.end_at + make_interval(mins => NEW.buffer_minutes), '[)'),
      is_active = stemup_booking_holds_seats(NEW.status)
  WHERE booking_id = NEW.id;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_bookings_sync_seats ON bookings;
CREATE TRIGGER trg_bookings_sync_seats
  AFTER UPDATE OF status, start_at, end_at, buffer_minutes ON bookings
  FOR EACH ROW EXECUTE FUNCTION stemup_bookings_sync_seats();

-- Backfill rows created before this migration
UPDATE booking_seats bs
SET reserved_range = tstzrange(b.start_at, b.end_at + make_interval(mins => b.buffer_minutes), '[)'),
    is_active = stemup_booking_holds_seats(b.status)
FROM bookings b
WHERE b.id = bs.booking_id AND bs.reserved_range IS NULL;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'booking_seats_no_overlap') THEN
    BEGIN
      ALTER TABLE booking_seats
        ADD CONSTRAINT booking_seats_no_overlap
        EXCLUDE USING gist (seat_id WITH =, reserved_range WITH &&) WHERE (is_active);
    EXCEPTION WHEN exclusion_violation THEN
      RAISE WARNING 'booking_seats_no_overlap not created: existing overlapping reservations must be resolved first';
    END;
  END IF;
END;
$$;

-- Seat layout matches the physical room: 8 rows (A-H), 3 seats left of the centre aisle (1-3)
-- and 3 seats right of it (4-6). Databases seeded with the old 6 x 8 grid are renumbered in place;
-- seat ids stay the same, so existing bookings keep pointing at the same seat records.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM seats WHERE col_number > 6) THEN
    UPDATE seats SET seat_code = 'TMP-' || id::text;
    UPDATE seats
       SET row_label = chr(65 + (id - 1) / 6),
           col_number = ((id - 1) % 6) + 1,
           seat_code = chr(65 + (id - 1) / 6) || (((id - 1) % 6) + 1)::text,
           zone = CASE
                    WHEN (id - 1) / 6 < 3 THEN 'front_focus'
                    WHEN (id - 1) / 6 < 6 THEN 'center_collaborative'
                    ELSE 'rear_quiet'
                  END;
  END IF;
END $$;

ALTER TABLE event_registrations ADD COLUMN IF NOT EXISTS quantity INTEGER NOT NULL DEFAULT 1;
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS audience TEXT NOT NULL DEFAULT 'customer';
ALTER TABLE food_items ADD COLUMN IF NOT EXISTS is_deleted BOOLEAN NOT NULL DEFAULT FALSE;

CREATE TABLE IF NOT EXISTS venue_issues (
  id UUID PRIMARY KEY,
  issue_code TEXT UNIQUE NOT NULL,
  booking_id UUID REFERENCES bookings(id) ON DELETE SET NULL,
  booking_code TEXT,
  user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  user_name TEXT NOT NULL,
  user_phone TEXT,
  role_context TEXT NOT NULL,
  spot TEXT NOT NULL,
  category TEXT NOT NULL,
  urgency TEXT NOT NULL DEFAULT 'normal',
  description TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'in_progress', 'resolved')),
  admin_note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS spot_orders (
  id UUID PRIMARY KEY,
  order_code TEXT UNIQUE NOT NULL,
  booking_id UUID REFERENCES bookings(id) ON DELETE SET NULL,
  booking_code TEXT,
  user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  user_name TEXT NOT NULL,
  spot TEXT NOT NULL,
  role_context TEXT NOT NULL,
  serve_mode TEXT NOT NULL,
  serving_time TEXT NOT NULL,
  notes TEXT,
  items JSONB NOT NULL DEFAULT '[]'::jsonb,
  total_inr INTEGER NOT NULL DEFAULT 0,
  payment_mode TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'received' CHECK (status IN ('received', 'preparing', 'delivered')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ---------------------------------------------------------------------------
-- Smart Booking Check-in / Check-out & Timer (idempotent extensions)
-- Preserves existing `bookings.status` values & exclusion constraints while
-- tracking physical attendance lifecycle in `booking_status`.
-- ---------------------------------------------------------------------------
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS check_in_time TIMESTAMPTZ;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS check_out_time TIMESTAMPTZ;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS booking_status TEXT NOT NULL DEFAULT 'upcoming';
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS actual_usage_minutes INTEGER;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS reminder_10_sent BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS reminder_5_sent BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS reminder_expiry_sent BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS no_show_notified BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS extended_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS last_extended_at TIMESTAMPTZ;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS resolved_by UUID REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS resolved_at TIMESTAMPTZ;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS resolution_notes TEXT;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'bookings_booking_status_check') THEN
    ALTER TABLE bookings
      ADD CONSTRAINT bookings_booking_status_check
      CHECK (booking_status IN ('upcoming', 'active', 'overdue', 'completed', 'no_show', 'cancelled'));
  END IF;
END;
$$;

-- Backfill booking_status for historical rows created before check-in/out existed
UPDATE bookings
SET booking_status = CASE
  WHEN status = 'completed' THEN 'completed'
  WHEN status IN ('cancelled', 'rejected', 'expired') THEN 'cancelled'
  ELSE booking_status
END
WHERE booking_status = 'upcoming' AND status IN ('completed', 'cancelled', 'rejected', 'expired');

CREATE INDEX IF NOT EXISTS idx_bookings_checkin_status ON bookings (booking_status, end_at);
CREATE INDEX IF NOT EXISTS idx_bookings_status_lifecycle ON bookings (status, booking_status, start_at);

-- ---------------------------------------------------------------------------
-- Hackathon Hosting & Management (linked to existing bookings & event_details)
-- ---------------------------------------------------------------------------
ALTER TABLE event_details ADD COLUMN IF NOT EXISTS event_type TEXT NOT NULL DEFAULT 'general';

CREATE TABLE IF NOT EXISTS hackathon_details (
  booking_id UUID PRIMARY KEY REFERENCES bookings(id) ON DELETE CASCADE,
  banner_url TEXT,
  theme_category TEXT NOT NULL,
  mode TEXT NOT NULL DEFAULT 'offline' CHECK (mode IN ('online', 'offline', 'hybrid')),
  venue_details TEXT,
  external_registration_url TEXT,
  registration_mode TEXT NOT NULL DEFAULT 'internal' CHECK (registration_mode IN ('internal', 'external')),
  min_team_size INTEGER NOT NULL DEFAULT 1 CHECK (min_team_size >= 1),
  max_team_size INTEGER NOT NULL DEFAULT 4 CHECK (max_team_size >= min_team_size),
  max_teams INTEGER NOT NULL DEFAULT 12 CHECK (max_teams >= 1),
  registration_deadline TIMESTAMPTZ NOT NULL,
  prize_pool TEXT,
  rules_regulations TEXT,
  submission_deadline TIMESTAMPTZ,
  timer_status TEXT NOT NULL DEFAULT 'not_started' CHECK (timer_status IN ('not_started', 'running', 'paused', 'ended')),
  timer_duration_seconds INTEGER,
  timer_started_at TIMESTAMPTZ,
  timer_remaining_seconds INTEGER,
  timer_warning_sent BOOLEAN NOT NULL DEFAULT FALSE,
  timer_ended_sent BOOLEAN NOT NULL DEFAULT FALSE,
  results_published BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS hackathon_teams (
  id UUID PRIMARY KEY,
  hackathon_booking_id UUID NOT NULL REFERENCES hackathon_details(booking_id) ON DELETE CASCADE,
  team_name TEXT NOT NULL,
  leader_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  leader_name TEXT NOT NULL,
  leader_email TEXT NOT NULL,
  leader_phone TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'approved' CHECK (status IN ('pending', 'approved', 'rejected', 'removed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_hackathon_teams_unique_name
  ON hackathon_teams (hackathon_booking_id, LOWER(team_name))
  WHERE status NOT IN ('rejected', 'removed');
CREATE INDEX IF NOT EXISTS idx_hackathon_teams_hackathon ON hackathon_teams (hackathon_booking_id, status);

CREATE TABLE IF NOT EXISTS hackathon_team_members (
  id UUID PRIMARY KEY,
  team_id UUID NOT NULL REFERENCES hackathon_teams(id) ON DELETE CASCADE,
  member_name TEXT NOT NULL,
  member_email TEXT NOT NULL,
  member_phone TEXT,
  role TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('leader', 'member')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_hackathon_team_members_team ON hackathon_team_members (team_id);

CREATE TABLE IF NOT EXISTS hackathon_problem_statements (
  id UUID PRIMARY KEY,
  hackathon_booking_id UUID NOT NULL REFERENCES hackathon_details(booking_id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  category TEXT NOT NULL,
  description TEXT NOT NULL,
  pdf_url TEXT,
  pdf_filename TEXT,
  is_published BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_hackathon_problems_hackathon ON hackathon_problem_statements (hackathon_booking_id, is_published);

CREATE TABLE IF NOT EXISTS hackathon_announcements (
  id UUID PRIMARY KEY,
  hackathon_booking_id UUID NOT NULL REFERENCES hackathon_details(booking_id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  priority TEXT NOT NULL DEFAULT 'info' CHECK (priority IN ('info', 'schedule', 'deadline', 'urgent')),
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_hackathon_announcements_hackathon ON hackathon_announcements (hackathon_booking_id, created_at DESC);

CREATE TABLE IF NOT EXISTS hackathon_results (
  id UUID PRIMARY KEY,
  hackathon_booking_id UUID NOT NULL REFERENCES hackathon_details(booking_id) ON DELETE CASCADE,
  team_id UUID REFERENCES hackathon_teams(id) ON DELETE SET NULL,
  team_name TEXT NOT NULL,
  rank_label TEXT NOT NULL,
  rank_order INTEGER NOT NULL DEFAULT 1,
  prize TEXT,
  project_summary TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_hackathon_results_hackathon ON hackathon_results (hackathon_booking_id, rank_order ASC);
