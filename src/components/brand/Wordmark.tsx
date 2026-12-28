import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, Text, View } from 'react-native';

import { BRAND } from '@/constants/brand';
import { Fonts, Radius } from '@/constants/theme';
import { useTheme } from '@/constants/useTheme';

/**
 * The tikmax wordmark: set in the display face, lower case, with a cyan dot
 * standing in for the ticket punch. Kept as a component rather than an image
 * so it stays crisp at any size and recolours with the scheme.
 */
export function Wordmark({
  size = 30,
  onDark = false,
  showIcon = true,
}: {
  size?: number;
  onDark?: boolean;
  showIcon?: boolean;
}) {
  const { c } = useTheme();
  const ink = onDark ? '#FFFFFF' : c.ink;

  return (
    <View style={styles.row} accessibilityRole="header" accessibilityLabel={BRAND.name}>
      {showIcon ? (
        <View style={[styles.mark, { width: size * 1.1, height: size * 1.1, borderRadius: Radius.sm, backgroundColor: onDark ? 'rgba(255,255,255,0.16)' : c.primaryFill }]}>
          <Ionicons name="bus" size={size * 0.62} color={onDark ? '#FFFFFF' : c.primary} />
        </View>
      ) : null}
      <View style={styles.textRow}>
        <Text style={[styles.text, { fontSize: size, color: ink }]}>{BRAND.name}</Text>
        <View style={[styles.dot, { width: size * 0.16, height: size * 0.16, borderRadius: size * 0.08, backgroundColor: c.cyan }]} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  mark: { alignItems: 'center', justifyContent: 'center' },
  textRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 3 },
  text: { fontFamily: Fonts.display, letterSpacing: -1 },
  dot: { marginBottom: 6 },
});
