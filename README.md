# StemUp — Smart Room Booking Platform

**Your Space to Learn, Collaborate & Connect**  
Dedicated 48-Seat Learning & Event Room · 2nd Floor, Achyuta Nilaya, 705, 34th Cross Road, 4th Block, Jayanagar, Bengaluru, Karnataka – 560011.

---

## Architecture & Key Capabilities

- **Single Designated Room, 48 Individual Seats (`A1–F8`):** Purpose-built for one location and one 48-seat classroom/seminar room (`Asia/Kolkata` timezone).
- **Centralized Transactional Availability Engine:** Real PostgreSQL (`pg` when `DATABASE_URL` is configured, or zero-setup embedded `@electric-sql/pglite` locally) with serialized locking to prevent double bookings and guarantee total occupancy never exceeds 48.
- **Weekday Individual Seat Booking:** Interactive 48-seat map (`6×8` rows with central aisle, power & Ethernet tags), `1h / 2h / 3h / Half-day / Full-day` passes, 15-minute payment holds, UPI/Card checkout, invoices & QR pass codes.
- **Institutional & Recurring Bookings:** Bulk seat (`2–47`) or full-room (`48`) requests with recurring weekly schedule builder (e.g., Mon/Wed/Fri 09:00–12:00), per-date conflict checking, and Admin custom quotation approval.
- **Weekend Events & Community:** Saturday/Sunday 48-seat event rental requests, deposit milestones, admin publishing, and attendee RSVP pass issuance.
- **Optional Karnataka-Style Homemade Food Pre-Ordering:** Ragi Mudde, Anna & Vegetable Sambar, Bisi Bele Bath, Akki Rotti, Maddur Vada & Filter Coffee, and Neer Majjige with daily prep quotas and zero impact on room seating.
- **Administrator Dashboard:** Live KPIs, revenue & dish analytics, institutional/event approvals, schedule blackouts, pricing editor, kitchen prep queue, and immutable audit trail.

---

## Quick Start

```bash
# 1. Install dependencies (already installed if built here)
npm run install:all

# 2. Run all 16 automated booking, concurrency, and payment tests
npm test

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

---

## Research & Implementation Deliverables

- [RESEARCH_NOTES.md](./RESEARCH_NOTES.md) — Seatsurfing, LibreBooking, pretix, Skedda, Robin, Eventbrite & Peerspace benchmarking
- [BOOKING_ARCHITECTURE.md](./BOOKING_ARCHITECTURE.md) — Centralized capacity rules, conflict matrix & lifecycle
- [DATABASE_SCHEMA.md](./DATABASE_SCHEMA.md) — PostgreSQL entities, constraints & ER diagram
- [API_DOCUMENTATION.md](./API_DOCUMENTATION.md) — Full REST endpoint contracts
- [BOOKING_WORKFLOWS.md](./BOOKING_WORKFLOWS.md) — End-to-end user & admin journeys
- [DESIGN_SYSTEM.md](./DESIGN_SYSTEM.md) — Warm wood & deep charcoal visual identity
- [TEST_CASES.md](./TEST_CASES.md) — Verification matrix for all 16 mandatory STEMUP scenarios
- [IMPLEMENTATION_ROADMAP.md](./IMPLEMENTATION_ROADMAP.md) — Phased implementation status
