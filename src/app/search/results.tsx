import { Ionicons } from '@expo/vector-icons';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { FlatList, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { BusCard } from '@/components/search/BusCard';
import { FilterSheet } from '@/components/search/FilterSheet';
import {
  EMPTY_FILTERS,
  activeFilterCount,
  applyFilters,
  fareSteps as computeFareSteps,
  type Filters,
  type SortKey,
} from '@/components/search/filters';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { Loading } from '@/components/ui/Screen';
import { FontSize, Fonts, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/constants/useTheme';
import { useT } from '@/i18n/useT';
import { errorMessage } from '@/lib/errors';
import { useSearchTrips } from '@/lib/queries';
import { useBookingDraft } from '@/store/bookingDraft';

const SORTS: SortKey[] = ['departure', 'price', 'duration', 'rating'];

export default function ResultsScreen() {
  const p = useLocalSearchParams<{
    from: string;
    to: string;
    date: string;
    fromName: string;
    toName: string;
    fromCountry: string;
    toCountry: string;
  }>();
  const { c } = useTheme();
  const { t, tn, lang, dateShort } = useT();

  const from = Number(p.from);
  const to = Number(p.to);
  const { data, isLoading, error, refetch, isRefetching } = useSearchTrips(from, to, p.date);

  const [sort, setSort] = useState<SortKey>('departure');
  const [filters, setFilters] = useState<Filters>(EMPTY_FILTERS);
  const [sheetOpen, setSheetOpen] = useState(false);
  const startDraft = useBookingDraft((s) => s.start);

  const trips = useMemo(() => applyFilters(data ?? [], filters, sort), [data, filters, sort]);
  const operators = useMemo(() => [...new Set((data ?? []).map((x) => x.operator_name))].sort(), [data]);
  const busTypes = useMemo(() => [...new Set((data ?? []).map((x) => x.bus_type))], [data]);
  const amenities = useMemo(() => [...new Set((data ?? []).flatMap((x) => x.amenities))].sort(), [data]);
  const steps = useMemo(() => computeFareSteps(data ?? []), [data]);
  const currency = data?.[0]?.currency ?? 'XOF';
  const filterCount = activeFilterCount(filters);

  return (
    <View style={[styles.root, { backgroundColor: c.canvas }]}>
      <Stack.Screen
        options={{
          headerTitle: () => (
            <View>
              <Text numberOfLines={1} style={styles.headerTitle}>
                {p.fromName} → {p.toName}
              </Text>
              <Text numberOfLines={1} style={styles.headerSubtitle}>
                {dateShort(p.date)}
                {data ? ` · ${tn('results.buses', data.length)}` : ''}
              </Text>
            </View>
          ),
        }}
      />

      <View style={[styles.toolbar, { backgroundColor: c.surface, borderBottomColor: c.rule }]}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.sorts}>
          {SORTS.map((key) => {
            const active = sort === key;
            return (
              <Pressable
                key={key}
                onPress={() => setSort(key)}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                style={[
                  styles.sortChip,
                  { borderColor: active ? c.primary : c.rule, backgroundColor: active ? c.primaryFill : 'transparent' },
                ]}>
                <Text style={[styles.sortText, { color: active ? c.primary : c.inkMuted }]}>
                  {t(
                    key === 'departure'
                      ? 'results.sortDeparture'
                      : key === 'price'
                        ? 'results.sortPrice'
                        : key === 'duration'
                          ? 'results.sortDuration'
                          : 'results.sortRating',
                  )}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
        <Pressable
          onPress={() => setSheetOpen(true)}
          accessibilityRole="button"
          style={[styles.filterButton, { borderLeftColor: c.rule }]}>
          <Ionicons name="options-outline" size={20} color={filterCount ? c.primary : c.inkMuted} />
          {filterCount ? (
            <View style={[styles.filterBadge, { backgroundColor: c.primary }]}>
              <Text style={[styles.filterBadgeText, { color: c.onPrimary }]}>{filterCount}</Text>
            </View>
          ) : null}
        </Pressable>
      </View>

      {isLoading ? (
        <Loading />
      ) : error ? (
        <EmptyState icon="cloud-offline" title={t('results.loadFailed')} message={errorMessage(error, lang)}>
          <Button title={t('common.retry')} variant="outline" onPress={() => refetch()} block />
        </EmptyState>
      ) : (
        <FlatList
          data={trips}
          keyExtractor={(x) => String(x.trip_id)}
          contentContainerStyle={styles.list}
          refreshing={isRefetching}
          onRefresh={refetch}
          renderItem={({ item }) => (
            <BusCard
              trip={item}
              onPress={() => {
                startDraft(item.trip_id, p.date, p.fromName, p.toName, item.is_cross_border);
                router.push({
                  pathname: '/trip/[tripId]/seats',
                  params: { tripId: String(item.trip_id), date: p.date },
                });
              }}
            />
          )}
          ListEmptyComponent={
            <EmptyState
              icon="bus-outline"
              title={data?.length ? t('results.noMatch') : t('results.noBuses')}
              message={data?.length ? t('results.noMatchBody') : t('results.noBusesBody')}>
              {data?.length ? (
                <Button
                  title={t('results.clearFilters')}
                  variant="outline"
                  onPress={() => setFilters(EMPTY_FILTERS)}
                  block
                />
              ) : null}
            </EmptyState>
          }
        />
      )}

      <FilterSheet
        visible={sheetOpen}
        filters={filters}
        operators={operators}
        busTypes={busTypes}
        amenities={amenities}
        fareSteps={steps}
        currency={currency}
        onChange={setFilters}
        onClose={() => setSheetOpen(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  headerTitle: { color: '#fff', fontSize: FontSize.md, fontFamily: Fonts.display },
  headerSubtitle: { color: 'rgba(255,255,255,0.85)', fontSize: FontSize.xs, fontFamily: Fonts.body },
  toolbar: { flexDirection: 'row', alignItems: 'center', borderBottomWidth: StyleSheet.hairlineWidth },
  sorts: { gap: Spacing.sm, paddingHorizontal: Spacing.lg, paddingVertical: Spacing.md },
  sortChip: { paddingHorizontal: Spacing.md, paddingVertical: 7, borderRadius: Radius.pill, borderWidth: 1 },
  sortText: { fontSize: FontSize.sm, fontFamily: Fonts.bodyMedium },
  filterButton: {
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md,
    borderLeftWidth: StyleSheet.hairlineWidth,
    alignSelf: 'stretch',
    justifyContent: 'center',
  },
  filterBadge: {
    position: 'absolute',
    top: 6,
    right: 8,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  filterBadgeText: { fontSize: 10, fontFamily: Fonts.bodyBold },
  list: { paddingVertical: Spacing.md, flexGrow: 1 },
});
