export type UserRole = 'student' | 'professional' | 'institution' | 'organizer' | 'admin';

export interface User {
  id: string;
  fullName: string;
  phone?: string | null;
  email?: string | null;
  role: UserRole;
  organizationName?: string | null;
  authProvider?: string;
  avatarUrl?: string | null;
  phoneVerified?: boolean;
  emailVerified?: boolean;
  createdAt?: string;
}

export interface AuthConfig {
  googleEnabled: boolean;
  googleClientId: string | null;
  demoGoogleEnabled: boolean;
  demoOtpEnabled: boolean;
  /** True only when the server runs with DEMO_MODE=true (never in production). */
  demoMode: boolean;
}

export interface RoomInfo {
  id: number;
  name: string;
  tagline: string;
  description: string;
  address: string;
  capacity: number;
  timezone: string;
  amenities: Array<{ key: string; label: string; detail: string }>;
  photos: Array<{ url: string; title: string; caption: string }>;
}

export interface SeatAvailabilityItem {
  id: number;
  seatCode: string;
  rowLabel: string;
  colNumber: number;
  zone: string;
  hasEthernet: boolean;
  hasPowerOutlet: boolean;
  status: 'available' | 'booked' | 'institutional' | 'full_room' | 'blackout';
  occupiedByType?: string;
}

export interface AvailabilityResponse {
  roomCapacity: 48;
  startAt: string;
  endAt: string;
  availableCount: number;
  occupiedCount: number;
  isFullRoomBlocked: boolean;
  blockReason: string | null;
  blackouts: Array<{ id: string; title: string; reason: string | null; startAt: string; endAt: string }>;
  seats: SeatAvailabilityItem[];
  pricing: {
    unitSeatPriceInr: number;
    durationType: string;
    durationMinutes: number;
  };
}

export interface PricingRule {
  id: number;
  rule_key: string;
  label: string;
  booking_category: 'individual' | 'institutional' | 'event';
  duration_type: string;
  price_inr: number;
  discount_percent: number;
  description: string | null;
  is_active: boolean;
}

export interface FoodItem {
  id: string;
  name: string;
  category: string;
  description: string;
  price_inr: number;
  is_vegetarian: boolean;
  daily_quota: number;
  daily_remaining: number;
  is_available: boolean;
  image_url: string | null;
}

export interface BookingDetail {
  id: string;
  booking_code: string;
  user_id: string;
  user_name?: string;
  user_phone?: string | null;
  user_email?: string | null;
  organization_name?: string | null;
  booking_type: string;
  duration_type: string | null;
  is_full_room: boolean;
  seat_count: number;
  start_at: string;
  end_at: string;
  status: string;
  approval_status: string;
  payment_status: string;
  room_subtotal_inr: number;
  food_subtotal_inr: number;
  discount_inr: number;
  total_price_inr: number;
  deposit_required_inr: number;
  hold_expires_at: string | null;
  cancellation_reason: string | null;
  refund_amount_inr: number;
  admin_notes: string | null;
  purpose: string | null;
  qr_pass_code: string;
  seats?: Array<{ id: number; seat_code: string; row_label: string; col_number: number; zone: string }>;
  foodOrders?: Array<{
    id: string;
    serving_time: string;
    status: string;
    total_inr: number;
    notes?: string | null;
    items: Array<{ foodItemId: string; name: string; quantity: number; unitPriceInr: number; lineTotalInr: number }>;
  }>;
  payments?: Array<{
    id: string;
    method: string;
    amount_inr: number;
    status: string;
    invoice_number: string | null;
    gateway_payment_id: string | null;
    failure_reason: string | null;
    created_at: string;
  }>;
  eventDetails?: {
    booking_id: string;
    event_name: string;
    category: string;
    description: string;
    organizer_name: string;
    expected_audience: number;
    is_published: boolean;
    ticket_price_inr: number;
  } | null;
}

export interface PublishedEvent {
  booking_id: string;
  booking_code: string;
  start_at: string;
  end_at: string;
  event_name: string;
  category: string;
  description: string;
  organizer_name: string;
  expected_audience: number;
  seating_requirements: string;
  technical_requirements: string;
  food_requirements: string | null;
  ticket_price_inr: number;
  public_capacity: number;
  registered_count: number;
}
