import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { FontSize, Fonts, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/constants/useTheme';
import { hhmm } from '@/i18n';
import { useT } from '@/i18n/useT';
import { arrivalClock } from '@/lib/journey';
import type { Booking } from '@/types/domain';

export type BookingPhase = 'upcoming' | 'completed' | 'cancelled';

/**
 * Which pile a ticket belongs in.
 * The comparison is on the calendar date in the traveller's own timezone,
 * which is what "is this trip still ahead of me" means to a person.
 */
export function bookingPhase(b: Booking): BookingPhase {
  if (b.status === 'CANCELLED') return 'cancelled';
  const now = new Date();
  const todayIso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate(),
  ).padStart(2, '0')}`;
  return b.travel_date < todayIso ? 'completed' : 'upcoming';
}

export function TicketCard({ booking, onPress }: { booking: Booking; onPress?: () => void }) {
  const { c, shadow } = useTheme();
  const { t, dateShort, moneyIn } = useT();

  const phase = bookingPhase(booking);
  const trip = booking.trips;
  const arrival = arrivalClock(trip.departure_time, trip.duration_minutes);
  const seats = booking.booking_seats.map((s) => s.seat_id).join(', ');

  const badge = {
    upcoming: { fg: c.success, bg: c.successFill, label: t('bookings.statusConfirmed') },
    completed: { fg: c.inkMuted, bg: c.sectionFill, label: t('bookings.statusCompleted') },
    cancelled: { fg: c.critical, bg: c.criticalFill, label: t('bookings.statusCancelled') },
  }[phase];

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => [
        styles.card,
        { backgroundColor: c.surface, borderColor: c.rule },
        shadow.card,
        pressed && { opacity: 0.92 },
      ]}>
      <View style={styles.header}>
        <Text style={[styles.date, { color: c.inkMuted }]}>{dateShort(booking.travel_date)}</Text>
        <View style={[styles.badge, { backgroundColor: badge.bg }]}>
          <Text style={[styles.badgeText, { color: badge.fg }]}>{badge.label}</Text>
        </View>
      </View>

      <View style={styles.route}>
        <View style={styles.endpoint}>
          <Text numberOfLines={1} style={[styles.city, { color: c.ink }]}>
            {trip.from_city.name}
          </Text>
          <Text style={[styles.time, { color: c.inkMuted }]}>{hhmm(trip.departure_time)}</Text>
        </View>
        <View style={styles.middle}>
          <View style={[styles.line, { backgroundColor: c.rule }]} />
          <Ionicons name="bus" size={18} color={c.primary} />
          <View style={[styles.line, { backgroundColor: c.rule }]} />
        </View>
        <View style={[styles.endpoint, styles.endpointRight]}>
          <Text numberOfLines={1} style={[styles.city, { color: c.ink }]}>
            {trip.to_city.name}
          </Text>
          <Text style={[styles.time, { color: c.inkMuted }]}>
            {arrival.time}
            {arrival.dayOffset ? ` +${arrival.dayOffset}j` : ''}
          </Text>
        </View>
      </View>

      <Text numberOfLines={1} style={[styles.operator, { color: c.inkMuted }]}>
        {trip.buses.operators.name} · {trip.buses.name}
      </Text>

      <View style={[styles.footer, { borderTopColor: c.rule }]}>
        <View style={styles.footerItem}>
          <Text style={[styles.footerLabel, { color: c.inkFaint }]}>{t('ticket.pnr')}</Text>
          <Text style={[styles.footerValue, { color: c.ink }]}>{booking.pnr}</Text>
        </View>
        <View style={styles.footerItem}>
          <Text style={[styles.footerLabel, { color: c.inkFaint }]}>{t('ticket.seats')}</Text>
          <Text numberOfLines={1} style={[styles.footerValue, { color: c.ink }]}>
            {seats}
          </Text>
        </View>
        <View style={[styles.footerItem, styles.footerRight]}>
          <Text style={[styles.footerValue, { color: c.ink }]}>
            {moneyIn(booking.total_fare, booking.currency)}
          </Text>
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: Radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    padding: Spacing.lg,
    marginHorizontal: Spacing.lg,
    marginBottom: Spacing.md,
    gap: Spacing.md,
  },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  date: { fontSize: FontSize.sm, fontFamily: Fonts.bodyMedium, textTransform: 'capitalize' },
  badge: { paddingHorizontal: 9, paddingVertical: 3, borderRadius: Radius.sm },
  badgeText: { fontSize: FontSize.xs, fontFamily: Fonts.bodyBold },
  route: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  endpoint: { flex: 1, gap: 2 },
  endpointRight: { alignItems: 'flex-end' },
  middle: { flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1, justifyContent: 'center' },
  line: { flex: 1, height: StyleSheet.hairlineWidth },
  city: { fontSize: FontSize.lg, fontFamily: Fonts.displayMedium },
  time: { fontSize: FontSize.sm, fontFamily: Fonts.mono },
  operator: { fontSize: FontSize.sm, fontFamily: Fonts.body },
  footer: {
    flexDirection: 'row',
    gap: Spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: Spacing.sm,
  },
  footerItem: { gap: 1 },
  footerRight: { marginLeft: 'auto', justifyContent: 'center' },
  footerLabel: { fontSize: 10, fontFamily: Fonts.body, textTransform: 'uppercase', letterSpacing: 0.4 },
  footerValue: { fontSize: FontSize.sm, fontFamily: Fonts.monoBold },
});
