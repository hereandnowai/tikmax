import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Loading } from '@/components/ui/Screen';
import { countryOrDefault } from '@/constants/geography';
import { FontSize, Fonts, LineHeight, Spacing } from '@/constants/theme';
import { useTheme } from '@/constants/useTheme';
import { hhmm } from '@/i18n';
import { useT } from '@/i18n/useT';
import { useBooking } from '@/lib/queries';
import { ticketPayload } from '@/lib/ticket';

export default function ConfirmationScreen() {
  const { bookingId } = useLocalSearchParams<{ bookingId: string }>();
  const { c } = useTheme();
  const { t, dateShort, moneyIn } = useT();
  const { data: booking } = useBooking(bookingId);

  const phoneCountry = countryOrDefault(booking?.country_code);

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: c.canvas }]} edges={['top', 'bottom']}>
      <ScrollView contentContainerStyle={styles.body}>
        <View style={styles.hero}>
          <View style={[styles.check, { backgroundColor: c.successFill }]}>
            <Ionicons name="checkmark" size={44} color={c.success} />
          </View>
          <Text style={[styles.title, { color: c.ink }]}>{t('confirm.title')}</Text>
          <Text style={[styles.subtitle, { color: c.inkMuted }]}>
            {t('confirm.subtitle', {
              phone: booking ? `${phoneCountry.dialCode} ${booking.contact_phone}` : '—',
            })}
          </Text>
        </View>

        {!booking ? (
          <Loading />
        ) : (
          <Card style={styles.ticket}>
            <View style={styles.qrWrap}>
              <QRCode value={ticketPayload(booking)} size={150} backgroundColor="#FFFFFF" color="#071018" />
            </View>
            <Text style={[styles.pnrLabel, { color: c.inkFaint }]}>{t('ticket.pnr')}</Text>
            <Text style={[styles.pnr, { color: c.primary }]}>{booking.pnr}</Text>

            <View style={styles.route}>
              <Text style={[styles.city, { color: c.ink }]}>{booking.trips.from_city.name}</Text>
              <Ionicons name="arrow-forward" size={16} color={c.inkFaint} />
              <Text style={[styles.city, { color: c.ink }]}>{booking.trips.to_city.name}</Text>
            </View>
            <Text style={[styles.meta, { color: c.inkMuted }]}>
              {dateShort(booking.travel_date)} · {hhmm(booking.trips.departure_time)} ·{' '}
              {booking.trips.buses.operators.name}
            </Text>
            <Text style={[styles.meta, { color: c.inkMuted }]}>
              {t('ticket.seats')} {booking.booking_seats.map((s) => s.seat_id).join(', ')} ·{' '}
              {moneyIn(booking.total_fare, booking.currency)}
            </Text>
          </Card>
        )}
      </ScrollView>

      <View style={[styles.actions, { backgroundColor: c.surface, borderTopColor: c.rule }]}>
        <Button
          title={t('confirm.viewTicket')}
          onPress={() => router.replace({ pathname: '/booking/[bookingId]', params: { bookingId } })}
          block
        />
        <Button
          title={t('confirm.backHome')}
          variant="ghost"
          onPress={() => {
            router.dismissAll();
            router.replace('/');
          }}
          block
        />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  body: { padding: Spacing.lg, gap: Spacing.xl },
  hero: { alignItems: 'center', gap: Spacing.sm, marginTop: Spacing.lg },
  check: { width: 80, height: 80, borderRadius: 40, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: FontSize.xxl, fontFamily: Fonts.display, textAlign: 'center' },
  subtitle: { fontSize: FontSize.sm, lineHeight: LineHeight.sm, fontFamily: Fonts.body, textAlign: 'center' },
  ticket: { alignItems: 'center', gap: Spacing.sm, marginHorizontal: 0 },
  qrWrap: { padding: Spacing.md, backgroundColor: '#FFFFFF', borderRadius: 8 },
  pnrLabel: { fontSize: FontSize.xs, fontFamily: Fonts.body, textTransform: 'uppercase', letterSpacing: 1 },
  pnr: { fontSize: 28, fontFamily: Fonts.monoBold, letterSpacing: 2, marginTop: -4 },
  route: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, marginTop: Spacing.sm },
  city: { fontSize: FontSize.lg, fontFamily: Fonts.displayMedium },
  meta: { fontSize: FontSize.sm, fontFamily: Fonts.body, textAlign: 'center' },
  actions: { padding: Spacing.lg, gap: Spacing.sm, borderTopWidth: StyleSheet.hairlineWidth },
});
