import { Pressable, StyleSheet, Text, View } from 'react-native';

import { FontSize, Fonts, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/constants/useTheme';
import { useT } from '@/i18n/useT';
import type { DeckKey } from '@/types/domain';

export function DeckToggle({
  decks,
  value,
  onChange,
}: {
  decks: DeckKey[];
  value: DeckKey;
  onChange: (deck: DeckKey) => void;
}) {
  const { c } = useTheme();
  const { t } = useT();
  // A single-deck coach needs no switch.
  if (decks.length < 2) return null;

  return (
    <View style={[styles.wrap, { borderColor: c.primary }]}>
      {decks.map((deck) => {
        const active = deck === value;
        return (
          <Pressable
            key={deck}
            onPress={() => onChange(deck)}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
            style={[styles.button, { backgroundColor: active ? c.primary : c.surface }]}>
            <Text style={[styles.text, { color: active ? c.onPrimary : c.primary }]}>
              {t(deck === 'lower' ? 'seats.lowerDeck' : 'seats.upperDeck')}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flexDirection: 'row',
    alignSelf: 'center',
    marginVertical: Spacing.md,
    borderRadius: Radius.pill,
    borderWidth: 1.5,
    overflow: 'hidden',
  },
  button: { paddingHorizontal: 20, paddingVertical: 8 },
  text: { fontSize: FontSize.sm, fontFamily: Fonts.bodySemiBold },
});
