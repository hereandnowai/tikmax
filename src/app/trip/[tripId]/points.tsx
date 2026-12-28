import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { RadioRow } from '@/components/ui/RadioRow';
import { Loading, SectionLabel } from '@/components/ui/Screen';
import { FontSize, Fonts, LineHeight, Spacing } from '@/constants/theme';
import { useTheme } from '@/constants/useTheme';
import { useT } from '@/i18n/useT';
import { offsetClock } from '@/lib/journey';
import { useTripSeats } from '@/lib/queries';
import { useBookingDraft } from '@/store/bookingDraft';
import type { Point, RestStop } from '@/types/domain';

const STOP_ICON: Record<RestStop['kind'], keyof typeof Ionicons.glyphMap> = {
  PRAYER: 'moon-outline',
  MEAL: 'restaurant-outline',
  BORDER: 'earth-outline',
  FUEL: 'speedometer-outline',
  REST: 'pause-circle-outline',
};

export default function PointsScreen() {
  const { tripId, date } = useLocalSearchParams<{ tripId: string; date: string }>();
  const { c } = useTheme();
  const { t } = useT();
  const { data, isLoading } = useTripSeats(Number(tripId), date);
  const draft = useBookingDraft();

  // Pre-select the main gare routière: it is right for most travellers and
  // saves two taps for everyone who does not care.
  const [boarding, setBoarding] = useState<number | null>(
    draft.boardingPointId ?? data?.boarding_points[0]?.id ?? null,
  );
  const [dropping, setDropping] = useState<number | null>(
    draft.droppingPointId ?? data?.dropping_points[0]?.id ?? null,
  );

  if (isLoading || !data) return <Loading />;
  const departure = data.trip.departure_time;

  function label(p: Point): string {
    return offsetClock(departure, p.offset_minutes);
  }

  return (
    <View style={[styles.root, { backgroundColor: c.canvas }]}>
      <ScrollView contentContainerStyle={styles.body}>
        <SectionLabel>{t('points.boarding', { city: data.trip.from_city })}</SectionLabel>
        <Card flush>
          {data.boarding_points.map((p, i) => (
            <RadioRow
              key={p.id}
              title={p.name}
              subtitle={p.address}
              trailing={label(p)}
              selected={boarding === p.id}
              onPress={() => setBoarding(p.id)}
            />
          ))}
        </Card>

        {/* Named waypoints, shown because a journey on these corridors is a
            sequence of stops, not a departure and an arrival. */}
        {data.rest_stops.length ? (
          <>
            <SectionLabel>{t('points.restStops')}</SectionLabel>
            <Card style={styles.stops}>
              {data.rest_stops.map((stop) => (
                <View key={stop.id} style={styles.stop}>
                  <Ionicons name={STOP_ICON[stop.kind]} size={18} color={c.primary} />
                  <View style={styles.stopBody}>
                    <Text style={[styles.stopName, { color: c.ink }]}>{stop.name}</Text>
                    <Text style={[styles.stopMeta, { color: c.inkMuted }]}>
                      {offsetClock(departure, stop.offset_minutes)} · {stop.duration_minutes} min
                    </Text>
                  </View>
                </View>
              ))}
            </Card>
          </>
        ) : null}

        <SectionLabel>{t('points.dropping', { city: data.trip.to_city })}</SectionLabel>
        <Card flush>
          {data.dropping_points.map((p) => (
            <RadioRow
              key={p.id}
              title={p.name}
              subtitle={p.address}
              trailing={label(p)}
              selected={dropping === p.id}
              onPress={() => setDropping(p.id)}
            />
          ))}
        </Card>
      </ScrollView>

      <SafeAreaView edges={['bottom']} style={[styles.bar, { backgroundColor: c.surface, borderTopColor: c.rule }]}>
        <Button
          title={t('common.continue')}
          disabled={boarding == null || dropping == null}
          block
          onPress={() => {
            if (boarding == null || dropping == null) return;
            draft.setPoints(boarding, dropping);
            router.push({ pathname: '/trip/[tripId]/passengers', params: { tripId, date } });
          }}
        />
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  body: { paddingBottom: Spacing.xl },
  stops: { gap: Spacing.md, marginHorizontal: 0 },
  stop: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.md },
  stopBody: { flex: 1, gap: 2 },
  stopName: { fontSize: FontSize.sm, lineHeight: LineHeight.sm, fontFamily: Fonts.bodySemiBold },
  stopMeta: { fontSize: FontSize.xs, fontFamily: Fonts.mono },
  bar: { padding: Spacing.lg, borderTopWidth: StyleSheet.hairlineWidth },
});
