import { Ionicons } from '@expo/vector-icons';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import { FontSize, Fonts, MIN_TAP, Radius, Spacing, type Palette } from '@/constants/theme';
import { useTheme } from '@/constants/useTheme';

export type ButtonVariant = 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger';
export type ButtonSize = 'sm' | 'md' | 'lg';

interface Props {
  title: string;
  onPress?: () => void;
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  disabled?: boolean;
  icon?: keyof typeof Ionicons.glyphMap;
  /** Renders full-width; the default in bottom bars. */
  block?: boolean;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
}

const HEIGHT: Record<ButtonSize, number> = { sm: MIN_TAP, md: 50, lg: 56 };

export function Button({
  title,
  onPress,
  variant = 'primary',
  size = 'md',
  loading,
  disabled,
  icon,
  block,
  style,
  accessibilityLabel,
}: Props) {
  const { c } = useTheme();
  const isDisabled = disabled || loading;
  const fill = fills(c)[variant];

  return (
    <Pressable
      onPress={onPress}
      disabled={isDisabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? title}
      accessibilityState={{ disabled: !!isDisabled, busy: !!loading }}
      style={({ pressed }) => [
        styles.base,
        { height: HEIGHT[size], backgroundColor: fill.bg, borderColor: fill.border },
        fill.border !== 'transparent' && styles.bordered,
        block && styles.block,
        isDisabled && styles.disabled,
        pressed && !isDisabled && styles.pressed,
        style,
      ]}>
      {loading ? (
        <ActivityIndicator color={fill.fg} />
      ) : (
        <View style={styles.row}>
          {icon ? <Ionicons name={icon} size={size === 'sm' ? 16 : 18} color={fill.fg} /> : null}
          <Text
            numberOfLines={1}
            style={[styles.label, { color: fill.fg, fontSize: size === 'sm' ? FontSize.sm : FontSize.md }]}>
            {title}
          </Text>
        </View>
      )}
    </Pressable>
  );
}

function fills(c: Palette): Record<ButtonVariant, { bg: string; fg: string; border: string }> {
  return {
    primary: { bg: c.primary, fg: c.onPrimary, border: 'transparent' },
    secondary: { bg: c.primaryFill, fg: c.primary, border: 'transparent' },
    outline: { bg: 'transparent', fg: c.primary, border: c.primary },
    ghost: { bg: 'transparent', fg: c.primary, border: 'transparent' },
    danger: { bg: 'transparent', fg: c.critical, border: c.critical },
  };
}

const styles = StyleSheet.create({
  base: {
    borderRadius: Radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: Spacing.lg,
  },
  bordered: { borderWidth: 1.5 },
  block: { alignSelf: 'stretch' },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  label: { fontFamily: Fonts.bodySemiBold, letterSpacing: 0.1 },
  disabled: { opacity: 0.45 },
  pressed: { opacity: 0.82 },
});
