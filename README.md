# StemUp 3D

Scroll-driven 3D site: the 48-seat room is the UI.
Pages so far: landing `/`, Google login `/login`, book and pay `/book` (needs login).

    npm install
    npm run dev      # prints a Local and a Network address
    npm run build

## Preview on your phone

`npm run dev` also prints a `Network:` address (like `http://192.168.1.20:5173`).
Phone and computer must be on the same Wi-Fi. Open that address on the phone.
If it doesn't load, allow Node through the computer's firewall.

## Pages

| Route | What it is | Needs login |
|---|---|---|
| `/` | Landing: scroll through the room, tap desks | no |
| `/login` | Google login (email and password for admin accounts) | no |
| `/book` | Pick desks, hold, pay, ticket | yes |
| `/room` | Rent the whole room | yes |
| `/events` | What's on, tickets, host an event | to buy |
| `/services` | Food and room add-ons, attached to a booking | to add |
| `/tour` | Guided 3D tour in five stops | no |
| `/bookings` | Your bookings, QR pass, calendar file, cancel | yes |
| `/profile` | Details and notifications | yes |
| `/admin` | Overview with live occupancy, bookings, pricing, food | admin |

## Mock mode (default for now)

Until the backend is connected, `src/lib/mock.ts` stands in for the server, so every page works offline.
Use "Continue with Google (test)" or "Test as admin" on the login page. Data is kept in your browser.
Every page calls the real endpoint paths through `api()` in `src/lib/auth.ts`, so connecting the backend is:

    VITE_MOCK=false        # in .env, then restart

and fixing any field names that differ. The endpoints that are guesses are listed at the bottom of `src/lib/mock.ts`
(events, services, admin, notifications). Seat ids in mock bookings (`seat_ids`) come from the server's seat list.

## Run it with your StemUp server (Neon database)

With `VITE_MOCK=false` the pages talk to your existing backend, so it must be running, or you will see
`ECONNREFUSED` here and "Can't reach the StemUp server" on the page.

1. In the old project folder (`STEMUP-main`): `npm run install:all`, copy `.env.example` to `.env`
   and set `DATABASE_URL` to your Neon connection string.
2. `npm run dev:server` (http://localhost:4000).
3. Here: `npm run dev`. Vite sends `/api` to port 4000 (override with `VITE_API_PROXY`).

Google login: set `GOOGLE_CLIENT_ID` on the server and add `http://localhost:5173` to the authorized
JavaScript origins. Google does not allow plain IP addresses, so use an https tunnel for phone tests.

## 3D effects (src/scene)

- Loading: CSS 3D desks rise while the room loads; a scan wave runs across the desks while availability loads.
- Booking: your desks lift and glow; "held" desks breathe.
- Paying: coins spiral onto your desks. Paid: desks turn mint and hop, confetti bursts. Declined: red flash and camera shake.
- All of it is off or reduced under `prefers-reduced-motion`.

Needs WebGL; use a real GPU for smooth frame rates.
