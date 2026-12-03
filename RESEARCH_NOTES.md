# StemUp — Research Notes & Benchmarking

**Research Snapshot Date:** 27 November 2026  
**Scope:** One designated, technology-enabled 48-seat learning & event room at 2nd Floor, Achyuta Nilaya, 705, 34th Cross Road, 4th Block, Jayanagar, Bengaluru, Karnataka – 560011.

---

## 1. Executive Summary

Before architecting the StemUp Smart Room Booking Platform, we evaluated three open-source booking/scheduling systems (**Seatsurfing**, **LibreBooking**, **pretix**) and four commercial booking platforms (**Skedda**, **Robin**, **Eventbrite**, **Peerspace**).

Key architectural conclusion: **None of the single reference systems covers StemUp's exact hybrid model out of the box.**
- Seat-booking tools (Seatsurfing, Robin) excel at spatial seat maps and short-term desk occupancy, but lack institutional recurring quotation approvals, weekend full-room event workflows, and integrated food add-ons.
- Resource schedulers (LibreBooking) excel at recurring schedules, blackouts, and admin approvals, but lack interactive 48-seat spatial pickers and modern Gen-Z consumer checkout UX.
- Event platforms (pretix, Eventbrite) excel at ticket lifecycles, payment expiry, and QR check-in, but separate venue rental from attendee ticketing.
- Venue marketplaces (Peerspace) excel at facility trust, high-resolution space photography, and transparent hourly/event pricing, but introduce unnecessary multi-venue marketplace complexity.

StemUp unifies these proven patterns into a **single-room, 48-seat centralized availability engine** running on **Node.js + Express + TypeScript + PostgreSQL** and **React + TypeScript + Tailwind CSS**.

---

## 2. Open-Source Repository Research

### 2.1 Seatsurfing (`seatsurfing/seatsurfing`)
- **Stack & License:** Go REST backend, React/TypeScript frontend (Booking PWA + Admin UI), PostgreSQL (`POSTGRES_URL`), Docker Compose deployment. **License: GPL-3.0** (copyleft — no source code copied; concepts studied cleanly).
- **What Works Well:**
  - Spatial mapping: Floor plans store `(x, y)` coordinates per seat/desk so the frontend renders live status (`available`, `booked`, `blocked`) directly over an interactive map.
  - Mobile-first Booking PWA alongside a dedicated Admin UI.
  - Clear separation between location/room entity and individual seat records.
- **Limitations for StemUp:**
  - Designed for internal enterprise desk-hotelting across multiple offices, not paid external bookings (no Razorpay/UPI checkout, no custom institutional quotations, no catering).
- **Feature Classification:**
  - Interactive spatial 48-seat layout with live color states — **Adopt**
  - Coordinate/grid-backed seat records in PostgreSQL — **Adopt**
  - List-view fallback alongside map view for mobile accessibility — **Adopt**
  - Multi-building enterprise directory / CalDAV enterprise SSO — **Reject** (single-room scope)

### 2.2 LibreBooking (`LibreBooking/librebooking`)
- **Stack & License:** PHP, MySQL/MariaDB, REST API (`/Blackouts`, reservations, recurrence rules). Continuation of Booked Scheduler. **License: GPL-3.0**.
- **What Works Well:**
  - **Recurring Reservations:** Supports weekly/custom recurrence patterns (`recurrence.js`) with explicit termination dates and individual occurrence validation.
  - **Blackout Dates & Recurring Blackouts:** Admins can block specific dates/times (maintenance, internal StemUp office sessions, public holidays) and prevent external bookings.
  - **Role Separation & Approval Workflows:** Separates regular users, schedule/resource admins, and application admins; supports "pending approval" state before confirmation.
- **Limitations for StemUp:**
  - Legacy PHP UI feels like an institutional classroom portal (explicitly against StemUp's Gen-Z/modern brand direction in Section 10).
  - Resource-level only; does not natively handle 48 individual seat IDs within a single room alongside full-room buyouts.
- **Feature Classification:**
  - Recurring weekly schedule builder (e.g., Mon/Wed/Fri 09:00–12:00 for 4 weeks) — **Adopt**
  - Administrative blackout dates & time-slot blocking — **Adopt**
  - Approval workflow for institutional/event requests — **Adopt**
  - Legacy PHP table-heavy calendar UI — **Reject**

### 2.3 pretix (`pretix/pretix`)
- **Stack & License:** Python/Django, PostgreSQL, Redis, Celery. **License: GNU AGPL-3.0 with additional terms** (strict network-service copyleft — **do not copy code**; study domain model only).
- **What Works Well:**
  - **Explicit Order Lifecycle:** `Pending` -> `Paid` -> `Expired` / `Canceled` / `Refunded`. Unpaid pending holds automatically expire after a configurable timeout, releasing inventory back to the pool.
  - **Payment Webhook Idempotency:** Separates order creation from payment confirmation callbacks so duplicate webhooks never double-confirm or corrupt capacity.
  - **Cryptographic QR Check-in:** Generates unique verification tokens for digital passes/invoices.
- **Limitations for StemUp:**
  - Built for event attendee ticketing rather than hourly weekday seat rentals.
- **Feature Classification:**
  - Explicit booking & payment status state machines — **Adopt**
  - Automatic expiry of unpaid `awaiting_payment` holds — **Adopt**
  - Separation between **venue rental** (organizer booking the 48-seat room) and **attendee registration/ticketing** (public users registering for an approved weekend event) — **Adopt**
  - Offline-first `pretixSCAN` desktop sync — **Defer** (to Priority 6 QR check-in phase)

---

## 3. Commercial Product & UX Benchmarking

### 3.1 Skedda (`skedda.com/features`)
- **Observed UX Patterns:** Interactive map + day/week availability grid; deep booking rules engine (min/max duration, buffer times, advance window, role-based rules); clear inline microcopy explaining *why* a slot is unavailable.
- **Classification:**
  - Interactive availability grid + map synchronization — **Adopt**
  - Configurable min/max duration, buffer minutes, cancellation cutoff — **Adopt**
  - Custom booking questions (applied to institutional & event requests) — **Adapt**

### 3.2 Robin (`robinpowered.com`)
- **Observed UX Patterns:** Mobile-first quick desk booking, amenity badges (Wi-Fi, AC, Ethernet, power), instant status clarity, check-in auto-release for no-shows.
- **Classification:**
  - Amenity-first card & seat attributes (e.g., Ethernet port / wall power tags per seat row) — **Adopt**
  - Mobile-first 3-step seat booking flow — **Adopt**
  - Automated ghost-meeting release — **Defer** (requires physical check-in hardware/QR enforcement in Priority 6)

### 3.3 Eventbrite (`eventbrite.com/features/registration`)
- **Observed UX Patterns:** Clear event discovery cards (date, time, organizer, category, remaining spots), streamlined checkout, confirmation pass.
- **Classification:**
  - Clean weekend event listing cards & registration drawer for published events — **Adopt**
  - Multi-tier paid organizer marketplace fees — **Defer** (simple free/paid registration foundation included; full ticketing in future phase)

### 3.4 Peerspace (`peerspace.com`)
- **Observed UX Patterns:** High-trust facility photography gallery, exact capacity badge ("48 Seats"), transparent hourly/package pricing breakdown, explicit cancellation policy disclosure, and single-venue inquiry form.
- **Classification:**
  - Authentic room photography & explicit "1 Designated Room · 48 Seats" framing — **Adopt**
  - Transparent upfront pricing & cancellation policy summary before checkout — **Adopt**
  - Multi-venue geographic search & host messaging marketplace — **Reject** (StemUp operates one fixed address in Jayanagar)

---

## 4. Consolidated Adopt / Adapt / Defer / Reject Matrix

| Capability | Reference Source | Decision | StemUp Implementation |
|---|---|---|---|
| Interactive 48-seat layout (6×8) | Seatsurfing / Skedda | **Adopt** | Live SVG/CSS grid with row/seat numbers, amenity icons, real-time conflict overlay |
| Single centralized capacity engine | StemUp Architecture | **Adopt** | Server-side PostgreSQL transactional engine locking seat IDs or full-room lock |
| Recurring weekly requests | LibreBooking | **Adapt** | Weekday institutional wizard generating per-date conflict checks before submission |
| Admin blackouts & operating hours | LibreBooking / Skedda | **Adopt** | Admin can block any date/time range & set weekday/weekend hours |
| Explicit lifecycle + auto-expiry | pretix | **Adopt** | 10-state booking lifecycle; `awaiting_payment` holds expire cleanly |
| Venue booking vs attendee registration | pretix / Eventbrite | **Adopt** | Weekend Event Rental blocks the 48-seat room; published events allow attendee RSVPs |
| Karnataka homemade food add-on | StemUp Vision | **Adopt** | Optional food pre-order linked to booking ID with zero seating impact |
| Authentic room & meal visuals | Peerspace | **Adopt** | Dedicated facility & Karnataka food gallery on Home & Booking pages |
| QR check-in / Student passes / Loyalty | pretix / Robin | **Defer** | Pass codes generated in confirmation; full scanner & subscriptions in Priority 6 |
| Multi-venue marketplace / Enterprise SSO | Peerspace / Robin | **Reject** | Excluded to keep StemUp focused on 1 room, 48 seats, Jayanagar |
