import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, Text, View } from 'react-native';

import { FontSize, Fonts, Radius } from '@/constants/theme';
import { useTheme } from '@/constants/useTheme';
import { useT } from '@/i18n/useT';

export function RatingPill({ rating }: { rating: number }) {
  const { c } = useTheme();
  const { t } = useT();
  // A company with no ratings yet shows nothing rather than a damning 0.0.
  if (!rating) return null;
  const good = rating >= 4;
  return (
    <View
      accessibilityLabel={t('a11y.rating', { rating: rating.toFixed(1) })}
      style={[styles.pill, { backgroundColor: good ? c.successFill : c.warningFill }]}>
      <Ionicons name="star" size={10} color={good ? c.success : c.warning} />
      <Text style={[styles.text, { color: good ? c.success : c.warning }]}>{rating.toFixed(1)}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: Radius.sm,
  },
  text: { fontSize: FontSize.xs, fontFamily: Fonts.monoBold },
});
