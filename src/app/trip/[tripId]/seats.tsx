import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ReviewsSheet } from '@/components/booking/ReviewsSheet';
import { DeckToggle } from '@/components/seats/DeckToggle';
import { Legend } from '@/components/seats/Legend';
import { SeatMap } from '@/components/seats/SeatMap';
import { Banner } from '@/components/ui/Banner';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { RatingPill } from '@/components/ui/RatingPill';
import { Loading } from '@/components/ui/Screen';
import { FontSize, Fonts, LineHeight, Spacing } from '@/constants/theme';
import { useTheme } from '@/constants/useTheme';
import { hhmm } from '@/i18n';
import { useT } from '@/i18n/useT';
import { showAlert } from '@/lib/dialog';
import { errorMessage } from '@/lib/errors';
import { computeFare } from '@/lib/fare';
import { useTripSeats } from '@/lib/queries';
import { MAX_SEATS, useBookingDraft } from '@/store/bookingDraft';
import { BUS_TYPE_KEY, type DeckKey, type LayoutSeat } from '@/types/domain';

export default function SeatsScreen() {
  const { tripId, date } = useLocalSearchParams<{ tripId: string; date: string }>();
  const id = Number(tripId);
  const { c } = useTheme();
  const { t, tn, lang, moneyIn, dateShort, duration } = useT();
  const { data, isLoading, error, refetch } = useTripSeats(id, date);
  const draft = useBookingDraft();
  const [deck, setDeck] = useState<DeckKey>('lower');
  const [reviewsOpen, setReviewsOpen] = useState(false);

  const booked = useMemo(() => new Set(data?.booked ?? []), [data]);
  const held = useMemo(() => new Set(data?.held ?? []), [data]);
  const selected = useMemo(() => new Set(draft.seats.map((s) => s.id)), [draft.seats]);

  // The draft may belong to another journey entirely — a deep link, or state
  // left over from a previous search.
  useEffect(() => {
    if (data) draft.start(id, date, data.trip.from_city, data.trip.to_city, data.trip.is_cross_border);
  }, [data, id, date]); // eslint-disable-line react-hooks/exhaustive-deps

  // Somebody else bought a seat we had selected while this screen was open.
  useEffect(() => {
    for (const seat of draft.seats) {
      if (booked.has(seat.id) || held.has(seat.id)) draft.dropSeat(seat.id);
    }
  }, [booked, held]); // eslint-disable-line react-hooks/exhaustive-deps

  if (isLoading) return <Loading />;
  if (error || !data) {
    return (
      <EmptyState icon="cloud-offline" title={t('seats.loadFailed')} message={errorMessage(error, lang)}>
        <Button title={t('common.retry')} variant="outline" onPress={() => refetch()} block />
      </EmptyState>
    );
  }

  const { trip, layout } = data;
  const currentDeck = layout.decks.find((d) => d.key === deck) ?? layout.decks[0];
  const fare = computeFare(draft.seats, {
    baseFare: trip.base_fare,
    sleeperMultiplier: trip.sleeper_multiplier,
    currency: trip.currency,
    vatRate: trip.vat_rate,
    bookingFeePerSeat: trip.booking_fee_per_seat,
  });

  function onToggle(seat: LayoutSeat) {
    if (!selected.has(seat.id) && draft.seats.length >= MAX_SEATS) {
      return showAlert(t('seats.limitTitle'), t('seats.limitBody', { max: MAX_SEATS }));
    }
    draft.toggleSeat(seat);
  }

  return (
    <View style={[styles.root, { backgroundColor: c.canvas }]}>
      <ScrollView>
        <View style={[styles.tripCard, { backgroundColor: c.surface, borderBottomColor: c.rule }]}>
          <View style={styles.tripText}>
            <Text style={[styles.operator, { color: c.ink }]}>{trip.operator_name}</Text>
            <Text style={[styles.meta, { color: c.inkMuted }]}>
              {trip.bus_name} · {t(BUS_TYPE_KEY[trip.bus_type] as 'busType.AC_SEATER')}
            </Text>
            <Text style={[styles.meta, { color: c.inkMuted }]}>
              {dateShort(date)} · {hhmm(trip.departure_time)} · {duration(trip.duration_minutes)}
            </Text>
          </View>
          {/* The rating opens what travellers actually wrote: a number alone
              is easy to distrust on a company you have never heard of. */}
          <Pressable
            onPress={() => setReviewsOpen(true)}
            accessibilityRole="button"
            accessibilityLabel={t('reviews.title')}
            style={styles.rating}>
            <RatingPill rating={trip.rating} />
            <Text style={[styles.reviewCount, { color: c.primary }]}>{tn('reviews.count', trip.review_count ?? 0)}</Text>
          </Pressable>
        </View>

        {trip.is_cross_border ? (
          <View style={styles.bannerWrap}>
            <Banner tone="warning" title={t('passengers.manifestTitle')} message={t('city.crossBorderHint')} />
          </View>
        ) : null}

        <Legend />
        <DeckToggle decks={layout.decks.map((d) => d.key)} value={currentDeck.key} onChange={setDeck} />
        <SeatMap
          deck={currentDeck}
          booked={booked}
          held={held}
          selected={selected}
          baseFare={trip.base_fare}
          sleeperMultiplier={trip.sleeper_multiplier}
          currency={trip.currency}
          onToggle={onToggle}
        />

        <View style={styles.hint}>
          <Ionicons name="information-circle-outline" size={16} color={c.inkFaint} />
          <Text style={[styles.hintText, { color: c.inkMuted }]}>{t('seats.hint')}</Text>
        </View>
      </ScrollView>

      <SafeAreaView edges={['bottom']} style={[styles.bar, { backgroundColor: c.surface, borderTopColor: c.rule }]}>
        <View style={styles.barText}>
          <Text numberOfLines={1} style={[styles.barSeats, { color: c.inkMuted }]}>
            {draft.seats.length
              ? t('seats.selected', { seats: draft.seats.map((s) => s.id).join(', ') })
              : t('seats.noneSelected')}
          </Text>
          <Text style={[styles.barTotal, { color: c.ink }]}>{moneyIn(fare.fare, trip.currency)}</Text>
        </View>
        <Button
          title={t('seats.continueToPoints')}
          disabled={!draft.seats.length}
          onPress={() => router.push({ pathname: '/trip/[tripId]/points', params: { tripId, date } })}
          style={styles.barButton}
        />
      </SafeAreaView>

      <ReviewsSheet operatorId={trip.operator_id} visible={reviewsOpen} onClose={() => setReviewsOpen(false)} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  rating: { alignItems: 'flex-end', gap: 4 },
  reviewCount: { fontSize: FontSize.xs, fontFamily: Fonts.bodySemiBold },
  tripCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.md,
    padding: Spacing.lg,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  tripText: { flex: 1, gap: 2 },
  operator: { fontSize: FontSize.lg, fontFamily: Fonts.displayMedium },
  meta: { fontSize: FontSize.xs, fontFamily: Fonts.body },
  bannerWrap: { padding: Spacing.lg },
  hint: { flexDirection: 'row', gap: 6, alignItems: 'flex-start', padding: Spacing.lg },
  hintText: { flex: 1, fontSize: FontSize.xs, lineHeight: LineHeight.xs, fontFamily: Fonts.body },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    padding: Spacing.lg,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  barText: { flex: 1, gap: 2 },
  barSeats: { fontSize: FontSize.sm, fontFamily: Fonts.body },
  barTotal: { fontSize: FontSize.xl, fontFamily: Fonts.monoBold },
  barButton: { minWidth: 150 },
});
