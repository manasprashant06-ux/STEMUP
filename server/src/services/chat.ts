import { env } from '../config/env.js';
import { DbClient } from '../db/client.js';
import { listFoodMenu } from './catering.js';
import { listPublishedEvents } from './events.js';
import { listServiceItems } from './services.js';

export interface ChatAction {
  label: string;
  to: string;
}

export interface ChatItemCard {
  title: string;
  detail: string;
  price?: string;
}

export interface ChatReply {
  provider: 'gemini' | 'local';
  model?: string;
  reply: string;
  items: ChatItemCard[];
  actions: ChatAction[];
}

const VALID_ROUTES = new Set([
  '/',
  '/book-seat',
  '/book-room',
  '/services',
  '/virtual-tour',
  '/events',
  '/my-bookings',
  '/profile',
]);

interface GroundedContext {
  room: Record<string, unknown> | null;
  pricing: Array<Record<string, unknown>>;
  shamiana: Array<Record<string, unknown>>;
  food: Array<Record<string, unknown>>;
  events: Array<Record<string, unknown>>;
}

async function loadGroundedContext(db: DbClient): Promise<GroundedContext> {
  const [roomRes, priceRes, shamiana, food, events] = await Promise.all([
    db.query<Record<string, unknown>>(`SELECT name, tagline, address, capacity, timezone FROM rooms WHERE id = 1`),
    db.query<Record<string, unknown>>(
      `SELECT label, booking_category, duration_type, price_inr, description FROM pricing_rules WHERE is_active = TRUE ORDER BY id ASC`
    ),
    listServiceItems(db, false),
    listFoodMenu(db, false),
    listPublishedEvents(db),
  ]);

  return {
    room: roomRes.rows[0] ?? null,
    pricing: priceRes.rows,
    shamiana,
    food,
    events,
  };
}

function buildLocalFallback(ctx: GroundedContext, rawQuery: string): ChatReply {
  const q = rawQuery.trim().toLowerCase();

  const matchedShamiana = ctx.shamiana.filter((s) => {
    const hay = `${s.name} ${s.description} ${s.category}`.toLowerCase();
    return (
      hay.includes(q) ||
      (q.includes('chair') && hay.includes('chair')) ||
      (q.includes('flower') && (s.category === 'decor' || hay.includes('flower'))) ||
      (q.includes('light') && s.category === 'lighting') ||
      ((q.includes('smart') || q.includes('board') || q.includes('projector') || q.includes('presentation')) &&
        s.category === 'audio_visual') ||
      q.includes('shamiana') ||
      q.includes('decor') ||
      q.includes('podium') ||
      q.includes('service')
    );
  });

  const matchedFood = ctx.food.filter((f) => {
    const hay = `${f.name} ${f.description} ${f.category}`.toLowerCase();
    return (
      hay.includes(q) ||
      q.includes('food') ||
      q.includes('meal') ||
      q.includes('lunch') ||
      q.includes('snack') ||
      q.includes('coffee') ||
      q.includes('tea') ||
      q.includes('veg') ||
      q.includes('menu')
    );
  });

  if (matchedShamiana.length > 0 && !q.includes('food') && !q.includes('meal')) {
    return {
      provider: 'local',
      reply: `Found ${matchedShamiana.length} matching event service option(s). Lighting, special chairs, flowers and the smart board attach to Room or Event bookings (not Single-Seat bookings).`,
      items: matchedShamiana.slice(0, 5).map((s) => ({
        title: String(s.name),
        detail: `${String(s.unit_label)} · ${String(s.description)}`,
        price: `₹${String(s.price_inr)}`,
      })),
      actions: [
        { label: 'Open Event Services', to: '/services' },
        { label: 'Book Room + Add-Ons', to: '/book-room' },
      ],
    };
  }

  if (matchedFood.length > 0) {
    return {
      provider: 'local',
      reply: `Here are ${matchedFood.length} pure veg lunch / hi-tea option(s) you can pre-order with a Room, Event or Single-Seat booking:`,
      items: matchedFood.slice(0, 5).map((f) => ({
        title: String(f.name),
        detail: `${String(f.daily_remaining)} left today · ${String(f.description)}`,
        price: `₹${String(f.price_inr)}`,
      })),
      actions: [
        { label: 'Open Services (Lunch & Hi-Tea)', to: '/services' },
        { label: 'Book the Room', to: '/book-room' },
        { label: 'Book a Seat', to: '/book-seat' },
      ],
    };
  }

  if (q.includes('tour') || q.includes('navigate') || q.includes('layout') || q.includes('inside')) {
    return {
      provider: 'local',
      reply: 'Explore our 48-seat Jayanagar room zones and quick navigation links in the Virtual Tour.',
      items: [],
      actions: [{ label: 'Open Virtual Tour', to: '/virtual-tour' }],
    };
  }

  if (q.includes('seat') || q.includes('single') || q.includes('individual')) {
    return {
      provider: 'local',
      reply: 'Use "Book a Seat" to reserve individual weekday seats on the 48-seat map — great for project work, online sessions, and hackathon teams (veg lunch & hi-tea add-ons only). For events and full-room bookings with lighting, chairs and flowers, use "Book the Room".',
      items: [],
      actions: [
        { label: 'Book a Seat', to: '/book-seat' },
        { label: 'Book the Room', to: '/book-room' },
      ],
    };
  }

  if (q.includes('book') || q.includes('room') || q.includes('recurring') || q.includes('bulk')) {
    return {
      provider: 'local',
      reply: 'Book the full 48-seat room or bulk seats (2–47) for your event or class under "Book the Room", with lighting, special chairs, flowers, smart board, veg lunch and hi-tea add-ons. For a single desk, use "Book a Seat".',
      items: [],
      actions: [
        { label: 'Book the Room', to: '/book-room' },
        { label: 'Book a Seat', to: '/book-seat' },
      ],
    };
  }

  if (q.includes('price') || q.includes('cost') || q.includes('rate')) {
    return {
      provider: 'local',
      reply: 'Here are our current room, event, and seat rates:',
      items: [...ctx.pricing]
        .sort((a, b) => (a.booking_category === 'individual' ? 1 : 0) - (b.booking_category === 'individual' ? 1 : 0))
        .slice(0, 6)
        .map((p) => ({
          title: String(p.label),
          detail: String(p.description ?? p.booking_category),
          price: `₹${String(p.price_inr)}`,
        })),
      actions: [
        { label: 'Book the Room', to: '/book-room' },
        { label: 'Book a Seat', to: '/book-seat' },
      ],
    };
  }

  if (q.includes('event') || q.includes('weekend')) {
    return {
      provider: 'local',
      reply:
        ctx.events.length > 0
          ? `We have ${ctx.events.length} upcoming published weekend event(s):`
          : 'Browse weekend events or request the 48-seat hall for a Sat/Sun event:',
      items: ctx.events.slice(0, 3).map((e) => ({
        title: String(e.event_name),
        detail: `${String(e.category)} · ${String(e.organizer_name)}`,
        price: Number(e.ticket_price_inr) === 0 ? 'Free RSVP' : `₹${String(e.ticket_price_inr)}`,
      })),
      actions: [
        { label: 'Book the Room', to: '/book-room' },
        { label: 'Explore Events', to: '/events' },
      ],
    };
  }

  if (q.includes('address') || q.includes('where') || q.includes('location') || q.includes('hour')) {
    return {
      provider: 'local',
      reply: `Location: ${String(ctx.room?.address ?? '2nd Floor, Achyuta Nilaya, 705, 34th Cross Rd, 4th Block, Jayanagar, Bengaluru 560011')}\nHours (IST): Mon–Fri 07:00 AM–10:00 PM; Sat–Sun 08:00 AM–10:00 PM.`,
      items: [],
      actions: [
        { label: 'Take Virtual Tour', to: '/virtual-tour' },
        { label: 'Book the Room', to: '/book-room' },
      ],
    };
  }

  const tokens = q.split(/\s+/).filter((t) => t.length >= 2);
  const matches: ChatItemCard[] = [
    ...ctx.shamiana
      .filter((s) => tokens.some((t) => `${s.name} ${s.description}`.toLowerCase().includes(t)))
      .map((s) => ({
        title: String(s.name),
        detail: `Event Services · ${String(s.unit_label)}`,
        price: `₹${String(s.price_inr)}`,
      })),
    ...ctx.food
      .filter((f) => tokens.some((t) => `${f.name} ${f.description}`.toLowerCase().includes(t)))
      .map((f) => ({
        title: String(f.name),
        detail: `Veg Lunch & Hi-Tea · ${String(f.daily_remaining)} left`,
        price: `₹${String(f.price_inr)}`,
      })),
  ];

  if (matches.length > 0) {
    return {
      provider: 'local',
      reply: `Here is what matched "${rawQuery}":`,
      items: matches.slice(0, 5),
      actions: [
        { label: 'Open Event Services', to: '/services' },
        { label: 'Book the Room', to: '/book-room' },
      ],
    };
  }

  return {
    provider: 'local',
    reply: `I can help you book the room for an event, find event services (lighting, special chairs, flowers, smart board rental, veg lunch, hi-tea), check pricing, book a single seat, and take the Virtual Tour.`,
    items: [],
    actions: [
      { label: 'Book the Room', to: '/book-room' },
      { label: 'Event Services', to: '/services' },
      { label: 'Book a Seat', to: '/book-seat' },
      { label: 'Virtual Tour', to: '/virtual-tour' },
    ],
  };
}

export async function generateChatReply(
  db: DbClient,
  params: {
    message: string;
    history?: Array<{ role: 'user' | 'assistant'; text: string }>;
  }
): Promise<ChatReply> {
  const ctx = await loadGroundedContext(db);
  const apiKey = env.gemini.apiKey.trim();

  if (!apiKey) {
    return buildLocalFallback(ctx, params.message);
  }

  const systemText = [
    'You are the LocalHost Booking Platform Search Assistant for a single dedicated 48-seat learning & event room in Jayanagar, Bengaluru.',
    'Answer concisely and helpfully using ONLY the grounded facts below. Never invent prices, items, or addresses.',
    'Priority: event and full-room bookings come first; single-seat booking is the secondary offering. Lead with room/event options unless the user asks about a single seat.',
    'Room layout: 8 rows of desks (A-H), 3 seats on each side of a centre aisle (seats 1-3 | aisle | 4-6), 48 seats total.',
    'Booking rules:',
    '- Room / Event / Bulk / Recurring booking (/book-room): the full 48-seat room or 2-47 seats for workshops, seminars, classes and meetups; supports event services (lighting, special chairs, flowers, smart board for rent) plus veg lunch and hi-tea in the Additional Add-Ons tab.',
    '- Weekend events (/events): browse Sat-Sun events or request the hall to host one.',
    '- Single weekday seat booking (/book-seat): for students and working professionals who need an affordable, quiet place to work on projects, attend online sessions, or sit together for hackathons (better than a cafe for long hours); veg lunch and hi-tea add-ons ONLY.',
    '- Services (/services): event services (stage lighting, special chairs for guests, flowers, interactive smart board for rent) and pure veg lunch & hi-tea.',
    '- Virtual Tour (/virtual-tour): interactive room zone walkthrough + 48-seat blueprint.',
    '- My Bookings (/my-bookings): view booking codes, pass codes, quotes & payment.',
    'Valid action routes ONLY: "/", "/book-seat", "/book-room", "/services", "/virtual-tour", "/events", "/my-bookings", "/profile".',
    `Live Facility Data: ${JSON.stringify({
      room: ctx.room,
      hoursIst: { monFri: '07:00 AM - 10:00 PM', satSun: '08:00 AM - 10:00 PM' },
      pricing: ctx.pricing.map((p) => ({ label: p.label, category: p.booking_category, priceInr: p.price_inr })),
      shamianaStore: ctx.shamiana.map((s) => ({
        name: s.name,
        category: s.category,
        priceInr: s.price_inr,
        unit: s.unit_label,
        description: s.description,
      })),
      foodMenu: ctx.food.map((f) => ({
        name: f.name,
        category: f.category,
        priceInr: f.price_inr,
        remainingToday: f.daily_remaining,
        description: f.description,
      })),
      upcomingEvents: ctx.events.map((e) => ({
        name: e.event_name,
        category: e.category,
        startAt: e.start_at,
        ticketPriceInr: e.ticket_price_inr,
      })),
    })}`,
  ].join('\n');

  const contents = [
    ...(params.history ?? []).slice(-6).map((h) => ({
      role: h.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: h.text }],
    })),
    { role: 'user', parts: [{ text: params.message }] },
  ];

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(env.gemini.model)}:generateContent`;

  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemText }] },
        contents,
        generationConfig: {
          temperature: 0.2,
          maxOutputTokens: 500,
          responseMimeType: 'application/json',
          responseSchema: {
            type: 'OBJECT',
            properties: {
              reply: { type: 'STRING' },
              items: {
                type: 'ARRAY',
                items: {
                  type: 'OBJECT',
                  properties: {
                    title: { type: 'STRING' },
                    detail: { type: 'STRING' },
                    price: { type: 'STRING' },
                  },
                  required: ['title', 'detail'],
                },
              },
              actions: {
                type: 'ARRAY',
                items: {
                  type: 'OBJECT',
                  properties: {
                    label: { type: 'STRING' },
                    to: { type: 'STRING' },
                  },
                  required: ['label', 'to'],
                },
              },
            },
            required: ['reply', 'items', 'actions'],
          },
        },
      }),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      console.warn('[StemUp Gemini] Non-OK response, falling back to local search:', res.status, errText.slice(0, 200));
      return buildLocalFallback(ctx, params.message);
    }

    const payload = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const rawText = payload.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
    const parsed = JSON.parse(rawText) as Partial<ChatReply>;
    if (!parsed.reply || typeof parsed.reply !== 'string') {
      return buildLocalFallback(ctx, params.message);
    }

    const items = Array.isArray(parsed.items)
      ? parsed.items
          .filter((i) => i && typeof i.title === 'string' && typeof i.detail === 'string')
          .slice(0, 5)
      : [];

    const actions = Array.isArray(parsed.actions)
      ? parsed.actions
          .filter((a) => a && typeof a.label === 'string' && typeof a.to === 'string' && VALID_ROUTES.has(a.to))
          .slice(0, 4)
      : [];

    return {
      provider: 'gemini',
      model: env.gemini.model,
      reply: parsed.reply,
      items,
      actions: actions.length > 0 ? actions : [{ label: 'Book the Room', to: '/book-room' }],
    };
  } catch (err) {
    console.warn('[StemUp Gemini] Request error, falling back to local search:', err);
    return buildLocalFallback(ctx, params.message);
  }
}
