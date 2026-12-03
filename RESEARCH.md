# STEMUP Booking Platform Research

**Document:** `RESEARCH.md`\
**Project:** STEMUP Booking Platform\
**Research snapshot supplied:** 27 November 2026\
**Purpose:** Product research, open-source benchmarking, technical
direction, booking architecture and implementation priorities.

------------------------------------------------------------------------

## 1. Executive Summary

STEMUP is a single-location booking platform for one designated,
air-conditioned, technology-enabled room inside the StemUp office
premises. The room has a maximum capacity of **48 seats**. Other rooms
in the office are used for StemUp's own organizational activities and
are **not** available for external booking.

The platform should support:

-   Weekday individual seat reservations.
-   Weekday group, tuition, training and institutional bookings.
-   Recurring institutional booking requests.
-   Weekend seminars, talks, workshops, conferences and other approved
    events.
-   Optional pre-ordered Karnataka-style homemade food.
-   Administrative scheduling, approvals, pricing, payment tracking and
    reporting.

The strongest research direction is to study:

1.  **Seatsurfing** for seat-level booking, floor plans and reservation
    management.
2.  **LibreBooking** for resource scheduling, recurring reservations,
    roles and administrative controls.
3.  **pretix** for event pages, ticket types and attendee registration.
4.  **Skedda** and **Robin** for live room-booking and workplace
    scheduling user experiences.
5.  **Eventbrite** and **Peerspace** for public event registration and
    venue-rental journeys.

These products should be treated as research references, not as systems
to clone. STEMUP should retain its own product identity and
architecture. Review repository licenses and obligations before reusing
any source code.

The central technical principle is to use **one shared availability and
capacity model**. Individual reservations consume named seats; group
bookings consume selected seats or all 48 seats; and a full-room rental
blocks the room for its time window. Booking approval, payment state and
optional catering must be linked to the reservation without allowing
capacity to exceed 48.

------------------------------------------------------------------------

## 2. Product Context and Scope

### 2.1 The bookable space

Only one specific room within the StemUp premises is offered for
external booking.

The room has:

-   48 seats.
-   Individual desks and chairs.
-   Laptop-friendly workspace.
-   Ethernet connectivity.
-   Wi-Fi connectivity.
-   Air conditioning.
-   A presentation display at the front.
-   A central aisle and classroom/training-room layout.

The room photograph supplied for the project should be used as the
primary visual reference for the room's appearance. Do not use generic
coworking-space imagery as a replacement for the actual room.

The photograph is not sufficient by itself to establish the exact
position and numbering of all 48 seats. The final seat map must be
checked against the actual physical arrangement and confirmed by the
administrator.

### 2.2 Location

**StemUp**\
2nd floor, Achyuta Nilaya, 705, 34th Cross Road, 4th Block, Jayanagar,
Bengaluru, Karnataka 560011, India.

The platform is for this single location. It is not a multi-venue
marketplace.

### 2.3 Intended audiences

-   Individual students and learners.
-   Young professionals.
-   Tuition providers and educators.
-   Educational institutions.
-   Training providers.
-   Seminar and workshop organizers.
-   Conference and talk organizers.

The experience should be modern and approachable for Gen Z users while
remaining professional enough for institutions and event organizers.

### 2.4 Booking schedule model

The intended operating model is:

  -----------------------------------------------------------------------
  Period                              Intended booking use
  ----------------------------------- -----------------------------------
  Monday--Friday                      Individual seats, tuition,
                                      educational institutions, classes,
                                      training and approved group
                                      bookings

  Saturday--Sunday                    Seminars, talks, workshops,
                                      conferences and other approved
                                      events
  -----------------------------------------------------------------------

Actual opening hours, bookable time slots, buffers and special closures
must be configurable by the administrator. Do not hardcode assumptions
about operating hours.

### 2.5 Food offering

Food is an optional pre-order add-on, not a mandatory part of a room
booking.

Describe it as **Karnataka-style homemade food**, with examples such as:

-   Ragi mudde.
-   Anna (rice).
-   Sambar.
-   Other available Karnataka-style home food.

The menu, daily availability, pricing, order cutoff and serving time
should be configurable by the administrator. Do not promise that every
menu item is available every day.

------------------------------------------------------------------------

## 3. STEMUP Booking Model

Keep booking types distinct in the user experience while enforcing them
against the same room calendar and 48-seat inventory.

  -------------------------------------------------------------------------
  Booking type      Typical schedule    Capacity effect   Approval /
                                                          payment
  ----------------- ------------------- ----------------- -----------------
  Individual seat   Weekdays; one or    Locks selected    Online payment;
                    more seats          seat IDs          instant or
                                                          policy-based
                                                          confirmation

  Class /           Weekdays; single or Locks selected    Admin review;
  institution       recurring           seats or all 48   quote or
                                                          negotiated price

  Workshop /        Weekday or agreed   Seat count or     Registration or
  training          schedule            full-room block   room rental;
                                                          admin rules

  Weekend event     Saturday--Sunday;   Blocks room and   Request and
  rental            time window         all seats         approval; deposit
                                                          / final payment

  Catering add-on   Attached to an      No seat effect;   Menu, quantity,
                    approved booking    service timing    cutoff and
                                        matters           fulfillment
                                                          tracking
  -------------------------------------------------------------------------

### 3.1 Individual seat booking

A customer should be able to:

1.  Select a date.
2.  Select a start and end time or duration.
3.  View the availability of the room.
4.  See a visual representation of the 48 seats.
5.  Select one or more available seats.
6.  Review the price and booking rules.
7.  Add optional food, if available.
8.  Complete payment.
9.  Receive a confirmation and booking details.

The interface should clearly distinguish available, selected,
unavailable and temporarily held seats.

### 3.2 Institutional and class bookings

An institution or organizer should be able to submit:

-   Institution or organization name.
-   Contact person and contact details.
-   Requested dates.
-   Start and end times.
-   Number of seats required.
-   Whether specific seats or the whole room are needed.
-   Single-date or recurring schedule.
-   Purpose of booking.
-   Food requirements, if applicable.
-   Additional notes.

Institutional requests may require administrative review, negotiated
pricing or a quotation before payment.

Recurring bookings must be validated for every requested date. A
recurring series must not be accepted merely because its first date is
available.

### 3.3 Weekend event rentals

An organizer should be able to submit:

-   Event title and description.
-   Event category.
-   Organizer details.
-   Expected attendance.
-   Requested date and time.
-   Setup and cleanup requirements.
-   Equipment or facility requirements.
-   Food requirements.
-   Additional notes.

The administrator should review and approve or reject the request. A
room rental and attendee ticket registration are separate concepts and
should not be conflated.

### 3.4 Catering add-on

Catering is attached to a room reservation and does not consume seat
capacity.

The system should capture menu item, quantity, serving time, dietary or
preparation notes where supported, order cutoff and fulfillment status.

------------------------------------------------------------------------

## 4. Open-Source Booking Systems to Study

The following projects are the primary open-source research references.
Study their actual source code, architecture, data models, API patterns,
tests and licenses before deciding whether any code can be reused.

### 4.1 Seatsurfing --- Primary seat-booking reference

Repository: https://github.com/seatsurfing/seatsurfing

The supplied research describes Seatsurfing as an open-source desk, seat
and room reservation system with:

-   Go backend.
-   React / TypeScript web applications.
-   PostgreSQL.
-   REST API.
-   Customer booking UI.
-   Administrative UI.
-   Docker Compose support.

**Why it matters to STEMUP**

Seatsurfing is the closest functional reference for individual seat
reservations and the visual seat-selection experience.

**Study:**

-   How bookable spaces are represented.
-   How seats or desks are modeled.
-   How availability is calculated.
-   How reservations are created and updated.
-   How the customer booking UI communicates with the API.
-   How the administrator manages bookings.
-   How floor plans and seat selection are represented.
-   How the system handles reservation conflicts.

**Potential STEMUP application**

Use it as the primary functional reference for the interactive 48-seat
booking experience, seat availability and administrative operations.

Do not assume that its Go architecture must replace the selected STEMUP
backend. Extract useful patterns while retaining the existing
architecture where it is appropriate.

### 4.2 LibreBooking --- Resource scheduling and administration reference

Repository: https://github.com/LibreBooking/app

The supplied research describes LibreBooking as a database-backed
resource scheduling application using PHP, with:

-   Reservation administration.
-   User roles.
-   Recurring bookings.
-   Resource configuration.
-   Schedule and calendar workflows.

**Why it matters to STEMUP**

STEMUP needs institutional bookings, recurring tuition schedules,
administrator approvals and time-slot management in addition to
individual seat booking.

**Study:**

-   Recurring reservations.
-   Schedule and calendar views.
-   Group and user roles.
-   Resource configuration.
-   Blackout periods.
-   Approval policies.
-   Cancellation and modification workflows.
-   Notifications.
-   Administrative booking operations.

**Potential STEMUP application**

Adapt the scheduling and administrative workflow concepts to a single
room with 48 seats. Treat LibreBooking primarily as a workflow and
architecture reference, not as the seat-map product.

### 4.3 pretix --- Event registration reference

Repository: https://github.com/pretix/pretix

The supplied research describes pretix as a Python / Django web-based
ticket shop and event-management system for conferences, workshops and
similar events.

Relevant capabilities to study:

-   Event configuration.
-   Event pages.
-   Ticket categories.
-   Registration fields.
-   Order and checkout workflows.
-   Attendee lists.
-   Order confirmation.
-   Check-in.

**Why it matters to STEMUP**

Weekend seminars, talks, workshops and conferences may need public event
pages and attendee registration.

**Potential STEMUP application**

Use pretix as a reference for event registration and attendee-management
patterns. Keep the venue reservation and event attendee registration as
separate records and workflows.

**License caution:** The supplied research identifies pretix as AGPL-3.0
with additional terms and explicitly recommends inspecting the
repository's current LICENSE file. Do not copy or integrate code without
reviewing the current license and obligations.

### 4.4 License and reuse policy

The supplied research identifies Seatsurfing and LibreBooking as GPL-3.0
and pretix as AGPL-3.0 with additional terms. These details must be
verified against the current repository license files before code reuse.

For every repository:

-   Read the current LICENSE file.
-   Review third-party dependency licenses.
-   Determine whether code modification, distribution or network use
    creates obligations.
-   Record attribution and notices where required.
-   Prefer learning from architecture and behavior when code reuse is
    not clearly appropriate.
-   Do not copy substantial source code before license review.

------------------------------------------------------------------------

## 5. Commercial Products and Live UX References

These products are experience references. Their features, pricing and
workflows may change. Verify current behavior through public pages,
demos or trials before turning an observed feature into a requirement.

### 5.1 Skedda --- Interactive room and space booking

Reference: https://www.skedda.com/features

**Why it matters:** Useful reference for selecting a resource from a map
and understanding how booking rules are exposed to customers.

**Observe:**

-   Map-based availability.
-   Resource filters.
-   Custom booking questions.
-   Booking limits.
-   Buffers.
-   Role-based access.
-   Administrative views.
-   Confirmation workflows.

**STEMUP relevance:** Interactive seat and room selection, availability
presentation and booking rules.

### 5.2 Robin --- Room and desk scheduling

Reference: https://robinpowered.com/

**Why it matters:** Useful reference for room and desk scheduling,
including mobile and on-site touchpoints.

**Observe:**

-   Search and availability.
-   Amenities.
-   Room recommendations.
-   Mobile booking.
-   Check-in.
-   On-site displays.

Distinguish workplace-only features from those useful to a public
bookable venue.

**STEMUP relevance:** Mobile booking, amenity presentation and
scheduling experience.

### 5.3 Eventbrite --- Event publishing and attendee registration

Reference: https://www.eventbrite.com/features/registration/

**Why it matters:** Useful reference for public-facing event pages and
organizer-side registration.

**Observe:**

-   Event information hierarchy.
-   Free and paid registration.
-   Ticket types.
-   Checkout.
-   Confirmation.
-   Attendee management.
-   Entry and check-in.

**STEMUP relevance:** Weekend event listings and attendee registration.

### 5.4 Peerspace --- Hourly venue rental

Reference: https://www.peerspace.com/

**Why it matters:** Useful reference for venue presentation and rental
inquiry journeys.

**Observe:**

-   Venue photography.
-   Capacity and amenities.
-   Pricing presentation.
-   Date and time inquiry.
-   Host communication.
-   Policies.
-   Cancellation expectations.

**STEMUP relevance:** Room detail page, photographs, amenities, capacity
and event rental inquiry.

STEMUP is a single-location product, not a venue marketplace. Do not
introduce multi-host or multi-venue functionality without a clear future
requirement.

------------------------------------------------------------------------

## 6. Technical Architecture Direction

The following is the preferred direction from the project brief. It is a
recommendation, not an instruction to replace a working existing stack
without justification.

### 6.1 Platform architecture

  Platform / layer          Preferred technology
  ------------------------- ---------------------------------------
  Web application           React + Next.js + TypeScript
  Android application       React Native + Expo
  iOS application           React Native + Expo
  Backend runtime           Node.js
  Backend framework         NestJS
  Database                  PostgreSQL
  ORM                       Prisma
  Web styling               Tailwind CSS
  Mobile styling            React Native StyleSheet or NativeWind
  Mobile navigation         Expo Router
  Mobile animation          React Native Reanimated
  Server-state management   TanStack Query
  Local development         Docker / Docker Compose

### 6.2 Cross-platform approach

Use Next.js for the web experience and Expo / React Native for Android
and iOS.

Maintain shared code for:

-   TypeScript types.
-   API clients.
-   Validation schemas.
-   Booking rules where appropriate.
-   Design tokens.
-   Shared business logic.

Do not force every UI component to be shared if platform-specific
components provide a better user experience.

All platforms must use the same backend and booking availability rules.
A booking made on one platform must be reflected consistently on the
others.

### 6.3 Backend modules

Organize the backend into clear modules:

-   Authentication and users.
-   Roles and permissions.
-   Room and facilities.
-   Seats.
-   Operating schedules.
-   Availability.
-   Reservations.
-   Institutional bookings.
-   Recurring bookings.
-   Event requests.
-   Food menu and food orders.
-   Payments and refunds.
-   Notifications.
-   Administration.
-   Audit logs and analytics.

Use documented REST APIs unless an existing architecture has a strong
reason to use another approach.

### 6.4 Database

Use PostgreSQL as the preferred relational database and Prisma as the
preferred ORM if consistent with the existing project.

The data model should support:

-   Users and roles.
-   One bookable room.
-   Exactly 48 bookable seat records.
-   Operating schedules.
-   Reservations.
-   Reserved seat records.
-   Institutional profiles.
-   Recurring booking schedules.
-   Event requests.
-   Food categories and menu items.
-   Food orders.
-   Payment transactions.
-   Refund records.
-   Notifications.
-   Administrative activity logs.

Use appropriate indexes, constraints, transactions and migration
practices.

------------------------------------------------------------------------

## 7. Unified Availability and Booking Architecture

This is a critical requirement.

All booking types must use one centralized room calendar and seat
inventory.

### 7.1 Capacity rules

1.  The room has exactly 48 bookable seats.
2.  An individual seat cannot be confirmed for overlapping time periods.
3.  A full-room booking conflicts with every seat reservation in its
    time window.
4.  A seat booking conflicts with an existing full-room reservation.
5.  An institutional booking must reserve the selected seat IDs or the
    full room, as applicable.
6.  A recurring booking must be validated for every occurrence.
7.  Administrators can block dates and time slots.
8.  Cancelled reservations release capacity according to the
    cancellation policy.
9.  Food orders do not consume seat capacity.
10. Confirmed capacity must never exceed 48.

### 7.2 Booking record requirements

Every booking should store:

-   Booking ID.
-   Customer or institution ID.
-   Booking type.
-   Room ID.
-   Selected seat IDs, where applicable.
-   Start date and time.
-   End date and time.
-   Time zone.
-   Buffer duration.
-   Booking status.
-   Approval status.
-   Payment status.
-   Price and pricing breakdown.
-   Cancellation information.
-   Administrative notes.
-   Creation and modification timestamps.

Use the `Asia/Kolkata` time zone for local operations.

### 7.3 Pending requests and holds

Define an explicit policy for pending booking requests:

-   A request may hold capacity temporarily, or
-   A request may remain non-blocking until approval or payment.

The policy must be configurable or clearly documented.

If temporary holds are used, define their expiry time and ensure expired
holds release capacity automatically.

### 7.4 Transactional confirmation

Check availability on the server at confirmation time.

Use database transactions and appropriate concurrency protection to
prevent double booking.

Test two users attempting to reserve the same final seat simultaneously.
Only one should succeed.

Do not rely on frontend availability checks as the final authority.

------------------------------------------------------------------------

## 8. Booking Workflows

### 8.1 Individual seat booking

1.  Customer selects a date.
2.  Customer selects a time window.
3.  System displays current seat availability.
4.  Customer selects one or more seats.
5.  System calculates the price.
6.  Customer optionally adds available food.
7.  Customer reviews booking details and policies.
8.  Customer completes payment.
9.  Backend verifies payment.
10. Booking is confirmed and a receipt/confirmation is issued.

### 8.2 Institutional booking

1.  Institution submits its details and requirements.
2.  Institution selects requested dates and times.
3.  Institution specifies seat count or requests the full room.
4.  Institution indicates whether the request is recurring.
5.  System checks each requested occurrence.
6.  Administrator reviews the request.
7.  Administrator approves, rejects or requests changes.
8.  Pricing or quotation is provided.
9.  Payment is completed according to the agreed process.
10. Booking is confirmed.

### 8.3 Weekend event rental

1.  Organizer submits event details.
2.  Organizer provides expected attendance.
3.  Organizer requests a date and time.
4.  System checks room availability.
5.  Administrator reviews the request.
6.  Administrator approves, rejects or requests changes.
7.  Payment milestones or deposit requirements are communicated.
8.  Payment is verified.
9.  Room reservation is confirmed.
10. Attendee registration may be opened as a separate workflow.

### 8.4 Catering workflow

1.  Customer opens the food menu for an eligible booking.
2.  Customer selects available dishes.
3.  Customer specifies quantities.
4.  Customer selects or confirms serving time.
5.  System validates the order cutoff and availability.
6.  Food order is associated with the booking.
7.  Staff/admin can view and update fulfillment status.

------------------------------------------------------------------------

## 9. Booking Lifecycle and Administrative Controls

Use explicit booking states. A suggested lifecycle is:

-   Draft.
-   Requested.
-   Pending approval.
-   Approved.
-   Awaiting payment.
-   Confirmed.
-   Cancelled.
-   Completed.
-   Rejected.
-   Expired.

Do not treat approval as equivalent to payment confirmation.

The administrator should be able to:

-   Manage all 48 seat records.
-   Configure operating hours.
-   Configure bookable time slots.
-   Block dates and times.
-   Review and approve group requests.
-   Review weekend event requests.
-   Configure pricing and discounts.
-   Configure deposits and refunds.
-   View booking calendars.
-   Filter bookings by date, type, status and payer.
-   Manage food menus and daily availability.
-   View food orders and serving times.
-   Reconcile payments.
-   Review administrative activity logs.
-   View revenue and utilization reports.

Maintain an audit trail for status changes, approvals, rejections, price
changes, cancellations and refunds.

------------------------------------------------------------------------

## 10. Payments, Notifications and Integrations

### 10.1 Payments

The project brief proposes Razorpay for Indian payment processing.

Support payment methods available through the configured Razorpay
account, potentially including UPI, cards and other supported methods.

Implement:

-   Server-side payment order creation.
-   Payment verification.
-   Webhook handling.
-   Idempotent payment processing.
-   Refund workflows.
-   Payment history.
-   Receipts.
-   Clear payment and booking states.

Never trust a frontend success message as proof of payment. Verify
payment on the backend.

### 10.2 Notifications

Firebase Cloud Messaging is a proposed option for push notifications.

Notifications may include:

-   Booking request received.
-   Booking approved or rejected.
-   Payment pending.
-   Payment successful.
-   Booking confirmed.
-   Booking changed or cancelled.
-   Upcoming booking reminder.
-   Food order update.
-   Event registration confirmation.

Notifications should be idempotent. Do not send final booking
confirmation before all required approval and payment conditions are
satisfied.

### 10.3 Other integrations

Supabase may be evaluated for authentication or related backend
services. It is a hosted platform with open-source components;
distinguish the open-source software from hosted commercial offerings.

Do not introduce overlapping authentication systems or duplicate
services without a clear reason.

------------------------------------------------------------------------

## 11. Frontend Design and User Experience Research

### 11.1 Visual inspiration

Reference: https://voxelbooking.com/

Use VoxelBooking as inspiration for:

-   Professional presentation.
-   Rich but restrained colour combinations.
-   Typography.
-   Consistent components.
-   Spacing.
-   Responsive layouts.
-   Conversion-focused booking journeys.

Do not copy its exact layout, branding, assets or page structure.

### 11.2 STEMUP design direction

The visual identity should be:

-   Modern.
-   Professional.
-   Youthful without looking childish.
-   Clean and accessible.
-   Technology-oriented.
-   Warm and welcoming.

Avoid generic AI-generated aesthetics, excessive gradients, unnecessary
glassmorphism and overly saturated colours.

### 11.3 Suggested starting palette

  Colour           Hex         Suggested role
  ---------------- ----------- --------------------------
  Charcoal         `#242629`   Primary text
  Warm white       `#F7F7F4`   Main background
  Soft grey        `#E8EDF1`   Secondary surfaces
  Muted rose       `#E1C7CF`   Highlight surfaces
  Pale green       `#DFE9E1`   Secondary surfaces
  Warm peach       `#F7E5D4`   Feature surfaces
  Deep brown       `#573A26`   Brand-inspired accent
  Muted blue       `#38556A`   Secondary accent
  Forest green     `#43674C`   Success and availability
  Muted burgundy   `#8B4860`   Selective emphasis

These are starting references. Define semantic design tokens and use
them consistently. Check text and interactive-state contrast.

### 11.4 Typography

Suggested font options:

-   Manrope.
-   Inter.
-   Mona Sans, subject to licensing and availability.

Create a consistent hierarchy for page titles, headings, card titles,
body text, labels, metadata and buttons.

### 11.5 Main customer pages

The web application should include:

-   Homepage.
-   Room details and facilities.
-   Individual seat booking.
-   Group/institutional booking request.
-   Weekend event rental request.
-   Food menu and pre-order.
-   Booking checkout.
-   Booking confirmation.
-   Customer dashboard.
-   Booking history.
-   Profile and account settings.
-   Contact, policies and location information.

### 11.6 Interactive 48-seat layout

This is one of the most important interfaces.

The seat map should:

-   Display all 48 seats.
-   Reflect the verified physical arrangement.
-   Indicate the presentation screen.
-   Show available, selected, occupied and unavailable seats.
-   Support selecting multiple seats.
-   Update based on selected date and time.
-   Show selected seat numbers.
-   Display pricing.
-   Work on mobile screens.

Do not invent the exact seat arrangement from a perspective photograph.
Make the seat layout configurable and verify it with the room
administrator.

### 11.7 Mobile UX

Provide platform-appropriate:

-   Navigation.
-   Date and time selection.
-   Seat selection.
-   Forms.
-   Payment screens.
-   Confirmation screens.
-   Booking history.
-   Notifications.
-   Profile management.

Do not simply shrink the desktop interface to fit mobile screens.

------------------------------------------------------------------------

## 12. Security, Accessibility and Performance

### 12.1 Security

-   Use secure authentication.
-   Enforce backend role-based access control.
-   Validate all inputs on the server.
-   Protect sensitive configuration using environment variables.
-   Never expose payment secrets in frontend code.
-   Verify payment webhooks.
-   Protect administrative routes.
-   Maintain audit logs.
-   Avoid leaking personal or payment information.
-   Apply rate limits and other appropriate API protections.

### 12.2 Accessibility

Target WCAG 2.2 AA where applicable.

Check:

-   Keyboard navigation.
-   Semantic HTML.
-   Accessible labels.
-   Screen-reader support.
-   Colour contrast.
-   Visible focus states.
-   Touch target sizes.
-   Form error announcements.
-   Accessible seat-selection controls.

### 12.3 Performance

-   Optimize images and assets.
-   Avoid unnecessary API calls.
-   Use appropriate caching.
-   Use pagination where needed.
-   Provide loading and empty states.
-   Handle network interruptions.
-   Prevent duplicate submissions.
-   Keep animations purposeful.
-   Respect reduced-motion preferences.
-   Target smooth 60 FPS interactions on supported devices where
    practical.

------------------------------------------------------------------------

## 13. Reverse-Engineering Checklist

For each reference product:

1.  Walk through a complete booking as a new customer.
2.  Test desktop and mobile journeys.
3.  Record every screen and required field.
4.  Note how price and policies are disclosed.
5.  Inspect availability and booking rules.
6.  Examine confirmation and cancellation behavior.
7.  Inspect administrative actions.
8.  Review loading, error and empty states.
9.  Check accessibility and keyboard support.
10. Review source code, tests, schema and license where applicable.

For each observed feature, classify it as:

-   **Adopt:** Use the product concept with minimal adaptation.
-   **Adapt:** Modify it for STEMUP's requirements.
-   **Defer:** Consider for a later release.
-   **Reject:** Not relevant to STEMUP.

Do not copy implementation code before license review.

------------------------------------------------------------------------

## 14. Mandatory Test Scenarios

### Seat booking

-   Book one seat.
-   Book multiple seats.
-   Book the final available seat.
-   Attempt to book an already reserved seat.
-   Two users attempt to reserve the same seat simultaneously.
-   Attempt a booking with an invalid time range.
-   Attempt a booking outside operating hours.

### Group and institutional booking

-   Request multiple seats.
-   Request all 48 seats.
-   Submit a recurring booking.
-   Test one unavailable date within a recurring series.
-   Approve, reject and request changes.
-   Test custom pricing.

### Full-room conflicts

-   Attempt a full-room booking when seat bookings exist.
-   Attempt seat bookings during a full-room reservation.
-   Test overlapping full-room requests.
-   Test administrative blackout periods.

### Payments

-   Successful payment.
-   Failed payment.
-   Cancelled payment.
-   Duplicate webhook.
-   Delayed webhook.
-   Refund.
-   Payment succeeds but booking confirmation fails.
-   Booking hold expires.

### Food orders

-   Add food to a booking.
-   Change quantities.
-   Attempt to order an unavailable dish.
-   Attempt an order after cutoff.
-   Update fulfillment status.
-   Cancel an eligible food order.

### Cross-platform

-   Create a booking on web and verify it appears on mobile.
-   Create a booking on Android and verify it appears on web and iOS.
-   Confirm seat availability updates across all platforms.
-   Test expired sessions and network interruptions.

------------------------------------------------------------------------

## 15. Recommended Build Sequence

### Priority 1 --- Foundation

-   Room calendar.
-   Opening hours.
-   48 seat records.
-   Time-zone handling.
-   Availability engine.
-   Conflict prevention.
-   Authentication and roles.

### Priority 2 --- Weekday MVP

-   Public room details.
-   Interactive seat map.
-   Individual seat booking.
-   Payment.
-   Confirmation.
-   Admin calendar.

### Priority 3 --- Institutional operations

-   Group booking requests.
-   Recurring schedules.
-   Approval workflows.
-   Custom pricing.
-   Full-room reservations.

### Priority 4 --- Weekend events

-   Event request page.
-   Room rental approval.
-   Payment milestones.
-   Organizer communications.
-   Event registration as a separate enhancement.

### Priority 5 --- Catering

-   Karnataka-style homemade food menu.
-   Pre-orders.
-   Quantity and availability.
-   Serving times.
-   Order tracking.

### Priority 6 --- Enhancements

-   Waitlist.
-   QR-based check-in.
-   Utilization reports.
-   Memberships and loyalty features, if justified.
-   Additional integrations.

------------------------------------------------------------------------

## 16. Research and Development Deliverables

Maintain these project documents:

  -----------------------------------------------------------------------
  Document                            Purpose
  ----------------------------------- -----------------------------------
  `RESEARCH.md`                       Research references, findings and
                                      implementation direction

  `PROJECT_AUDIT.md`                  Existing implementation audit

  `OPEN_SOURCE_RESEARCH.md`           Detailed repository and license
                                      evaluation

  `IMPLEMENTATION_ROADMAP.md`         Prioritized implementation plan

  `DATABASE_SCHEMA.md`                Entities, relationships and
                                      constraints

  `API_DOCUMENTATION.md`              API endpoints and contracts

  `BOOKING_WORKFLOWS.md`              Booking and approval journeys

  `DESIGN_SYSTEM.md`                  Design tokens and component rules

  `TEST_CASES.md`                     Functional, integration,
                                      concurrency and payment tests
  -----------------------------------------------------------------------

Update these documents when architecture or implementation decisions
change.

------------------------------------------------------------------------

## 17. Final Product Direction

STEMUP should combine the most relevant concepts from:

-   Seatsurfing for seat-level reservations.
-   LibreBooking for resource scheduling and administration.
-   pretix for event registration.
-   Skedda for interactive room-booking experiences.
-   Robin for mobile-friendly resource scheduling.
-   Eventbrite for event publishing and attendee registration.
-   Peerspace for venue presentation and rental workflows.

The final product remains purpose-built for:

-   One location.
-   One designated bookable room.
-   48 seats.
-   Weekday individual and institutional use.
-   Weekend event rentals.
-   Optional Karnataka-style homemade food pre-orders.

Avoid unnecessary multi-venue marketplace functionality and premature
enterprise complexity.

Prioritize booking accuracy, reliable payments, clear administrative
control, excellent mobile usability, accessibility and a premium
customer experience.

**The objective is a commercially usable booking platform for STEMUP,
not merely a visual prototype.**

------------------------------------------------------------------------

## 18. Notes for the Development Agent

This document records the research direction and requirements supplied
for the STEMUP project. It does not claim that every listed product
feature, repository detail, license or current commercial workflow has
been independently re-verified.

Before implementation:

1.  Open each repository and verify its current structure, maintenance
    status, dependencies and license.
2.  Inspect official product pages or demos for current UX behavior.
3.  Distinguish observed facts from assumptions and proposed
    requirements.
4.  Record any changes to the recommended technology stack with a
    technical rationale.
5.  Audit the existing STEMUP codebase before replacing or rebuilding
    components.
6.  Preserve working functionality.
7.  Implement and test incrementally.

When research findings conflict with the actual STEMUP requirements, the
STEMUP product requirements take precedence. When the existing
implementation already solves a requirement correctly, retain it unless
there is a demonstrated reason to change it.

