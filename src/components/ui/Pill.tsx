import { StyleSheet, Text, View } from 'react-native';

import { FontSize, Fonts, Radius } from '@/constants/theme';
import { useTheme } from '@/constants/useTheme';

export type PillTone = 'neutral' | 'primary' | 'success' | 'warning' | 'critical';

/** A short status label: "Effectué", "Expiré", "Masqué". */
export function Pill({ label, tone = 'neutral' }: { label: string; tone?: PillTone }) {
  const { c } = useTheme();
  const colours = {
    neutral: { fg: c.inkMuted, bg: c.sectionFill },
    primary: { fg: c.primary, bg: c.primaryFill },
    success: { fg: c.success, bg: c.successFill },
    warning: { fg: c.warning, bg: c.warningFill },
    critical: { fg: c.critical, bg: c.criticalFill },
  }[tone];
  return (
    <View style={[styles.pill, { backgroundColor: colours.bg }]}>
      <Text numberOfLines={1} style={[styles.text, { color: colours.fg }]}>
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  pill: { paddingHorizontal: 9, paddingVertical: 3, borderRadius: Radius.sm, alignSelf: 'flex-start' },
  text: { fontSize: FontSize.xs, fontFamily: Fonts.bodyBold },
});
