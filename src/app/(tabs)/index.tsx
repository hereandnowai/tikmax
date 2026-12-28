import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useEffect } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Wordmark } from '@/components/brand/Wordmark';
import { DatePicker } from '@/components/home/DatePicker';
import { Banner } from '@/components/ui/Banner';
import { Button } from '@/components/ui/Button';
import { GradientHeader } from '@/components/ui/Screen';
import { FontSize, Fonts, HIT_SLOP, LineHeight, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/constants/useTheme';
import { useT } from '@/i18n/useT';
import { useSession, useSyncProfilePreferences } from '@/lib/auth';
import { showAlert } from '@/lib/dialog';
import { useProfile, useUnreadCount } from '@/lib/queries';
import { useSearchStore } from '@/store/searchStore';
import { useSettings } from '@/store/settingsStore';

export default function HomeScreen() {
  const { c, shadow } = useTheme();
  const { t, country } = useT();
  const session = useSession();
  const { data: unread } = useUnreadCount(!!session);
  const { data: profile } = useProfile(session?.user.id);
  useSyncProfilePreferences(profile);

  const operatorIntent = useSettings((s) => s.operatorIntent);
  const setOperatorIntent = useSettings((s) => s.setOperatorIntent);
  const { from, to, date, recent, swap, setDate, rememberSearch, applyRecent } = useSearchStore();

  // Someone who signed up saying they run a coach company is sent to the
  // application form once, not nagged on every launch.
  useEffect(() => {
    if (operatorIntent && profile?.role === 'PASSENGER') {
      setOperatorIntent(false);
      router.push('/operator/onboarding');
    }
  }, [operatorIntent, profile?.role, setOperatorIntent]);

  const crossBorder = !!from && !!to && from.country_code !== to.country_code;

  function search() {
    if (!from || !to) return showAlert(t('home.pickCities'), t('home.pickCitiesBody'));
    if (from.id === to.id) return showAlert(t('home.sameCity'), t('home.sameCityBody'));
    rememberSearch();
    router.push({
      pathname: '/search/results',
      params: {
        from: String(from.id),
        to: String(to.id),
        date,
        fromName: from.name,
        toName: to.name,
        fromCountry: from.country_code,
        toCountry: to.country_code,
      },
    });
  }

  // The header scrolls with the page rather than sitting above the
  // ScrollView. The search card tucks up into the gradient with a negative
  // margin, and a ScrollView clips whatever sits above its own top edge, so
  // with the header outside it the first row of the card was cut off and
  // could not be scrolled back into view.
  return (
    <ScrollView
      style={[styles.root, { backgroundColor: c.canvas }]}
      contentContainerStyle={styles.body}
      keyboardShouldPersistTaps="handled">
      <GradientHeader>
        <View style={styles.headerRow}>
          <Wordmark size={26} onDark />
          <View style={styles.headerActions}>
          <Pressable
            onPress={() => router.push('/notifications')}
            hitSlop={HIT_SLOP}
            accessibilityRole="button"
            accessibilityLabel={t('a11y.notifications', { count: unread ?? 0 })}
            style={styles.bell}>
            <Ionicons name="notifications-outline" size={22} color="#fff" />
            {unread ? (
              <View style={[styles.bellBadge, { backgroundColor: c.critical }]}>
                <Text style={styles.bellBadgeText}>{unread > 9 ? '9+' : unread}</Text>
              </View>
            ) : null}
          </Pressable>
          <Pressable
            onPress={() => router.push('/country-picker')}
            hitSlop={HIT_SLOP}
            accessibilityRole="button"
            accessibilityLabel={t('home.changeCountry')}
            style={styles.countryPill}>
            <Text style={styles.countryFlag}>{country.flag}</Text>
            <Text style={styles.countryCode}>{country.code}</Text>
            <Ionicons name="chevron-down" size={14} color="#fff" />
          </Pressable>
          </View>
        </View>
        <Text style={styles.heroText}>{t('home.title')}</Text>
        <View style={styles.heroSpacer} />
      </GradientHeader>

      <View style={[styles.searchCard, { backgroundColor: c.surface, borderColor: c.rule }, shadow.raised]}>
        {/* The swap button sits beside the two rows, not floated over the
            divider between them: floated, the "to" row was drawn on top of
            it and took the tap, and Android drops touches that land outside
            a parent's bounds (the divider is a hairline tall). */}
        <View style={styles.cities}>
          <View style={styles.cityRows}>
            <CityRow
              icon="radio-button-on"
              label={t('home.fromLabel')}
              value={from?.name}
              hint={from?.region}
              placeholder={t('home.fromPlaceholder')}
              onPress={() => router.push({ pathname: '/city-picker', params: { field: 'from' } })}
            />

            <View style={[styles.divider, { backgroundColor: c.rule }]} />

            <CityRow
              icon="location"
              label={t('home.toLabel')}
              value={to?.name}
              hint={to?.region}
              placeholder={t('home.toPlaceholder')}
              onPress={() => router.push({ pathname: '/city-picker', params: { field: 'to' } })}
            />
          </View>

          <Pressable
            onPress={swap}
            hitSlop={HIT_SLOP}
            accessibilityRole="button"
            accessibilityLabel={t('a11y.swapCities')}
            style={[styles.swap, { backgroundColor: c.surface, borderColor: c.ruleStrong }]}>
            <Ionicons name="swap-vertical" size={18} color={c.primary} />
          </Pressable>
        </View>

        <View style={[styles.dateRow, { borderTopColor: c.rule }]}>
          <DatePicker value={date} onChange={setDate} />
        </View>

        <Button title={t('home.searchButton')} onPress={search} icon="search" block style={{ marginTop: Spacing.md }} />
      </View>

      {crossBorder ? (
        <View style={styles.section}>
          <Banner tone="info" message={t('city.crossBorderHint')} />
        </View>
      ) : null}

      {recent.length ? (
        <View style={styles.section}>
          <Text style={[styles.sectionTitle, { color: c.ink }]}>{t('home.recentSearches')}</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.recentRow}>
            {recent.map((r) => (
              <Pressable
                key={`${r.from.id}-${r.to.id}`}
                onPress={() => applyRecent(r)}
                accessibilityRole="button"
                style={[styles.recent, { backgroundColor: c.surface, borderColor: c.rule }]}>
                <Ionicons name="time-outline" size={14} color={c.inkFaint} />
                <Text style={[styles.recentText, { color: c.ink }]}>
                  {r.from.name} → {r.to.name}
                </Text>
              </Pressable>
            ))}
          </ScrollView>
        </View>
      ) : null}

      <View style={styles.section}>
        <Text style={[styles.sectionTitle, { color: c.ink }]}>{t('home.whyTikmax')}</Text>
        <View style={styles.perks}>
          <Perk icon="phone-portrait" title={t('home.perkPayTitle')} body={t('home.perkPayBody')} />
          <Perk icon="shield-checkmark" title={t('home.perkSeatTitle')} body={t('home.perkSeatBody')} />
          <Perk icon="logo-whatsapp" title={t('home.perkTicketTitle')} body={t('home.perkTicketBody')} />
        </View>
      </View>

      <Text style={[styles.credit, { color: c.inkFaint }]}>{t('brand.credit')}</Text>
    </ScrollView>
  );
}

function CityRow({
  icon,
  label,
  value,
  hint,
  placeholder,
  onPress,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  value?: string;
  hint?: string;
  placeholder: string;
  onPress: () => void;
}) {
  const { c } = useTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={styles.cityRow}>
      <Ionicons name={icon} size={20} color={c.primary} />
      <View style={styles.cityBody}>
        <Text style={[styles.cityLabel, { color: c.inkFaint }]}>{label}</Text>
        <Text numberOfLines={1} style={[styles.cityValue, { color: value ? c.ink : c.inkFaint }]}>
          {value ?? placeholder}
        </Text>
        {value && hint ? (
          <Text numberOfLines={1} style={[styles.cityHint, { color: c.inkMuted }]}>
            {hint}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
}

function Perk({
  icon,
  title,
  body,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  body: string;
}) {
  const { c, shadow } = useTheme();
  return (
    <View style={[styles.perk, { backgroundColor: c.surface, borderColor: c.rule }, shadow.card]}>
      <Ionicons name={icon} size={22} color={c.primary} />
      <Text style={[styles.perkTitle, { color: c.ink }]}>{title}</Text>
      <Text style={[styles.perkBody, { color: c.inkMuted }]}>{body}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
  bell: { padding: 4 },
  bellBadge: {
    position: 'absolute',
    top: -2,
    right: -4,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 3,
  },
  bellBadgeText: { color: '#fff', fontSize: 10, fontFamily: Fonts.bodyBold },
  countryPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(255,255,255,0.18)',
    paddingHorizontal: Spacing.md,
    paddingVertical: 7,
    borderRadius: Radius.pill,
  },
  countryFlag: { fontSize: 16 },
  countryCode: { color: '#fff', fontSize: FontSize.sm, fontFamily: Fonts.bodyBold },
  heroText: { color: '#fff', fontSize: FontSize.xxl, fontFamily: Fonts.display },
  heroSpacer: { height: 56 },
  body: { paddingBottom: Spacing.xxl },
  searchCard: {
    marginTop: -70,
    marginHorizontal: Spacing.lg,
    borderRadius: Radius.xl,
    borderWidth: StyleSheet.hairlineWidth,
    padding: Spacing.lg,
  },
  cityRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, paddingVertical: Spacing.md },
  cityBody: { flex: 1 },
  cityLabel: { fontSize: FontSize.xs, fontFamily: Fonts.bodyMedium, textTransform: 'uppercase', letterSpacing: 0.5 },
  cityValue: { fontSize: FontSize.lg, fontFamily: Fonts.displayMedium, marginTop: 2 },
  cityHint: { fontSize: FontSize.xs, fontFamily: Fonts.body },
  cities: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  cityRows: { flex: 1 },
  divider: { height: StyleSheet.hairlineWidth, marginLeft: 36 },
  swap: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dateRow: { borderTopWidth: StyleSheet.hairlineWidth, marginLeft: 36, paddingTop: Spacing.md, marginTop: Spacing.sm },
  section: { paddingHorizontal: Spacing.lg, marginTop: Spacing.xl, gap: Spacing.md },
  sectionTitle: { fontSize: FontSize.lg, fontFamily: Fonts.display },
  recentRow: { gap: Spacing.sm, paddingRight: Spacing.lg },
  recent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    borderRadius: Radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
  recentText: { fontSize: FontSize.sm, fontFamily: Fonts.bodyMedium },
  perks: { flexDirection: 'row', gap: Spacing.sm },
  perk: {
    flex: 1,
    borderRadius: Radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    padding: Spacing.md,
    gap: 4,
  },
  perkTitle: { fontSize: FontSize.sm, fontFamily: Fonts.bodyBold },
  perkBody: { fontSize: FontSize.xs, lineHeight: LineHeight.xs, fontFamily: Fonts.body },
  credit: {
    textAlign: 'center',
    fontSize: FontSize.xs,
    fontFamily: Fonts.body,
    marginTop: Spacing.xxl,
    paddingHorizontal: Spacing.lg,
  },
});
