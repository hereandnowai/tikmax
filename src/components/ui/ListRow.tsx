import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { FontSize, Fonts, MIN_TAP, Spacing } from '@/constants/theme';
import { useTheme } from '@/constants/useTheme';

export function ListRow({
  icon,
  label,
  value,
  onPress,
  tone,
  last,
}: {
  icon?: keyof typeof Ionicons.glyphMap;
  label: string;
  value?: string;
  onPress?: () => void;
  tone?: 'default' | 'critical';
  last?: boolean;
}) {
  const { c } = useTheme();
  const fg = tone === 'critical' ? c.critical : c.ink;

  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      style={({ pressed }) => [
        styles.row,
        { borderBottomColor: c.rule, borderBottomWidth: last ? 0 : StyleSheet.hairlineWidth },
        pressed && onPress && { backgroundColor: c.sectionFill },
      ]}>
      {icon ? <Ionicons name={icon} size={20} color={tone === 'critical' ? c.critical : c.inkMuted} /> : null}
      <View style={styles.body}>
        <Text style={[styles.label, { color: c.inkMuted }]}>{label}</Text>
        {value ? (
          <Text numberOfLines={1} style={[styles.value, { color: fg }]}>
            {value}
          </Text>
        ) : null}
      </View>
      {onPress ? <Ionicons name="chevron-forward" size={18} color={c.inkFaint} /> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    minHeight: MIN_TAP + 14,
    paddingVertical: Spacing.md,
    paddingHorizontal: Spacing.lg,
  },
  body: { flex: 1, gap: 2 },
  label: { fontSize: FontSize.xs, fontFamily: Fonts.body },
  value: { fontSize: FontSize.md, fontFamily: Fonts.bodySemiBold },
});
