import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, Text, View } from 'react-native';

import { Card } from '@/components/ui/Card';
import { FontSize, Fonts, LineHeight, Spacing } from '@/constants/theme';
import { useTheme } from '@/constants/useTheme';
import { useT } from '@/i18n/useT';
import { DEFAULT_REFUND_TIERS, type RefundTier } from '@/lib/refund';

/**
 * The cancellation terms, in words, before the traveller pays and on the
 * ticket afterwards. Always ends with the "no refund below" line: the absence
 * of a refund is the part people argue about later, so it is spelled out.
 */
export function RefundPolicyCard({ tiers }: { tiers: RefundTier[] | null | undefined }) {
  const { c } = useTheme();
  const { t } = useT();
  const sorted = [...(tiers?.length ? tiers : DEFAULT_REFUND_TIERS)].sort((a, b) => b.hours - a.hours);
  const last = sorted[sorted.length - 1];

  return (
    <Card style={styles.card}>
      <View style={styles.header}>
        <Ionicons name="shield-checkmark-outline" size={18} color={c.primary} />
        <Text style={[styles.title, { color: c.ink }]}>{t('policy.title')}</Text>
      </View>
      {sorted.map((tier) => (
        <Text key={tier.hours} style={[styles.line, { color: c.inkBody }]}>
          • {t('policy.tier', { hours: tier.hours, percent: tier.percent })}
        </Text>
      ))}
      {last && last.percent > 0 ? (
        <Text style={[styles.line, { color: c.inkBody }]}>• {t('policy.none', { hours: last.hours })}</Text>
      ) : null}
      <Text style={[styles.note, { color: c.inkFaint }]}>{t('policy.note')}</Text>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: Spacing.xs, marginHorizontal: 0 },
  header: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, marginBottom: 2 },
  title: { fontSize: FontSize.md, fontFamily: Fonts.display },
  line: { fontSize: FontSize.sm, lineHeight: LineHeight.sm, fontFamily: Fonts.body },
  note: { fontSize: FontSize.xs, lineHeight: LineHeight.xs, fontFamily: Fonts.body, marginTop: 4 },
});
