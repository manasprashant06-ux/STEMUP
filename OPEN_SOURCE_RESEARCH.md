# StemUp — Open-Source Research (`OPEN_SOURCE_RESEARCH.md`)

Source code inspected on 3 December 2026 from shallow clones of the default branches. This complements the earlier, description-level `RESEARCH_NOTES.md`; where they differ, this file reflects the actual code.

**Licensing bottom line:** Seatsurfing and LibreBooking are **GPL-3.0**; pretix is **AGPL-3.0 with additional restrictive terms**. StemUp is a closed commercial product, so **no source code from any of the three is copied**. We reuse *ideas and patterns* only, which copyright does not cover. Permissively licensed libraries (MIT/Apache) are used directly.

---

## 1. Seatsurfing — github.com/seatsurfing/seatsurfing

| | |
|---|---|
| What it does | Desk/seat booking for offices: organizations → locations (floors with floor-plan image) → spaces (desks), bookings, approvals, recurring bookings, kiosk mode |
| Architecture | Go server (`server/router`, `server/service`, `server/repository`), PostgreSQL via raw SQL, React/Next.js UI, Docker Compose; schema upgrades in `repository/db-updates.go` |
| Maintenance | Very active (release 1.146.1 on 3 Dec 2026), release-please, e2e tests, SECURITY.md |
| License | GPL-3.0 |

**Relevant code observed**

* `repository/booking-repository.go → GetConflicts()`: conflict = same `space_id` and `enter_time < $leave AND leave_time > $enter` (half-open ranges, so back-to-back bookings are allowed). Plain btree index `(space_id, enter_time, leave_time)`; no exclusion constraint.
* `AcquireBookingCreateLock()`: transaction-scoped `pg_advisory_xact_lock(hashtextextended(userID))` **and** one on the location ID before checking conflicts and inserting.
* `repository/space-repository.go`: every space stores `x, y, width, height, rotation, shape` — the floor plan is data, edited by admins over an uploaded image, not hard-coded in the UI.
* Approval flag on bookings (`approved`) plus `/pendingapprovals/` endpoints; recurring bookings stored as a series with `cadence` and `end_date`, expanded into individual bookings.

**Adopt / Adapt / Defer / Reject**

| Pattern | Decision | StemUp application |
|---|---|---|
| Half-open overlap rule | **Adopt** (already matches) | Keep `start < other_end AND end > other_start` |
| Advisory lock per location before check-and-insert | **Adopt** (already matches) | `pg_advisory_xact_lock(1)` for the single room |
| Belt-and-braces DB constraint | **Adapt** (Seatsurfing lacks it; we add it) | `btree_gist` `EXCLUDE` on seat × `tstzrange` — implemented this session |
| Space coordinates for floor plan | **Adapt** | Add `pos_x, pos_y, rotation` to `seats`; admin layout editor; render map from data, verified against the physical room |
| Series expanded into concrete bookings | **Adopt** (already matches) | `recurring_series` → per-date `bookings` |
| Multi-organization / multi-location model | **Reject** | StemUp is one room |
| Kiosk mode, CalDAV sync | **Defer** | Possible later for a door tablet |

## 2. LibreBooking — github.com/LibreBooking/app

| | |
|---|---|
| What it does | General resource scheduling (rooms, equipment) with schedules, blackouts, quotas, approvals, reminders, waitlists, credits/payments |
| Architecture | PHP, MySQL, Smarty templates; domain model in `Domain/`, validation rules in `lib/Application/Reservation/Validation/` |
| Maintenance | Active (dependency bumps on 2 Dec 2026) |
| License | GPL-3.0 |

**Relevant code observed**

* Validation is a **chain of small rule classes** (`IReservationValidationRule`): `ReservationStartTimeRule`, `ResourceAvailabilityRule`, `QuotaRule`, `RequiresApprovalRule`, `ResourceCrossDayRule`, `AdminExcludedRule`, … processed by `ReservationValidationRuleProcessor`. Each returns `ReservationRuleResult(isValid, message, canRetry, retryMessage, retryParameters, canJoinWaitlist)`.
* `ResourceAvailabilityRule` compares each instance of a series against `BufferedTimes()` of existing items; on conflict it offers a **retry with `SKIP_CONFLICTS`**, removing only conflicting instances. Single-instance conflicts offer **join waitlist**.
* `Domain/Values/SeriesUpdateScope.php`: edits apply to **this instance / future instances / full series**.
* `Blackout` is a first-class domain object that wins over reservations; `RepeatOptions` models daily/weekly/monthly recurrence.

**Decisions**

| Pattern | Decision | StemUp application |
|---|---|---|
| Rule-chain validation with structured results | **Adapt** | Refactor `validateWindowAgainstRoomRules` into ordered rules (closed day, hours, weekend-only, min/max, not-in-past, blackout, capacity) returning codes the UI can explain |
| Skip conflicting dates & retry | **Adopt** (already present as `skipConflictingDates`) | Keep; show which dates were dropped |
| Series edit scope | **Adopt** (Phase 4) | Cancel/modify one session, future sessions, or whole term |
| Buffered times | **Adopt** (already present) | `buffer_minutes` included in overlap window and DB range |
| Waitlist for single slot | **Defer** (Phase 6+) | Notify when seats free up |
| Credits system, accessories, resource groups | **Reject** | Not relevant |

## 3. pretix — github.com/pretix/pretix

| | |
|---|---|
| What it does | Ticket shop and event management: items/variations, quotas, orders, payments, check-in lists |
| Architecture | Python/Django, Celery, PostgreSQL; models in `src/pretix/base/models`, services in `src/pretix/base/services` |
| Maintenance | Very active (1 Dec 2026) |
| License | **AGPL-3.0 + additional terms** forbidding, among others, offering it as a service to third parties and requiring a "powered by pretix" notice. Not usable as embedded code in StemUp. |

**Relevant code observed**

* `models/items.py → Quota`: availability computed per quota from paid + pending orders + cart reservations, returning states like `AVAILABILITY_OK / RESERVED / GONE`.
* `models/orders.py → Order`: statuses `pending → paid / expired / canceled`, with an `expires` timestamp after which unpaid orders release capacity; separate `OrderPayment` and `OrderRefund` rows with their own provider state.
* `services/locking.py` + `services/orders.py`: capacity checks run under explicit locks.
* Check-in lists with per-ticket secrets.

**Decisions**

| Pattern | Decision | StemUp application |
|---|---|---|
| Venue booking ≠ ticket sale | **Adopt** | Already separated: `bookings` (room) vs `event_registrations` (attendees) |
| Pending order with expiry releasing capacity | **Adopt** (already matches) | `awaiting_payment` + `hold_expires_at` |
| Separate payment & refund records with provider state | **Adapt** | Add `refunds` table and gateway refund IDs (Phase 3); paid tickets create a payable registration order |
| Quota per event | **Adapt** | `public_capacity` already; enforce under lock (already) and require payment when `ticket_price_inr > 0` |
| Check-in list with ticket secrets | **Defer** (Phase 6) | QR check-in using `ticket_code` |
| Plugins, multi-organizer shop, seating plans per event | **Reject** | Out of scope |

## 4. Commercial UX references (patterns only)

| Product | Take | Leave |
|---|---|---|
| Skedda | Interactive map selection, booking rules shown up front, custom booking questions | Multi-space admin complexity |
| Robin | Mobile-first "find a seat now", amenity badges, check-in | Enterprise integrations |
| Eventbrite | Event page hierarchy (title, date, location, price, CTA), confirmation email with QR | Marketplace discovery |
| Peerspace | Photo-led venue page, capacity/amenities/price-per-hour summary, inquiry → quote → pay | Multi-venue search |

## 5. Technology evaluation

| Tool | Type | Decision | Reason |
|---|---|---|---|
| PostgreSQL + `btree_gist` | Open source | **Use** | DB-enforced no-overlap for seats |
| PGlite | Open source (Apache-2.0/PostgreSQL) | **Keep for local dev & tests** | Zero-setup real Postgres; production uses `DATABASE_URL` |
| Prisma | Open source (Apache-2.0) | **Defer** | Exclusion constraints and advisory locks need raw SQL anyway; introduce for typed CRUD + migrations when the monorepo is set up |
| NestJS | Open source (MIT) | **Do not migrate now** | Express structure is already modular; rewrite cost > benefit |
| helmet, express-rate-limit | Open source (MIT) | **Use** (added this session) | Security headers, brute-force protection |
| Razorpay | Hosted commercial | **Use** | Indian UPI/cards; integrated via REST + HMAC verification, no SDK |
| Supabase Auth | Open source, usually hosted | **Defer** | Current custom auth works; Supabase would add phone OTP SMS delivery — evaluate vs. an SMS provider (MSG91/Twilio) |
| Firebase Cloud Messaging | Hosted commercial (free tier) | **Use in Phase 8** | Push for Expo via `expo-notifications` |
| Expo / React Native / Expo Router / Reanimated / NativeWind | Open source (MIT) | **Use in Phase 8** | Mobile apps from one codebase |
| TanStack Query | Open source (MIT) | **Use in Phase 8** (web + mobile) | Shared caching layer in `packages/api` |

## 6. Decisions recorded

1. No code is imported from GPL/AGPL projects; patterns are re-implemented.
2. Keep Express + raw SQL; add DB constraints for correctness; consider Prisma later.
3. Seat layout becomes data (coordinates) following Seatsurfing, with the physical arrangement to be confirmed by StemUp before finalizing.
4. Validation refactor toward LibreBooking-style rule chain.
5. Payments/refunds modelled after pretix's order/payment/refund separation, executed through Razorpay.
