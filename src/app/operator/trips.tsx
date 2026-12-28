import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { FlatList, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { RoleGuard } from '@/components/portal/RoleGuard';
import { Banner } from '@/components/ui/Banner';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { Field } from '@/components/ui/Field';
import { Loading } from '@/components/ui/Screen';
import { Sheet } from '@/components/ui/Sheet';
import { countryOrDefault } from '@/constants/geography';
import { FontSize, Fonts, MIN_TAP, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/constants/useTheme';
import { hhmm } from '@/i18n';
import { useT } from '@/i18n/useT';
import { showAlert } from '@/lib/dialog';
import { errorMessage } from '@/lib/errors';
import {
  useAllCities,
  useOperatorBuses,
  useOperatorMe,
  useOperatorTrips,
  useSetTripActive,
  useUpsertTrip,
} from '@/lib/queries';
import type { City, OperatorTrip } from '@/types/domain';

/**
 * The routes a company sells.
 *
 * Creating one also creates its pick-up and drop-off points, because the
 * server refuses to publish a route without them — a traveller cannot board a
 * coach at a route.
 */
export default function TripsScreen() {
  return (
    <RoleGuard allow={['OPERATOR', 'ADMIN']}>
      <Trips />
    </RoleGuard>
  );
}

function Trips() {
  const { c } = useTheme();
  const { t, lang, moneyIn, duration } = useT();
  const { data: operator } = useOperatorMe();
  const { data: trips, isLoading } = useOperatorTrips(true);
  const { data: buses } = useOperatorBuses(true);
  const upsert = useUpsertTrip();
  const setActive = useSetTripActive();
  const { data: allCities } = useAllCities(true);

  const [sheetOpen, setSheetOpen] = useState(false);
  const [editing, setEditing] = useState<OperatorTrip | null>(null);
  const [busId, setBusId] = useState<number | null>(null);
  const [fromCity, setFromCity] = useState<City | null>(null);
  const [toCity, setToCity] = useState<City | null>(null);
  const [departure, setDeparture] = useState('08:00');
  const [durationMinutes, setDurationMinutes] = useState('240');
  const [fare, setFare] = useState('');
  const [boardingName, setBoardingName] = useState('');
  const [droppingName, setDroppingName] = useState('');
  const [picking, setPicking] = useState<'from' | 'to' | null>(null);
  const [citySearch, setCitySearch] = useState('');

  const approved = operator?.status === 'APPROVED';
  const homeCities = useMemo(
    () => (allCities ?? []).filter((x) => x.country_code === operator?.country_code),
    [allCities, operator?.country_code],
  );

  const cityResults = useMemo(() => {
    const needle = citySearch
      .toLowerCase()
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .trim();
    const pool = needle ? (allCities ?? []) : homeCities;
    if (!needle) return pool.slice(0, 40);
    return pool
      .filter((x) =>
        x.name
          .toLowerCase()
          .normalize('NFD')
          .replace(/[̀-ͯ]/g, '')
          .includes(needle),
      )
      .slice(0, 40);
  }, [citySearch, allCities, homeCities]);

  function openNew() {
    setEditing(null);
    setBusId(buses?.[0]?.id ?? null);
    setFromCity(homeCities[0] ?? null);
    setToCity(null);
    setDeparture('08:00');
    setDurationMinutes('240');
    setFare('');
    setBoardingName('');
    setDroppingName('');
    setSheetOpen(true);
  }

  function openEdit(trip: OperatorTrip) {
    setEditing(trip);
    setBusId(trip.bus_id);
    setFromCity((allCities ?? []).find((x) => x.id === trip.from_city_id) ?? null);
    setToCity((allCities ?? []).find((x) => x.id === trip.to_city_id) ?? null);
    setDeparture(hhmm(trip.departure_time));
    setDurationMinutes(String(trip.duration_minutes));
    setFare(String(trip.base_fare));
    setBoardingName('');
    setDroppingName('');
    setSheetOpen(true);
  }

  async function save() {
    if (!busId || !fromCity || !toCity) {
      return showAlert(t('error.title'), t('home.pickCitiesBody'));
    }
    if (fromCity.id === toCity.id) return showAlert(t('home.sameCity'), t('home.sameCityBody'));
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(departure)) {
      return showAlert(t('error.title'), t('op.tripDeparture'));
    }
    const minutes = Number(durationMinutes);
    if (!Number.isInteger(minutes) || minutes < 15) {
      return showAlert(t('error.title'), t('op.tripDuration'));
    }
    const amount = Number(fare);
    if (!(amount > 0)) return showAlert(t('error.title'), t('op.tripFare'));

    try {
      await upsert.mutateAsync({
        tripId: editing?.id ?? null,
        busId,
        fromCityId: fromCity.id,
        toCityId: toCity.id,
        departureTime: `${departure}:00`,
        durationMinutes: minutes,
        baseFare: amount,
        boarding: [
          {
            name: boardingName.trim() || `Gare routière de ${fromCity.name}`,
            address: fromCity.name,
            offset_minutes: 0,
          },
        ],
        dropping: [
          {
            name: droppingName.trim() || `Gare routière de ${toCity.name}`,
            address: toCity.name,
            offset_minutes: minutes,
          },
        ],
        // A run of six hours or more gets a named prayer and meal stop at the
        // halfway mark — the way these journeys are actually described.
        rest:
          minutes >= 360
            ? [
                {
                  name: 'Arrêt prière & restauration',
                  kind: 'PRAYER',
                  offset_minutes: Math.round(minutes / 2),
                  duration_minutes: 30,
                },
              ]
            : undefined,
        active: approved,
      });
      setSheetOpen(false);
    } catch (e) {
      showAlert(t('error.title'), errorMessage(e, lang));
    }
  }

  if (isLoading) return <Loading />;

  if (!buses?.length) {
    return (
      <EmptyState icon="bus-outline" title={t('op.noBuses')} message={t('op.noBusesBody')}>
        <Button title={t('op.addBus')} onPress={() => router.replace('/operator/fleet')} block />
      </EmptyState>
    );
  }

  return (
    <View style={[styles.root, { backgroundColor: c.canvas }]}>
      {!approved ? (
        <View style={styles.bannerWrap}>
          <Banner tone="warning" message={t('op.pendingBanner')} />
        </View>
      ) : null}

      <FlatList
        data={trips ?? []}
        keyExtractor={(x) => String(x.id)}
        contentContainerStyle={styles.list}
        renderItem={({ item }) => (
          <Card style={styles.tripCard}>
            <View style={styles.tripHeader}>
              <View style={styles.tripText}>
                <Text numberOfLines={1} style={[styles.tripRoute, { color: c.ink }]}>
                  {item.from_city} → {item.to_city}
                </Text>
                <Text style={[styles.tripMeta, { color: c.inkMuted }]}>
                  {hhmm(item.departure_time)} · {duration(item.duration_minutes)} · {item.bus_name}
                </Text>
              </View>
              <Pressable onPress={() => openEdit(item)} hitSlop={8} accessibilityLabel={t('common.edit')}>
                <Ionicons name="create-outline" size={22} color={c.primary} />
              </Pressable>
            </View>

            <View style={styles.tripFooter}>
              <Text style={[styles.fare, { color: c.ink }]}>{moneyIn(item.base_fare, item.currency)}</Text>
              {item.is_cross_border ? (
                <View style={[styles.tag, { backgroundColor: c.warningFill }]}>
                  <Ionicons name="earth" size={11} color={c.warning} />
                  <Text style={[styles.tagText, { color: c.warning }]}>{item.from_country}→{item.to_country}</Text>
                </View>
              ) : null}
              {item.sold_next_7d ? (
                <Text style={[styles.tripMeta, { color: c.inkFaint }]}>
                  {item.sold_next_7d} · 7 j
                </Text>
              ) : null}
              <View style={styles.switchWrap}>
                <Text style={[styles.tripMeta, { color: item.active ? c.success : c.inkFaint }]}>
                  {t(item.active ? 'op.tripActive' : 'op.tripPaused')}
                </Text>
                <Switch
                  value={item.active}
                  disabled={!approved}
                  onValueChange={(next) =>
                    setActive
                      .mutateAsync({ tripId: item.id, active: next })
                      .catch((e) => showAlert(t('error.title'), errorMessage(e, lang)))
                  }
                  trackColor={{ false: c.ruleStrong, true: c.success }}
                  thumbColor={c.surface}
                />
              </View>
            </View>
          </Card>
        )}
        ListEmptyComponent={
          <EmptyState icon="git-branch-outline" title={t('op.noTrips')} message={t('op.noTripsBody')}>
            <Button title={t('op.addTrip')} onPress={openNew} block />
          </EmptyState>
        }
      />

      <SafeAreaView edges={['bottom']} style={[styles.bar, { backgroundColor: c.surface, borderTopColor: c.rule }]}>
        <Button title={t('op.addTrip')} icon="add" onPress={openNew} block />
      </SafeAreaView>

      <Sheet
        visible={sheetOpen}
        title={editing ? t('common.edit') : t('op.addTrip')}
        onClose={() => setSheetOpen(false)}
        footer={<Button title={t('common.save')} onPress={save} loading={upsert.isPending} block />}>
        <Group label={t('op.busName')}>
          {buses.map((bus) => (
            <Pill key={bus.id} label={bus.name} active={busId === bus.id} onPress={() => setBusId(bus.id)} />
          ))}
        </Group>

        <CityButton
          label={t('home.fromLabel')}
          city={fromCity}
          onPress={() => {
            setCitySearch('');
            setPicking('from');
          }}
        />
        <CityButton
          label={t('home.toLabel')}
          city={toCity}
          onPress={() => {
            setCitySearch('');
            setPicking('to');
          }}
        />
        {fromCity && toCity && fromCity.country_code !== toCity.country_code ? (
          <Banner tone="warning" message={t('city.crossBorderHint')} />
        ) : null}

        <View style={styles.row}>
          <View style={styles.half}>
            <Field label={t('op.tripDeparture')} value={departure} onChangeText={setDeparture} placeholder="08:00" mono maxLength={5} keyboardType="numbers-and-punctuation" />
          </View>
          <View style={styles.half}>
            <Field label={t('op.tripDuration')} value={durationMinutes} onChangeText={(v) => setDurationMinutes(v.replace(/[^0-9]/g, ''))} keyboardType="number-pad" mono maxLength={4} />
          </View>
        </View>

        <Field
          label={`${t('op.tripFare')} (${countryOrDefault(fromCity?.country_code).currency})`}
          value={fare}
          onChangeText={(v) => setFare(v.replace(/[^0-9.]/g, ''))}
          keyboardType="decimal-pad"
          mono
        />

        <Field label={t('review.boardingPoint')} value={boardingName} onChangeText={setBoardingName} placeholder={fromCity ? `Gare routière de ${fromCity.name}` : ''} />
        <Field label={t('review.droppingPoint')} value={droppingName} onChangeText={setDroppingName} placeholder={toCity ? `Gare routière de ${toCity.name}` : ''} />
      </Sheet>

      <Sheet
        visible={picking !== null}
        title={picking === 'to' ? t('city.searchTo') : t('city.searchFrom')}
        onClose={() => setPicking(null)}>
        <Field label={t('common.search')} value={citySearch} onChangeText={setCitySearch} autoCapitalize="none" />
        <View>
          {cityResults.map((city) => (
            <Pressable
              key={city.id}
              onPress={() => {
                if (picking === 'to') setToCity(city);
                else setFromCity(city);
                setPicking(null);
              }}
              style={[styles.cityRow, { borderBottomColor: c.rule }]}>
              <Text style={[styles.cityName, { color: c.ink }]}>{city.name}</Text>
              <Text style={[styles.cityMeta, { color: c.inkMuted }]}>
                {city.region} · {city.country_code}
              </Text>
            </Pressable>
          ))}
        </View>
      </Sheet>
    </View>
  );
}

function Group({ label, children }: { label: string; children: React.ReactNode }) {
  const { c } = useTheme();
  return (
    <View style={styles.group}>
      <Text style={[styles.label, { color: c.inkMuted }]}>{label}</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.pills}>
        {children}
      </ScrollView>
    </View>
  );
}

function Pill({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  const { c } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ selected: active }}
      style={[
        styles.pill,
        { borderColor: active ? c.primary : c.rule, backgroundColor: active ? c.primaryFill : c.surface },
      ]}>
      <Text style={[styles.pillText, { color: active ? c.primary : c.inkMuted }]}>{label}</Text>
    </Pressable>
  );
}

function CityButton({ label, city, onPress }: { label: string; city: City | null; onPress: () => void }) {
  const { c } = useTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={styles.group}>
      <Text style={[styles.label, { color: c.inkMuted }]}>{label}</Text>
      <View style={[styles.cityButton, { borderColor: c.ruleStrong, backgroundColor: c.surface }]}>
        <Text style={[styles.cityButtonText, { color: city ? c.ink : c.inkFaint }]}>
          {city ? `${city.name} · ${city.country_code}` : '—'}
        </Text>
        <Ionicons name="chevron-down" size={18} color={c.inkFaint} />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  bannerWrap: { padding: Spacing.lg, paddingBottom: 0 },
  list: { padding: Spacing.lg, gap: Spacing.md, flexGrow: 1 },
  tripCard: { gap: Spacing.sm, marginHorizontal: 0 },
  tripHeader: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
  tripText: { flex: 1, gap: 2 },
  tripRoute: { fontSize: FontSize.md, fontFamily: Fonts.display },
  tripMeta: { fontSize: FontSize.xs, fontFamily: Fonts.body },
  tripFooter: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, flexWrap: 'wrap' },
  fare: { fontSize: FontSize.md, fontFamily: Fonts.monoBold },
  tag: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 3, borderRadius: Radius.sm },
  tagText: { fontSize: 10, fontFamily: Fonts.bodyMedium },
  switchWrap: { flexDirection: 'row', alignItems: 'center', gap: 6, marginLeft: 'auto' },
  bar: { padding: Spacing.lg, borderTopWidth: StyleSheet.hairlineWidth },
  group: { gap: Spacing.sm },
  label: { fontSize: FontSize.sm, fontFamily: Fonts.bodyMedium },
  pills: { gap: Spacing.sm, paddingVertical: 2 },
  pill: {
    minHeight: MIN_TAP - 6,
    justifyContent: 'center',
    paddingHorizontal: Spacing.md,
    borderRadius: Radius.pill,
    borderWidth: 1.5,
  },
  pillText: { fontSize: FontSize.sm, fontFamily: Fonts.bodyMedium },
  row: { flexDirection: 'row', gap: Spacing.md },
  half: { flex: 1 },
  cityButton: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 50,
    borderWidth: 1.5,
    borderRadius: Radius.md,
    paddingHorizontal: Spacing.md,
  },
  cityButtonText: { flex: 1, fontSize: FontSize.md, fontFamily: Fonts.body },
  cityRow: { paddingVertical: Spacing.md, borderBottomWidth: StyleSheet.hairlineWidth, gap: 2 },
  cityName: { fontSize: FontSize.md, fontFamily: Fonts.bodySemiBold },
  cityMeta: { fontSize: FontSize.xs, fontFamily: Fonts.body },
});
