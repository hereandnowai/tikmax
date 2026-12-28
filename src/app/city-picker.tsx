import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Loading } from '@/components/ui/Screen';
import { EmptyState } from '@/components/ui/EmptyState';
import { countryOrDefault, getCountry } from '@/constants/geography';
import { FontSize, Fonts, HIT_SLOP, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/constants/useTheme';
import { useT } from '@/i18n/useT';
import { useAllCities, useCities } from '@/lib/queries';
import { useSearchStore } from '@/store/searchStore';
import { useSettings } from '@/store/settingsStore';
import type { City } from '@/types/domain';

type Row = { kind: 'header'; title: string } | { kind: 'city'; city: City; recent?: boolean };

/**
 * Picking a city.
 *
 * Defaults to the traveller's own market, but a single toggle opens every
 * market — the Dakar–Bamako and Ouagadougou–Abidjan corridors are two of the
 * busiest routes tikmax sells, and they are cross-border by definition.
 */
export default function CityPicker() {
  const { field } = useLocalSearchParams<{ field: 'from' | 'to' }>();
  const { c } = useTheme();
  const { t, lang } = useT();
  const homeCountry = useSettings((s) => s.country);
  const { from, to, setFrom, setTo, recent } = useSearchStore();

  const [query, setQuery] = useState('');
  const [allCountries, setAllCountries] = useState(false);

  const local = useCities(allCountries ? null : homeCountry);
  const global = useAllCities(allCountries);
  const { data, isLoading, error } = allCountries ? global : local;

  const recentCities = useMemo(() => {
    const seen = new Set<number>();
    const list: City[] = [];
    for (const r of recent) {
      for (const city of [r.from, r.to]) {
        if (!seen.has(city.id)) {
          seen.add(city.id);
          list.push(city);
        }
      }
    }
    return list.slice(0, 5);
  }, [recent]);

  const rows = useMemo<Row[]>(() => {
    const needle = normalise(query);
    const all = data ?? [];
    const matches = needle
      ? all.filter((x) => normalise(x.name).includes(needle) || normalise(x.region).includes(needle))
      : all;

    // The opposite endpoint cannot also be this one.
    const opposite = field === 'to' ? from?.id : to?.id;
    const selectable = matches.filter((x) => x.id !== opposite);

    if (needle) return selectable.map((city) => ({ kind: 'city' as const, city }));

    const out: Row[] = [];
    if (recentCities.length) {
      out.push({ kind: 'header', title: t('city.recent') });
      for (const city of recentCities) {
        if (city.id !== opposite) out.push({ kind: 'city', city, recent: true });
      }
    }

    if (allCountries) {
      // Grouped by country, so a list of 180 cities stays navigable.
      let lastCountry = '';
      for (const city of selectable) {
        if (city.country_code !== lastCountry) {
          lastCountry = city.country_code;
          const country = getCountry(lastCountry);
          out.push({
            kind: 'header',
            title: `${country?.flag ?? ''} ${
              country ? (lang === 'fr' ? country.nameFr : country.nameEn) : lastCountry
            }`,
          });
        }
        out.push({ kind: 'city', city });
      }
    } else {
      out.push({ kind: 'header', title: t('city.allCities') });
      for (const city of selectable) out.push({ kind: 'city', city });
    }
    return out;
  }, [data, query, recentCities, allCountries, field, from?.id, to?.id, t, lang]);

  function pick(city: City) {
    if (field === 'to') setTo(city);
    else setFrom(city);
    router.back();
  }

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: c.canvas }]} edges={['top', 'bottom']}>
      <View style={[styles.header, { borderBottomColor: c.rule, backgroundColor: c.surface }]}>
        <Pressable onPress={() => router.back()} hitSlop={HIT_SLOP} accessibilityLabel={t('a11y.back')}>
          <Ionicons name="arrow-back" size={24} color={c.ink} />
        </Pressable>
        <View style={[styles.search, { backgroundColor: c.sectionFill }]}>
          <Ionicons name="search" size={18} color={c.inkFaint} />
          <TextInput
            autoFocus
            placeholder={field === 'to' ? t('city.searchTo') : t('city.searchFrom')}
            placeholderTextColor={c.inkFaint}
            value={query}
            onChangeText={setQuery}
            autoCorrect={false}
            style={[styles.input, { color: c.ink }]}
          />
        </View>
      </View>

      <Pressable
        onPress={() => setAllCountries((v) => !v)}
        accessibilityRole="switch"
        accessibilityState={{ checked: allCountries }}
        style={[styles.scopeRow, { backgroundColor: c.surface, borderBottomColor: c.rule }]}>
        <Ionicons name={allCountries ? 'globe' : 'location'} size={18} color={c.primary} />
        <Text style={[styles.scopeText, { color: c.ink }]}>
          {allCountries
            ? t('city.allCities')
            : `${countryOrDefault(homeCountry).flag} ${
                lang === 'fr' ? countryOrDefault(homeCountry).nameFr : countryOrDefault(homeCountry).nameEn
              }`}
        </Text>
        <Text style={[styles.scopeAction, { color: c.primary }]}>
          {allCountries ? t('country.current') : t('city.otherCountries')}
        </Text>
      </Pressable>

      {isLoading ? (
        <Loading />
      ) : error ? (
        <EmptyState icon="cloud-offline" title={t('error.generic')} message={String((error as Error).message)} />
      ) : (
        <FlatList
          data={rows}
          keyExtractor={(row, i) => (row.kind === 'header' ? `h-${row.title}-${i}` : `c-${row.city.id}-${i}`)}
          keyboardShouldPersistTaps="handled"
          initialNumToRender={24}
          windowSize={10}
          contentContainerStyle={{ paddingBottom: Spacing.xxl }}
          ListEmptyComponent={<EmptyState icon="search" title={t('city.noResults')} />}
          renderItem={({ item }) =>
            item.kind === 'header' ? (
              <Text style={[styles.sectionTitle, { color: c.inkFaint, backgroundColor: c.canvas }]}>
                {item.title}
              </Text>
            ) : (
              <CityRow
                city={item.city}
                recent={item.recent}
                showCountry={allCountries || item.city.country_code !== homeCountry}
                onPress={() => pick(item.city)}
              />
            )
          }
        />
      )}
    </SafeAreaView>
  );
}

function CityRow({
  city,
  recent,
  showCountry,
  onPress,
}: {
  city: City;
  recent?: boolean;
  showCountry?: boolean;
  onPress: () => void;
}) {
  const { c } = useTheme();
  const country = getCountry(city.country_code);
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => [
        styles.row,
        { borderBottomColor: c.rule, backgroundColor: c.surface },
        pressed && { backgroundColor: c.sectionFill },
      ]}>
      <Ionicons name={recent ? 'time-outline' : 'location-outline'} size={20} color={c.inkFaint} />
      <View style={styles.rowBody}>
        <Text style={[styles.city, { color: c.ink }]}>{city.name}</Text>
        <Text style={[styles.region, { color: c.inkMuted }]}>
          {city.region}
          {showCountry && country ? ` · ${country.flag} ${country.nameFr}` : ''}
        </Text>
      </View>
    </Pressable>
  );
}

function normalise(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .trim();
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    padding: Spacing.lg,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  search: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, borderRadius: Radius.md, paddingHorizontal: Spacing.md, height: 46 },
  input: { flex: 1, fontSize: FontSize.md, fontFamily: Fonts.body },
  scopeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  scopeText: { flex: 1, fontSize: FontSize.sm, fontFamily: Fonts.bodySemiBold },
  scopeAction: { fontSize: FontSize.sm, fontFamily: Fonts.bodyBold },
  sectionTitle: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.bodyBold,
    textTransform: 'uppercase',
    letterSpacing: 0.8,
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.lg,
    paddingBottom: Spacing.sm,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  rowBody: { flex: 1, gap: 2 },
  city: { fontSize: FontSize.md, fontFamily: Fonts.bodySemiBold },
  region: { fontSize: FontSize.xs, fontFamily: Fonts.body },
});
