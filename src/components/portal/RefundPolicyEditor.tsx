import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { RefundPolicyCard } from '@/components/booking/RefundPolicyCard';
import { Button } from '@/components/ui/Button';
import { Field } from '@/components/ui/Field';
import { FontSize, Fonts, HIT_SLOP, LineHeight, Spacing } from '@/constants/theme';
import { useTheme } from '@/constants/useTheme';
import { useT } from '@/i18n/useT';
import { validateRefundTiers, type RefundTier } from '@/lib/refund';

interface Row {
  hours: string;
  percent: string;
}

/**
 * Edit a cancellation policy as a short list of tiers, with the traveller's
 * wording rendered live underneath — the operator sees exactly the sentence a
 * passenger will read before paying.
 *
 * Validation mirrors the server's; the server checks again regardless.
 */
export function RefundPolicyEditor({
  initial,
  onSave,
  saving,
  secondaryAction,
}: {
  initial: RefundTier[];
  onSave: (tiers: RefundTier[]) => void;
  saving: boolean;
  secondaryAction?: React.ReactNode;
}) {
  const { c } = useTheme();
  const { t } = useT();
  const [rows, setRows] = useState<Row[]>(
    initial.map((tier) => ({ hours: String(tier.hours), percent: String(tier.percent) })),
  );

  const parsed = rows.map((r) => ({ hours: Number(r.hours), percent: Number(r.percent) }));
  const valid = rows.every((r) => r.hours !== '' && r.percent !== '') ? validateRefundTiers(parsed) : null;

  function update(i: number, patch: Partial<Row>) {
    setRows((current) => current.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  }

  return (
    <View style={styles.root}>
      {rows.map((row, i) => (
        <View key={i} style={styles.row}>
          <View style={styles.field}>
            <Field
              label={t('op.tierHours')}
              value={row.hours}
              onChangeText={(v) => update(i, { hours: v.replace(/[^0-9]/g, '') })}
              keyboardType="number-pad"
              maxLength={3}
              mono
            />
          </View>
          <View style={styles.field}>
            <Field
              label={t('op.tierPercent')}
              value={row.percent}
              onChangeText={(v) => update(i, { percent: v.replace(/[^0-9]/g, '') })}
              keyboardType="number-pad"
              maxLength={3}
              mono
            />
          </View>
          <Pressable
            onPress={() => setRows((current) => current.filter((_r, j) => j !== i))}
            disabled={rows.length <= 1}
            hitSlop={HIT_SLOP}
            accessibilityRole="button"
            accessibilityLabel={t('common.delete')}
            style={[styles.remove, rows.length <= 1 && { opacity: 0.3 }]}>
            <Ionicons name="trash-outline" size={20} color={c.critical} />
          </Pressable>
        </View>
      ))}

      {rows.length < 5 ? (
        <Button
          title={t('op.addTier')}
          icon="add"
          variant="ghost"
          size="sm"
          onPress={() => setRows((current) => [...current, { hours: '', percent: '' }])}
        />
      ) : null}

      {valid ? (
        <RefundPolicyCard tiers={valid} />
      ) : (
        <Text style={[styles.error, { color: c.critical }]}>{t('op.policyInvalid')}</Text>
      )}

      <Button title={t('common.save')} onPress={() => valid && onSave(valid)} disabled={!valid} loading={saving} block />
      {secondaryAction}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: Spacing.md },
  row: { flexDirection: 'row', alignItems: 'flex-end', gap: Spacing.sm },
  field: { flex: 1 },
  remove: { paddingBottom: 14, paddingHorizontal: 4 },
  error: { fontSize: FontSize.sm, lineHeight: LineHeight.sm, fontFamily: Fonts.body },
});
