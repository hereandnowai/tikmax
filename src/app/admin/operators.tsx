import { useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';

import { RoleGuard } from '@/components/portal/RoleGuard';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { Field } from '@/components/ui/Field';
import { Loading } from '@/components/ui/Screen';
import { Segmented } from '@/components/ui/Segmented';
import { Sheet } from '@/components/ui/Sheet';
import { WALLET_LABEL, getCountry } from '@/constants/geography';
import { FontSize, Fonts, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/constants/useTheme';
import { useT } from '@/i18n/useT';
import { showAlert } from '@/lib/dialog';
import { errorMessage } from '@/lib/errors';
import { useAdminOperators, useReviewOperator, useSetCommission } from '@/lib/queries';
import type { AdminOperator, OperatorStatus } from '@/types/domain';

type Tab = 'PENDING' | 'APPROVED' | 'SUSPENDED' | 'ALL';

/**
 * Vetting coach companies.
 *
 * This is the gate the whole marketplace hangs on: until an administrator
 * approves a company here, none of its routes appear in a search and none of
 * its seats can be sold. Rejection and suspension both require a written
 * reason, which the server enforces and the audit log keeps.
 */
export default function AdminOperatorsScreen() {
  return (
    <RoleGuard allow={['ADMIN']}>
      <Operators />
    </RoleGuard>
  );
}

function Operators() {
  const { c } = useTheme();
  const { t, lang, dateShort } = useT();
  const [tab, setTab] = useState<Tab>('PENDING');
  const [query, setQuery] = useState('');
  const status: OperatorStatus | null = tab === 'ALL' ? null : tab;
  const { data, isLoading } = useAdminOperators(status, query, true);
  const review = useReviewOperator();
  const commission = useSetCommission();

  const [detail, setDetail] = useState<AdminOperator | null>(null);
  const [reason, setReason] = useState('');
  const [rate, setRate] = useState('');

  function close() {
    setDetail(null);
    setReason('');
    setRate('');
  }

  async function decide(decision: 'APPROVE' | 'REJECT' | 'SUSPEND' | 'REINSTATE') {
    if (!detail) return;
    if ((decision === 'REJECT' || decision === 'SUSPEND') && reason.trim().length < 4) {
      showAlert(t('error.title'), decision === 'REJECT' ? t('admin.rejectReason') : t('admin.suspendReason'));
      return;
    }
    try {
      await review.mutateAsync({ operatorId: detail.id, decision, note: reason.trim() || undefined });
      showAlert(
        t(
          decision === 'APPROVE'
            ? 'admin.approved'
            : decision === 'REJECT'
              ? 'admin.rejected'
              : decision === 'SUSPEND'
                ? 'admin.suspended'
                : 'admin.reinstated',
        ),
        detail.name,
      );
      close();
    } catch (e) {
      showAlert(t('error.title'), errorMessage(e, lang));
    }
  }

  async function saveCommission() {
    if (!detail) return;
    const value = Number(rate);
    if (!(value >= 0 && value <= 50)) return showAlert(t('error.title'), t('admin.commissionRate'));
    try {
      await commission.mutateAsync({ operatorId: detail.id, rate: value });
      setDetail({ ...detail, commission_rate: value });
      setRate('');
    } catch (e) {
      showAlert(t('error.title'), errorMessage(e, lang));
    }
  }

  return (
    <View style={[styles.root, { backgroundColor: c.canvas }]}>
      <Segmented
        options={[
          { key: 'PENDING', label: t('op.statusPending') },
          { key: 'APPROVED', label: t('op.statusApproved') },
          { key: 'SUSPENDED', label: t('op.statusSuspended') },
          { key: 'ALL', label: t('common.all') },
        ]}
        value={tab}
        onChange={setTab}
      />

      <View style={styles.searchWrap}>
        <Field label={t('admin.searchOperators')} value={query} onChangeText={setQuery} autoCapitalize="none" />
      </View>

      {isLoading ? (
        <Loading />
      ) : (
        <FlatList
          data={data ?? []}
          keyExtractor={(x) => String(x.id)}
          contentContainerStyle={styles.list}
          ListEmptyComponent={<EmptyState icon="business-outline" title={t('admin.noPending')} />}
          renderItem={({ item }) => (
            <Pressable onPress={() => setDetail(item)} accessibilityRole="button">
              <Card style={styles.card}>
                <View style={styles.cardHeader}>
                  <View style={styles.cardText}>
                    <Text numberOfLines={1} style={[styles.name, { color: c.ink }]}>
                      {item.name}
                    </Text>
                    <Text numberOfLines={1} style={[styles.meta, { color: c.inkMuted }]}>
                      {getCountry(item.country_code)?.flag} {item.legal_name ?? '—'}
                    </Text>
                  </View>
                  <StatusPill status={item.status} />
                </View>
                <Text style={[styles.meta, { color: c.inkFaint }]}>
                  {item.bus_count} · {item.trip_count} · {item.commission_rate}% ·{' '}
                  {dateShort(item.created_at.slice(0, 10))}
                </Text>
              </Card>
            </Pressable>
          )}
        />
      )}

      <Sheet visible={!!detail} title={detail?.name ?? ''} onClose={close}>
        {detail ? (
          <>
            <Row label={t('op.legalName')} value={detail.legal_name ?? '—'} />
            <Row label={t('auth.country')} value={`${getCountry(detail.country_code)?.flag ?? ''} ${detail.country_code}`} />
            <Row label={t('op.registrationNumber')} value={detail.registration_number ?? '—'} mono />
            <Row label={t('op.taxId')} value={detail.tax_id ?? '—'} mono />
            <Row label={t('op.transportLicence')} value={detail.transport_licence ?? '—'} mono />
            <Row label={t('op.contactName')} value={detail.contact_name ?? '—'} />
            <Row label={t('op.contactPhone')} value={detail.contact_phone ?? '—'} mono />
            <Row label={t('op.contactEmail')} value={detail.contact_email ?? detail.owner_email ?? '—'} />
            <Row
              label={t('op.payoutWallet')}
              value={
                detail.payout_wallet
                  ? `${WALLET_LABEL[detail.payout_wallet]} · ${detail.payout_number ?? '—'}`
                  : '—'
              }
              mono
            />
            <Row label={t('op.fleet')} value={`${detail.bus_count} · ${detail.trip_count} ${t('op.trips')}`} />
            <Row label={t('admin.bookingsToday')} value={`${detail.bookings_30d} · 30 j`} />
            {detail.review_note ? <Row label={t('admin.rejectReason')} value={detail.review_note} /> : null}

            <View style={[styles.divider, { backgroundColor: c.rule }]} />

            <Field
              label={`${t('admin.commissionRate')} (${detail.commission_rate}%)`}
              value={rate}
              onChangeText={(v) => setRate(v.replace(/[^0-9.]/g, ''))}
              keyboardType="decimal-pad"
              mono
              maxLength={5}
            />
            <Button
              title={t('admin.setCommission')}
              variant="secondary"
              onPress={saveCommission}
              loading={commission.isPending}
              disabled={!rate}
              block
            />

            <View style={[styles.divider, { backgroundColor: c.rule }]} />

            {detail.status === 'PENDING' || detail.status === 'DRAFT' ? (
              <>
                <Field
                  label={`${t('admin.rejectReason')} (${t('common.optional')})`}
                  value={reason}
                  onChangeText={setReason}
                  multiline
                />
                <Button title={t('admin.approve')} onPress={() => decide('APPROVE')} loading={review.isPending} block />
                <Button title={t('admin.reject')} variant="danger" onPress={() => decide('REJECT')} block />
              </>
            ) : detail.status === 'APPROVED' ? (
              <>
                <Field label={t('admin.suspendReason')} value={reason} onChangeText={setReason} multiline />
                <Button title={t('admin.suspend')} variant="danger" onPress={() => decide('SUSPEND')} loading={review.isPending} block />
              </>
            ) : (
              <Button title={t('admin.reinstate')} onPress={() => decide('REINSTATE')} loading={review.isPending} block />
            )}
          </>
        ) : null}
      </Sheet>
    </View>
  );
}

function StatusPill({ status }: { status: OperatorStatus }) {
  const { c } = useTheme();
  const { t } = useT();
  const tone = {
    APPROVED: { fg: c.success, bg: c.successFill, key: 'op.statusApproved' as const },
    PENDING: { fg: c.warning, bg: c.warningFill, key: 'op.statusPending' as const },
    DRAFT: { fg: c.inkMuted, bg: c.sectionFill, key: 'op.statusDraft' as const },
    REJECTED: { fg: c.critical, bg: c.criticalFill, key: 'op.statusRejected' as const },
    SUSPENDED: { fg: c.critical, bg: c.criticalFill, key: 'op.statusSuspended' as const },
  }[status];

  return (
    <View style={[styles.pill, { backgroundColor: tone.bg }]}>
      <Text style={[styles.pillText, { color: tone.fg }]}>{t(tone.key)}</Text>
    </View>
  );
}

function Row({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  const { c } = useTheme();
  return (
    <View style={styles.detailRow}>
      <Text style={[styles.detailLabel, { color: c.inkMuted }]}>{label}</Text>
      <Text style={[styles.detailValue, { color: c.ink, fontFamily: mono ? Fonts.mono : Fonts.bodySemiBold }]}>
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  searchWrap: { padding: Spacing.lg, paddingBottom: 0 },
  list: { padding: Spacing.lg, gap: Spacing.md, flexGrow: 1 },
  card: { gap: Spacing.sm, marginHorizontal: 0 },
  cardHeader: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  cardText: { flex: 1, gap: 2 },
  name: { fontSize: FontSize.md, fontFamily: Fonts.display },
  meta: { fontSize: FontSize.xs, fontFamily: Fonts.body },
  pill: { paddingHorizontal: 9, paddingVertical: 3, borderRadius: Radius.sm },
  pillText: { fontSize: FontSize.xs, fontFamily: Fonts.bodyBold },
  detailRow: { flexDirection: 'row', justifyContent: 'space-between', gap: Spacing.md },
  detailLabel: { flex: 1, fontSize: FontSize.sm, fontFamily: Fonts.body },
  detailValue: { flex: 1, fontSize: FontSize.sm, textAlign: 'right' },
  divider: { height: StyleSheet.hairlineWidth, marginVertical: Spacing.xs },
});
