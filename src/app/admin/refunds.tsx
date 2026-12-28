import { router } from 'expo-router';
import { useState } from 'react';
import { FlatList, StyleSheet, Text, View } from 'react-native';

import { RoleGuard } from '@/components/portal/RoleGuard';
import { Banner } from '@/components/ui/Banner';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { Field } from '@/components/ui/Field';
import { Pill } from '@/components/ui/Pill';
import { Loading } from '@/components/ui/Screen';
import { Segmented } from '@/components/ui/Segmented';
import { Sheet } from '@/components/ui/Sheet';
import { WALLET_LABEL, countryOrDefault } from '@/constants/geography';
import { FontSize, Fonts, Spacing } from '@/constants/theme';
import { useTheme } from '@/constants/useTheme';
import { formatRelative } from '@/i18n';
import { useT } from '@/i18n/useT';
import { showAlert } from '@/lib/dialog';
import { errorMessage } from '@/lib/errors';
import { useAdminRefunds, useProcessRefund } from '@/lib/queries';
import type { AdminRefundRow, RefundStatus } from '@/types/domain';

type Tab = 'PENDING' | 'FAILED' | 'PROCESSED';

/**
 * Money owed back to travellers.
 *
 * A cancellation creates the obligation; this is where it is discharged. Until
 * the mobile-money provider is integrated the transfer itself is made by hand,
 * and the admin records the provider's reference here — which is what the
 * traveller is shown, and what they quote if the money never arrives.
 */
export default function AdminRefundsScreen() {
  return (
    <RoleGuard allow={['ADMIN']}>
      <Refunds />
    </RoleGuard>
  );
}

function Refunds() {
  const { c } = useTheme();
  const { t, lang, moneyIn } = useT();
  const [tab, setTab] = useState<Tab>('PENDING');
  const { data, isLoading, refetch, isRefetching } = useAdminRefunds(tab as RefundStatus, true);
  const process = useProcessRefund();
  const [target, setTarget] = useState<AdminRefundRow | null>(null);
  const [reference, setReference] = useState('');

  async function record(success: boolean) {
    if (!target) return;
    try {
      await process.mutateAsync({ bookingId: target.booking_id, success, reference: reference.trim() });
      setTarget(null);
      setReference('');
    } catch (e) {
      showAlert(t('error.title'), errorMessage(e, lang));
    }
  }

  const walletName = (code: string | null) => {
    if (!code) return '—';
    const label = WALLET_LABEL[code as keyof typeof WALLET_LABEL] ?? code;
    return label.startsWith('wallet.') ? t(label as 'wallet.cash') : label;
  };

  return (
    <View style={[styles.root, { backgroundColor: c.canvas }]}>
      <Segmented
        options={[
          { key: 'PENDING', label: t('refund.PENDING') },
          { key: 'FAILED', label: t('refund.FAILED') },
          { key: 'PROCESSED', label: t('refund.PROCESSED') },
        ]}
        value={tab}
        onChange={setTab}
      />
      {isLoading ? (
        <Loading />
      ) : (
        <FlatList
          data={data ?? []}
          keyExtractor={(r) => r.booking_id}
          contentContainerStyle={styles.list}
          refreshing={isRefetching}
          onRefresh={refetch}
          ListEmptyComponent={<EmptyState icon="cash-outline" title={t('common.empty')} />}
          renderItem={({ item }) => {
            const dial = countryOrDefault(item.country_code).dialCode;
            return (
              <Card style={styles.card}>
                <View style={styles.head}>
                  <Text style={[styles.pnr, { color: c.ink }]}>{item.pnr}</Text>
                  <Pill
                    label={t(`refund.${item.refund_status}` as 'refund.PENDING')}
                    tone={item.refund_status === 'PROCESSED' ? 'success' : item.refund_status === 'FAILED' ? 'critical' : 'warning'}
                  />
                  <View style={styles.spacer} />
                  <Text style={[styles.amount, { color: c.ink }]}>{moneyIn(item.refund_amount, item.currency)}</Text>
                </View>
                <Text style={[styles.meta, { color: c.inkBody }]}>
                  {t('admin.refundTo', { wallet: walletName(item.payment_wallet), phone: `${dial} ${item.payment_phone ?? item.contact_phone}` })}
                </Text>
                <Text style={[styles.meta, { color: c.inkMuted }]}>
                  {item.operator_name ?? '—'} · {item.refund_percent ?? 0} % · {item.user_email ?? '—'}
                </Text>
                <Text style={[styles.when, { color: c.inkFaint }]}>
                  {formatRelative(new Date(item.cancelled_at), lang)}
                  {item.refund_reference ? ` · ${item.refund_reference}` : ''}
                </Text>
                <View style={styles.actions}>
                  <Button
                    title={t('admin.openTicket')}
                    variant="ghost"
                    size="sm"
                    onPress={() => router.push({ pathname: '/booking/[bookingId]', params: { bookingId: item.booking_id } })}
                  />
                  {item.refund_status !== 'PROCESSED' ? (
                    <Button
                      title={t('admin.processRefund')}
                      size="sm"
                      onPress={() => {
                        setReference('');
                        setTarget(item);
                      }}
                    />
                  ) : null}
                </View>
              </Card>
            );
          }}
        />
      )}

      <Sheet
        visible={!!target}
        title={t('admin.processRefund')}
        onClose={() => setTarget(null)}
        footer={
          <View style={styles.sheetActions}>
            <Button
              title={t('admin.refundFailed')}
              variant="danger"
              onPress={() => record(false)}
              disabled={!reference.trim()}
              loading={process.isPending}
              style={styles.flex}
            />
            <Button
              title={t('admin.refundSuccess')}
              onPress={() => record(true)}
              disabled={!reference.trim()}
              loading={process.isPending}
              style={styles.flex}
            />
          </View>
        }>
        {target ? (
          <>
            <Banner
              tone="info"
              title={`${target.pnr} · ${moneyIn(target.refund_amount, target.currency)}`}
              message={t('admin.refundTo', {
                wallet: walletName(target.payment_wallet),
                phone: `${countryOrDefault(target.country_code).dialCode} ${target.payment_phone ?? target.contact_phone}`,
              })}
            />
            <Field
              label={t('admin.refundReference')}
              value={reference}
              onChangeText={setReference}
              autoCapitalize="characters"
              autoCorrect={false}
              mono
            />
          </>
        ) : null}
      </Sheet>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  list: { padding: Spacing.lg, gap: Spacing.md, flexGrow: 1 },
  card: { gap: 4, marginHorizontal: 0 },
  head: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  spacer: { flex: 1 },
  pnr: { fontSize: FontSize.md, fontFamily: Fonts.monoBold, letterSpacing: 1 },
  amount: { fontSize: FontSize.md, fontFamily: Fonts.monoBold },
  meta: { fontSize: FontSize.sm, fontFamily: Fonts.body },
  when: { fontSize: FontSize.xs, fontFamily: Fonts.body },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: Spacing.sm, marginTop: 4 },
  sheetActions: { flexDirection: 'row', gap: Spacing.sm },
  flex: { flex: 1 },
});
