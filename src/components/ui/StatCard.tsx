import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, Text, View } from 'react-native';

import { FontSize, Fonts, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/constants/useTheme';

/**
 * One headline number on a dashboard.
 *
 * The value is set in the mono face on purpose: a column of figures an
 * operator scans every morning has to line up digit for digit.
 */
export function StatCard({
  label,
  value,
  caption,
  icon,
  tone = 'default',
}: {
  label: string;
  value: string;
  caption?: string;
  icon?: keyof typeof Ionicons.glyphMap;
  tone?: 'default' | 'positive' | 'attention';
}) {
  const { c, shadow } = useTheme();
  const accent = tone === 'positive' ? c.success : tone === 'attention' ? c.warning : c.primary;

  return (
    <View style={[styles.card, { backgroundColor: c.surface, borderColor: c.rule }, shadow.card]}>
      <View style={styles.header}>
        {icon ? <Ionicons name={icon} size={15} color={accent} /> : null}
        <Text numberOfLines={2} style={[styles.label, { color: c.inkMuted }]}>
          {label}
        </Text>
      </View>
      <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} style={[styles.value, { color: c.ink }]}>
        {value}
      </Text>
      {caption ? (
        <Text numberOfLines={1} style={[styles.caption, { color: c.inkFaint }]}>
          {caption}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    flex: 1,
    minWidth: 150,
    borderRadius: Radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    padding: Spacing.md,
    gap: 6,
  },
  header: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  label: { flex: 1, fontSize: FontSize.xs, fontFamily: Fonts.bodyMedium, textTransform: 'uppercase', letterSpacing: 0.4 },
  value: { fontSize: FontSize.xxl, fontFamily: Fonts.monoBold },
  caption: { fontSize: FontSize.xs, fontFamily: Fonts.body },
});
