import { useMutation, useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query';

import type { WalletCode } from '@/constants/geography';
import { supabase } from '@/lib/supabase';
import type {
  AdminBookingRow,
  AdminCity,
  AdminCountry,
  AdminDashboard,
  AdminOperator,
  AdminPaymentRow,
  AdminRefundRow,
  AdminReportKind,
  AdminReview,
  AdminTripRow,
  AdminUser,
  AppNotification,
  AuditEntry,
  Booking,
  Broadcast,
  BusType,
  City,
  CrewMember,
  CrewRole,
  LayoutTemplate,
  ManagedOffer,
  Manifest,
  Offer,
  OfferInput,
  OfferPreview,
  OperatorApplication,
  OperatorBus,
  OperatorDashboard,
  OperatorProfile,
  OperatorReportKind,
  OperatorReview,
  OperatorStatus,
  OperatorTrip,
  PassengerPayload,
  PaymentIntent,
  PaymentStatus,
  PlatformSetting,
  Profile,
  PublicReviews,
  RefundStatus,
  RefundTier,
  Report,
  Review,
  ReviewStatus,
  TicketCrew,
  TripSearchResult,
  TripSeats,
  UserRole,
} from '@/types/domain';

/**
 * Every server call the app makes.
 *
 * Two rules keep this file honest:
 *
 *  1. Postgres `numeric` arrives over PostgREST as a string, because a double
 *     cannot hold every numeric losslessly. Left alone, `"12400.00" + 300`
 *     would produce `"12400.00300"` and a traveller would be shown a fare with
 *     a typo in it. Every numeric field is coerced on the way in, in one of
 *     the `normalise*` functions below — never scattered through the screens.
 *
 *  2. No mutation writes a table directly. Writes go to the SECURITY DEFINER
 *     RPCs, which is why the client has no INSERT or UPDATE grant on anything
 *     except its own profile.
 */

const num = (v: unknown): number => (typeof v === 'number' ? v : Number(v ?? 0));
const numOrNull = (v: unknown): number | null => (v == null ? null : num(v));

// =============================================================== catalogue

export function useCountries() {
  return useQuery({
    queryKey: ['countries'],
    staleTime: Infinity,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('countries')
        .select('code, name_fr, name_en, flag, currency, dial_code, phone_digits, timezone, vat_rate, booking_fee_per_seat, wallets')
        .eq('active', true)
        .order('name_fr');
      if (error) throw error;
      return (data ?? []).map((c) => ({
        ...c,
        vat_rate: num(c.vat_rate),
        booking_fee_per_seat: num(c.booking_fee_per_seat),
      }));
    },
  });
}

/**
 * Cities for one country, busiest first.
 * Scoped by country because the full table is every market tikmax sells in,
 * and pulling it on a metered connection to show one country's list is exactly
 * the kind of waste the data-cost research warns about.
 */
export function useCities(countryCode: string | null | undefined) {
  return useQuery({
    queryKey: ['cities', countryCode],
    enabled: !!countryCode,
    staleTime: 1000 * 60 * 60,
    queryFn: async (): Promise<City[]> => {
      const { data, error } = await supabase
        .from('cities')
        .select('id, name, region, slug, country_code, rank')
        .eq('country_code', countryCode)
        .eq('active', true)
        .order('rank')
        .order('name');
      if (error) throw error;
      return (data ?? []) as City[];
    },
  });
}

/** Cities across every market — only for the cross-border destination picker. */
export function useAllCities(enabled: boolean) {
  return useQuery({
    queryKey: ['cities', 'all'],
    enabled,
    staleTime: 1000 * 60 * 60,
    queryFn: async (): Promise<City[]> => {
      const { data, error } = await supabase
        .from('cities')
        .select('id, name, region, slug, country_code, rank')
        .eq('active', true)
        .order('country_code')
        .order('rank');
      if (error) throw error;
      return (data ?? []) as City[];
    },
  });
}

// =============================================================== profile

export function useProfile(userId: string | undefined): UseQueryResult<Profile> {
  return useQuery({
    queryKey: ['profile', userId],
    enabled: !!userId,
    queryFn: async (): Promise<Profile> => {
      const { data, error } = await supabase
        .from('profiles')
        .select('id, full_name, email, phone, avatar_url, role, country_code, phone_country, preferred_language, is_active')
        .eq('id', userId!)
        .single();
      if (error) throw error;
      return data as Profile;
    },
  });
}

export function useUpdateProfile() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: {
      id: string;
      full_name?: string;
      phone?: string;
      country_code?: string;
      phone_country?: string;
      preferred_language?: 'fr' | 'en';
    }) => {
      const { id, ...patch } = v;
      // `role` is not in this patch and could not be even if it were: the
      // column-level grant in the policies migration excludes it.
      const { error } = await supabase.from('profiles').update(patch).eq('id', id);
      if (error) throw error;
    },
    onSuccess: (_d, v) => qc.invalidateQueries({ queryKey: ['profile', v.id] }),
  });
}

// =============================================================== search

export function useSearchTrips(from: number, to: number, date: string) {
  return useQuery({
    queryKey: ['trips', from, to, date],
    enabled: from > 0 && to > 0 && !!date,
    queryFn: async (): Promise<TripSearchResult[]> => {
      const { data, error } = await supabase.rpc('search_trips', { p_from: from, p_to: to, p_date: date });
      if (error) throw error;
      return ((data ?? []) as TripSearchResult[]).map((t) => ({
        ...t,
        rating: num(t.rating),
        base_fare: num(t.base_fare),
        sleeper_multiplier: num(t.sleeper_multiplier),
      }));
    },
  });
}

export function useTripSeats(tripId: number, date: string) {
  return useQuery({
    queryKey: ['tripSeats', tripId, date],
    enabled: tripId > 0 && !!date,
    // Availability goes stale fast on a busy corridor. Refetching on focus is
    // what stops a traveller tapping a seat somebody took while they were
    // reading the fare breakdown.
    refetchOnWindowFocus: true,
    staleTime: 15_000,
    queryFn: async (): Promise<TripSeats> => {
      const { data, error } = await supabase.rpc('get_trip_seats', { p_trip_id: tripId, p_date: date });
      if (error) throw error;
      if (!data) throw new Error('TRIP_NOT_FOUND');
      const seats = data as TripSeats;
      seats.trip.base_fare = num(seats.trip.base_fare);
      seats.trip.sleeper_multiplier = num(seats.trip.sleeper_multiplier);
      seats.trip.rating = num(seats.trip.rating);
      seats.trip.vat_rate = num(seats.trip.vat_rate);
      seats.trip.booking_fee_per_seat = num(seats.trip.booking_fee_per_seat);
      seats.trip.refund_tiers = seats.trip.refund_tiers ?? [];
      seats.booked = seats.booked ?? [];
      seats.held = seats.held ?? [];
      return seats;
    },
  });
}

// =============================================================== bookings

const BOOKING_SELECT = `
  *,
  trips (
    departure_time, duration_minutes, arrival_window_minutes,
    from_city:cities!trips_from_city_id_fkey ( name, country_code ),
    to_city:cities!trips_to_city_id_fkey ( name, country_code ),
    buses ( name, bus_type, operators ( name, rating ) )
  ),
  boarding_point:boarding_points ( id, name, address, offset_minutes ),
  dropping_point:dropping_points ( id, name, address, offset_minutes ),
  booking_seats ( id, seat_id, passenger_name, age, gender, fare, active, id_document_type, id_document_number, boarded_at )
`;

function normaliseBooking(b: Booking): Booking {
  return {
    ...b,
    base_fare: num(b.base_fare),
    convenience_fee: num(b.convenience_fee),
    tax: num(b.tax),
    total_fare: num(b.total_fare),
    commission_amount: num(b.commission_amount),
    refund_amount: numOrNull(b.refund_amount),
    discount_amount: num(b.discount_amount),
    operator_discount: num(b.operator_discount),
    booking_seats: (b.booking_seats ?? []).map((s) => ({ ...s, fare: num(s.fare) })),
  };
}

export function useMyBookings() {
  return useQuery({
    queryKey: ['bookings'],
    queryFn: async (): Promise<Booking[]> => {
      const { data, error } = await supabase
        .from('bookings')
        .select(BOOKING_SELECT)
        .order('travel_date', { ascending: false })
        .order('created_at', { ascending: false });
      if (error) throw error;
      return (data as unknown as Booking[]).map(normaliseBooking);
    },
  });
}

export function useBooking(bookingId: string) {
  const qc = useQueryClient();
  return useQuery({
    queryKey: ['booking', bookingId],
    enabled: !!bookingId,
    // Seed from the list cache so the ticket paints instantly when tapped.
    initialData: () => qc.getQueryData<Booking[]>(['bookings'])?.find((b) => b.id === bookingId),
    queryFn: async (): Promise<Booking> => {
      const { data, error } = await supabase.from('bookings').select(BOOKING_SELECT).eq('id', bookingId).single();
      if (error) throw error;
      return normaliseBooking(data as unknown as Booking);
    },
  });
}

// =============================================================== checkout

export function useHoldSeats() {
  return useMutation({
    mutationFn: async (v: { tripId: number; date: string; seatIds: string[] }): Promise<string> => {
      const { data, error } = await supabase.rpc('hold_seats', {
        p_trip_id: v.tripId,
        p_date: v.date,
        p_seat_ids: v.seatIds,
      });
      if (error) throw error;
      return data as string;
    },
  });
}

export interface InitiatePaymentInput {
  tripId: number;
  date: string;
  seats: PassengerPayload[];
  boardingPointId: number;
  droppingPointId: number;
  contactPhone: string;
  contactEmail: string;
  wallet: WalletCode;
  payerPhone: string;
  buyerName?: string;
  /** A promo code the traveller applied. The server re-checks and re-prices it. */
  offerCode?: string;
}

function normaliseIntent(i: PaymentIntent): PaymentIntent {
  return { ...i, amount: num(i.amount), discount_amount: num(i.discount_amount) };
}

/**
 * Starts a mobile-money collection. The seats are held by the returned intent;
 * the app then waits for `useConfirmPayment` (in production, for the provider's
 * callback) before a booking exists at all.
 */
export function useInitiatePayment() {
  return useMutation({
    mutationFn: async (v: InitiatePaymentInput): Promise<PaymentIntent> => {
      const { data, error } = await supabase.rpc('initiate_payment', {
        p_trip_id: v.tripId,
        p_date: v.date,
        p_seats: v.seats,
        p_boarding_point_id: v.boardingPointId,
        p_dropping_point_id: v.droppingPointId,
        p_contact_phone: v.contactPhone,
        p_contact_email: v.contactEmail,
        p_wallet: v.wallet,
        p_payer_phone: v.payerPhone,
        p_buyer_name: v.buyerName ?? null,
        p_offer_code: v.offerCode ?? null,
      });
      if (error) throw error;
      return normaliseIntent(data as PaymentIntent);
    },
  });
}

export function useConfirmPayment() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { intentId: string; providerRef: string }) => {
      const { data, error } = await supabase.rpc('confirm_payment', {
        p_intent_id: v.intentId,
        p_provider_ref: v.providerRef,
      });
      if (error) throw error;
      return normaliseBooking(data as Booking);
    },
    onSettled: () => {
      qc.invalidateQueries({ queryKey: ['bookings'] });
      qc.invalidateQueries({ queryKey: ['tripSeats'] });
      qc.invalidateQueries({ queryKey: ['trips'] });
    },
  });
}

export function useFailPayment() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { intentId: string; reason?: string }) => {
      const { error } = await supabase.rpc('fail_payment', {
        p_intent_id: v.intentId,
        p_reason: v.reason ?? null,
      });
      if (error) throw error;
    },
    onSettled: () => qc.invalidateQueries({ queryKey: ['tripSeats'] }),
  });
}

/**
 * Polls one intent while the traveller is entering their wallet PIN.
 *
 * Stops as soon as the intent reaches a terminal state, so an abandoned
 * payment screen does not sit there burning a request every two seconds on a
 * metered connection.
 */
export function usePaymentIntent(intentId: string | null) {
  return useQuery({
    queryKey: ['paymentIntent', intentId],
    enabled: !!intentId,
    refetchInterval: (query) => {
      const status = query.state.data?.status;
      return status && ['CONFIRMED', 'FAILED', 'EXPIRED', 'REFUNDED'].includes(status) ? false : 2500;
    },
    queryFn: async (): Promise<PaymentIntent> => {
      const { data, error } = await supabase
        .from('payment_intents')
        .select('*')
        .eq('id', intentId!)
        .single();
      if (error) throw error;
      return normaliseIntent(data as PaymentIntent);
    },
  });
}

export function useCancelBooking() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (bookingId: string) => {
      const { data, error } = await supabase.rpc('cancel_booking', { p_booking_id: bookingId });
      if (error) throw error;
      return normaliseBooking(data as Booking);
    },
    onSuccess: (_d, bookingId) => {
      qc.invalidateQueries({ queryKey: ['bookings'] });
      qc.invalidateQueries({ queryKey: ['booking', bookingId] });
      qc.invalidateQueries({ queryKey: ['tripSeats'] });
    },
  });
}

// =============================================================== operator

export function useOperatorMe() {
  return useQuery({
    queryKey: ['operator', 'me'],
    queryFn: async (): Promise<OperatorProfile | null> => {
      const { data, error } = await supabase.rpc('operator_me');
      if (error) throw error;
      if (!data) return null;
      const o = data as OperatorProfile;
      return { ...o, commission_rate: num(o.commission_rate), rating: num(o.rating) };
    },
  });
}

export function useOperatorApply() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (application: OperatorApplication) => {
      const { data, error } = await supabase.rpc('operator_apply', { p_application: application });
      if (error) throw error;
      return data as OperatorProfile;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['operator'] });
      qc.invalidateQueries({ queryKey: ['profile'] });
    },
  });
}

export function useOperatorDashboard(enabled: boolean) {
  return useQuery({
    queryKey: ['operator', 'dashboard'],
    enabled,
    queryFn: async (): Promise<OperatorDashboard> => {
      const { data, error } = await supabase.rpc('operator_dashboard');
      if (error) throw error;
      const d = data as OperatorDashboard;
      return {
        ...d,
        revenue_today: num(d.revenue_today),
        revenue_30d: num(d.revenue_30d),
        balance: num(d.balance),
        occupancy_7d: num(d.occupancy_7d),
        upcoming: d.upcoming ?? [],
      };
    },
  });
}

export function useOperatorBuses(enabled: boolean) {
  return useQuery({
    queryKey: ['operator', 'buses'],
    enabled,
    queryFn: async (): Promise<OperatorBus[]> => {
      const { data, error } = await supabase.rpc('operator_buses');
      if (error) throw error;
      return (data ?? []) as OperatorBus[];
    },
  });
}

export function useUpsertBus() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: {
      busId: number | null;
      name: string;
      busType: BusType;
      template: LayoutTemplate;
      rows: number;
      ladiesRows: number;
      amenities: string[];
    }) => {
      const { data, error } = await supabase.rpc('operator_upsert_bus', {
        p_bus_id: v.busId,
        p_name: v.name,
        p_bus_type: v.busType,
        p_template: v.template,
        p_rows: v.rows,
        p_ladies_rows: v.ladiesRows,
        p_amenities: v.amenities,
      });
      if (error) throw error;
      return data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['operator'] }),
  });
}

export function useDeleteBus() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (busId: number) => {
      const { error } = await supabase.rpc('operator_delete_bus', { p_bus_id: busId });
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['operator'] }),
  });
}

export function useOperatorTrips(enabled: boolean) {
  return useQuery({
    queryKey: ['operator', 'trips'],
    enabled,
    queryFn: async (): Promise<OperatorTrip[]> => {
      const { data, error } = await supabase.rpc('operator_trips');
      if (error) throw error;
      return ((data ?? []) as OperatorTrip[]).map((t) => ({
        ...t,
        base_fare: num(t.base_fare),
        sleeper_multiplier: num(t.sleeper_multiplier),
      }));
    },
  });
}

export interface TripPointInput {
  name: string;
  address: string;
  offset_minutes: number;
}

export function useUpsertTrip() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: {
      tripId: number | null;
      busId: number;
      fromCityId: number;
      toCityId: number;
      departureTime: string;
      durationMinutes: number;
      baseFare: number;
      boarding: TripPointInput[];
      dropping: TripPointInput[];
      rest?: { name: string; kind: string; offset_minutes: number; duration_minutes: number }[];
      active: boolean;
    }) => {
      const { data, error } = await supabase.rpc('operator_upsert_trip', {
        p_trip_id: v.tripId,
        p_bus_id: v.busId,
        p_from_city_id: v.fromCityId,
        p_to_city_id: v.toCityId,
        p_departure_time: v.departureTime,
        p_duration_minutes: v.durationMinutes,
        p_base_fare: v.baseFare,
        p_points: { boarding: v.boarding, dropping: v.dropping, ...(v.rest ? { rest: v.rest } : {}) },
        p_active: v.active,
      });
      if (error) throw error;
      return data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['operator'] }),
  });
}

export function useSetTripActive() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { tripId: number; active: boolean }) => {
      const { error } = await supabase.rpc('operator_set_trip_active', {
        p_trip_id: v.tripId,
        p_active: v.active,
      });
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['operator', 'trips'] }),
  });
}

export function useManifest(tripId: number, date: string) {
  return useQuery({
    queryKey: ['operator', 'manifest', tripId, date],
    enabled: tripId > 0 && !!date,
    queryFn: async (): Promise<Manifest> => {
      const { data, error } = await supabase.rpc('operator_manifest', { p_trip_id: tripId, p_date: date });
      if (error) throw error;
      const m = data as Manifest;
      return {
        ...m,
        crew: m.crew ?? [],
        passengers: (m.passengers ?? []).map((p) => ({ ...p, fare: num(p.fare) })),
      };
    },
  });
}

export function useCheckIn() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { bookingSeatId: number; boarded: boolean }) => {
      const { error } = await supabase.rpc('operator_check_in', {
        p_booking_seat_id: v.bookingSeatId,
        p_boarded: v.boarded,
      });
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['operator', 'manifest'] }),
  });
}

// =============================================================== admin

export function useAdminDashboard(enabled: boolean) {
  return useQuery({
    queryKey: ['admin', 'dashboard'],
    enabled,
    queryFn: async (): Promise<AdminDashboard> => {
      const { data, error } = await supabase.rpc('admin_dashboard');
      if (error) throw error;
      const d = data as AdminDashboard;
      return {
        ...d,
        gmv_30d: (d.gmv_30d ?? []).map((g) => ({ ...g, gmv: num(g.gmv), commission: num(g.commission) })),
        top_routes: d.top_routes ?? [],
      };
    },
  });
}

export function useAdminOperators(status: OperatorStatus | null, query: string, enabled: boolean) {
  return useQuery({
    queryKey: ['admin', 'operators', status, query],
    enabled,
    queryFn: async (): Promise<AdminOperator[]> => {
      const { data, error } = await supabase.rpc('admin_list_operators', {
        p_status: status,
        p_query: query || null,
      });
      if (error) throw error;
      return ((data ?? []) as AdminOperator[]).map((o) => ({
        ...o,
        commission_rate: num(o.commission_rate),
        rating: num(o.rating),
      }));
    },
  });
}

export function useReviewOperator() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: {
      operatorId: number;
      decision: 'APPROVE' | 'REJECT' | 'SUSPEND' | 'REINSTATE';
      note?: string;
    }) => {
      const { data, error } = await supabase.rpc('admin_review_operator', {
        p_operator_id: v.operatorId,
        p_decision: v.decision,
        p_note: v.note ?? null,
      });
      if (error) throw error;
      return data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin'] }),
  });
}

export function useSetCommission() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { operatorId: number; rate: number }) => {
      const { error } = await supabase.rpc('admin_set_commission', {
        p_operator_id: v.operatorId,
        p_rate: v.rate,
      });
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin'] }),
  });
}

export function useAdminUsers(query: string, role: UserRole | null, enabled: boolean) {
  return useQuery({
    queryKey: ['admin', 'users', query, role],
    enabled,
    queryFn: async (): Promise<AdminUser[]> => {
      const { data, error } = await supabase.rpc('admin_list_users', {
        p_query: query || null,
        p_role: role,
      });
      if (error) throw error;
      return (data ?? []) as AdminUser[];
    },
  });
}

export function useSetUserRole() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { userId: string; role: UserRole }) => {
      const { error } = await supabase.rpc('admin_set_user_role', {
        p_user_id: v.userId,
        p_role: v.role,
      });
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin'] }),
  });
}

export function useAuditLog(enabled: boolean) {
  return useQuery({
    queryKey: ['admin', 'audit'],
    enabled,
    queryFn: async (): Promise<AuditEntry[]> => {
      const { data, error } = await supabase.rpc('admin_audit', { p_limit: 120 });
      if (error) throw error;
      return (data ?? []) as AuditEntry[];
    },
  });
}

// =============================================================== promo codes

function normaliseOffer<T extends { discount_value: unknown; max_discount: unknown; min_fare: unknown }>(o: T): T {
  return {
    ...o,
    discount_value: num(o.discount_value),
    max_discount: numOrNull(o.max_discount),
    min_fare: num(o.min_fare),
  };
}

/** Codes a traveller can use — on one trip, or tikmax's own with no trip. */
export function useOffers(tripId: number | null) {
  return useQuery({
    queryKey: ['offers', tripId],
    staleTime: 60_000,
    queryFn: async (): Promise<Offer[]> => {
      const { data, error } = await supabase.rpc('list_offers', { p_trip_id: tripId });
      if (error) throw error;
      return ((data ?? []) as Offer[]).map(normaliseOffer);
    },
  });
}

/** What a code would take off this basket. The server is the authority. */
export function usePreviewOffer() {
  return useMutation({
    mutationFn: async (v: { code: string; tripId: number; seatIds: string[] }): Promise<OfferPreview> => {
      const { data, error } = await supabase.rpc('preview_offer', {
        p_code: v.code,
        p_trip_id: v.tripId,
        p_seat_ids: v.seatIds,
      });
      if (error) throw error;
      const p = data as OfferPreview;
      return { ...normaliseOffer({ ...p, min_fare: 0 }), discount: num(p.discount) };
    },
  });
}

export function useManagedOffers(enabled = true) {
  return useQuery({
    queryKey: ['managedOffers'],
    enabled,
    queryFn: async (): Promise<ManagedOffer[]> => {
      const { data, error } = await supabase.rpc('managed_offers');
      if (error) throw error;
      return ((data ?? []) as ManagedOffer[]).map((o) => ({
        ...normaliseOffer(o),
        discount_total: num(o.discount_total),
      }));
    },
  });
}

export function useUpsertOffer() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (offer: OfferInput) => {
      const { data, error } = await supabase.rpc('upsert_offer', { p_offer: offer });
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['managedOffers'] });
      qc.invalidateQueries({ queryKey: ['offers'] });
    },
  });
}

export function useSetOfferActive() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { offerId: number; active: boolean }) => {
      const { error } = await supabase.rpc('set_offer_active', { p_offer_id: v.offerId, p_active: v.active });
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['managedOffers'] });
      qc.invalidateQueries({ queryKey: ['offers'] });
    },
  });
}

// =============================================================== reviews

/** The traveller's own review of one booking, if they wrote one. */
export function useMyReview(bookingId: string, enabled: boolean) {
  return useQuery({
    queryKey: ['review', bookingId],
    enabled: enabled && !!bookingId,
    queryFn: async (): Promise<Review | null> => {
      const { data, error } = await supabase
        .from('reviews')
        .select('id, booking_id, rating, comment, status, moderation_note, created_at')
        .eq('booking_id', bookingId)
        .maybeSingle();
      if (error) throw error;
      return (data as Review | null) ?? null;
    },
  });
}

export function useSubmitReview() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { bookingId: string; rating: number; comment: string }) => {
      const { data, error } = await supabase.rpc('submit_review', {
        p_booking_id: v.bookingId,
        p_rating: v.rating,
        p_comment: v.comment,
      });
      if (error) throw error;
      return data as Review;
    },
    onSuccess: (_d, v) => {
      qc.invalidateQueries({ queryKey: ['review', v.bookingId] });
      qc.invalidateQueries({ queryKey: ['publicReviews'] });
    },
  });
}

export function usePublicReviews(operatorId: number | null) {
  return useQuery({
    queryKey: ['publicReviews', operatorId],
    enabled: !!operatorId,
    queryFn: async (): Promise<PublicReviews | null> => {
      const { data, error } = await supabase.rpc('operator_public_reviews', {
        p_operator_id: operatorId,
        p_limit: 30,
      });
      if (error) throw error;
      if (!data) return null;
      const r = data as PublicReviews;
      return { ...r, rating: num(r.rating), reviews: r.reviews ?? [] };
    },
  });
}

export function useOperatorReviews(enabled: boolean) {
  return useQuery({
    queryKey: ['operator', 'reviews'],
    enabled,
    queryFn: async (): Promise<OperatorReview[]> => {
      const { data, error } = await supabase.rpc('operator_reviews');
      if (error) throw error;
      return (data ?? []) as OperatorReview[];
    },
  });
}

export function useAdminReviews(status: ReviewStatus | null, maxRating: number | null, enabled: boolean) {
  return useQuery({
    queryKey: ['admin', 'reviews', status, maxRating],
    enabled,
    queryFn: async (): Promise<AdminReview[]> => {
      const { data, error } = await supabase.rpc('admin_list_reviews', {
        p_status: status,
        p_max_rating: maxRating,
      });
      if (error) throw error;
      return (data ?? []) as AdminReview[];
    },
  });
}

export function useModerateReview() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { reviewId: number; hide: boolean; note?: string }) => {
      const { error } = await supabase.rpc('admin_moderate_review', {
        p_review_id: v.reviewId,
        p_hide: v.hide,
        p_note: v.note ?? null,
      });
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin', 'reviews'] }),
  });
}

// =============================================================== cancellation policy

export function useSetRefundPolicy() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (tiers: RefundTier[] | null) => {
      const { data, error } = await supabase.rpc('operator_set_refund_policy', { p_tiers: tiers });
      if (error) throw error;
      return data as RefundTier[];
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['operator', 'me'] }),
  });
}

// =============================================================== crew

export function useCrew(enabled: boolean) {
  return useQuery({
    queryKey: ['operator', 'crew'],
    enabled,
    queryFn: async (): Promise<CrewMember[]> => {
      const { data, error } = await supabase.rpc('operator_crew');
      if (error) throw error;
      return (data ?? []) as CrewMember[];
    },
  });
}

export function useUpsertCrew() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: {
      id: number | null;
      fullName: string;
      phone: string;
      role: CrewRole;
      licenceNumber: string;
      licenceExpiresOn: string | null;
      active: boolean;
    }) => {
      const { data, error } = await supabase.rpc('operator_upsert_crew', {
        p_crew_id: v.id,
        p_full_name: v.fullName,
        p_phone: v.phone,
        p_role: v.role,
        p_licence_number: v.licenceNumber,
        p_licence_expires_on: v.licenceExpiresOn,
        p_active: v.active,
      });
      if (error) throw error;
      return data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['operator'] }),
  });
}

export function useAssignCrew() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { tripId: number; date: string; crewIds: number[] }) => {
      const { error } = await supabase.rpc('operator_assign_crew', {
        p_trip_id: v.tripId,
        p_date: v.date,
        p_crew_ids: v.crewIds,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['operator', 'manifest'] });
      qc.invalidateQueries({ queryKey: ['operator', 'crew'] });
    },
  });
}

/** Who is driving a traveller's coach, once the operator has said. */
export function useBookingCrew(bookingId: string, enabled: boolean) {
  return useQuery({
    queryKey: ['bookingCrew', bookingId],
    enabled: enabled && !!bookingId,
    staleTime: 5 * 60_000,
    queryFn: async (): Promise<TicketCrew[]> => {
      const { data, error } = await supabase.rpc('booking_crew', { p_booking_id: bookingId });
      if (error) throw error;
      return (data ?? []) as TicketCrew[];
    },
  });
}

// =============================================================== notifications

export function useNotifications(enabled: boolean) {
  return useQuery({
    queryKey: ['notifications'],
    enabled,
    queryFn: async (): Promise<AppNotification[]> => {
      const { data, error } = await supabase
        .from('notifications')
        .select('id, kind, title, body, data, read_at, created_at')
        .order('created_at', { ascending: false })
        .limit(100);
      if (error) throw error;
      return (data ?? []) as AppNotification[];
    },
  });
}

/**
 * Unread count for the badge. A head-only count: the badge must not pull the
 * whole inbox on every screen, and it refreshes on focus rather than on a
 * timer, because a timer is a data plan quietly draining.
 */
export function useUnreadCount(enabled: boolean) {
  return useQuery({
    queryKey: ['notifications', 'unread'],
    enabled,
    refetchOnWindowFocus: true,
    staleTime: 30_000,
    queryFn: async (): Promise<number> => {
      const { count, error } = await supabase
        .from('notifications')
        .select('id', { count: 'exact', head: true })
        .is('read_at', null);
      if (error) throw error;
      return count ?? 0;
    },
  });
}

export function useMarkNotificationsRead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (ids: number[] | null) => {
      const { error } = await supabase.rpc('mark_notifications_read', { p_ids: ids });
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['notifications'] }),
  });
}

// =============================================================== reports

function normaliseReport(r: Report): Report {
  const money = new Set(r.money ?? []);
  const fix = (row: Record<string, string | number | null>) => {
    const out = { ...row };
    for (const key of Object.keys(out)) {
      if (money.has(key) && out[key] != null) out[key] = num(out[key]);
    }
    return out;
  };
  return { ...r, money: r.money ?? [], rows: (r.rows ?? []).map(fix), totals: r.totals?.map(fix) };
}

export function useOperatorReport(kind: OperatorReportKind, from: string, to: string, enabled = true) {
  return useQuery({
    queryKey: ['operator', 'report', kind, from, to],
    enabled,
    queryFn: async (): Promise<Report> => {
      const { data, error } = await supabase.rpc('operator_report', { p_kind: kind, p_from: from, p_to: to });
      if (error) throw error;
      return normaliseReport(data as Report);
    },
  });
}

export function useAdminReport(kind: AdminReportKind, from: string, to: string, enabled = true) {
  return useQuery({
    queryKey: ['admin', 'report', kind, from, to],
    enabled,
    queryFn: async (): Promise<Report> => {
      const { data, error } = await supabase.rpc('admin_report', { p_kind: kind, p_from: from, p_to: to });
      if (error) throw error;
      return normaliseReport(data as Report);
    },
  });
}

// =============================================================== admin operations

export function useAdminBookings(query: string, status: 'CONFIRMED' | 'CANCELLED' | null, enabled: boolean) {
  return useQuery({
    queryKey: ['admin', 'bookings', query, status],
    enabled,
    queryFn: async (): Promise<AdminBookingRow[]> => {
      const { data, error } = await supabase.rpc('admin_list_bookings', {
        p_query: query || null,
        p_status: status,
        p_limit: 150,
      });
      if (error) throw error;
      return ((data ?? []) as AdminBookingRow[]).map((b) => ({
        ...b,
        total_fare: num(b.total_fare),
        discount_amount: num(b.discount_amount),
        refund_amount: numOrNull(b.refund_amount),
      }));
    },
  });
}

export function useAdminPayments(status: PaymentStatus | null, enabled: boolean) {
  return useQuery({
    queryKey: ['admin', 'payments', status],
    enabled,
    queryFn: async (): Promise<AdminPaymentRow[]> => {
      const { data, error } = await supabase.rpc('admin_list_payments', { p_status: status, p_limit: 150 });
      if (error) throw error;
      return ((data ?? []) as AdminPaymentRow[]).map((p) => ({
        ...p,
        amount: num(p.amount),
        discount_amount: num(p.discount_amount),
      }));
    },
  });
}

export function useAdminRefunds(status: RefundStatus | null, enabled: boolean) {
  return useQuery({
    queryKey: ['admin', 'refunds', status],
    enabled,
    queryFn: async (): Promise<AdminRefundRow[]> => {
      const { data, error } = await supabase.rpc('admin_list_refunds', { p_status: status });
      if (error) throw error;
      return ((data ?? []) as AdminRefundRow[]).map((r) => ({ ...r, refund_amount: num(r.refund_amount) }));
    },
  });
}

export function useProcessRefund() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { bookingId: string; success: boolean; reference: string }) => {
      const { error } = await supabase.rpc('admin_process_refund', {
        p_booking_id: v.bookingId,
        p_success: v.success,
        p_reference: v.reference,
      });
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin'] }),
  });
}

export function useAdminTrips(query: string, active: boolean | null, enabled: boolean) {
  return useQuery({
    queryKey: ['admin', 'trips', query, active],
    enabled,
    queryFn: async (): Promise<AdminTripRow[]> => {
      const { data, error } = await supabase.rpc('admin_list_trips', { p_query: query || null, p_active: active });
      if (error) throw error;
      return ((data ?? []) as AdminTripRow[]).map((t) => ({ ...t, base_fare: num(t.base_fare) }));
    },
  });
}

export function useAdminSetTripActive() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { tripId: number; active: boolean; note?: string }) => {
      const { error } = await supabase.rpc('admin_set_trip_active', {
        p_trip_id: v.tripId,
        p_active: v.active,
        p_note: v.note ?? null,
      });
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin', 'trips'] }),
  });
}

/**
 * Every city of one country, including those switched off. City rows are
 * readable by any signed-in user; `useCities` hides the inactive ones from
 * travellers, and this one shows them so an admin can switch them back on.
 */
export function useAdminCities(countryCode: string | null) {
  return useQuery({
    queryKey: ['admin', 'cities', countryCode],
    enabled: !!countryCode,
    queryFn: async (): Promise<AdminCity[]> => {
      const { data, error } = await supabase
        .from('cities')
        .select('id, name, region, slug, country_code, rank, active')
        .eq('country_code', countryCode)
        .order('rank')
        .order('name');
      if (error) throw error;
      return (data ?? []) as AdminCity[];
    },
  });
}

export function useUpsertCity() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: {
      id: number | null;
      countryCode: string;
      name: string;
      region: string;
      rank: number;
      active: boolean;
    }) => {
      const { error } = await supabase.rpc('admin_upsert_city', {
        p_city_id: v.id,
        p_country_code: v.countryCode,
        p_name: v.name,
        p_region: v.region,
        p_rank: v.rank,
        p_active: v.active,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin', 'cities'] });
      qc.invalidateQueries({ queryKey: ['cities'] });
    },
  });
}

export function useAdminCountries(enabled: boolean) {
  return useQuery({
    queryKey: ['admin', 'countries'],
    enabled,
    queryFn: async (): Promise<AdminCountry[]> => {
      const { data, error } = await supabase.rpc('admin_countries');
      if (error) throw error;
      return ((data ?? []) as AdminCountry[]).map((c) => ({
        ...c,
        vat_rate: num(c.vat_rate),
        booking_fee_per_seat: num(c.booking_fee_per_seat),
      }));
    },
  });
}

export function useUpdateCountry() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { code: string; vatRate: number; bookingFee: number; active: boolean }) => {
      const { error } = await supabase.rpc('admin_update_country', {
        p_code: v.code,
        p_vat_rate: v.vatRate,
        p_booking_fee: v.bookingFee,
        p_active: v.active,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin', 'countries'] });
      qc.invalidateQueries({ queryKey: ['countries'] });
    },
  });
}

export function useAdminSettings(enabled: boolean) {
  return useQuery({
    queryKey: ['admin', 'settings'],
    enabled,
    queryFn: async (): Promise<PlatformSetting[]> => {
      const { data, error } = await supabase.rpc('admin_settings');
      if (error) throw error;
      return (data ?? []) as PlatformSetting[];
    },
  });
}

export function useSetSetting() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { key: string; value: unknown }) => {
      const { error } = await supabase.rpc('admin_set_setting', { p_key: v.key, p_value: v.value });
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin', 'settings'] }),
  });
}

export function useBroadcasts(enabled: boolean) {
  return useQuery({
    queryKey: ['admin', 'broadcasts'],
    enabled,
    queryFn: async (): Promise<Broadcast[]> => {
      const { data, error } = await supabase.rpc('admin_broadcasts');
      if (error) throw error;
      return (data ?? []) as Broadcast[];
    },
  });
}

export function useSendBroadcast() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { title: string; body: string; role: UserRole | null; countryCode: string | null }) => {
      const { data, error } = await supabase.rpc('admin_broadcast', {
        p_title: v.title,
        p_body: v.body,
        p_role: v.role,
        p_country_code: v.countryCode,
      });
      if (error) throw error;
      return data as number;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin', 'broadcasts'] });
      qc.invalidateQueries({ queryKey: ['notifications'] });
    },
  });
}
