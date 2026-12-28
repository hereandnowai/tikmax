import { router } from 'expo-router';
import { useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';

import { RoleGuard } from '@/components/portal/RoleGuard';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { Field } from '@/components/ui/Field';
import { Pill } from '@/components/ui/Pill';
import { Loading } from '@/components/ui/Screen';
import { Segmented } from '@/components/ui/Segmented';
import { FontSize, Fonts, Spacing } from '@/constants/theme';
import { useTheme } from '@/constants/useTheme';
import { hhmm } from '@/i18n';
import { useT } from '@/i18n/useT';
import { useAdminBookings } from '@/lib/queries';

type Tab = 'ALL' | 'CONFIRMED' | 'CANCELLED';

/**
 * Find any ticket on the network — the support desk's first question is
 * always "what is your PNR?", and the second is "what number did you pay
 * with?". Tapping one opens the ticket itself, from which an admin can cancel.
 */
export default function AdminBookingsScreen() {
  return (
    <RoleGuard allow={['ADMIN']}>
      <Bookings />
    </RoleGuard>
  );
}

function Bookings() {
  const { c } = useTheme();
  const { t, moneyIn, dateShort } = useT();
  const [tab, setTab] = useState<Tab>('ALL');
  const [query, setQuery] = useState('');
  const { data, isLoading, refetch, isRefetching } = useAdminBookings(query.trim(), tab === 'ALL' ? null : tab, true);

  return (
    <View style={[styles.root, { backgroundColor: c.canvas }]}>
      <Segmented
        options={[
          { key: 'ALL', label: t('common.all') },
          { key: 'CONFIRMED', label: t('bookings.statusConfirmed') },
          { key: 'CANCELLED', label: t('bookings.statusCancelled') },
        ]}
        value={tab}
        onChange={setTab}
      />
      <View style={styles.search}>
        <Field label={t('admin.searchBookings')} value={query} onChangeText={setQuery} autoCapitalize="characters" autoCorrect={false} />
      </View>
      {isLoading ? (
        <Loading />
      ) : (
        <FlatList
          data={data ?? []}
          keyExtractor={(b) => b.id}
          contentContainerStyle={styles.list}
          refreshing={isRefetching}
          onRefresh={refetch}
          ListEmptyComponent={<EmptyState icon="ticket-outline" title={t('common.empty')} />}
          renderItem={({ item }) => (
            <Pressable
              onPress={() => router.push({ pathname: '/booking/[bookingId]', params: { bookingId: item.id } })}
              accessibilityRole="button">
              <Card style={styles.card}>
                <View style={styles.head}>
                  <Text style={[styles.pnr, { color: c.ink }]}>{item.pnr}</Text>
                  <Pill
                    label={item.status === 'CANCELLED' ? t('bookings.statusCancelled') : t('bookings.statusConfirmed')}
                    tone={item.status === 'CANCELLED' ? 'critical' : 'success'}
                  />
                  {item.refund_status ? (
                    <Pill
                      label={t(`refund.${item.refund_status}` as 'refund.PENDING')}
                      tone={item.refund_status === 'PROCESSED' ? 'neutral' : 'warning'}
                    />
                  ) : null}
                  <View style={styles.spacer} />
                  <Text style={[styles.amount, { color: c.ink }]}>{moneyIn(item.total_fare, item.currency)}</Text>
                </View>
                <Text style={[styles.meta, { color: c.inkBody }]}>
                  {item.route} · {dateShort(item.travel_date)} {hhmm(item.departure_time)}
                </Text>
                <Text style={[styles.meta, { color: c.inkMuted }]}>
                  {item.operator_name ?? '—'} · {item.seats} · {item.channel}
                </Text>
                <Text style={[styles.meta, { color: c.inkFaint }]}>
                  {item.contact_phone} · {item.user_email ?? item.contact_email}
                </Text>
              </Card>
            </Pressable>
          )}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  search: { padding: Spacing.lg, paddingBottom: 0 },
  list: { padding: Spacing.lg, gap: Spacing.md, flexGrow: 1 },
  card: { gap: 4, marginHorizontal: 0 },
  head: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, flexWrap: 'wrap' },
  spacer: { flex: 1 },
  pnr: { fontSize: FontSize.md, fontFamily: Fonts.monoBold, letterSpacing: 1 },
  amount: { fontSize: FontSize.md, fontFamily: Fonts.monoBold },
  meta: { fontSize: FontSize.sm, fontFamily: Fonts.body },
});
