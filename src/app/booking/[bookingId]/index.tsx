import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams } from 'expo-router';
import { Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import { SafeAreaView } from 'react-native-safe-area-context';

import { RateTrip } from '@/components/booking/RateTrip';
import { RefundPolicyCard } from '@/components/booking/RefundPolicyCard';
import { bookingPhase } from '@/components/booking/TicketCard';
import { Banner } from '@/components/ui/Banner';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { Loading } from '@/components/ui/Screen';
import { WALLET_LABEL, countryOrDefault } from '@/constants/geography';
import { FontSize, Fonts, Spacing } from '@/constants/theme';
import { useTheme } from '@/constants/useTheme';
import { hhmm } from '@/i18n';
import { useT } from '@/i18n/useT';
import { useSession } from '@/lib/auth';
import { showAlert } from '@/lib/dialog';
import { errorMessage } from '@/lib/errors';
import { arrivalWindow, offsetClock } from '@/lib/journey';
import { useBooking, useBookingCrew, useCancelBooking, useProfile } from '@/lib/queries';
import { hoursUntilDeparture, refundAmount, refundPercent } from '@/lib/refund';
import { shareMessage } from '@/lib/share';
import { ticketPayload } from '@/lib/ticket';
import { BUS_TYPE_KEY } from '@/types/domain';

export default function TicketScreen() {
  const { bookingId } = useLocalSearchParams<{ bookingId: string }>();
  const { c } = useTheme();
  const { t, lang, dateLong, moneyIn } = useT();
  const { data: booking, isLoading, error } = useBooking(bookingId);
  const cancel = useCancelBooking();
  const session = useSession();
  const { data: profile } = useProfile(session?.user.id);
  const { data: crew } = useBookingCrew(bookingId, booking?.status === 'CONFIRMED');

  if (isLoading) return <Loading />;
  if (error || !booking) {
    return <EmptyState icon="cloud-offline" title={t('ticket.notFound')} message={errorMessage(error, lang)} />;
  }

  const phase = bookingPhase(booking);
  const trip = booking.trips;
  // The refund band depends on the real instant of departure, resolved in the
  // origin country's timezone — see lib/refund.ts.
  const hoursLeft = hoursUntilDeparture(
    booking.travel_date,
    trip.departure_time,
    trip.from_city.country_code,
  );
  // A refund is a share of what was actually paid for the seats, under the
  // policy frozen onto this ticket when it was sold.
  const paidFare = booking.base_fare - booking.discount_amount;
  const refund = refundAmount(paidFare, hoursLeft, booking.currency, booking.refund_tiers);
  // An operator can open its passengers' tickets from its reports, but only
  // the traveller (or tikmax staff) may cancel one.
  const mayCancel = booking.user_id === session?.user.id || profile?.role === 'ADMIN';
  const canCancel = phase === 'upcoming' && hoursLeft > 0 && mayCancel;
  const arrival = arrivalWindow(trip.departure_time, trip.duration_minutes, trip.arrival_window_minutes);
  const walletLabel = booking.payment_wallet
    ? WALLET_LABEL[booking.payment_wallet].startsWith('wallet.')
      ? t(WALLET_LABEL[booking.payment_wallet] as 'wallet.cash')
      : WALLET_LABEL[booking.payment_wallet]
    : booking.payment_method;
  const phoneCountry = countryOrDefault(booking.country_code);

  function confirmCancel() {
    showAlert(
      t('ticket.cancelTitle'),
      t('ticket.cancelBody', {
        percent: refundPercent(hoursLeft, booking!.refund_tiers),
        refund: moneyIn(refund, booking!.currency),
        paid: moneyIn(booking!.total_fare, booking!.currency),
      }),
      [
        { text: t('ticket.keepTicket'), style: 'cancel' },
        {
          text: t('ticket.cancelTicket'),
          style: 'destructive',
          onPress: () =>
            cancel.mutateAsync(booking!.id).then(
              (result) =>
                showAlert(
                  t('ticket.cancelledTitle'),
                  t('ticket.cancelledBody', {
                    amount: moneyIn(result.refund_amount ?? 0, booking!.currency),
                    method: walletLabel,
                  }),
                ),
              (e) => showAlert(t('ticket.cancelFailed'), errorMessage(e, lang)),
            ),
        },
      ],
    );
  }

  function share() {
    shareMessage(
      t('ticket.shareText', {
        pnr: booking!.pnr,
        from: trip.from_city.name,
        to: trip.to_city.name,
        date: dateLong(booking!.travel_date),
        time: offsetClock(trip.departure_time, booking!.boarding_point.offset_minutes),
        seats: booking!.booking_seats.filter((s) => s.active).map((s) => s.seat_id).join(', '),
        boarding: booking!.boarding_point.name,
      }),
      booking!.pnr,
    ).catch(() => {});
  }

  const statusTone =
    phase === 'cancelled' ? c.critical : phase === 'completed' ? c.inkMuted : c.success;

  return (
    <View style={[styles.root, { backgroundColor: c.canvas }]}>
      <ScrollView contentContainerStyle={styles.body}>
        <Card style={styles.card}>
          <View style={styles.statusRow}>
            <Text style={[styles.status, { color: statusTone }]}>
              ●{' '}
              {t(
                phase === 'upcoming'
                  ? 'bookings.statusConfirmed'
                  : phase === 'completed'
                    ? 'bookings.statusCompleted'
                    : 'bookings.statusCancelled',
              )}
            </Text>
            <Text style={[styles.pnr, { color: c.ink }]}>{booking.pnr}</Text>
          </View>

          <View style={styles.route}>
            <View style={styles.endpoint}>
              <Text style={[styles.city, { color: c.ink }]}>{trip.from_city.name}</Text>
              <Text style={[styles.time, { color: c.inkMuted }]}>{hhmm(trip.departure_time)}</Text>
            </View>
            <Ionicons name="bus" size={22} color={c.primary} />
            <View style={[styles.endpoint, styles.endpointRight]}>
              <Text style={[styles.city, { color: c.ink }]}>{trip.to_city.name}</Text>
              <Text style={[styles.time, { color: c.inkMuted }]}>
                {arrival.start}–{arrival.end}
              </Text>
            </View>
          </View>

          <Text style={[styles.meta, { color: c.inkMuted }]}>{dateLong(booking.travel_date)}</Text>
          <Text style={[styles.meta, { color: c.inkMuted }]}>
            {trip.buses.operators.name} · {trip.buses.name} ·{' '}
            {t(BUS_TYPE_KEY[trip.buses.bus_type] as 'busType.AC_SEATER')}
          </Text>

          {phase !== 'cancelled' ? (
            <View style={styles.qrBlock}>
              <View style={styles.qrWrap}>
                <QRCode value={ticketPayload(booking)} size={132} backgroundColor="#FFFFFF" color="#071018" />
              </View>
              <Text style={[styles.qrHint, { color: c.inkFaint }]}>{t('ticket.showQr')}</Text>
              <Button title={t('ticket.share')} icon="share-outline" variant="ghost" size="sm" onPress={share} />
            </View>
          ) : null}
        </Card>

        {booking.status === 'CANCELLED' && booking.refund_status ? (
          <Banner
            tone={
              booking.refund_status === 'PROCESSED' ? 'success' : booking.refund_status === 'FAILED' ? 'critical' : 'info'
            }
            message={
              booking.refund_status === 'PROCESSED'
                ? t('ticket.refundProcessed', {
                    date: dateLong((booking.refunded_at ?? booking.cancelled_at ?? '').slice(0, 10)),
                    reference: booking.refund_reference ?? '—',
                  })
                : booking.refund_status === 'FAILED'
                  ? t('ticket.refundFailed')
                  : t('ticket.refundPending', { amount: moneyIn(booking.refund_amount ?? 0, booking.currency) })
            }
          />
        ) : null}

        {phase === 'upcoming' && crew?.length ? (
          <Card style={styles.card}>
            <Label>{t('crew.onBoard')}</Label>
            {crew.map((member) => (
              <View key={`${member.role}-${member.name}`} style={styles.passenger}>
                <Ionicons name={member.role === 'CONDUCTOR' ? 'person-outline' : 'car-outline'} size={18} color={c.primary} />
                <View style={styles.passengerText}>
                  <Text style={[styles.strong, { color: c.ink }]}>{member.name}</Text>
                  <Text style={[styles.meta, { color: c.inkMuted }]}>
                    {t(`crew.role.${member.role}` as 'crew.role.DRIVER')}
                  </Text>
                </View>
                {member.phone ? (
                  <Pressable
                    onPress={() => Linking.openURL(`tel:${phoneCountry.dialCode}${member.phone}`).catch(() => {})}
                    accessibilityRole="button"
                    accessibilityLabel={`${t('crew.call')} ${member.name}`}
                    style={[styles.call, { backgroundColor: c.primaryFill }]}>
                    <Ionicons name="call" size={16} color={c.primary} />
                  </Pressable>
                ) : null}
              </View>
            ))}
          </Card>
        ) : null}

        {booking.is_cross_border ? (
          <Banner tone="info" title={t('passengers.manifestTitle')} message={t('passengers.manifestBody')} />
        ) : null}

        <Card style={styles.card}>
          <Label>{t('ticket.boarding')}</Label>
          <Text style={[styles.strong, { color: c.ink }]}>
            {booking.boarding_point.name} ·{' '}
            {offsetClock(trip.departure_time, booking.boarding_point.offset_minutes)}
          </Text>
          <Text style={[styles.meta, { color: c.inkMuted }]}>{booking.boarding_point.address}</Text>
          <View style={[styles.divider, { backgroundColor: c.rule }]} />
          <Label>{t('ticket.dropping')}</Label>
          <Text style={[styles.strong, { color: c.ink }]}>
            {booking.dropping_point.name} ·{' '}
            {offsetClock(trip.departure_time, booking.dropping_point.offset_minutes)}
          </Text>
          <Text style={[styles.meta, { color: c.inkMuted }]}>{booking.dropping_point.address}</Text>
        </Card>

        <Card style={styles.card}>
          <Label>{t('review.passengers')}</Label>
          {booking.booking_seats.map((seat) => (
            <View key={seat.id} style={styles.passenger}>
              <View style={styles.passengerText}>
                <Text style={[styles.strong, { color: c.ink }]}>{seat.passenger_name}</Text>
                <Text style={[styles.meta, { color: c.inkMuted }]}>
                  {seat.age} {lang === 'fr' ? 'ans' : 'yrs'} ·{' '}
                  {t(
                    seat.gender === 'F'
                      ? 'passengers.genderF'
                      : seat.gender === 'M'
                        ? 'passengers.genderM'
                        : 'passengers.genderO',
                  )}
                  {seat.id_document_number ? ` · ${seat.id_document_number}` : ''}
                </Text>
              </View>
              <Text style={[styles.seat, { color: c.primary }]}>{seat.seat_id}</Text>
            </View>
          ))}
          <View style={[styles.divider, { backgroundColor: c.rule }]} />
          <Text style={[styles.meta, { color: c.inkMuted }]}>
            {phoneCountry.dialCode} {booking.contact_phone}
            {booking.buyer_name ? ` · ${booking.buyer_name}` : ''}
          </Text>
        </Card>

        <Card style={styles.card}>
          <Label>{t('review.fareTitle')}</Label>
          <Line label={t('review.fareSeats_other', { count: booking.booking_seats.length })} value={moneyIn(booking.base_fare, booking.currency)} />
          {booking.discount_amount > 0 ? (
            <Line label={t('review.fareDiscount', { code: '' }).trim()} value={`−${moneyIn(booking.discount_amount, booking.currency)}`} />
          ) : null}
          <Line label={t('review.fareBooking')} value={moneyIn(booking.convenience_fee, booking.currency)} />
          <Line label={t('review.fareTax', { rate: '' }).replace('()', '').trim()} value={moneyIn(booking.tax, booking.currency)} />
          <View style={[styles.divider, { backgroundColor: c.rule }]} />
          <Line label={t('ticket.paidWith', { method: walletLabel })} value={moneyIn(booking.total_fare, booking.currency)} strong />
          {booking.status === 'CANCELLED' ? (
            <Line label={t('ticket.refund')} value={moneyIn(booking.refund_amount ?? 0, booking.currency)} strong />
          ) : null}
        </Card>

        {phase === 'upcoming' ? <RefundPolicyCard tiers={booking.refund_tiers} /> : null}

        {phase === 'completed' && booking.user_id === session?.user.id ? <RateTrip bookingId={booking.id} /> : null}

        {phase === 'upcoming' && mayCancel && hoursLeft <= 0 ? (
          <Text style={[styles.note, { color: c.inkFaint }]}>{t('ticket.noCancelAfterDeparture')}</Text>
        ) : null}
      </ScrollView>

      {canCancel ? (
        <SafeAreaView edges={['bottom']} style={[styles.bar, { backgroundColor: c.surface, borderTopColor: c.rule }]}>
          <Button
            title={t('ticket.cancelTicket')}
            variant="danger"
            onPress={confirmCancel}
            loading={cancel.isPending}
            block
          />
        </SafeAreaView>
      ) : null}
    </View>
  );
}

function Label({ children }: { children: string }) {
  const { c } = useTheme();
  return <Text style={[styles.label, { color: c.inkFaint }]}>{children}</Text>;
}

function Line({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  const { c } = useTheme();
  return (
    <View style={styles.line}>
      <Text style={[strong ? styles.strong : styles.meta, { color: strong ? c.ink : c.inkMuted }]}>{label}</Text>
      <Text style={[strong ? styles.strongValue : styles.metaValue, { color: c.ink }]}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  body: { padding: Spacing.lg, gap: Spacing.md, paddingBottom: Spacing.xl },
  card: { gap: Spacing.sm, marginHorizontal: 0 },
  statusRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  status: { fontSize: FontSize.sm, fontFamily: Fonts.bodyBold },
  pnr: { fontSize: FontSize.sm, fontFamily: Fonts.monoBold, letterSpacing: 1 },
  route: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, marginTop: Spacing.sm },
  endpoint: { flex: 1, gap: 2 },
  endpointRight: { alignItems: 'flex-end' },
  city: { fontSize: FontSize.xl, fontFamily: Fonts.display },
  time: { fontSize: FontSize.sm, fontFamily: Fonts.mono },
  meta: { flex: 1, fontSize: FontSize.sm, fontFamily: Fonts.body },
  metaValue: { fontSize: FontSize.sm, fontFamily: Fonts.mono },
  strong: { flex: 1, fontSize: FontSize.md, fontFamily: Fonts.bodySemiBold },
  strongValue: { fontSize: FontSize.md, fontFamily: Fonts.monoBold },
  label: { fontSize: FontSize.xs, fontFamily: Fonts.bodyBold, textTransform: 'uppercase', letterSpacing: 0.6 },
  divider: { height: StyleSheet.hairlineWidth, marginVertical: 4 },
  qrBlock: { alignItems: 'center', paddingTop: Spacing.md, gap: Spacing.sm },
  qrWrap: { padding: Spacing.md, backgroundColor: '#FFFFFF', borderRadius: 8 },
  qrHint: { fontSize: FontSize.xs, fontFamily: Fonts.body },
  passenger: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  passengerText: { flex: 1, gap: 2 },
  seat: { fontSize: FontSize.md, fontFamily: Fonts.monoBold },
  line: { flexDirection: 'row', justifyContent: 'space-between', gap: Spacing.md },
  note: { fontSize: FontSize.xs, fontFamily: Fonts.body, textAlign: 'center' },
  call: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  bar: { padding: Spacing.lg, borderTopWidth: StyleSheet.hairlineWidth },
});
