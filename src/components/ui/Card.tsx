import { StyleSheet, View, type ViewProps } from 'react-native';

import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/constants/useTheme';

interface Props extends ViewProps {
  /** Removes the inner padding, for cards that hold their own rows. */
  flush?: boolean;
  /** Drops the shadow: for cards inside an already-elevated sheet. */
  flat?: boolean;
}

export function Card({ style, flush, flat, ...rest }: Props) {
  const { c, shadow } = useTheme();
  return (
    <View
      style={[
        styles.card,
        { backgroundColor: c.surface, borderColor: c.rule },
        !flush && styles.padded,
        !flat && shadow.card,
        style,
      ]}
      {...rest}
    />
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: Radius.lg, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  padded: { padding: Spacing.lg },
});
