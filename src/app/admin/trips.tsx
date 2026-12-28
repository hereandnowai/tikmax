import { useState } from 'react';
import { FlatList, StyleSheet, Switch, Text, View } from 'react-native';

import { RoleGuard } from '@/components/portal/RoleGuard';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { Field } from '@/components/ui/Field';
import { Pill } from '@/components/ui/Pill';
import { Loading } from '@/components/ui/Screen';
import { Segmented } from '@/components/ui/Segmented';
import { Sheet } from '@/components/ui/Sheet';
import { getCountry } from '@/constants/geography';
import { FontSize, Fonts, Spacing } from '@/constants/theme';
import { useTheme } from '@/constants/useTheme';
import { hhmm } from '@/i18n';
import { useT } from '@/i18n/useT';
import { showAlert } from '@/lib/dialog';
import { errorMessage } from '@/lib/errors';
import { useAdminSetTripActive, useAdminTrips } from '@/lib/queries';
import type { AdminTripRow } from '@/types/domain';

type Tab = 'ALL' | 'ON' | 'OFF';

/**
 * Every route on the network, whoever runs it. An admin can pull one out of
 * sale — a coach reported unsafe, a road closed — without suspending the whole
 * company. Pausing needs a reason, which goes on the audit trail.
 */
export default function AdminTripsScreen() {
  return (
    <RoleGuard allow={['ADMIN']}>
      <Trips />
    </RoleGuard>
  );
}

function Trips() {
  const { c } = useTheme();
  const { t, lang, moneyIn, duration } = useT();
  const [tab, setTab] = useState<Tab>('ALL');
  const [query, setQuery] = useState('');
  const { data, isLoading, refetch, isRefetching } = useAdminTrips(
    query.trim(),
    tab === 'ALL' ? null : tab === 'ON',
    true,
  );
  const setActive = useAdminSetTripActive();
  const [pausing, setPausing] = useState<AdminTripRow | null>(null);
  const [reason, setReason] = useState('');

  async function change(trip: AdminTripRow, active: boolean, note?: string) {
    try {
      await setActive.mutateAsync({ tripId: trip.id, active, note });
      setPausing(null);
      setReason('');
    } catch (e) {
      showAlert(t('error.title'), errorMessage(e, lang));
    }
  }

  return (
    <View style={[styles.root, { backgroundColor: c.canvas }]}>
      <Segmented
        options={[
          { key: 'ALL', label: t('common.all') },
          { key: 'ON', label: t('op.tripActive') },
          { key: 'OFF', label: t('op.tripPaused') },
        ]}
        value={tab}
        onChange={setTab}
      />
      <View style={styles.search}>
        <Field label={t('admin.searchTrips')} value={query} onChangeText={setQuery} />
      </View>
      {isLoading ? (
        <Loading />
      ) : (
        <FlatList
          data={data ?? []}
          keyExtractor={(x) => String(x.id)}
          contentContainerStyle={styles.list}
          refreshing={isRefetching}
          onRefresh={refetch}
          ListEmptyComponent={<EmptyState icon="git-branch-outline" title={t('common.empty')} />}
          renderItem={({ item }) => (
            <Card style={[styles.card, !item.active && { opacity: 0.7 }]}>
              <View style={styles.head}>
                <Text numberOfLines={1} style={[styles.route, { color: c.ink }]}>
                  {getCountry(item.from_country)?.flag} {item.route} {item.from_country !== item.to_country ? getCountry(item.to_country)?.flag : ''}
                </Text>
                <Switch
                  value={item.active}
                  onValueChange={(on) => (on ? change(item, true) : setPausing(item))}
                  trackColor={{ true: c.primary, false: c.rule }}
                  accessibilityLabel={item.active ? t('admin.pauseTrip') : t('admin.resumeTrip')}
                />
              </View>
              <Text style={[styles.meta, { color: c.inkBody }]}>
                {hhmm(item.departure_time)} · {duration(item.duration_minutes)} · {moneyIn(item.base_fare, item.currency)}
              </Text>
              <View style={styles.foot}>
                <Text style={[styles.meta, { color: c.inkMuted }]}>
                  {item.operator_name} · {item.bus_name}
                </Text>
                {item.operator_status !== 'APPROVED' ? (
                  <Pill label={t(`op.status${item.operator_status.charAt(0)}${item.operator_status.slice(1).toLowerCase()}` as 'op.statusPending')} tone="warning" />
                ) : null}
              </View>
              <Text style={[styles.meta, { color: c.inkFaint }]}>
                {t('op.seatsSold')} (7 j) · {item.sold_next_7d}
              </Text>
            </Card>
          )}
        />
      )}

      <Sheet
        visible={!!pausing}
        title={t('admin.pauseTrip')}
        onClose={() => setPausing(null)}
        footer={
          <Button
            title={t('admin.pauseTrip')}
            variant="danger"
            onPress={() => pausing && change(pausing, false, reason.trim())}
            disabled={!reason.trim()}
            loading={setActive.isPending}
            block
          />
        }>
        {pausing ? (
          <>
            <Text style={[styles.route, { color: c.ink }]}>{pausing.route}</Text>
            <Text style={[styles.meta, { color: c.inkMuted }]}>{pausing.operator_name}</Text>
            <Field label={t('admin.pauseReason')} value={reason} onChangeText={setReason} multiline />
          </>
        ) : null}
      </Sheet>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  search: { padding: Spacing.lg, paddingBottom: 0 },
  list: { padding: Spacing.lg, gap: Spacing.md, flexGrow: 1 },
  card: { gap: 4, marginHorizontal: 0 },
  head: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  route: { flex: 1, fontSize: FontSize.md, fontFamily: Fonts.bodyBold },
  foot: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, flexWrap: 'wrap' },
  meta: { fontSize: FontSize.sm, fontFamily: Fonts.body },
});
