import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, Text, View } from 'react-native';

import { FontSize, Fonts, LineHeight, Spacing } from '@/constants/theme';
import { useTheme } from '@/constants/useTheme';

export function EmptyState({
  icon,
  title,
  message,
  children,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  message?: string;
  children?: React.ReactNode;
}) {
  const { c } = useTheme();
  return (
    <View style={styles.wrap}>
      <View style={[styles.badge, { backgroundColor: c.sectionFill }]}>
        <Ionicons name={icon} size={30} color={c.inkFaint} />
      </View>
      <Text style={[styles.title, { color: c.ink }]}>{title}</Text>
      {message ? <Text style={[styles.message, { color: c.inkMuted }]}>{message}</Text> : null}
      {children ? <View style={styles.actions}>{children}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: Spacing.xl, gap: Spacing.md },
  badge: { width: 64, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: FontSize.lg, fontFamily: Fonts.display, textAlign: 'center' },
  message: { fontSize: FontSize.sm, lineHeight: LineHeight.sm, fontFamily: Fonts.body, textAlign: 'center', maxWidth: 320 },
  actions: { marginTop: Spacing.sm, alignSelf: 'stretch', maxWidth: 320, gap: Spacing.sm },
});
