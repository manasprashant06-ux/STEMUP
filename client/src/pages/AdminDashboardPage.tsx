import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  BarChart3,
  CalendarOff,
  Check,
  DollarSign,
  Globe,
  ShieldCheck,
  UtensilsCrossed,
  X,
  ClipboardList,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiFetch, formatIstDateTime, getNextWeekdayDateStr, istInputToIso } from '../lib/api';
import { BookingDetail, FoodItem, PricingRule } from '../types';

type AdminTab = 'overview' | 'approvals' | 'blackouts' | 'pricing' | 'food' | 'audit';

export function AdminDashboardPage() {
  const { user } = useAuth();
  const [tab, setTab] = useState<AdminTab>('overview');

  const [kpis, setKpis] = useState<Record<string, number>>({});
  const [bookings, setBookings] = useState<BookingDetail[]>([]);
  const [blackouts, setBlackouts] = useState<Array<{ id: string; title: string; reason: string | null; start_at: string; end_at: string }>>([]);
  const [pricing, setPricing] = useState<PricingRule[]>([]);
  const [foodMenu, setFoodMenu] = useState<FoodItem[]>([]);
  const [foodOrders, setFoodOrders] = useState<Array<{ id: string; booking_code: string; customer_name: string; serving_time: string; status: string; total_inr: number; items: Array<{ name: string; quantity: number }> }>>([]);
  const [reports, setReports] = useState<{ byCategory: Array<Record<string, unknown>>; topDishes: Array<Record<string, unknown>> } | null>(null);
  const [auditLogs, setAuditLogs] = useState<Array<{ id: string; actor_name: string | null; action: string; entity_type: string; created_at: string; notes: string | null }>>([]);

  // Forms
  const [quoteMap, setQuoteMap] = useState<Record<string, number>>({});
  const [blackoutForm, setBlackoutForm] = useState({
    title: 'StemUp Internal Townhall',
    reason: 'Internal team sync',
    date: getNextWeekdayDateStr(),
    startTime: '14:00',
    endTime: '16:00',
  });
  const [newFood, setNewFood] = useState({
    name: 'Jolada Rotti & Ennegai Meal',
    category: 'meal',
    description: 'Traditional North Karnataka jowar bhakri with stuffed brinjal curry.',
    priceInr: 150,
    dailyQuota: 25,
  });

  const loadAll = async () => {
    if (user?.role !== 'admin') return;
    const [ov, bks, blks, rm, fd, fOrd, rep, aud] = await Promise.all([
      apiFetch<{ kpis: Record<string, number> }>('/admin/overview'),
      apiFetch<{ bookings: BookingDetail[] }>('/admin/bookings'),
      apiFetch<{ blackouts: Array<{ id: string; title: string; reason: string | null; start_at: string; end_at: string }> }>('/admin/blackouts'),
      apiFetch<{ pricingRules: PricingRule[] }>('/room'),
      apiFetch<{ items: FoodItem[] }>('/food/menu'),
      apiFetch<{ orders: Array<{ id: string; booking_code: string; customer_name: string; serving_time: string; status: string; total_inr: number; items: Array<{ name: string; quantity: number }> }> }>('/admin/food/orders'),
      apiFetch<{ byCategory: Array<Record<string, unknown>>; topDishes: Array<Record<string, unknown>> }>('/admin/reports'),
      apiFetch<{ logs: Array<{ id: string; actor_name: string | null; action: string; entity_type: string; created_at: string; notes: string | null }> }>('/admin/audit-logs'),
    ]);
    setKpis(ov.kpis);
    setBookings(bks.bookings);
    setBlackouts(blks.blackouts);
    setPricing(rm.pricingRules);
    setFoodMenu(fd.items);
    setFoodOrders(fOrd.orders);
    setReports(rep);
    setAuditLogs(aud.logs);
  };

  useEffect(() => {
    loadAll().catch(console.error);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  if (user?.role !== 'admin') {
    return (
      <div className="mx-auto max-w-xl px-4 py-16 text-center space-y-4">
        <ShieldCheck className="mx-auto h-12 w-12 text-wood-400" />
        <h1 className="font-display text-2xl font-bold text-stone-100">Administrator Dashboard</h1>
        <p className="text-sm text-stone-400">Sign in with StemUp Admin privileges to manage the 48-seat room, pricing, approvals, blackouts, and Karnataka food prep.</p>
        <Link
          to="/profile"
          className="inline-block rounded-xl bg-amber-500 px-5 py-2.5 text-sm font-semibold text-charcoal-950"
        >
          Sign in as administrator
        </Link>
      </div>
    );
  }

  const handleApprove = async (b: BookingDetail) => {
    await apiFetch(`/admin/bookings/${b.id}/approve`, {
      method: 'POST',
      body: JSON.stringify({
        quotedPriceInr: quoteMap[b.id] ?? b.total_price_inr,
        adminNotes: 'Approved by StemUp Operations',
      }),
    });
    await loadAll();
  };

  const handleReject = async (id: string) => {
    await apiFetch(`/admin/bookings/${id}/reject`, {
      method: 'POST',
      body: JSON.stringify({ reason: 'Schedule conflict or capacity unavailable' }),
    });
    await loadAll();
  };

  const handleTogglePublish = async (bookingId: string, nextVal: boolean) => {
    await apiFetch(`/admin/events/${bookingId}/publish`, {
      method: 'POST',
      body: JSON.stringify({ isPublished: nextVal }),
    });
    await loadAll();
  };

  const handleCreateBlackout = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiFetch('/admin/blackouts', {
      method: 'POST',
      body: JSON.stringify({
        title: blackoutForm.title,
        reason: blackoutForm.reason,
        startAt: istInputToIso(blackoutForm.date, blackoutForm.startTime),
        endAt: istInputToIso(blackoutForm.date, blackoutForm.endTime),
      }),
    });
    await loadAll();
  };

  const handleDeleteBlackout = async (id: string) => {
    await apiFetch(`/admin/blackouts/${id}`, { method: 'DELETE' });
    await loadAll();
  };

  const handleSavePricing = async () => {
    await apiFetch('/admin/pricing', {
      method: 'PUT',
      body: JSON.stringify({
        rules: pricing.map((p) => ({ ruleKey: p.rule_key, priceInr: p.price_inr, isActive: p.is_active })),
      }),
    });
    await loadAll();
  };

  const handleAddFood = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiFetch('/admin/food', {
      method: 'POST',
      body: JSON.stringify(newFood),
    });
    await loadAll();
  };

  const handleFoodOrderStatus = async (id: string, status: string) => {
    await apiFetch(`/admin/food/orders/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
    await loadAll();
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <span className="text-xs font-semibold uppercase tracking-widest text-wood-400">
            StemUp Operations Control · 48-Seat Room
          </span>
          <h1 className="font-display text-3xl font-bold text-stone-100">Administrator Dashboard</h1>
        </div>
        <div className="flex flex-wrap gap-1.5 rounded-xl border border-white/10 bg-[#17191D] p-1">
          {[
            { id: 'overview', label: 'Overview & Analytics', icon: BarChart3 },
            { id: 'approvals', label: 'Bookings & Approvals', icon: Check },
            { id: 'blackouts', label: 'Schedule Blackouts', icon: CalendarOff },
            { id: 'pricing', label: 'Pricing Rules', icon: DollarSign },
            { id: 'food', label: 'Food & Kitchen', icon: UtensilsCrossed },
            { id: 'audit', label: 'Audit Trail', icon: ClipboardList },
          ].map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              onClick={() => setTab(id as AdminTab)}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition ${
                tab === id ? 'bg-amber-500 text-charcoal-950' : 'text-stone-300 hover:bg-white/5'
              }`}
            >
              <Icon className="h-3.5 w-3.5" /> {label}
            </button>
          ))}
        </div>
      </div>

      {tab === 'overview' && (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <KpiCard label="Total Bookings" value={String(kpis.total_bookings ?? 0)} sub={`${kpis.confirmed_bookings ?? 0} confirmed`} />
            <KpiCard label="Current Seat Availability" value={`${kpis.currentAvailableSeats ?? 48} / 48`} sub={`${kpis.currentOccupiedSeats ?? 0} occupied right now`} />
            <KpiCard label="Collected Revenue" value={`₹${kpis.total_revenue ?? 0}`} sub={`Includes ₹${kpis.food_revenue ?? 0} food`} />
            <KpiCard label="Pending Approvals" value={String(kpis.pending_approvals ?? 0)} sub={`${kpis.activeFoodOrders ?? 0} active food orders`} />
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <div className="rounded-2xl border border-white/10 bg-[#17191D] p-5">
              <h2 className="font-display text-lg font-bold text-stone-100 mb-3">Revenue & Utilization by Category</h2>
              <div className="space-y-2.5 text-xs">
                {reports?.byCategory.map((row, idx) => (
                  <div key={idx} className="flex items-center justify-between rounded-xl bg-[#111214] p-3">
                    <div>
                      <div className="font-semibold text-stone-100 capitalize">{String(row.booking_type).replace('_', ' ')}</div>
                      <div className="text-stone-400">{String(row.bookings_count)} booking(s) · {String(row.total_seats_reserved)} seat-blocks</div>
                    </div>
                    <div className="font-mono text-amber-300 font-bold">
                      ₹{Number(row.room_revenue_inr ?? 0) + Number(row.food_revenue_inr ?? 0)}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-2xl border border-white/10 bg-[#17191D] p-5">
              <h2 className="font-display text-lg font-bold text-stone-100 mb-3">Top Karnataka Homemade Dishes</h2>
              <div className="space-y-2.5 text-xs">
                {reports?.topDishes.length === 0 ? (
                  <p className="text-stone-400">No dish sales recorded yet.</p>
                ) : (
                  reports?.topDishes.map((d, idx) => (
                    <div key={idx} className="flex items-center justify-between rounded-xl bg-[#111214] p-3">
                      <span className="text-stone-200 font-medium">{String(d.name)}</span>
                      <span className="font-mono text-emerald-300">
                        {String(d.qty_sold)} sold · ₹{String(d.revenue_inr)}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {tab === 'approvals' && (
        <div className="space-y-3">
          {bookings.map((b) => (
            <div key={b.id} className="rounded-2xl border border-white/10 bg-[#17191D] p-5 flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-mono font-bold text-wood-300">{b.booking_code}</span>
                  <span className="rounded bg-white/10 px-2 py-0.5 uppercase text-stone-200">{b.status}</span>
                  <span className="rounded bg-sky-500/15 px-2 py-0.5 text-sky-300">{b.booking_type}</span>
                </div>
                <div className="font-display text-base font-bold text-stone-100">
                  {(b as unknown as { event_name?: string }).event_name ?? b.purpose}
                </div>
                <div className="text-xs text-stone-400">
                  {b.user_name} ({b.organization_name ?? b.user_phone}) · {formatIstDateTime(b.start_at)} · {b.seat_count} seats
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {b.status === 'pending_approval' && (
                  <>
                    <input
                      type="number"
                      className="w-28 rounded-lg border border-white/15 bg-[#111214] px-2.5 py-1.5 font-mono text-xs text-amber-300"
                      value={quoteMap[b.id] ?? b.total_price_inr}
                      onChange={(e) => setQuoteMap((p) => ({ ...p, [b.id]: Number(e.target.value) }))}
                    />
                    <button
                      onClick={() => handleApprove(b)}
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-charcoal-950"
                    >
                      <Check className="h-3.5 w-3.5" /> Quote & Approve
                    </button>
                    <button
                      onClick={() => handleReject(b.id)}
                      className="inline-flex items-center gap-1 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-1.5 text-xs text-rose-200"
                    >
                      <X className="h-3.5 w-3.5" /> Reject
                    </button>
                  </>
                )}

                {b.booking_type === 'weekend_event' && b.status === 'confirmed' && (
                  <button
                    onClick={() =>
                      handleTogglePublish(
                        b.id,
                        !(b as unknown as { event_is_published?: boolean }).event_is_published
                      )
                    }
                    className="inline-flex items-center gap-1 rounded-lg border border-amber-400/40 bg-amber-500/15 px-3 py-1.5 text-xs font-semibold text-amber-200"
                  >
                    <Globe className="h-3.5 w-3.5" />
                    {(b as unknown as { event_is_published?: boolean }).event_is_published
                      ? 'Unpublish Event'
                      : 'Publish to Events'}
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {tab === 'blackouts' && (
        <div className="grid gap-6 lg:grid-cols-12">
          <form onSubmit={handleCreateBlackout} className="lg:col-span-5 rounded-2xl border border-white/10 bg-[#17191D] p-5 space-y-3">
            <h2 className="font-display text-lg font-bold text-stone-100">Block Date / Time Slot</h2>
            <input
              required
              placeholder="Title (e.g. Maintenance / Office Meeting)"
              value={blackoutForm.title}
              onChange={(e) => setBlackoutForm({ ...blackoutForm, title: e.target.value })}
              className="w-full rounded-xl border border-white/10 bg-[#111214] px-3 py-2 text-sm text-stone-100"
            />
            <input
              type="date"
              value={blackoutForm.date}
              onChange={(e) => setBlackoutForm({ ...blackoutForm, date: e.target.value })}
              className="w-full rounded-xl border border-white/10 bg-[#111214] px-3 py-2 text-sm text-stone-100"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                type="time"
                value={blackoutForm.startTime}
                onChange={(e) => setBlackoutForm({ ...blackoutForm, startTime: e.target.value })}
                className="rounded-xl border border-white/10 bg-[#111214] px-3 py-2 text-sm text-stone-100"
              />
              <input
                type="time"
                value={blackoutForm.endTime}
                onChange={(e) => setBlackoutForm({ ...blackoutForm, endTime: e.target.value })}
                className="rounded-xl border border-white/10 bg-[#111214] px-3 py-2 text-sm text-stone-100"
              />
            </div>
            <button type="submit" className="w-full rounded-xl bg-rose-500 py-2.5 text-sm font-semibold text-white">
              Block Room Window
            </button>
          </form>

          <div className="lg:col-span-7 space-y-3">
            {blackouts.length === 0 ? (
              <div className="rounded-2xl border border-white/10 bg-[#17191D] p-6 text-sm text-stone-400">
                No active blackout windows.
              </div>
            ) : (
              blackouts.map((blk) => (
                <div key={blk.id} className="flex items-center justify-between rounded-2xl border border-rose-500/25 bg-rose-500/5 p-4">
                  <div>
                    <div className="font-display font-bold text-stone-100">{blk.title}</div>
                    <div className="text-xs text-stone-400">
                      {formatIstDateTime(blk.start_at)} → {formatIstDateTime(blk.end_at)}
                    </div>
                  </div>
                  <button
                    onClick={() => handleDeleteBlackout(blk.id)}
                    className="rounded-lg border border-white/15 px-3 py-1.5 text-xs text-stone-200 hover:bg-white/10"
                  >
                    Remove
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {tab === 'pricing' && (
        <div className="rounded-2xl border border-white/10 bg-[#17191D] p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg font-bold text-stone-100">Room, Seat & Event Pricing Rules (INR)</h2>
            <button
              onClick={handleSavePricing}
              className="rounded-xl bg-amber-500 px-4 py-2 text-xs font-semibold text-charcoal-950"
            >
              Save Pricing Updates
            </button>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {pricing.map((rule) => (
              <div key={rule.id} className="rounded-xl border border-white/10 bg-[#111214] p-4 space-y-2">
                <div className="text-xs uppercase text-wood-300">{rule.booking_category}</div>
                <div className="font-semibold text-sm text-stone-100">{rule.label}</div>
                <div className="flex items-center gap-2">
                  <span className="text-xs text-stone-400">₹</span>
                  <input
                    type="number"
                    value={rule.price_inr}
                    onChange={(e) =>
                      setPricing((prev) =>
                        prev.map((p) => (p.id === rule.id ? { ...p, price_inr: Number(e.target.value) } : p))
                      )
                    }
                    className="w-full rounded-lg border border-white/15 bg-[#1B1E24] px-3 py-1.5 font-mono text-sm text-amber-300"
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'food' && (
        <div className="grid gap-6 lg:grid-cols-12">
          <form onSubmit={handleAddFood} className="lg:col-span-4 rounded-2xl border border-white/10 bg-[#17191D] p-5 space-y-3">
            <h2 className="font-display text-lg font-bold text-stone-100">Add Karnataka Menu Item</h2>
            <input
              required
              placeholder="Dish Name"
              value={newFood.name}
              onChange={(e) => setNewFood({ ...newFood, name: e.target.value })}
              className="w-full rounded-xl border border-white/10 bg-[#111214] px-3 py-2 text-sm text-stone-100"
            />
            <select
              value={newFood.category}
              onChange={(e) => setNewFood({ ...newFood, category: e.target.value })}
              className="w-full rounded-xl border border-white/10 bg-[#111214] px-3 py-2 text-sm text-stone-100"
            >
              <option value="meal">Meal</option>
              <option value="staple">Staple</option>
              <option value="rice_dish">Rice Dish</option>
              <option value="snack">Snack</option>
              <option value="beverage">Beverage</option>
            </select>
            <textarea
              rows={2}
              value={newFood.description}
              onChange={(e) => setNewFood({ ...newFood, description: e.target.value })}
              className="w-full rounded-xl border border-white/10 bg-[#111214] px-3 py-2 text-sm text-stone-100"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                type="number"
                value={newFood.priceInr}
                onChange={(e) => setNewFood({ ...newFood, priceInr: Number(e.target.value) })}
                className="rounded-xl border border-white/10 bg-[#111214] px-3 py-2 text-sm text-stone-100"
              />
              <input
                type="number"
                value={newFood.dailyQuota}
                onChange={(e) => setNewFood({ ...newFood, dailyQuota: Number(e.target.value) })}
                className="rounded-xl border border-white/10 bg-[#111214] px-3 py-2 text-sm text-stone-100"
              />
            </div>
            <button type="submit" className="w-full rounded-xl bg-emerald-500 py-2.5 text-sm font-semibold text-charcoal-950">
              Add Dish to Daily Menu
            </button>
            <div className="pt-2 text-xs text-stone-400">Active Menu: {foodMenu.length} dishes</div>
          </form>

          <div className="lg:col-span-8 rounded-2xl border border-white/10 bg-[#17191D] p-5 space-y-3">
            <h2 className="font-display text-lg font-bold text-stone-100">Kitchen Preparation Queue</h2>
            {foodOrders.map((ord) => (
              <div key={ord.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-[#111214] p-4 text-xs">
                <div>
                  <div className="font-mono font-bold text-wood-300">
                    {ord.booking_code} · {ord.customer_name}
                  </div>
                  <div className="mt-1 text-stone-200">
                    {ord.items.map((i) => `${i.quantity}× ${i.name}`).join(', ')}
                  </div>
                  <div className="text-stone-400">Serve at {formatIstDateTime(ord.serving_time)} · ₹{ord.total_inr}</div>
                </div>
                <select
                  value={ord.status}
                  onChange={(e) => handleFoodOrderStatus(ord.id, e.target.value)}
                  className="rounded-lg border border-white/15 bg-[#1B1E24] px-2.5 py-1.5 text-stone-100"
                >
                  <option value="confirmed">Confirmed</option>
                  <option value="preparing">Preparing</option>
                  <option value="served">Served</option>
                  <option value="cancelled">Cancelled</option>
                </select>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'audit' && (
        <div className="rounded-2xl border border-white/10 bg-[#17191D] p-5 space-y-2.5">
          <h2 className="font-display text-lg font-bold text-stone-100 mb-2">Immutable Admin & Booking Audit Log</h2>
          {auditLogs.map((log) => (
            <div key={log.id} className="flex flex-wrap justify-between gap-2 rounded-xl bg-[#111214] px-4 py-2.5 text-xs">
              <div>
                <span className="font-mono text-amber-300">{log.action}</span>{' '}
                <span className="text-stone-400">on {log.entity_type}</span>{' '}
                {log.actor_name && <span className="text-stone-300">by {log.actor_name}</span>}
              </div>
              <span className="text-stone-500">{formatIstDateTime(log.created_at)}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function KpiCard({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <div className="rounded-2xl border border-white/10 bg-[#17191D] p-5">
      <div className="text-xs text-stone-400">{label}</div>
      <div className="mt-1 font-display text-3xl font-bold text-stone-100">{value}</div>
      <div className="mt-1 text-xs text-wood-300">{sub}</div>
    </div>
  );
}
