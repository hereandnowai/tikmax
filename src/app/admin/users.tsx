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
import { getCountry } from '@/constants/geography';
import { FontSize, Fonts, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/constants/useTheme';
import { useT } from '@/i18n/useT';
import { useSession } from '@/lib/auth';
import { showAlert } from '@/lib/dialog';
import { errorMessage } from '@/lib/errors';
import { useAdminUsers, useSetUserRole } from '@/lib/queries';
import type { AdminUser, UserRole } from '@/types/domain';

type Tab = 'ALL' | UserRole;

export default function AdminUsersScreen() {
  return (
    <RoleGuard allow={['ADMIN']}>
      <Users />
    </RoleGuard>
  );
}

function Users() {
  const { c } = useTheme();
  const { t, lang, dateShort } = useT();
  const session = useSession();
  const [tab, setTab] = useState<Tab>('ALL');
  const [query, setQuery] = useState('');
  const { data, isLoading } = useAdminUsers(query, tab === 'ALL' ? null : tab, true);
  const setRole = useSetUserRole();
  const [detail, setDetail] = useState<AdminUser | null>(null);

  async function changeRole(role: UserRole) {
    if (!detail) return;
    try {
      await setRole.mutateAsync({ userId: detail.id, role });
      setDetail({ ...detail, role });
    } catch (e) {
      showAlert(t('error.title'), errorMessage(e, lang));
    }
  }

  return (
    <View style={[styles.root, { backgroundColor: c.canvas }]}>
      <Segmented
        options={[
          { key: 'ALL', label: t('common.all') },
          { key: 'PASSENGER', label: t('role.passenger') },
          { key: 'OPERATOR', label: t('role.operator') },
          { key: 'ADMIN', label: t('role.admin') },
        ]}
        value={tab}
        onChange={setTab}
      />

      <View style={styles.searchWrap}>
        <Field label={t('admin.searchUsers')} value={query} onChangeText={setQuery} autoCapitalize="none" />
      </View>

      {isLoading ? (
        <Loading />
      ) : (
        <FlatList
          data={data ?? []}
          keyExtractor={(x) => x.id}
          contentContainerStyle={styles.list}
          ListEmptyComponent={<EmptyState icon="people-outline" title={t('common.empty')} />}
          renderItem={({ item }) => (
            <Pressable onPress={() => setDetail(item)} accessibilityRole="button">
              <Card style={styles.card}>
                <View style={styles.cardHeader}>
                  <View style={styles.cardText}>
                    <Text numberOfLines={1} style={[styles.name, { color: c.ink }]}>
                      {item.full_name ?? item.email ?? item.id.slice(0, 8)}
                    </Text>
                    <Text numberOfLines={1} style={[styles.meta, { color: c.inkMuted }]}>
                      {item.email ?? '—'}
                    </Text>
                  </View>
                  <RolePill role={item.role} />
                </View>
                <Text style={[styles.meta, { color: c.inkFaint }]}>
                  {getCountry(item.country_code ?? '')?.flag ?? ''} {item.bookings} ·{' '}
                  {dateShort(item.created_at.slice(0, 10))}
                  {item.operator_name ? ` · ${item.operator_name}` : ''}
                </Text>
              </Card>
            </Pressable>
          )}
        />
      )}

      <Sheet
        visible={!!detail}
        title={detail?.full_name ?? detail?.email ?? ''}
        onClose={() => setDetail(null)}>
        {detail ? (
          <>
            <Row label={t('auth.email')} value={detail.email ?? '—'} />
            <Row label={t('account.phone')} value={detail.phone ?? '—'} mono />
            <Row label={t('auth.country')} value={detail.country_code ?? '—'} />
            <Row label={t('bookings.title')} value={String(detail.bookings)} mono />
            {detail.operator_name ? <Row label={t('role.operator')} value={detail.operator_name} /> : null}
            <Row label={t('admin.userRole')} value={t(`role.${detail.role.toLowerCase()}` as 'role.passenger')} />

            {/* An administrator cannot change their own role: the server
                refuses it, so that the last admin cannot lock themselves out. */}
            {detail.id === session?.user.id ? (
              <Text style={[styles.note, { color: c.inkFaint }]}>{t('error.forbidden')}</Text>
            ) : detail.role === 'ADMIN' ? (
              <Button
                title={t('admin.revokeAdmin')}
                variant="danger"
                onPress={() => changeRole(detail.operator_name ? 'OPERATOR' : 'PASSENGER')}
                loading={setRole.isPending}
                block
              />
            ) : (
              <Button
                title={t('admin.grantAdmin')}
                onPress={() => changeRole('ADMIN')}
                loading={setRole.isPending}
                block
              />
            )}
          </>
        ) : null}
      </Sheet>
    </View>
  );
}

function RolePill({ role }: { role: UserRole }) {
  const { c } = useTheme();
  const { t } = useT();
  const tone = {
    ADMIN: { fg: c.accentViolet, bg: c.primaryFill },
    OPERATOR: { fg: c.primary, bg: c.primaryFill },
    PASSENGER: { fg: c.inkMuted, bg: c.sectionFill },
  }[role];
  return (
    <View style={[styles.pill, { backgroundColor: tone.bg }]}>
      <Text style={[styles.pillText, { color: tone.fg }]}>
        {t(`role.${role.toLowerCase()}` as 'role.passenger')}
      </Text>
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
  name: { fontSize: FontSize.md, fontFamily: Fonts.bodyBold },
  meta: { fontSize: FontSize.xs, fontFamily: Fonts.body },
  pill: { paddingHorizontal: 9, paddingVertical: 3, borderRadius: Radius.sm },
  pillText: { fontSize: FontSize.xs, fontFamily: Fonts.bodyBold },
  detailRow: { flexDirection: 'row', justifyContent: 'space-between', gap: Spacing.md },
  detailLabel: { flex: 1, fontSize: FontSize.sm, fontFamily: Fonts.body },
  detailValue: { flex: 1, fontSize: FontSize.sm, textAlign: 'right' },
  note: { fontSize: FontSize.xs, fontFamily: Fonts.body, textAlign: 'center' },
});
