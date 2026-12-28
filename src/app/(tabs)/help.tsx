import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Card } from '@/components/ui/Card';
import { GradientHeader, SectionLabel } from '@/components/ui/Screen';
import { BRAND } from '@/constants/brand';
import { FontSize, Fonts, LineHeight, MIN_TAP, Spacing } from '@/constants/theme';
import { useTheme } from '@/constants/useTheme';
import type { TranslationKey } from '@/i18n';
import { useT } from '@/i18n/useT';

const FAQ: { q: TranslationKey; a: TranslationKey }[] = [
  { q: 'help.q1', a: 'help.a1' },
  { q: 'help.q2', a: 'help.a2' },
  { q: 'help.q3', a: 'help.a3' },
  { q: 'help.q4', a: 'help.a4' },
  { q: 'help.q5', a: 'help.a5' },
  { q: 'help.q6', a: 'help.a6' },
  { q: 'help.q7', a: 'help.a7' },
  { q: 'help.q8', a: 'help.a8' },
];

export default function HelpScreen() {
  const { c } = useTheme();
  const { t } = useT();
  const [open, setOpen] = useState<number | null>(0);

  return (
    <View style={[styles.root, { backgroundColor: c.canvas }]}>
      <GradientHeader title={t('help.title')} />
      <ScrollView contentContainerStyle={styles.body}>
        <Card flush style={styles.card}>
          {FAQ.map((item, i) => (
            <View key={item.q}>
              <Pressable
                onPress={() => setOpen(open === i ? null : i)}
                accessibilityRole="button"
                accessibilityState={{ expanded: open === i }}
                style={styles.question}>
                <Text style={[styles.questionText, { color: c.ink }]}>{t(item.q)}</Text>
                <Ionicons name={open === i ? 'chevron-up' : 'chevron-down'} size={18} color={c.inkMuted} />
              </Pressable>
              {open === i ? (
                <Text style={[styles.answer, { color: c.inkMuted }]}>{t(item.a)}</Text>
              ) : null}
              {i < FAQ.length - 1 ? <View style={[styles.divider, { backgroundColor: c.rule }]} /> : null}
            </View>
          ))}
        </Card>

        <SectionLabel>{t('help.stillNeedHelp')}</SectionLabel>
        <Card flush style={styles.card}>
          <ContactRow
            icon="logo-whatsapp"
            label={t('help.whatsapp')}
            value={BRAND.whatsapp}
            // wa.me wants the number with no plus and no spaces.
            onPress={() => open_(`https://wa.me/${BRAND.whatsapp.replace(/\D/g, '')}`)}
          />
          <ContactRow
            icon="call"
            label={t('help.callUs')}
            value={BRAND.supportPhone}
            onPress={() => open_(`tel:${BRAND.supportPhone.replace(/\s/g, '')}`)}
          />
          <ContactRow
            icon="mail"
            label={t('help.emailUs')}
            value={BRAND.supportEmail}
            onPress={() => open_(`mailto:${BRAND.supportEmail}`)}
            last
          />
        </Card>
      </ScrollView>
    </View>
  );
}

function ContactRow({
  icon,
  label,
  value,
  onPress,
  last,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  value: string;
  onPress: () => void;
  last?: boolean;
}) {
  const { c } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => [
        styles.contact,
        { borderBottomColor: c.rule, borderBottomWidth: last ? 0 : StyleSheet.hairlineWidth },
        pressed && { backgroundColor: c.sectionFill },
      ]}>
      <Ionicons name={icon} size={20} color={c.primary} />
      <View style={styles.contactBody}>
        <Text style={[styles.contactLabel, { color: c.inkMuted }]}>{label}</Text>
        <Text style={[styles.contactValue, { color: c.ink }]}>{value}</Text>
      </View>
      <Ionicons name="open-outline" size={16} color={c.inkFaint} />
    </Pressable>
  );
}

/** Opening a URL can fail (no dialler, no WhatsApp); never let it crash. */
function open_(url: string) {
  Linking.openURL(url).catch(() => {});
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  body: { padding: Spacing.lg, paddingBottom: Spacing.xxl, gap: Spacing.md },
  card: { marginHorizontal: 0 },
  question: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, padding: Spacing.lg, minHeight: MIN_TAP },
  questionText: { flex: 1, fontSize: FontSize.md, fontFamily: Fonts.bodySemiBold },
  answer: {
    paddingHorizontal: Spacing.lg,
    paddingBottom: Spacing.lg,
    fontSize: FontSize.sm,
    lineHeight: LineHeight.sm,
    fontFamily: Fonts.body,
  },
  divider: { height: StyleSheet.hairlineWidth },
  contact: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, padding: Spacing.lg },
  contactBody: { flex: 1, gap: 2 },
  contactLabel: { fontSize: FontSize.xs, fontFamily: Fonts.body },
  contactValue: { fontSize: FontSize.md, fontFamily: Fonts.mono },
});
