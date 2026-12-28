import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { FareSummary } from '@/components/booking/FareSummary';
import { PromoCode } from '@/components/booking/PromoCode';
import { RefundPolicyCard } from '@/components/booking/RefundPolicyCard';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Loading } from '@/components/ui/Screen';
import { countryOrDefault } from '@/constants/geography';
import { FontSize, Fonts, Spacing } from '@/constants/theme';
import { useTheme } from '@/constants/useTheme';
import { hhmm } from '@/i18n';
import { useT } from '@/i18n/useT';
import { showAlert } from '@/lib/dialog';
import { errorMessage } from '@/lib/errors';
import { computeFare } from '@/lib/fare';
import { offsetClock } from '@/lib/journey';
import { useHoldSeats, useTripSeats } from '@/lib/queries';
import { useBookingDraft } from '@/store/bookingDraft';

export default function ReviewScreen() {
  const { tripId, date } = useLocalSearchParams<{ tripId: string; date: string }>();
  const id = Number(tripId);
  const { c } = useTheme();
  const { t, lang, moneyIn, dateShort } = useT();
  const { data, isLoading } = useTripSeats(id, date);
  const draft = useBookingDraft();
  const hold = useHoldSeats();

  if (isLoading || !data) return <Loading />;
  const { trip } = data;

  const fare = computeFare(draft.seats, {
    baseFare: trip.base_fare,
    sleeperMultiplier: trip.sleeper_multiplier,
    currency: trip.currency,
    vatRate: trip.vat_rate,
    bookingFeePerSeat: trip.booking_fee_per_seat,
  }, draft.offer?.discount ?? 0);
  const boarding = data.boarding_points.find((p) => p.id === draft.boardingPointId);
  const dropping = data.dropping_points.find((p) => p.id === draft.droppingPointId);
  const phoneCountry = countryOrDefault(trip.from_country);

  /**
   * Take an exclusive hold before showing the payment sheet. Doing it here
   * rather than at payment means a traveller who is about to enter a wallet
   * PIN already owns the seats, and finds out now — not after paying — if
   * somebody beat them to one.
   */
  async function proceed() {
    try {
      const expiresAt = await hold.mutateAsync({
        tripId: id,
        date,
        seatIds: draft.seats.map((s) => s.id),
      });
      draft.setHold(expiresAt);
      router.push({ pathname: '/trip/[tripId]/payment', params: { tripId, date } });
    } catch (e) {
      showAlert(t('review.holdFailed'), errorMessage(e, lang), [
        {
          text: t('review.pickAgain'),
          onPress: () =>
            router.navigate({ pathname: '/trip/[tripId]/seats', params: { tripId, date } }),
        },
      ]);
    }
  }

  return (
    <View style={[styles.root, { backgroundColor: c.canvas }]}>
      <ScrollView contentContainerStyle={styles.body}>
        <Card style={styles.card}>
          <View style={styles.routeRow}>
            <Text style={[styles.city, { color: c.ink }]}>{trip.from_city}</Text>
            <Ionicons name="arrow-forward" size={18} color={c.inkFaint} />
            <Text style={[styles.city, { color: c.ink }]}>{trip.to_city}</Text>
          </View>
          <Text style={[styles.meta, { color: c.inkMuted }]}>
            {dateShort(date)} · {t('review.departsAt', { time: hhmm(trip.departure_time) })}
          </Text>
          <Text style={[styles.meta, { color: c.inkMuted }]}>
            {trip.operator_name} · {trip.bus_name}
          </Text>
        </Card>

        <Card style={styles.card}>
          <PointLine
            icon="log-in-outline"
            label={t('review.boardingPoint')}
            time={boarding ? offsetClock(trip.departure_time, boarding.offset_minutes) : ''}
            name={boarding?.name}
            address={boarding?.address}
          />
          <View style={[styles.divider, { backgroundColor: c.rule }]} />
          <PointLine
            icon="log-out-outline"
            label={t('review.droppingPoint')}
            time={dropping ? offsetClock(trip.departure_time, dropping.offset_minutes) : ''}
            name={dropping?.name}
            address={dropping?.address}
          />
        </Card>

        <Card style={styles.card}>
          <Text style={[styles.cardTitle, { color: c.ink }]}>{t('review.passengers')}</Text>
          {draft.passengers.map((p) => (
            <View key={p.seatId} style={styles.passenger}>
              <View style={styles.passengerText}>
                <Text style={[styles.passengerName, { color: c.ink }]}>{p.name}</Text>
                <Text style={[styles.meta, { color: c.inkMuted }]}>
                  {p.age} {lang === 'fr' ? 'ans' : 'yrs'} ·{' '}
                  {t(
                    p.gender === 'F'
                      ? 'passengers.genderF'
                      : p.gender === 'M'
                        ? 'passengers.genderM'
                        : 'passengers.genderO',
                  )}
                  {draft.isCrossBorder && p.idDocumentNumber ? ` · ${p.idDocumentNumber}` : ''}
                </Text>
              </View>
              <Text style={[styles.seat, { color: c.primary }]}>{p.seatId}</Text>
            </View>
          ))}
          <View style={[styles.divider, { backgroundColor: c.rule }]} />
          <Text style={[styles.meta, { color: c.inkMuted }]}>
            {t('review.contact', { phone: `${phoneCountry.dialCode} ${draft.contactPhone}` })}
            {draft.buyerName ? ` · ${draft.buyerName}` : ''}
          </Text>
        </Card>

        <PromoCode
          tripId={id}
          seatIds={draft.seats.map((s) => s.id)}
          applied={draft.offer}
          onApplied={draft.setOffer}
        />

        <FareSummary fare={fare} offerCode={draft.offer?.code} />

        <RefundPolicyCard tiers={trip.refund_tiers} />
      </ScrollView>

      <SafeAreaView edges={['bottom']} style={[styles.bar, { backgroundColor: c.surface, borderTopColor: c.rule }]}>
        <View style={styles.barText}>
          <Text style={[styles.barLabel, { color: c.inkMuted }]}>{t('review.fareTotal')}</Text>
          <Text style={[styles.barTotal, { color: c.ink }]}>{moneyIn(fare.total, trip.currency)}</Text>
        </View>
        <Button title={t('review.proceed')} onPress={proceed} loading={hold.isPending} style={styles.barButton} />
      </SafeAreaView>
    </View>
  );
}

function PointLine({
  icon,
  label,
  time,
  name,
  address,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  time: string;
  name?: string;
  address?: string;
}) {
  const { c } = useTheme();
  return (
    <View style={styles.pointRow}>
      <Ionicons name={icon} size={20} color={c.primary} />
      <View style={styles.pointBody}>
        <Text style={[styles.meta, { color: c.inkMuted }]}>
          {label} · {time}
        </Text>
        <Text style={[styles.pointName, { color: c.ink }]}>{name ?? '—'}</Text>
        {address ? <Text style={[styles.meta, { color: c.inkFaint }]}>{address}</Text> : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  body: { padding: Spacing.lg, gap: Spacing.md, paddingBottom: Spacing.xl },
  card: { gap: Spacing.sm, marginHorizontal: 0 },
  cardTitle: { fontSize: FontSize.md, fontFamily: Fonts.display },
  routeRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  city: { fontSize: FontSize.lg, fontFamily: Fonts.displayMedium },
  meta: { fontSize: FontSize.sm, fontFamily: Fonts.body },
  divider: { height: StyleSheet.hairlineWidth, marginVertical: 4 },
  pointRow: { flexDirection: 'row', gap: Spacing.md, alignItems: 'flex-start' },
  pointBody: { flex: 1, gap: 2 },
  pointName: { fontSize: FontSize.md, fontFamily: Fonts.bodySemiBold },
  passenger: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  passengerText: { flex: 1, gap: 2 },
  passengerName: { fontSize: FontSize.md, fontFamily: Fonts.bodySemiBold },
  seat: { fontSize: FontSize.md, fontFamily: Fonts.monoBold },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    padding: Spacing.lg,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  barText: { flex: 1 },
  barLabel: { fontSize: FontSize.xs, fontFamily: Fonts.body },
  barTotal: { fontSize: FontSize.xl, fontFamily: Fonts.monoBold },
  barButton: { minWidth: 150 },
});
