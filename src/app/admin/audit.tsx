import { Ionicons } from '@expo/vector-icons';
import { FlatList, StyleSheet, Text, View } from 'react-native';

import { RoleGuard } from '@/components/portal/RoleGuard';
import { EmptyState } from '@/components/ui/EmptyState';
import { Loading } from '@/components/ui/Screen';
import { FontSize, Fonts, Spacing } from '@/constants/theme';
import { useTheme } from '@/constants/useTheme';
import { formatRelative } from '@/i18n';
import { useT } from '@/i18n/useT';
import { useAuditLog } from '@/lib/queries';
import type { AuditEntry } from '@/types/domain';

/**
 * The audit trail.
 *
 * Append-only by construction: `audit_log` has no insert, update or delete
 * policy for any API role, so these rows can be read by an administrator and
 * written only by the SECURITY DEFINER functions that record them. An admin
 * cannot edit their own trail, which is the whole point of having one.
 */
export default function AuditScreen() {
  return (
    <RoleGuard allow={['ADMIN']}>
      <Audit />
    </RoleGuard>
  );
}

function Audit() {
  const { c } = useTheme();
  const { t, lang } = useT();
  const { data, isLoading, refetch, isRefetching } = useAuditLog(true);

  if (isLoading) return <Loading />;

  return (
    <FlatList
      style={{ backgroundColor: c.canvas }}
      data={data ?? []}
      keyExtractor={(x) => String(x.id)}
      contentContainerStyle={styles.list}
      refreshing={isRefetching}
      onRefresh={refetch}
      ListEmptyComponent={<EmptyState icon="receipt-outline" title={t('admin.auditEmpty')} />}
      renderItem={({ item }) => {
        const tone = actionTone(item.action);
        const colour = tone === 'critical' ? c.critical : tone === 'positive' ? c.success : c.inkMuted;
        return (
          <View style={[styles.row, { borderBottomColor: c.rule }]}>
            <Ionicons name={actionIcon(item.action)} size={18} color={colour} />
            <View style={styles.body}>
              <Text style={[styles.action, { color: c.ink }]}>{item.action}</Text>
              <Text numberOfLines={2} style={[styles.meta, { color: c.inkMuted }]}>
                {t('admin.auditBy', { actor: item.actor })} · {describe(item)}
              </Text>
              <Text style={[styles.when, { color: c.inkFaint }]}>
                {formatRelative(new Date(item.created_at), lang)}
              </Text>
            </View>
          </View>
        );
      }}
    />
  );
}

/** A one-line summary of what the metadata says, without dumping raw JSON. */
function describe(entry: AuditEntry): string {
  const meta = entry.metadata ?? {};
  const parts: string[] = [];
  if (typeof meta.name === 'string') parts.push(meta.name);
  if (typeof meta.pnr === 'string') parts.push(meta.pnr);
  if (typeof meta.email === 'string') parts.push(meta.email);
  if (meta.from != null && meta.to != null) parts.push(`${meta.from} → ${meta.to}`);
  if (typeof meta.note === 'string' && meta.note) parts.push(meta.note);
  if (typeof meta.status === 'string') parts.push(meta.status);
  return parts.length ? parts.join(' · ') : `${entry.entity_type} ${entry.entity_id ?? ''}`.trim();
}

function actionTone(action: string): 'positive' | 'critical' | 'neutral' {
  if (action.includes('approve') || action.includes('reinstate')) return 'positive';
  if (action.includes('processed') || action.includes('restore')) return 'positive';
  if (
    action.includes('reject') ||
    action.includes('suspend') ||
    action.includes('cancel') ||
    action.includes('hide') ||
    action.includes('failed')
  ) {
    return 'critical';
  }
  return 'neutral';
}

function actionIcon(action: string): keyof typeof Ionicons.glyphMap {
  if (action.startsWith('operator')) return 'business-outline';
  if (action.startsWith('bus')) return 'bus-outline';
  if (action.startsWith('trip')) return 'git-branch-outline';
  if (action.startsWith('booking')) return 'ticket-outline';
  if (action.startsWith('user')) return 'person-outline';
  if (action.startsWith('offer')) return 'pricetags-outline';
  if (action.startsWith('review')) return 'star-outline';
  if (action.startsWith('crew')) return 'people-outline';
  if (action.startsWith('refund')) return 'cash-outline';
  if (action.startsWith('broadcast')) return 'megaphone-outline';
  if (action.startsWith('city') || action.startsWith('country')) return 'location-outline';
  if (action.startsWith('setting')) return 'settings-outline';
  return 'ellipse-outline';
}

const styles = StyleSheet.create({
  list: { flexGrow: 1 },
  row: {
    flexDirection: 'row',
    gap: Spacing.md,
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  body: { flex: 1, gap: 2 },
  action: { fontSize: FontSize.sm, fontFamily: Fonts.monoBold },
  meta: { fontSize: FontSize.sm, fontFamily: Fonts.body },
  when: { fontSize: FontSize.xs, fontFamily: Fonts.body },
});
