# StemUp — Smart Room Booking Platform

**Your Space to Learn, Collaborate & Connect**  
Dedicated 48-Seat Learning & Event Room · 2nd Floor, Achyuta Nilaya, 705, 34th Cross Road, 4th Block, Jayanagar, Bengaluru, Karnataka – 560011.

---

## Architecture & Key Capabilities

- **Single Designated Room, 48 Individual Seats (`A1–H6`):** Purpose-built for one location and one 48-seat event and learning room (`Asia/Kolkata` timezone). Event and full-room bookings come first; single seats are the secondary offering.
- **Centralized Transactional Availability Engine:** Real PostgreSQL (`pg` when `DATABASE_URL` is configured, or zero-setup embedded `@electric-sql/pglite` locally) with serialized locking to prevent double bookings and guarantee total occupancy never exceeds 48.
- **Weekday Individual Seat Booking:** Interactive 48-seat map matching the real room (8 rows `A`–`H`, 3 seats each side of a centre aisle, power & Ethernet tags), aimed at students and working professionals who need a quiet desk for projects, online sessions, and hackathons, `1h / 2h / 3h / Half-day / Full-day` passes, 15-minute payment holds, UPI/Card checkout, invoices & QR pass codes.
- **Institutional & Recurring Bookings:** Bulk seat (`2–47`) or full-room (`48`) requests with recurring weekly schedule builder (e.g., Mon/Wed/Fri 09:00–12:00), per-date conflict checking, and Admin custom quotation approval.
- **Weekend Events & Community:** Saturday/Sunday 48-seat event rental requests, deposit milestones, admin publishing, and attendee RSVP pass issuance.
- **Event Services:** Lighting, special event chairs, flowers, and a smart board for rent with room and event bookings, plus a pure veg lunch (Ragi Mudde, Bisi Bele Bath, Puliyogare and more) and hi-tea for any booking, with daily prep quotas and zero impact on room seating.
- **Administrator Dashboard:** Live KPIs, revenue & dish analytics, institutional/event approvals, schedule blackouts, pricing editor, kitchen prep queue, and immutable audit trail.

---

## Quick Start

```bash
# 0. Create your local settings (DEMO_MODE=true is pre-set for trying the app locally)
cp .env.example .env

# 1. Install dependencies (re-run on each new computer/OS)
npm run install:all

# 2. Run the automated booking, concurrency, payment and security tests
npm test
#    Optional: also run against a real PostgreSQL server
#    TEST_DATABASE_URL=postgres://postgres@localhost:5432/stemup_test npm test

# 3. Build backend & frontend production bundles
npm run build

# 4. Run the full-stack app (serves API + compiled React UI on http://localhost:4000)
npm start
```

For hot-reload development in two terminals:
```bash
npm run dev:server   # API on http://localhost:4000
npm run dev:client   # Vite UI on http://localhost:5173 (proxied to /api)
```

### Production checklist

- `NODE_ENV=production`, a random `JWT_SECRET` (≥ 32 chars), `DATABASE_URL` for PostgreSQL with the `btree_gist` extension available.
- `ADMIN_EMAIL` + `ADMIN_PASSWORD` to create the first administrator. Demo mode and demo data are refused in production.
- Razorpay: `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, webhook URL `https://<domain>/api/payments/webhook`.
- Mobile OTP needs an SMS provider (not yet integrated) — until then use email or Google sign-in.

---

## Working on a feature

Every feature has a permanent ID such as `PAY-07` or `FOOD-03`, listed with its status, code and tests in [FEATURES.md](./FEATURES.md). Work on one ID at a time: branch `feature/<ID>-short-name`, pull request titled `[<ID>] …`. The full workflow is in [CONTRIBUTING.md](./CONTRIBUTING.md).

---

## Research & Implementation Deliverables

- [FEATURES.md](./FEATURES.md) — Feature registry: every feature ID with status, code, tests and dependencies
- [CONTRIBUTING.md](./CONTRIBUTING.md) — Branch, commit, test and pull request workflow per feature ID
- [PROJECT_AUDIT.md](./PROJECT_AUDIT.md) — December 2026 audit of the existing implementation
- [OPEN_SOURCE_RESEARCH.md](./OPEN_SOURCE_RESEARCH.md) — Source-level study of Seatsurfing, LibreBooking and pretix

- [RESEARCH_NOTES.md](./RESEARCH_NOTES.md) — Seatsurfing, LibreBooking, pretix, Skedda, Robin, Eventbrite & Peerspace benchmarking
- [BOOKING_ARCHITECTURE.md](./BOOKING_ARCHITECTURE.md) — Centralized capacity rules, conflict matrix & lifecycle
- [DATABASE_SCHEMA.md](./DATABASE_SCHEMA.md) — PostgreSQL entities, constraints & ER diagram
- [API_DOCUMENTATION.md](./API_DOCUMENTATION.md) — Full REST endpoint contracts
- [BOOKING_WORKFLOWS.md](./BOOKING_WORKFLOWS.md) — End-to-end user & admin journeys
- [DESIGN_SYSTEM.md](./DESIGN_SYSTEM.md) — Warm wood & deep charcoal visual identity
- [TEST_CASES.md](./TEST_CASES.md) — Verification matrix for all automated tests, each linked to its feature ID
- [IMPLEMENTATION_ROADMAP.md](./IMPLEMENTATION_ROADMAP.md) — Phased implementation status
