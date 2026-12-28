import { useState } from 'react';
import { StyleSheet, Text, TextInput, View, type TextInputProps } from 'react-native';

import { FontSize, Fonts, LineHeight, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/constants/useTheme';

interface Props extends TextInputProps {
  label: string;
  error?: string;
  /** Explanatory line under the input. Shown only when there is no error. */
  hint?: string;
  /** Static text inside the input, e.g. a dialling code. */
  prefix?: string;
  /** Digits, money and references read better in the mono face. */
  mono?: boolean;
}

export function Field({ label, error, hint, prefix, mono, style, ...rest }: Props) {
  const { c } = useTheme();
  const [focused, setFocused] = useState(false);
  const borderColor = error ? c.critical : focused ? c.primary : c.ruleStrong;

  return (
    <View style={styles.wrap}>
      <Text style={[styles.label, { color: c.inkMuted }]}>{label}</Text>
      <View style={[styles.inputRow, { borderColor, backgroundColor: c.surface }]}>
        {prefix ? <Text style={[styles.prefix, { color: c.inkFaint }]}>{prefix}</Text> : null}
        <TextInput
          placeholderTextColor={c.inkFaint}
          onFocus={(e) => {
            setFocused(true);
            rest.onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            rest.onBlur?.(e);
          }}
          style={[
            styles.input,
            { color: c.ink, fontFamily: mono ? Fonts.mono : Fonts.body },
            style,
          ]}
          {...rest}
        />
      </View>
      {error ? (
        <Text style={[styles.help, { color: c.critical }]}>{error}</Text>
      ) : hint ? (
        <Text style={[styles.help, { color: c.inkFaint }]}>{hint}</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 6 },
  label: { fontSize: FontSize.sm, fontFamily: Fonts.bodyMedium },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 50,
    borderWidth: 1.5,
    borderRadius: Radius.md,
    paddingHorizontal: Spacing.md,
    gap: Spacing.xs,
  },
  prefix: { fontSize: FontSize.md, fontFamily: Fonts.mono },
  input: { flex: 1, fontSize: FontSize.md, paddingVertical: Spacing.md },
  help: { fontSize: FontSize.xs, lineHeight: LineHeight.xs, fontFamily: Fonts.body },
});
