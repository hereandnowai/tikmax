import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { FontSize, Fonts, Spacing } from '@/constants/theme';
import { useTheme } from '@/constants/useTheme';

/**
 * Underline tabs. Horizontally scrollable, because French labels are routinely
 * half again as long as their English equivalents and three of them do not fit
 * across a 360dp phone.
 */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
}: {
  options: { key: T; label: string; badge?: number }[];
  value: T;
  onChange: (key: T) => void;
}) {
  const { c } = useTheme();
  return (
    <View style={[styles.wrap, { backgroundColor: c.surface, borderBottomColor: c.rule }]}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
        {options.map((o) => {
          const active = o.key === value;
          return (
            <Pressable
              key={o.key}
              onPress={() => onChange(o.key)}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              style={styles.tab}>
              <View style={styles.labelRow}>
                <Text style={[styles.label, { color: active ? c.primary : c.inkMuted }]}>{o.label}</Text>
                {o.badge ? (
                  <View style={[styles.badge, { backgroundColor: active ? c.primary : c.inkFaint }]}>
                    <Text style={[styles.badgeText, { color: c.surface }]}>{o.badge}</Text>
                  </View>
                ) : null}
              </View>
              <View style={[styles.underline, { backgroundColor: active ? c.primary : 'transparent' }]} />
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { borderBottomWidth: StyleSheet.hairlineWidth },
  row: { paddingHorizontal: Spacing.sm },
  tab: { paddingTop: Spacing.md, paddingHorizontal: Spacing.md, alignItems: 'center' },
  labelRow: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingBottom: Spacing.sm },
  label: { fontSize: FontSize.md, fontFamily: Fonts.bodySemiBold },
  badge: { minWidth: 18, height: 18, borderRadius: 9, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 5 },
  badgeText: { fontSize: 10, fontFamily: Fonts.bodyBold },
  underline: { height: 3, alignSelf: 'stretch', borderTopLeftRadius: 2, borderTopRightRadius: 2 },
});
