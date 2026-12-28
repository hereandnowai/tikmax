import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text } from 'react-native';

import { FontSize, Fonts, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/constants/useTheme';

export function Chip({
  label,
  selected,
  onPress,
  icon,
}: {
  label: string;
  selected?: boolean;
  onPress?: () => void;
  icon?: keyof typeof Ionicons.glyphMap;
}) {
  const { c } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: !!selected }}
      style={({ pressed }) => [
        styles.chip,
        {
          borderColor: selected ? c.primary : c.rule,
          backgroundColor: selected ? c.primaryFill : c.surface,
        },
        pressed && { opacity: 0.8 },
      ]}>
      {icon ? <Ionicons name={icon} size={14} color={selected ? c.primary : c.inkMuted} /> : null}
      <Text style={[styles.label, { color: selected ? c.primary : c.inkMuted }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: Spacing.md,
    paddingVertical: 9,
    borderRadius: Radius.pill,
    borderWidth: 1,
  },
  label: { fontSize: FontSize.sm, fontFamily: Fonts.bodyMedium },
});
