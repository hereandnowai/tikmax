import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { RoleGuard } from '@/components/portal/RoleGuard';
import { Banner } from '@/components/ui/Banner';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { ListRow } from '@/components/ui/ListRow';
import { GradientHeader, Loading, SectionLabel } from '@/components/ui/Screen';
import { StatCard } from '@/components/ui/StatCard';
import { FontSize, Fonts, Spacing } from '@/constants/theme';
import { useTheme } from '@/constants/useTheme';
import { hhmm } from '@/i18n';
import { useT } from '@/i18n/useT';
import { useOperatorDashboard, useOperatorMe } from '@/lib/queries';
import type { OperatorStatus } from '@/types/domain';

export default function OperatorDashboardScreen() {
  return (
    <RoleGuard allow={['OPERATOR', 'ADMIN']}>
      <Dashboard />
    </RoleGuard>
  );
}

function Dashboard() {
  const { c } = useTheme();
  const { t, tn, moneyIn, dateShort } = useT();
  const { data: operator, isLoading: loadingOperator } = useOperatorMe();
  // The dashboard query is skipped until we know a company exists, so an
  // unregistered account does not fire a request that can only fail.
  const { data, isLoading } = useOperatorDashboard(!!operator);

  if (loadingOperator) return <Loading />;

  if (!operator) {
    return (
      <EmptyState icon="business-outline" title={t('op.onboardTitle')} message={t('op.onboardSubtitle')}>
        <Button title={t('op.submitApplication')} onPress={() => router.push('/operator/onboarding')} block />
      </EmptyState>
    );
  }

  const banner = statusBanner(operator.status);

  return (
    <View style={[styles.root, { backgroundColor: c.canvas }]}>
      <GradientHeader title={operator.name} subtitle={t('op.title')} back />

      <ScrollView contentContainerStyle={styles.body}>
        {banner ? (
          <View style={styles.bannerWrap}>
            <Banner
              tone={banner.tone}
              title={t(banner.titleKey)}
              message={
                operator.status === 'SUSPENDED'
                  ? t('op.suspendedBanner', { reason: operator.review_note ?? '—' })
                  : operator.status === 'REJECTED'
                    ? t('op.rejectedBanner', { reason: operator.review_note ?? '—' })
                    : t('op.pendingBanner')
              }>
              {operator.status !== 'SUSPENDED' ? (
                <View style={styles.bannerAction}>
                  <Button
                    title={t('common.edit')}
                    variant="ghost"
                    size="sm"
                    onPress={() => router.push('/operator/onboarding')}
                  />
                </View>
              ) : null}
            </Banner>
          </View>
        ) : null}

        {isLoading || !data ? (
          <Loading />
        ) : (
          <>
            <View style={styles.stats}>
              <StatCard
                icon="cash-outline"
                label={t('op.todayRevenue')}
                value={moneyIn(data.revenue_today, data.currency)}
                caption={`30 j · ${moneyIn(data.revenue_30d, data.currency)}`}
                tone="positive"
              />
              <StatCard
                icon="people-outline"
                label={t('op.seatsSold')}
                value={String(data.seats_sold_today)}
                caption={`30 j · ${data.bookings_30d}`}
              />
            </View>
            <View style={styles.stats}>
              <StatCard icon="bus-outline" label={t('op.todayDepartures')} value={String(data.departures_today)} />
              <StatCard
                icon="pie-chart-outline"
                label={t('op.occupancy')}
                value={`${data.occupancy_7d}%`}
                caption="7 j"
                tone={data.occupancy_7d >= 60 ? 'positive' : 'attention'}
              />
            </View>

            <SectionLabel>{t('op.company')}</SectionLabel>
            <Card flush>
              <ListRow
                icon="bus-outline"
                label={t('op.fleet')}
                value={String(operator.bus_count)}
                onPress={() => router.push('/operator/fleet')}
              />
              <ListRow
                icon="git-branch-outline"
                label={t('op.trips')}
                value={String(operator.trip_count)}
                onPress={() => router.push('/operator/trips')}
              />
              <ListRow
                icon="people-outline"
                label={t('op.crew')}
                value={String(operator.crew_count ?? 0)}
                onPress={() => router.push('/operator/crew')}
              />
              <ListRow
                icon="document-text-outline"
                label={t('op.company')}
                value={`${t('admin.commissionRate')} ${operator.commission_rate}%`}
                onPress={() => router.push('/operator/onboarding')}
                last
              />
            </Card>

            <SectionLabel>{t('op.revenue')}</SectionLabel>
            <Card flush>
              <ListRow
                icon="bar-chart-outline"
                label={t('op.reports')}
                value={`${t('report.col.balance')} · ${moneyIn(data.balance, data.currency)}`}
                onPress={() => router.push('/operator/reports')}
              />
              <ListRow icon="pricetags-outline" label={t('op.offers')} onPress={() => router.push('/operator/offers')} />
              <ListRow
                icon="shield-checkmark-outline"
                label={t('op.policy')}
                value={operator.refund_tiers ? t('op.policyCustom') : t('op.policyDefault')}
                onPress={() => router.push('/operator/policy')}
              />
              <ListRow
                icon="star-outline"
                label={t('op.reviews')}
                value={operator.review_count ? `${operator.rating.toFixed(1)} · ${tn('reviews.count', operator.review_count)}` : undefined}
                onPress={() => router.push('/operator/reviews')}
                last
              />
            </Card>

            <SectionLabel>{t('op.upcomingDepartures')}</SectionLabel>
            {data.upcoming.length ? (
              <Card flush>
                {data.upcoming.map((departure, i) => (
                  <DepartureRow
                    key={`${departure.trip_id}-${departure.date}`}
                    route={departure.route}
                    date={dateShort(departure.date)}
                    time={hhmm(departure.departure_time)}
                    sold={departure.sold}
                    total={departure.total_seats}
                    onPress={() =>
                      router.push({
                        pathname: '/operator/manifest',
                        params: { tripId: String(departure.trip_id), date: departure.date },
                      })
                    }
                    last={i === data.upcoming.length - 1}
                  />
                ))}
              </Card>
            ) : (
              <Card>
                <Text style={[styles.empty, { color: c.inkMuted }]}>{t('op.noDepartures')}</Text>
              </Card>
            )}
          </>
        )}
      </ScrollView>
    </View>
  );
}

/**
 * One scheduled departure, with how full it is.
 * The fill bar is what an operator scans for: an empty coach leaving in two
 * days is the thing worth acting on this morning.
 */
function DepartureRow({
  route,
  date,
  time,
  sold,
  total,
  onPress,
  last,
}: {
  route: string;
  date: string;
  time: string;
  sold: number;
  total: number;
  onPress: () => void;
  last: boolean;
}) {
  const { c } = useTheme();
  const ratio = total ? Math.min(1, sold / total) : 0;
  const tone = ratio >= 0.7 ? c.success : ratio >= 0.3 ? c.warning : c.inkFaint;

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => [
        styles.departure,
        { borderBottomColor: c.rule, borderBottomWidth: last ? 0 : StyleSheet.hairlineWidth },
        pressed && { backgroundColor: c.sectionFill },
      ]}>
      <View style={styles.departureText}>
        <Text style={[styles.departureWhen, { color: c.inkMuted }]}>
          {date} · {time}
        </Text>
        <Text numberOfLines={1} style={[styles.departureRoute, { color: c.ink }]}>
          {route}
        </Text>
        <View style={[styles.fillTrack, { backgroundColor: c.sectionFill }]}>
          <View style={[styles.fillBar, { width: `${ratio * 100}%`, backgroundColor: tone }]} />
        </View>
      </View>
      <View style={styles.departureCount}>
        <Text style={[styles.departureSold, { color: tone }]}>{sold}</Text>
        <Text style={[styles.departureTotal, { color: c.inkFaint }]}>/{total}</Text>
      </View>
      <Ionicons name="chevron-forward" size={18} color={c.inkFaint} />
    </Pressable>
  );
}

function statusBanner(
  status: OperatorStatus,
): { tone: 'info' | 'warning' | 'critical'; titleKey: 'op.statusPending' | 'op.statusRejected' | 'op.statusSuspended' } | null {
  switch (status) {
    case 'PENDING':
    case 'DRAFT':
      return { tone: 'warning', titleKey: 'op.statusPending' };
    case 'REJECTED':
      return { tone: 'critical', titleKey: 'op.statusRejected' };
    case 'SUSPENDED':
      return { tone: 'critical', titleKey: 'op.statusSuspended' };
    default:
      return null;
  }
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  body: { paddingBottom: Spacing.xxl },
  bannerWrap: { padding: Spacing.lg, paddingBottom: 0 },
  bannerAction: { alignItems: 'flex-start', marginTop: Spacing.xs },
  stats: { flexDirection: 'row', gap: Spacing.sm, paddingHorizontal: Spacing.lg, paddingTop: Spacing.md },
  empty: { fontSize: FontSize.sm, fontFamily: Fonts.body, textAlign: 'center' },
  departure: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md,
  },
  departureText: { flex: 1, gap: 4 },
  departureWhen: { fontSize: FontSize.xs, fontFamily: Fonts.mono, textTransform: 'capitalize' },
  departureRoute: { fontSize: FontSize.md, fontFamily: Fonts.bodySemiBold },
  fillTrack: { height: 4, borderRadius: 2, overflow: 'hidden', marginTop: 2 },
  fillBar: { height: 4, borderRadius: 2 },
  departureCount: { flexDirection: 'row', alignItems: 'baseline' },
  departureSold: { fontSize: FontSize.lg, fontFamily: Fonts.monoBold },
  departureTotal: { fontSize: FontSize.xs, fontFamily: Fonts.mono },
});
