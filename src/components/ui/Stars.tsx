import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, View } from 'react-native';

import { HIT_SLOP } from '@/constants/theme';
import { useTheme } from '@/constants/useTheme';
import { useT } from '@/i18n/useT';

/**
 * Five stars. Read-only by default; pass `onChange` to make it an input.
 * As an input each star is a full-size tap target — this is filled in with a
 * thumb, often on a moving coach.
 */
export function Stars({
  value,
  onChange,
  size = 18,
}: {
  value: number;
  onChange?: (value: number) => void;
  size?: number;
}) {
  const { c } = useTheme();
  const { t } = useT();

  return (
    <View style={styles.row} accessibilityLabel={onChange ? undefined : t('a11y.rating', { rating: value })}>
      {[1, 2, 3, 4, 5].map((n) => {
        const icon = (
          <Ionicons
            name={n <= Math.round(value) ? 'star' : 'star-outline'}
            size={size}
            color={n <= Math.round(value) ? c.accentAmber : c.inkFaint}
          />
        );
        return onChange ? (
          <Pressable
            key={n}
            onPress={() => onChange(n)}
            hitSlop={HIT_SLOP}
            accessibilityRole="button"
            accessibilityState={{ selected: n === value }}
            accessibilityLabel={t('a11y.rateStars', { count: n })}
            style={styles.tap}>
            {icon}
          </Pressable>
        ) : (
          <View key={n}>{icon}</View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  tap: { padding: 4 },
});
