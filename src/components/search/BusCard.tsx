import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { RatingPill } from '@/components/ui/RatingPill';
import { FontSize, Fonts, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/constants/useTheme';
import { hhmm } from '@/i18n';
import { useT } from '@/i18n/useT';
import { arrivalWindow } from '@/lib/journey';
import { BUS_TYPE_KEY, type TripSearchResult } from '@/types/domain';

export function BusCard({ trip, onPress }: { trip: TripSearchResult; onPress: () => void }) {
  const { c, shadow } = useTheme();
  const { t, tn, moneyIn, duration } = useT();

  const soldOut = trip.seats_available <= 0;
  const scarce = trip.seats_available > 0 && trip.seats_available <= 5;
  const window = arrivalWindow(trip.departure_time, trip.duration_minutes, trip.arrival_window_minutes);

  return (
    <Pressable
      onPress={onPress}
      disabled={soldOut}
      accessibilityRole="button"
      style={({ pressed }) => [
        styles.card,
        { backgroundColor: c.surface, borderColor: c.rule },
        shadow.card,
        soldOut && styles.soldOutCard,
        pressed && !soldOut && { opacity: 0.92 },
      ]}>
      <View style={styles.top}>
        <View style={styles.topText}>
          <Text numberOfLines={1} style={[styles.operator, { color: c.ink }]}>
            {trip.operator_name}
          </Text>
          <Text numberOfLines={1} style={[styles.busType, { color: c.inkMuted }]}>
            {trip.bus_name} · {t(BUS_TYPE_KEY[trip.bus_type] as 'busType.AC_SEATER')}
          </Text>
        </View>
        <RatingPill rating={trip.rating} />
      </View>

      <View style={styles.timeline}>
        <View>
          <Text style={[styles.time, { color: c.ink }]}>{hhmm(trip.departure_time)}</Text>
        </View>
        <View style={styles.middle}>
          <View style={[styles.line, { backgroundColor: c.rule }]} />
          <Text style={[styles.duration, { color: c.inkMuted }]}>{duration(trip.duration_minutes)}</Text>
          <View style={[styles.line, { backgroundColor: c.rule }]} />
        </View>
        <View style={styles.arrival}>
          {/* Arrival is a window, not a promise — see lib/journey.ts. */}
          <Text style={[styles.time, { color: c.ink }]}>
            {window.start}–{window.end}
          </Text>
          {window.dayOffset ? (
            <Text style={[styles.dayOffset, { color: c.inkFaint }]}>+{window.dayOffset}j</Text>
          ) : null}
        </View>
      </View>

      <View style={styles.tags}>
        {trip.is_cross_border ? (
          <View style={[styles.tag, { backgroundColor: c.warningFill }]}>
            <Ionicons name="earth" size={11} color={c.warning} />
            <Text style={[styles.tagText, { color: c.warning }]}>CNI</Text>
          </View>
        ) : null}
        {trip.rest_stops ? (
          <View style={[styles.tag, { backgroundColor: c.sectionFill }]}>
            <Ionicons name="pause-circle-outline" size={11} color={c.inkMuted} />
            <Text style={[styles.tagText, { color: c.inkMuted }]}>{tn('results.stops', trip.rest_stops)}</Text>
          </View>
        ) : null}
        {trip.amenities.slice(0, 2).map((a) => (
          <View key={a} style={[styles.tag, { backgroundColor: c.sectionFill }]}>
            <Ionicons name={amenityIcon(a)} size={11} color={c.inkMuted} />
            <Text style={[styles.tagText, { color: c.inkMuted }]}>
              {t(a as 'amenity.wifi')}
            </Text>
          </View>
        ))}
      </View>

      <View style={[styles.footer, { borderTopColor: c.rule }]}>
        <Text
          style={[
            styles.seats,
            { color: soldOut ? c.critical : scarce ? c.warning : c.inkMuted },
            (soldOut || scarce) && styles.seatsEmphasis,
          ]}>
          {soldOut ? t('results.soldOut') : tn('results.seatsLeft', trip.seats_available)}
        </Text>
        <View style={styles.price}>
          <Text style={[styles.fromLabel, { color: c.inkFaint }]}>{t('results.fromPrice')}</Text>
          <Text style={[styles.fare, { color: c.ink }]}>{moneyIn(trip.base_fare, trip.currency)}</Text>
        </View>
      </View>
    </Pressable>
  );
}

/** Maps an amenity translation key to an icon. */
function amenityIcon(key: string): keyof typeof Ionicons.glyphMap {
  switch (key) {
    case 'amenity.wifi':
      return 'wifi';
    case 'amenity.charging':
      return 'flash';
    case 'amenity.water':
      return 'water';
    case 'amenity.ac':
      return 'snow';
    case 'amenity.toilet':
      return 'body';
    case 'amenity.tv':
      return 'tv';
    case 'amenity.blanket':
      return 'bed';
    case 'amenity.tracking':
      return 'location';
    case 'amenity.luggage':
      return 'briefcase';
    case 'amenity.reclining':
      return 'albums';
    default:
      return 'checkmark-circle';
  }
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
  soldOutCard: { opacity: 0.6 },
  top: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.sm },
  topText: { flex: 1, gap: 2 },
  operator: { fontSize: FontSize.lg, fontFamily: Fonts.displayMedium },
  busType: { fontSize: FontSize.xs, fontFamily: Fonts.body },
  timeline: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  middle: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 6 },
  line: { flex: 1, height: StyleSheet.hairlineWidth },
  duration: { fontSize: FontSize.xs, fontFamily: Fonts.mono },
  arrival: { alignItems: 'flex-end' },
  time: { fontSize: FontSize.md, fontFamily: Fonts.monoBold },
  dayOffset: { fontSize: 10, fontFamily: Fonts.mono },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  tag: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 3, borderRadius: Radius.sm },
  tagText: { fontSize: 10, fontFamily: Fonts.bodyMedium },
  footer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: Spacing.sm,
  },
  seats: { fontSize: FontSize.sm, fontFamily: Fonts.body },
  seatsEmphasis: { fontFamily: Fonts.bodyBold },
  price: { alignItems: 'flex-end' },
  fromLabel: { fontSize: 10, fontFamily: Fonts.body },
  fare: { fontSize: FontSize.lg, fontFamily: Fonts.monoBold },
});
