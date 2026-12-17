import { useNavigate } from 'react-router-dom';
import { SmartLink } from './SmartLink';
import { useAuth } from '../lib/auth';
import { ADMIN_PHONE, ADMIN_TEL, BULK_SEAT_HOURLY, DURATIONS, ADDRESS, EVENT_FULL, EVENT_HALF, MAPS_URL, ROOM_HOURLY, SMART_BOARD_HOURLY, bookingHref, inr, nextWeekday } from '../lib/data';
import { useStore } from '../lib/store';

const TICKER = [
  'power at every desk',
  'wired ethernet',
  'smart board · ₹50/hr',
  'coaching batches welcome',
  'pay by upi',
  'qr check-in',
  'weekdays 7 am to 10 pm',
  '48 seats',
  'air-conditioned',
];

export function Chapters() {
  const nav = useNavigate();
  const durKey = useStore((s) => s.durKey);
  const setDur = useStore((s) => s.setDur);
  const picked = useStore((s) => s.selected.length > 0);
  const day = nextWeekday();

  const goToBooking = (key: string) => {
    setDur(key);
    const dest = bookingHref('seat', { date: day.value, dur: key });
    if (useAuth.getState().user) nav(dest);
    else nav(`/login?next=${encodeURIComponent(dest)}`);
  };

  return (
    <>
      {/* 0. Hero */}
      <section id="top" className="chapter hero" data-chapter="0">
        <div className="copy left scrim-left">
          <h1 className="h-xxl">
            <span className="line"><span>48 seats.</span></span>
            <span className="line"><span>Tap one.</span></span>
          </h1>
          <p className="lede intro-rise">
            A calm Jayanagar room built for <mark className="hl">teaching &amp; classes</mark>, <mark className="hl">weekend events</mark>, and single bookings for a{' '}
            <mark className="hl">peaceful workstation / study table</mark> experience — with power and Ethernet at every desk.
          </p>
          <ul className="facts intro-rise" style={{ ['--d' as string]: '120ms' }}>
            <li>15-minute payment hold</li>
            <li>QR pass for check-in</li>
            <li>Weekdays 7 AM to 10 PM</li>
          </ul>
          <div className="cta-row hero-mob-cta intro-rise" style={{ ['--d' as string]: '160ms' }}>
            <SmartLink className="btn btn-amber" href={bookingHref('seat', { date: day.value, dur: durKey })}>
              Book a desk
            </SmartLink>
            <SmartLink className="btn btn-ghost" href={bookingHref('room')}>
              Classes &amp; room
            </SmartLink>
          </div>
        </div>
        <div className={`nudge ${picked ? 'gone' : ''}`} aria-hidden>
          <span className="sticker amber">psst. tap a desk</span>
        </div>
        <div className="ticker" aria-hidden>
          <div className="ticker-track">
            {[...TICKER, ...TICKER, ...TICKER].map((t, i) => (
              <span key={i}>{t}</span>
            ))}
          </div>
        </div>
      </section>

      {/* 1. Plug in */}
      <section id="plug" className="chapter tall" data-chapter="1">
        <div className="copy left pin scrim-left reveal">
          <span className="sticker coral">peaceful workstation · no café tax</span>
          <h2 className="h-xl">Plug in. Zone out.</h2>
          <p className="lede">
            <mark className="hl">Quiet solo study tables</mark> with AC and USB outlets and wired Ethernet at all 48 desks, backed by a second fiber line. Nobody asks you to
            order something to keep your seat.
          </p>
          <ul className="chips">
            <li>2 fiber lines</li>
            <li>Wired LAN</li>
            <li>AC + USB power</li>
          </ul>
        </div>
      </section>

      {/* 2. Classes, tutors & whole room */}
      <section id="room" className="chapter tall" data-chapter="2">
        <div className="copy left pin scrim-left reveal">
          <span className="sticker amber">teaching, tutors &amp; coaching batches</span>
          <h2 className="h-xl">Teach here.</h2>
          <p className="lede">
            <mark className="hl">Teaching &amp; coaching batches</mark> from {inr(BULK_SEAT_HOURLY)}/seat/hr, or take all 48 seats from {inr(ROOM_HOURLY)}/hr. Add our Interactive Smart Board for{' '}
            {inr(SMART_BOARD_HOURLY)}/hr (optional), repeat weekly, and bundle lunch or hi-tea.
          </p>
          <ul className="chips">
            <li>Interactive Smart Board · {inr(SMART_BOARD_HOURLY)}/hr</li>
            <li>Batch seats · {inr(BULK_SEAT_HOURLY)}/seat/hr</li>
            <li>Weekly recurring batches</li>
          </ul>
          <div className="cta-row">
            <SmartLink className="btn btn-amber" href={bookingHref('room')}>
              Book classroom or batch · from {inr(BULK_SEAT_HOURLY)}/seat/hr
            </SmartLink>
          </div>
        </div>
      </section>

      {/* 3. Weekends */}
      <section id="weekend" className="chapter tall" data-chapter="3">
        <div className="copy right pin scrim-right reveal">
          <span className="sticker mint">weekend events · sat + sun</span>
          <h2 className="h-xl">Weekends, host your own.</h2>
          <p className="lede">
            <mark className="hl">Host talks, meetups &amp; workshops</mark> on Saturday or Sunday for up to 48 people. List your event publicly and sell passes, or keep it private.
          </p>
          <ul className="chips">
            <li>Half day {inr(EVENT_HALF)}</li>
            <li>Full day {inr(EVENT_FULL)}</li>
          </ul>
          <div className="cta-row">
            <SmartLink className="btn btn-ghost" href={bookingHref('event')}>
              Host an event
            </SmartLink>
          </div>
        </div>
      </section>

      {/* Prices */}
      <section id="prices" className="chapter prices">
        <div className="copy wide reveal">
          <h2 className="h-lg">Pick how long. Then tap a desk.</h2>
          <div className="tickets" role="radiogroup" aria-label="Seat length and price">
            {DURATIONS.map((d) => (
              <button
                key={d.key}
                type="button"
                role="radio"
                aria-checked={d.key === durKey}
                className={`ticket ${d.key === durKey ? 'on' : ''}`}
                onClick={() => goToBooking(d.key)}
              >
                <span className="t-len">{d.label}</span>
                <span className="t-price num">{inr(d.price)}</span>
                <span className="t-note">per seat</span>
              </button>
            ))}
          </div>
          <p className="fine">
            Prices in INR. Batch seats from {inr(BULK_SEAT_HOURLY)}/seat/hr · Smart Board {inr(SMART_BOARD_HOURLY)}/hr (optional) · Whole room from {inr(ROOM_HOURLY)}/hr · Weekend events from {inr(EVENT_HALF)}.
          </p>
        </div>
      </section>

      {/* 4. Finale */}
      <section id="find" className="chapter finale" data-chapter="4">
        <div className="copy center reveal">
          <h2 className="h-xxl">Your desk is already waiting.</h2>
          <p className="lede">{ADDRESS}. Walking distance from Jayanagar Metro.</p>
          <div className="cta-row center">
            <SmartLink className="btn btn-amber btn-lg" href={bookingHref('seat', { date: day.value, dur: durKey })}>
              Book a seat
            </SmartLink>
            <a className="btn btn-ghost btn-lg" href={MAPS_URL} target="_blank" rel="noreferrer">
              Get directions
            </a>
          </div>
        </div>
        <footer className="foot">
          <span>LocalHost · 4th Block Jayanagar, Bengaluru</span>
          <span>
            Mon–Fri 7 AM–10 PM · Sat–Sun events · Admin:{' '}
            <a href={ADMIN_TEL} className="num">
              {ADMIN_PHONE}
            </a>
          </span>
        </footer>
      </section>
    </>
  );
}
