import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { EmptyState } from '@/components/ui/EmptyState';
import { COUNTRIES_ALPHABETICAL, WALLET_LABEL, type Country } from '@/constants/geography';
import { FontSize, Fonts, HIT_SLOP, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/constants/useTheme';
import { useT } from '@/i18n/useT';
import { useSearchStore } from '@/store/searchStore';
import { useSettings } from '@/store/settingsStore';

/**
 * Choosing a market. This is not a cosmetic preference: the country decides
 * which cities are offered, which currency fares are quoted in, which mobile
 * wallets appear at checkout, and which timezone a departure is read in.
 */
export default function CountryPicker() {
  const { c } = useTheme();
  const { t, lang } = useT();
  const current = useSettings((s) => s.country);
  const setCountry = useSettings((s) => s.setCountry);
  const markOnboarded = useSettings((s) => s.markOnboarded);
  const clearForCountry = useSearchStore((s) => s.clearForCountry);
  const [query, setQuery] = useState('');

  const results = useMemo(() => {
    const needle = normalise(query);
    if (!needle) return COUNTRIES_ALPHABETICAL;
    return COUNTRIES_ALPHABETICAL.filter(
      (x) =>
        normalise(x.nameFr).includes(needle) ||
        normalise(x.nameEn).includes(needle) ||
        x.code.toLowerCase().includes(needle) ||
        x.dialCode.includes(needle),
    );
  }, [query]);

  function pick(country: Country) {
    setCountry(country.code);
    clearForCountry(country.code);
    markOnboarded();
    router.back();
  }

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: c.canvas }]} edges={['top', 'bottom']}>
      <View style={[styles.header, { borderBottomColor: c.rule, backgroundColor: c.surface }]}>
        <Pressable onPress={() => router.back()} hitSlop={HIT_SLOP} accessibilityLabel={t('a11y.close')}>
          <Ionicons name="arrow-back" size={24} color={c.ink} />
        </Pressable>
        <View style={styles.headerText}>
          <Text style={[styles.title, { color: c.ink }]}>{t('country.title')}</Text>
          <Text style={[styles.subtitle, { color: c.inkMuted }]}>{t('country.subtitle')}</Text>
        </View>
      </View>

      <View style={[styles.searchWrap, { backgroundColor: c.surface, borderBottomColor: c.rule }]}>
        <View style={[styles.search, { backgroundColor: c.sectionFill }]}>
          <Ionicons name="search" size={18} color={c.inkFaint} />
          <TextInput
            placeholder={t('country.search')}
            placeholderTextColor={c.inkFaint}
            value={query}
            onChangeText={setQuery}
            autoCorrect={false}
            style={[styles.input, { color: c.ink }]}
          />
        </View>
      </View>

      <FlatList
        data={results}
        keyExtractor={(x) => x.code}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingBottom: Spacing.xxl }}
        ListEmptyComponent={<EmptyState icon="search" title={t('city.noResults')} />}
        renderItem={({ item }) => (
          <CountryRow country={item} selected={item.code === current} onPress={() => pick(item)} lang={lang} />
        )}
      />
    </SafeAreaView>
  );
}

function CountryRow({
  country,
  selected,
  onPress,
  lang,
}: {
  country: Country;
  selected: boolean;
  onPress: () => void;
  lang: 'fr' | 'en';
}) {
  const { c } = useTheme();
  const { t } = useT();
  // Show the two wallets that actually matter in this market; the rest live
  // behind "more options" at checkout.
  const wallets = country.wallets
    .filter((w) => w !== 'CASH_COUNTER' && w !== 'CARD')
    .slice(0, 2)
    .map((w) => (WALLET_LABEL[w].startsWith('wallet.') ? t(WALLET_LABEL[w] as 'wallet.cash') : WALLET_LABEL[w]))
    .join(' · ');

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      style={({ pressed }) => [
        styles.row,
        { borderBottomColor: c.rule, backgroundColor: selected ? c.primaryFill : c.surface },
        pressed && { opacity: 0.85 },
      ]}>
      <Text style={styles.flag}>{country.flag}</Text>
      <View style={styles.rowBody}>
        <Text style={[styles.country, { color: c.ink }]}>
          {lang === 'fr' ? country.nameFr : country.nameEn}
        </Text>
        <Text style={[styles.meta, { color: c.inkMuted }]} numberOfLines={1}>
          {country.dialCode} · {country.currency}
          {wallets ? ` · ${wallets}` : ''}
        </Text>
      </View>
      {selected ? <Ionicons name="checkmark-circle" size={22} color={c.primary} /> : null}
    </Pressable>
  );
}

/** Accent-insensitive compare, so "senegal" finds "Sénégal". */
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
    alignItems: 'flex-start',
    gap: Spacing.md,
    padding: Spacing.lg,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  headerText: { flex: 1, gap: 2 },
  title: { fontSize: FontSize.xl, fontFamily: Fonts.display },
  subtitle: { fontSize: FontSize.sm, fontFamily: Fonts.body },
  searchWrap: { paddingHorizontal: Spacing.lg, paddingBottom: Spacing.md, borderBottomWidth: StyleSheet.hairlineWidth },
  search: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, borderRadius: Radius.md, paddingHorizontal: Spacing.md, height: 46 },
  input: { flex: 1, fontSize: FontSize.md, fontFamily: Fonts.body },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  flag: { fontSize: 26 },
  rowBody: { flex: 1, gap: 2 },
  country: { fontSize: FontSize.md, fontFamily: Fonts.bodySemiBold },
  meta: { fontSize: FontSize.xs, fontFamily: Fonts.mono },
});
