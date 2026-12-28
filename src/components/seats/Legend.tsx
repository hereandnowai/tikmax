import { StyleSheet, Text, View } from 'react-native';

import { FontSize, Fonts, Spacing } from '@/constants/theme';
import { useTheme } from '@/constants/useTheme';
import { useT } from '@/i18n/useT';

export function Legend() {
  const { c } = useTheme();
  const { t } = useT();

  const items = [
    { label: t('seats.legendAvailable'), bg: c.seatAvailable, border: c.seatBorder },
    { label: t('seats.legendTaken'), bg: c.seatTaken, border: c.seatTaken },
    { label: t('seats.legendLadies'), bg: c.seatLadiesFill, border: c.seatLadies },
    { label: t('seats.legendSelected'), bg: c.seatSelected, border: c.seatSelected },
  ];

  return (
    <View style={[styles.row, { backgroundColor: c.surface, borderBottomColor: c.rule }]}>
      {items.map((item) => (
        <View key={item.label} style={styles.item}>
          <View style={[styles.swatch, { backgroundColor: item.bg, borderColor: item.border }]} />
          <Text style={[styles.label, { color: c.inkMuted }]}>{item.label}</Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    flexWrap: 'wrap',
    gap: Spacing.sm,
    paddingVertical: Spacing.sm,
    paddingHorizontal: Spacing.lg,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  item: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  swatch: { width: 16, height: 16, borderRadius: 4, borderWidth: 1.5 },
  label: { fontSize: FontSize.xs, fontFamily: Fonts.body },
});
