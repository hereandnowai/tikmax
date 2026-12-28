import { router } from 'expo-router';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { RoleGuard } from '@/components/portal/RoleGuard';
import { Card } from '@/components/ui/Card';
import { ListRow } from '@/components/ui/ListRow';
import { GradientHeader, Loading, SectionLabel } from '@/components/ui/Screen';
import { StatCard } from '@/components/ui/StatCard';
import { BRAND } from '@/constants/brand';
import { FontSize, Fonts, Spacing } from '@/constants/theme';
import { useTheme } from '@/constants/useTheme';
import { useT } from '@/i18n/useT';
import { useAdminDashboard } from '@/lib/queries';

/**
 * The app owner's console.
 *
 * Money is reported per currency and never summed: adding 12 000 XOF to 800
 * MAD would produce a number that is wrong in both markets. Every figure here
 * comes from `admin_dashboard()`, which refuses to answer anyone who is not an
 * administrator.
 */
export default function AdminHomeScreen() {
  return (
    <RoleGuard allow={['ADMIN']}>
      <AdminHome />
    </RoleGuard>
  );
}

function AdminHome() {
  const { c } = useTheme();
  const { t, moneyIn } = useT();
  const { data, isLoading } = useAdminDashboard(true);

  return (
    <View style={[styles.root, { backgroundColor: c.canvas }]}>
      <GradientHeader title={t('admin.title')} subtitle={BRAND.name} back />

      {isLoading || !data ? (
        <Loading />
      ) : (
        <ScrollView contentContainerStyle={styles.body}>
          <View style={styles.stats}>
            <StatCard icon="ticket-outline" label={t('admin.bookingsToday')} value={String(data.bookings_today)} caption={`30 j · ${data.bookings_30d}`} />
            <StatCard
              icon="business-outline"
              label={t('admin.activeOperators')}
              value={String(data.operators_active)}
              caption={`${data.operators_suspended} ${t('op.statusSuspended').toLowerCase()}`}
            />
          </View>
          <View style={styles.stats}>
            <StatCard
              icon="hourglass-outline"
              label={t('admin.pendingApplications')}
              value={String(data.operators_pending)}
              tone={data.operators_pending > 0 ? 'attention' : 'default'}
            />
            <StatCard icon="people-outline" label={t('role.passenger')} value={String(data.passengers)} />
          </View>
          <View style={styles.stats}>
            <StatCard
              icon="cash-outline"
              label={t('admin.refundsPending')}
              value={String(data.refunds_pending ?? 0)}
              tone={data.refunds_pending ? 'attention' : 'default'}
            />
            <StatCard icon="phone-portrait-outline" label={t('admin.paymentsOpen')} value={String(data.payments_open ?? 0)} />
          </View>
          <View style={styles.stats}>
            <StatCard icon="earth-outline" label={t('admin.network')} value={`${data.countries_live}`} caption={`${data.cities} ${t('city.allCities').toLowerCase()}`} />
            <StatCard
              icon="pricetags-outline"
              label={t('admin.offers')}
              value={String(data.offers_live ?? 0)}
              caption={`${t('admin.reviews')} 30 j · ${data.reviews_30d ?? 0}`}
            />
          </View>

          <SectionLabel>{t('admin.gmv')}</SectionLabel>
          {data.gmv_30d.length ? (
            <Card flush>
              {data.gmv_30d.map((row, i) => (
                <ListRow
                  key={row.currency}
                  label={`${row.currency} · ${t('admin.commission')} ${moneyIn(row.commission, row.currency)}`}
                  value={moneyIn(row.gmv, row.currency)}
                  last={i === data.gmv_30d.length - 1}
                />
              ))}
            </Card>
          ) : (
            <Card>
              <Text style={[styles.empty, { color: c.inkMuted }]}>{t('common.empty')}</Text>
            </Card>
          )}

          <SectionLabel>{t('home.popularRoutes')}</SectionLabel>
          {data.top_routes.length ? (
            <Card flush>
              {data.top_routes.map((row, i) => (
                <ListRow
                  key={row.route}
                  label={row.route}
                  value={String(row.bookings)}
                  last={i === data.top_routes.length - 1}
                />
              ))}
            </Card>
          ) : (
            <Card>
              <Text style={[styles.empty, { color: c.inkMuted }]}>{t('common.empty')}</Text>
            </Card>
          )}

          <SectionLabel>{t('admin.work')}</SectionLabel>
          <Card flush>
            <ListRow
              icon="business-outline"
              label={t('admin.operators')}
              value={
                data.operators_pending
                  ? `${data.operators_pending} ${t('admin.pendingApplications').toLowerCase()}`
                  : undefined
              }
              onPress={() => router.push('/admin/operators')}
            />
            <ListRow
              icon="cash-outline"
              label={t('admin.refunds')}
              value={data.refunds_pending ? `${data.refunds_pending} · ${t('refund.PENDING').toLowerCase()}` : undefined}
              onPress={() => router.push('/admin/refunds')}
              last
            />
          </Card>

          <SectionLabel>{t('admin.operations')}</SectionLabel>
          <Card flush>
            <ListRow icon="ticket-outline" label={t('admin.bookings')} onPress={() => router.push('/admin/bookings')} />
            <ListRow icon="card-outline" label={t('admin.payments')} onPress={() => router.push('/admin/payments')} />
            <ListRow icon="git-branch-outline" label={t('admin.trips')} onPress={() => router.push('/admin/trips')} />
            <ListRow icon="bar-chart-outline" label={t('admin.reports')} onPress={() => router.push('/admin/reports')} last />
          </Card>

          <SectionLabel>{t('admin.marketing')}</SectionLabel>
          <Card flush>
            <ListRow icon="pricetags-outline" label={t('admin.offers')} onPress={() => router.push('/admin/offers')} />
            <ListRow icon="star-outline" label={t('admin.reviews')} onPress={() => router.push('/admin/reviews')} />
            <ListRow icon="megaphone-outline" label={t('admin.broadcast')} onPress={() => router.push('/admin/broadcast')} last />
          </Card>

          <SectionLabel>{t('admin.catalogue')}</SectionLabel>
          <Card flush>
            <ListRow icon="people-outline" label={t('admin.users')} onPress={() => router.push('/admin/users')} />
            <ListRow icon="location-outline" label={t('admin.cities')} onPress={() => router.push('/admin/cities')} />
            <ListRow icon="settings-outline" label={t('admin.settings')} onPress={() => router.push('/admin/settings')} />
            <ListRow icon="receipt-outline" label={t('admin.audit')} onPress={() => router.push('/admin/audit')} last />
          </Card>
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  body: { paddingBottom: Spacing.xxl },
  stats: { flexDirection: 'row', gap: Spacing.sm, paddingHorizontal: Spacing.lg, paddingTop: Spacing.md },
  empty: { fontSize: FontSize.sm, fontFamily: Fonts.body, textAlign: 'center' },
});
