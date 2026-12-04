# StemUp — Design System (`DESIGN_SYSTEM.md`)

## 1. Brand Identity & Aesthetic Direction

- **Target Audience:** Gen Z, college students, young professionals, tutors, and tech communities in Jayanagar, Bengaluru.
- **Anti-Goals:** Never resemble a legacy school ERP, generic corporate SaaS table, or cluttered government portal.
- **Visual Metaphor:** Warm architectural wood & deep charcoal study studio — reflecting the physical room's wooden desks, crisp lighting, and focused atmosphere.

---

## 2. Color Tokens

| Token | Hex | Usage |
|---|---|---|
| `--bg-canvas` | `#111214` | Primary deep charcoal canvas |
| `--bg-elevated` | `#1A1C20` | Cards, panels, modals |
| `--bg-subtle` | `#23262C` | Interactive inputs, secondary surfaces |
| `--border-hairline` | `rgba(255, 255, 255, 0.08)` | Crisp dark-mode structural borders |
| `--wood-warm` | `#C88A4B` | Warm teak/oak accent highlights, wood-tone badges |
| `--wood-glow` | `#E4A868` | Hover states, active seat border accent |
| `--accent-primary` | `#F59E0B` | Primary booking CTAs ("Book a Seat", "Confirm & Pay") |
| `--accent-emerald` | `#10B981` | Available seat indicator, confirmed status |
| `--accent-rose` | `#EF4444` | Occupied / blackout / conflict indicator |
| `--accent-sky` | `#38BDF8` | Institutional / Ethernet / informational indicator |
| `--text-primary` | `#F5F5F4` | Headings & primary copy |
| `--text-secondary` | `#A8A29E` | Supporting labels, Jayanagar metadata |

---

## 3. Typography

- **Display & Headings:** `'Space Grotesk'`, `'Plus Jakarta Sans'`, system sans-serif — geometric, modern, confident tracking (`-0.02em`).
- **Body & UI:** `'Inter'`, system sans-serif — crisp legibility for dense seat maps, pricing tables, and invoices.
- **Monospace (Booking Codes, Seat IDs, Timestamps):** `'JetBrains Mono'`, monospace (`SU-2026-0104`, `A1..F8`, `IST`).

---

## 4. Core Component Patterns

1. **Single-Room Scope Banner / Pill:** Subtle persistent indicator reminding users: *"1 Designated Room · 48 Seats · 2nd Floor, Achyuta Nilaya, Jayanagar"*.
2. **Interactive 48-Seat Matrix (`SeatMap48`):**
   - Front-facing **Presentation Display** bar at top.
   - 8 rows (`A`–`H`), each a pair of 3-seat desks either side of a centre aisle (`seats 1–3 | aisle | seats 4–6`), matching the real room.
   - Clear legend: Available (Emerald/Charcoal), Selected (Amber Glow), Occupied (Muted Charcoal/Lock), Institutional Block (Sky), Full-Room / Blackout Overlay.
   - Hover/focus tooltip showing seat code (`B4`), zone (`Front Focus`), and Power/Ethernet badge.
3. **Real-Time Sticky Summary Drawer:** Shows selected date, IST slot, seats, room subtotal, food add-on subtotal, and total INR (`₹`) with 1-click checkout.
4. **Mobile-First Navigation:** 7 primary routes (`Home`, `Book a Seat`, `Book the Room`, `Events`, `Food`, `My Bookings`, `Profile`) + contextual `Admin` link for admin users, collapsing cleanly into a responsive mobile drawer.
