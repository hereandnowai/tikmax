import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, Text, View } from 'react-native';

import { FontSize, Fonts, LineHeight, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/constants/useTheme';

export type BannerTone = 'info' | 'success' | 'warning' | 'critical';

const ICONS: Record<BannerTone, keyof typeof Ionicons.glyphMap> = {
  info: 'information-circle',
  success: 'checkmark-circle',
  warning: 'alert-circle',
  critical: 'close-circle',
};

/**
 * A standing message about the state of something — an operator awaiting
 * vetting, a suspended company, a cross-border ID requirement. Not for
 * transient feedback; that is what a dialog is for.
 */
export function Banner({
  tone = 'info',
  title,
  message,
  children,
}: {
  tone?: BannerTone;
  title?: string;
  message: string;
  children?: React.ReactNode;
}) {
  const { c } = useTheme();
  const palette = {
    info: { fg: c.primary, bg: c.primaryFill },
    success: { fg: c.success, bg: c.successFill },
    warning: { fg: c.warning, bg: c.warningFill },
    critical: { fg: c.critical, bg: c.criticalFill },
  }[tone];

  return (
    <View
      accessibilityRole="alert"
      style={[styles.wrap, { backgroundColor: palette.bg, borderColor: palette.fg }]}>
      <Ionicons name={ICONS[tone]} size={20} color={palette.fg} />
      <View style={styles.body}>
        {title ? <Text style={[styles.title, { color: palette.fg }]}>{title}</Text> : null}
        <Text style={[styles.message, { color: c.inkBody }]}>{message}</Text>
        {children}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flexDirection: 'row',
    gap: Spacing.md,
    padding: Spacing.md,
    borderRadius: Radius.md,
    borderLeftWidth: 3,
    alignItems: 'flex-start',
  },
  body: { flex: 1, gap: 4 },
  title: { fontSize: FontSize.sm, fontFamily: Fonts.bodyBold },
  message: { fontSize: FontSize.sm, lineHeight: LineHeight.sm, fontFamily: Fonts.body },
});
