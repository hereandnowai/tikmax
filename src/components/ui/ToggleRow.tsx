import { Pressable, StyleSheet, Switch, Text, View } from 'react-native';

import { FontSize, Fonts, LineHeight, MIN_TAP, Spacing } from '@/constants/theme';
import { useTheme } from '@/constants/useTheme';

export function ToggleRow({
  label,
  hint,
  value,
  onChange,
  disabled,
}: {
  label: string;
  hint?: string;
  value: boolean;
  onChange: (next: boolean) => void;
  disabled?: boolean;
}) {
  const { c } = useTheme();
  return (
    <Pressable
      onPress={() => !disabled && onChange(!value)}
      accessibilityRole="switch"
      accessibilityState={{ checked: value, disabled: !!disabled }}
      style={[styles.row, { borderBottomColor: c.rule }, disabled && { opacity: 0.5 }]}>
      <View style={styles.body}>
        <Text style={[styles.label, { color: c.ink }]}>{label}</Text>
        {hint ? <Text style={[styles.hint, { color: c.inkMuted }]}>{hint}</Text> : null}
      </View>
      <Switch
        value={value}
        onValueChange={onChange}
        disabled={disabled}
        trackColor={{ false: c.ruleStrong, true: c.primary }}
        thumbColor={c.surface}
      />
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
  label: { fontSize: FontSize.md, fontFamily: Fonts.bodyMedium },
  hint: { fontSize: FontSize.xs, lineHeight: LineHeight.xs, fontFamily: Fonts.body },
});
