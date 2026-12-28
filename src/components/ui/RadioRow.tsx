import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { FontSize, Fonts, MIN_TAP, Spacing } from '@/constants/theme';
import { useTheme } from '@/constants/useTheme';

export function RadioRow({
  title,
  subtitle,
  trailing,
  selected,
  onPress,
  icon,
  disabled,
}: {
  title: string;
  subtitle?: string;
  trailing?: string;
  selected: boolean;
  onPress: () => void;
  icon?: keyof typeof Ionicons.glyphMap;
  disabled?: boolean;
}) {
  const { c } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="radio"
      accessibilityState={{ selected, disabled: !!disabled }}
      style={({ pressed }) => [
        styles.row,
        { borderBottomColor: c.rule, backgroundColor: selected ? c.primaryFill : c.surface },
        disabled && { opacity: 0.5 },
        pressed && !disabled && { opacity: 0.85 },
      ]}>
      <Ionicons
        name={selected ? 'radio-button-on' : 'radio-button-off'}
        size={22}
        color={selected ? c.primary : c.inkFaint}
      />
      {icon ? <Ionicons name={icon} size={20} color={c.inkMuted} /> : null}
      <View style={styles.body}>
        <Text style={[styles.title, { color: c.ink }]}>{title}</Text>
        {subtitle ? <Text style={[styles.subtitle, { color: c.inkMuted }]}>{subtitle}</Text> : null}
      </View>
      {trailing ? <Text style={[styles.trailing, { color: c.ink }]}>{trailing}</Text> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    minHeight: MIN_TAP + 12,
    paddingVertical: Spacing.md,
    paddingHorizontal: Spacing.lg,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  body: { flex: 1, gap: 2 },
  title: { fontSize: FontSize.md, fontFamily: Fonts.bodySemiBold },
  subtitle: { fontSize: FontSize.sm, fontFamily: Fonts.body },
  trailing: { fontSize: FontSize.md, fontFamily: Fonts.monoBold },
});
