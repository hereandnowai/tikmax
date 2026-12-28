import { router } from 'expo-router';
import { useState } from 'react';
import { FlatList, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { RoleGuard } from '@/components/portal/RoleGuard';
import { Card } from '@/components/ui/Card';
import { Chip } from '@/components/ui/Chip';
import { EmptyState } from '@/components/ui/EmptyState';
import { Pill, type PillTone } from '@/components/ui/Pill';
import { Loading } from '@/components/ui/Screen';
import { WALLET_LABEL } from '@/constants/geography';
import { FontSize, Fonts, Spacing } from '@/constants/theme';
import { useTheme } from '@/constants/useTheme';
import { formatRelative } from '@/i18n';
import { useT } from '@/i18n/useT';
import { useAdminPayments } from '@/lib/queries';
import type { PaymentStatus } from '@/types/domain';

const STATUSES: PaymentStatus[] = ['PUSHED', 'PENDING', 'CONFIRMED', 'FAILED', 'EXPIRED', 'REFUNDED'];

const TONE: Record<PaymentStatus, PillTone> = {
  PENDING: 'warning',
  PUSHED: 'primary',
  CONFIRMED: 'success',
  FAILED: 'critical',
  EXPIRED: 'neutral',
  REFUNDED: 'neutral',
};

/**
 * Every attempt to collect money, including the ones that never landed. The
 * failed and expired ones are the useful part: a run of failures on one wallet
 * is how an outage at a provider shows up first.
 */
export default function AdminPaymentsScreen() {
  return (
    <RoleGuard allow={['ADMIN']}>
      <Payments />
    </RoleGuard>
  );
}

function Payments() {
  const { c } = useTheme();
  const { t, lang, moneyIn, dateShort } = useT();
  const [status, setStatus] = useState<PaymentStatus | null>(null);
  const { data, isLoading, refetch, isRefetching } = useAdminPayments(status, true);

  const walletName = (code: string) => {
    const label = WALLET_LABEL[code as keyof typeof WALLET_LABEL] ?? code;
    return label.startsWith('wallet.') ? t(label as 'wallet.cash') : label;
  };

  return (
    <View style={[styles.root, { backgroundColor: c.canvas }]}>
      <View style={[styles.filters, { borderBottomColor: c.rule, backgroundColor: c.surface }]}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
          <Chip label={t('common.all')} selected={status === null} onPress={() => setStatus(null)} />
          {STATUSES.map((s) => (
            <Chip key={s} label={t(`paymentStatus.${s}` as 'paymentStatus.PENDING')} selected={status === s} onPress={() => setStatus(s)} />
          ))}
        </ScrollView>
      </View>
      {isLoading ? (
        <Loading />
      ) : (
        <FlatList
          data={data ?? []}
          keyExtractor={(p) => p.id}
          contentContainerStyle={styles.list}
          refreshing={isRefetching}
          onRefresh={refetch}
          ListEmptyComponent={<EmptyState icon="card-outline" title={t('common.empty')} />}
          renderItem={({ item }) => {
            const body = (
              <Card style={styles.card}>
                <View style={styles.head}>
                  <Pill label={t(`paymentStatus.${item.status}` as 'paymentStatus.PENDING')} tone={TONE[item.status]} />
                  <Text style={[styles.meta, { color: c.inkMuted }]}>{walletName(item.wallet)}</Text>
                  <View style={styles.spacer} />
                  <Text style={[styles.amount, { color: c.ink }]}>{moneyIn(item.amount, item.currency)}</Text>
                </View>
                <Text style={[styles.meta, { color: c.inkBody }]}>
                  {item.route} · {dateShort(item.travel_date)} · {item.seats}
                </Text>
                <Text style={[styles.meta, { color: c.inkMuted }]}>
                  {item.payer_phone} · {item.user_email ?? '—'}
                  {item.pnr ? ` · ${item.pnr}` : ''}
                </Text>
                {item.failure_reason ? (
                  <Text style={[styles.meta, { color: c.critical }]}>{item.failure_reason}</Text>
                ) : null}
                <Text style={[styles.when, { color: c.inkFaint }]}>
                  {formatRelative(new Date(item.created_at), lang)}
                  {item.provider_ref ? ` · ${item.provider_ref}` : ''}
                </Text>
              </Card>
            );
            return item.booking_id ? (
              <Pressable
                onPress={() => router.push({ pathname: '/booking/[bookingId]', params: { bookingId: item.booking_id! } })}
                accessibilityRole="button">
                {body}
              </Pressable>
            ) : (
              body
            );
          }}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  filters: { borderBottomWidth: StyleSheet.hairlineWidth },
  chips: { gap: Spacing.sm, padding: Spacing.md, paddingHorizontal: Spacing.lg },
  list: { padding: Spacing.lg, gap: Spacing.md, flexGrow: 1 },
  card: { gap: 4, marginHorizontal: 0 },
  head: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  spacer: { flex: 1 },
  amount: { fontSize: FontSize.md, fontFamily: Fonts.monoBold },
  meta: { fontSize: FontSize.sm, fontFamily: Fonts.body },
  when: { fontSize: FontSize.xs, fontFamily: Fonts.body },
});
