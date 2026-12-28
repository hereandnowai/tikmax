import type { CurrencyCode, WalletCode } from '@/constants/geography';
import type { RefundTier } from '@/lib/refund';

export type { RefundTier };

/**
 * Domain types. These mirror the SQL in `supabase/migrations` — when a column
 * or an RPC result changes there, it changes here in the same commit.
 */

// ------------------------------------------------------------ enumerations

export type UserRole = 'PASSENGER' | 'OPERATOR' | 'ADMIN';

export type OperatorStatus = 'DRAFT' | 'PENDING' | 'APPROVED' | 'REJECTED' | 'SUSPENDED';

export type PaymentStatus = 'PENDING' | 'PUSHED' | 'CONFIRMED' | 'FAILED' | 'EXPIRED' | 'REFUNDED';

export type BookingStatus = 'CONFIRMED' | 'CANCELLED';

export type SalesChannel = 'APP' | 'COUNTER';

export type IdDocumentType = 'CNI' | 'PASSPORT' | 'RESIDENCE_PERMIT';

export type SeatKind = 'seater' | 'sleeper';
export type DeckKey = 'lower' | 'upper';
export type Gender = 'M' | 'F' | 'O';

export type BusType =
  | 'AC_SEATER'
  | 'NON_AC_SEATER'
  | 'AC_SLEEPER'
  | 'NON_AC_SLEEPER'
  | 'AC_SEMI_SLEEPER'
  | 'MINIBUS';

/** Seat layouts an operator may pick from. The server generates the JSON. */
export type LayoutTemplate =
  | 'SEATER_2X2'
  | 'SEATER_3X2'
  | 'SEATER_2X1'
  | 'MINIBUS_3X1'
  | 'SLEEPER_2X1';

export type RestStopKind = 'PRAYER' | 'MEAL' | 'BORDER' | 'FUEL' | 'REST';

export type DiscountType = 'PERCENT' | 'FLAT';
export type ReviewStatus = 'PUBLISHED' | 'HIDDEN';
export type RefundStatus = 'PENDING' | 'PROCESSED' | 'FAILED';
export type CrewRole = 'DRIVER' | 'CO_DRIVER' | 'CONDUCTOR';

export type NotificationKind =
  | 'BOOKING_CONFIRMED'
  | 'BOOKING_CANCELLED'
  | 'REFUND_PROCESSED'
  | 'REFUND_FAILED'
  | 'OPERATOR_APPROVED'
  | 'OPERATOR_REJECTED'
  | 'OPERATOR_SUSPENDED'
  | 'OPERATOR_REINSTATED'
  | 'REVIEW_HIDDEN'
  | 'BROADCAST';

/** Translation keys, so a bus type renders in the active language. */
export const BUS_TYPE_KEY: Record<BusType, string> = {
  AC_SEATER: 'busType.AC_SEATER',
  NON_AC_SEATER: 'busType.NON_AC_SEATER',
  AC_SLEEPER: 'busType.AC_SLEEPER',
  NON_AC_SLEEPER: 'busType.NON_AC_SLEEPER',
  AC_SEMI_SLEEPER: 'busType.AC_SEMI_SLEEPER',
  MINIBUS: 'busType.MINIBUS',
};

// ------------------------------------------------------------ catalogue

export interface Country {
  code: string;
  name_fr: string;
  name_en: string;
  flag: string;
  currency: CurrencyCode;
  dial_code: string;
  phone_digits: number;
  timezone: string;
  vat_rate: number;
  booking_fee_per_seat: number;
  wallets: WalletCode[];
}

export interface City {
  id: number;
  name: string;
  region: string;
  slug: string;
  country_code: string;
  rank: number;
}

export interface LayoutSeat {
  id: string;
  row: number;
  col: number;
  kind: SeatKind;
  rowSpan: 1 | 2;
  ladies: boolean;
}

export interface Deck {
  key: DeckKey;
  rows: number;
  cols: number;
  seats: LayoutSeat[];
}

export interface BusLayout {
  decks: Deck[];
  aisleCols: number[];
  template?: LayoutTemplate;
}

// ------------------------------------------------------------ search

/** One row from `search_trips`. */
export interface TripSearchResult {
  trip_id: number;
  operator_id: number;
  operator_name: string;
  rating: number;
  bus_name: string;
  bus_type: BusType;
  amenities: string[];
  /** 'HH:MM:SS', local to the country of departure. */
  departure_time: string;
  /** ISO instant of the nominal arrival. */
  arrival_at: string;
  /** Arrival is shown as a window this many minutes wide, not a promise. */
  arrival_window_minutes: number;
  duration_minutes: number;
  base_fare: number;
  sleeper_multiplier: number;
  currency: CurrencyCode;
  seats_available: number;
  total_seats: number;
  rest_stops: number;
  is_cross_border: boolean;
}

export interface Point {
  id: number;
  name: string;
  address: string;
  offset_minutes: number;
}

export interface RestStop {
  id: number;
  name: string;
  kind: RestStopKind;
  offset_minutes: number;
  duration_minutes: number;
}

/** Payload of `get_trip_seats`. */
export interface TripSeats {
  trip: {
    id: number;
    departure_time: string;
    duration_minutes: number;
    arrival_window_minutes: number;
    departs_at: string;
    base_fare: number;
    sleeper_multiplier: number;
    currency: CurrencyCode;
    bus_name: string;
    bus_type: BusType;
    amenities: string[];
    operator_id: number;
    operator_name: string;
    rating: number;
    review_count: number;
    /** The operator's cancellation policy, shown before paying. */
    refund_tiers: RefundTier[];
    from_city: string;
    to_city: string;
    from_country: string;
    to_country: string;
    is_cross_border: boolean;
    vat_rate: number;
    booking_fee_per_seat: number;
  };
  layout: BusLayout;
  booked: string[];
  held: string[];
  boarding_points: Point[];
  dropping_points: Point[];
  rest_stops: RestStop[];
}

// ------------------------------------------------------------ booking

export interface Passenger {
  seatId: string;
  name: string;
  /** Kept as text while typing; validated to an integer before payment. */
  age: string;
  gender: Gender;
  idDocumentType: IdDocumentType;
  idDocumentNumber: string;
}

/** What `initiate_payment` accepts for each traveller. */
export interface PassengerPayload {
  seat_id: string;
  name: string;
  age: number;
  gender: Gender;
  id_document_type?: IdDocumentType;
  id_document_number?: string;
}

export interface PaymentIntent {
  id: string;
  trip_id: number;
  travel_date: string;
  seat_ids: string[];
  amount: number;
  currency: CurrencyCode;
  wallet: WalletCode;
  payer_phone: string;
  status: PaymentStatus;
  counter_code: string | null;
  failure_reason: string | null;
  booking_id: string | null;
  expires_at: string;
  offer_id: number | null;
  discount_amount: number;
}

export interface BookingSeat {
  id: number;
  seat_id: string;
  passenger_name: string;
  age: number;
  gender: Gender;
  fare: number;
  active: boolean;
  id_document_type: IdDocumentType | null;
  id_document_number: string | null;
  boarded_at: string | null;
}

/** Shape returned by the embedded select in `useMyBookings`. */
export interface Booking {
  id: string;
  pnr: string;
  user_id: string;
  trip_id: number;
  travel_date: string;
  contact_phone: string;
  contact_email: string;
  buyer_name: string | null;
  base_fare: number;
  convenience_fee: number;
  tax: number;
  total_fare: number;
  commission_amount: number;
  currency: CurrencyCode;
  country_code: string;
  payment_method: string;
  payment_wallet: WalletCode | null;
  payment_status: PaymentStatus;
  payment_reference: string | null;
  channel: SalesChannel;
  status: BookingStatus;
  is_cross_border: boolean;
  cancelled_at: string | null;
  refund_amount: number | null;
  /** Taken off `base_fare` by a promo code. */
  discount_amount: number;
  operator_discount: number;
  offer_id: number | null;
  /** The policy frozen onto this ticket at sale. */
  refund_tiers: RefundTier[] | null;
  refund_percent: number | null;
  refund_status: RefundStatus | null;
  refund_reference: string | null;
  refunded_at: string | null;
  created_at: string;
  trips: {
    departure_time: string;
    duration_minutes: number;
    arrival_window_minutes: number;
    from_city: { name: string; country_code: string };
    to_city: { name: string; country_code: string };
    buses: {
      name: string;
      bus_type: BusType;
      operators: { name: string; rating: number };
    };
  };
  boarding_point: Point;
  dropping_point: Point;
  booking_seats: BookingSeat[];
}

// ------------------------------------------------------------ operator

export interface OperatorProfile {
  id: number;
  name: string;
  slug: string | null;
  status: OperatorStatus;
  country_code: string;
  legal_name: string | null;
  registration_number: string | null;
  tax_id: string | null;
  transport_licence: string | null;
  contact_name: string | null;
  contact_phone: string | null;
  contact_email: string | null;
  head_office_city_id: number | null;
  payout_wallet: WalletCode | null;
  payout_number: string | null;
  commission_rate: number;
  rating: number;
  review_count: number;
  /** Null when the company uses the platform default. */
  refund_tiers: RefundTier[] | null;
  effective_refund_tiers: RefundTier[];
  currency: CurrencyCode;
  review_note: string | null;
  reviewed_at: string | null;
  bus_count: number;
  trip_count: number;
  crew_count: number;
  member_role: 'OWNER' | 'MANAGER' | 'AGENT';
}

export interface OperatorApplication {
  name: string;
  legal_name?: string;
  country_code: string;
  registration_number?: string;
  tax_id?: string;
  transport_licence?: string;
  contact_name?: string;
  contact_phone?: string;
  contact_email?: string;
  head_office_city_id?: number;
  payout_wallet?: WalletCode;
  payout_number?: string;
}

export interface OperatorDashboard {
  today: string;
  currency: CurrencyCode;
  departures_today: number;
  seats_sold_today: number;
  revenue_today: number;
  revenue_30d: number;
  bookings_30d: number;
  balance: number;
  occupancy_7d: number;
  upcoming: {
    trip_id: number;
    date: string;
    departure_time: string;
    route: string;
    bus_name: string;
    total_seats: number;
    sold: number;
  }[];
}

export interface OperatorBus {
  id: number;
  name: string;
  bus_type: BusType;
  total_seats: number;
  amenities: string[];
  template: LayoutTemplate | null;
  trip_count: number;
}

export interface OperatorTrip {
  id: number;
  bus_id: number;
  bus_name: string;
  from_city_id: number;
  to_city_id: number;
  from_city: string;
  to_city: string;
  from_country: string;
  to_country: string;
  departure_time: string;
  duration_minutes: number;
  base_fare: number;
  currency: CurrencyCode;
  sleeper_multiplier: number;
  active: boolean;
  is_cross_border: boolean;
  sold_next_7d: number;
}

export interface Manifest {
  trip_id: number;
  date: string;
  departure_time: string;
  departs_at: string;
  route: string;
  bus_name: string;
  total_seats: number;
  is_cross_border: boolean;
  currency: CurrencyCode;
  crew: { id: number; full_name: string; role: CrewRole; phone: string | null; licence_number: string | null }[];
  passengers: {
    booking_seat_id: number;
    pnr: string;
    seat_id: string;
    name: string;
    age: number;
    gender: Gender;
    fare: number;
    id_document_type: IdDocumentType | null;
    id_document_number: string | null;
    contact_phone: string;
    boarded_at: string | null;
    channel: SalesChannel;
    boarding_point: string | null;
  }[];
}

// ------------------------------------------------------------ admin

export interface AdminDashboard {
  bookings_today: number;
  bookings_30d: number;
  operators_active: number;
  operators_pending: number;
  operators_suspended: number;
  passengers: number;
  cities: number;
  countries_live: number;
  refunds_pending: number;
  payments_open: number;
  reviews_30d: number;
  offers_live: number;
  /** Reported per currency: summing XOF and MAD would be meaningless. */
  gmv_30d: { currency: CurrencyCode; gmv: number; commission: number }[];
  top_routes: { route: string; bookings: number }[];
}

export interface AdminOperator
  extends Omit<
    OperatorProfile,
    'member_role' | 'slug' | 'review_count' | 'refund_tiers' | 'effective_refund_tiers' | 'currency' | 'crew_count'
  > {
  owner_email: string | null;
  created_at: string;
  bookings_30d: number;
}

export interface AdminUser {
  id: string;
  full_name: string | null;
  email: string | null;
  phone: string | null;
  role: UserRole;
  country_code: string | null;
  is_active: boolean;
  created_at: string;
  bookings: number;
  operator_name: string | null;
}

export interface AuditEntry {
  id: number;
  action: string;
  entity_type: string;
  entity_id: string | null;
  metadata: Record<string, unknown>;
  created_at: string;
  actor: string;
}

export interface Profile {
  id: string;
  full_name: string | null;
  email: string | null;
  phone: string | null;
  avatar_url: string | null;
  role: UserRole;
  country_code: string | null;
  phone_country: string | null;
  preferred_language: 'fr' | 'en';
  is_active: boolean;
}

// ------------------------------------------------------------ promo codes

/** An offer as a traveller sees it, from `list_offers`. */
export interface Offer {
  id: number;
  code: string;
  title: string;
  description: string | null;
  discount_type: DiscountType;
  discount_value: number;
  max_discount: number | null;
  min_fare: number;
  currency: CurrencyCode;
  ends_at: string | null;
  funded_by: 'TIKMAX' | 'OPERATOR';
  operator_name: string | null;
}

/** `preview_offer`: what a code takes off this basket. */
export interface OfferPreview {
  offer_id: number;
  code: string;
  title: string;
  discount_type: DiscountType;
  discount_value: number;
  max_discount: number | null;
  currency: CurrencyCode;
  discount: number;
}

/** An offer as its owner manages it, from `managed_offers`. */
export interface ManagedOffer extends Omit<Offer, 'funded_by'> {
  operator_id: number | null;
  starts_at: string;
  usage_limit: number | null;
  per_user_limit: number;
  active: boolean;
  redemptions: number;
  discount_total: number;
}

export interface OfferInput {
  id?: number;
  code: string;
  title: string;
  description?: string;
  discount_type: DiscountType;
  discount_value: number;
  max_discount?: number | null;
  min_fare?: number;
  ends_at?: string | null;
  usage_limit?: number | null;
  per_user_limit?: number;
  active?: boolean;
  /** Admin only: which company funds it. Null or absent is tikmax. */
  operator_id?: number | null;
  /** Admin only, for a tikmax-funded code. */
  currency?: CurrencyCode;
}

// ------------------------------------------------------------ reviews

export interface Review {
  id: number;
  booking_id: string;
  rating: number;
  comment: string | null;
  status: ReviewStatus;
  moderation_note: string | null;
  created_at: string;
}

export interface PublicReviews {
  operator_id: number;
  operator_name: string;
  rating: number;
  review_count: number;
  distribution: Record<'1' | '2' | '3' | '4' | '5', number>;
  reviews: { id: number; rating: number; comment: string | null; created_at: string; route: string; author: string }[];
}

export interface OperatorReview {
  id: number;
  rating: number;
  comment: string | null;
  status: ReviewStatus;
  moderation_note: string | null;
  created_at: string;
  travel_date: string;
  pnr: string;
  route: string;
  author: string;
}

export interface AdminReview extends Omit<OperatorReview, 'travel_date'> {
  operator_name: string;
  author_email: string | null;
}

// ------------------------------------------------------------ crew

export interface CrewMember {
  id: number;
  full_name: string;
  phone: string | null;
  role: CrewRole;
  licence_number: string | null;
  licence_expires_on: string | null;
  active: boolean;
  next_departure: { trip_id: number; date: string; departure_time: string; route: string } | null;
}

export interface TicketCrew {
  name: string;
  role: CrewRole;
  phone: string | null;
}

// ------------------------------------------------------------ notifications

export interface AppNotification {
  id: number;
  kind: NotificationKind;
  title: string | null;
  body: string | null;
  data: Record<string, string | number | null>;
  read_at: string | null;
  created_at: string;
}

export interface Broadcast {
  id: number;
  title: string;
  body: string;
  audience: { role: UserRole | null; country_code: string | null };
  recipients: number;
  created_at: string;
  sent_by: string | null;
}

// ------------------------------------------------------------ reports

export type OperatorReportKind = 'bookings' | 'statement' | 'occupancy';
export type AdminReportKind = 'revenue' | 'operators' | 'cancellations' | 'occupancy' | 'offers';

/**
 * Every report has the same shape so one screen can render and export any of
 * them. `money` names the columns to format in the row's own `currency`.
 */
export interface Report {
  kind: string;
  columns: string[];
  money: string[];
  rows: Record<string, string | number | null>[];
  totals?: Record<string, string | number | null>[];
}

// ------------------------------------------------------------ admin operations

export interface AdminBookingRow {
  id: string;
  pnr: string;
  status: BookingStatus;
  travel_date: string;
  departure_time: string;
  route: string;
  operator_name: string | null;
  seats: number;
  total_fare: number;
  discount_amount: number;
  currency: CurrencyCode;
  contact_phone: string;
  contact_email: string;
  user_email: string | null;
  payment_wallet: WalletCode | null;
  channel: SalesChannel;
  refund_status: RefundStatus | null;
  refund_amount: number | null;
  created_at: string;
}

export interface AdminPaymentRow {
  id: string;
  status: PaymentStatus;
  amount: number;
  discount_amount: number;
  currency: CurrencyCode;
  wallet: WalletCode;
  payer_phone: string;
  seats: number;
  travel_date: string;
  route: string;
  user_email: string | null;
  failure_reason: string | null;
  provider_ref: string | null;
  booking_id: string | null;
  pnr: string | null;
  created_at: string;
  expires_at: string;
  confirmed_at: string | null;
}

export interface AdminRefundRow {
  booking_id: string;
  pnr: string;
  cancelled_at: string;
  travel_date: string;
  refund_amount: number;
  refund_percent: number | null;
  currency: CurrencyCode;
  refund_status: RefundStatus;
  refund_reference: string | null;
  refunded_at: string | null;
  payment_wallet: WalletCode | null;
  payment_phone: string | null;
  contact_phone: string;
  country_code: string | null;
  user_email: string | null;
  operator_name: string | null;
}

export interface AdminTripRow {
  id: number;
  operator_id: number;
  operator_name: string;
  operator_status: OperatorStatus;
  bus_name: string;
  route: string;
  from_country: string;
  to_country: string;
  departure_time: string;
  duration_minutes: number;
  base_fare: number;
  currency: CurrencyCode;
  active: boolean;
  sold_next_7d: number;
}

export interface AdminCountry {
  code: string;
  name_fr: string;
  name_en: string;
  flag: string;
  currency: CurrencyCode;
  vat_rate: number;
  booking_fee_per_seat: number;
  active: boolean;
  cities: number;
}

export interface AdminCity extends City {
  active: boolean;
}

export interface PlatformSetting {
  key: string;
  value: unknown;
  description: string | null;
  updated_at: string;
  editable: boolean;
}
