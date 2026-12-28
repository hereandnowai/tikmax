import { LinearGradient } from 'expo-linear-gradient';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Wordmark } from '@/components/brand/Wordmark';
import { Banner } from '@/components/ui/Banner';
import { FontSize, Fonts, LineHeight, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/constants/useTheme';
import { LANGUAGES, type Language } from '@/i18n';
import { useT } from '@/i18n/useT';
import { isSupabaseConfigured } from '@/lib/supabase';
import { useSettings } from '@/store/settingsStore';

/**
 * Gradient hero over a white sheet, shared by sign-in and sign-up.
 *
 * The language switch sits in the hero rather than inside Settings, because
 * someone who cannot read the sign-in screen cannot reach Settings.
 */
export function AuthShell({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle: string;
  children: React.ReactNode;
}) {
  const { c } = useTheme();
  const { t, lang } = useT();
  const setLanguage = useSettings((s) => s.setLanguage);

  return (
    <View style={[styles.root, { backgroundColor: c.surface }]}>
      {/* The hero scrolls with the form. Left outside the ScrollView, the
          sheet's rounded top edge (tucked into the gradient) was clipped, and
          the hero ate a third of the screen once the keyboard was up. */}
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.flex}>
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          <LinearGradient
            colors={[c.primaryDeep, c.primary, c.cyan]}
            locations={[0, 0.6, 1]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}>
            <SafeAreaView edges={['top']} style={styles.hero}>
              <View style={styles.heroTop}>
                <Wordmark size={32} onDark />
                <View style={styles.langSwitch}>
                  {LANGUAGES.map((l) => (
                    <LanguagePill key={l} lang={l} active={lang === l} onPress={() => setLanguage(l)} />
                  ))}
                </View>
              </View>
              <Text style={styles.tagline}>{t('brand.tagline')}</Text>
            </SafeAreaView>
          </LinearGradient>

          <View style={[styles.sheet, { backgroundColor: c.surface }]}>
            {!isSupabaseConfigured ? (
              <Banner
                tone="warning"
                message="Supabase is not configured. Copy .env.example to .env and restart with `npx expo start -c`."
              />
            ) : null}
            <View style={styles.intro}>
              <Text style={[styles.title, { color: c.ink }]}>{title}</Text>
              <Text style={[styles.subtitle, { color: c.inkMuted }]}>{subtitle}</Text>
            </View>
            {children}
            <Text style={[styles.credit, { color: c.inkFaint }]}>{t('brand.credit')}</Text>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

function LanguagePill({ lang, active, onPress }: { lang: Language; active: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      style={[styles.pill, active && styles.pillActive]}>
      <Text style={[styles.pillText, active && styles.pillTextActive]}>{lang.toUpperCase()}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  flex: { flex: 1 },
  scroll: { flexGrow: 1 },
  hero: { paddingHorizontal: Spacing.xl, paddingTop: Spacing.lg, paddingBottom: Spacing.xxl, gap: Spacing.md },
  heroTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  langSwitch: { flexDirection: 'row', gap: 4, backgroundColor: 'rgba(255,255,255,0.18)', borderRadius: Radius.pill, padding: 3 },
  pill: { paddingHorizontal: 11, paddingVertical: 5, borderRadius: Radius.pill },
  pillActive: { backgroundColor: '#fff' },
  pillText: { fontSize: FontSize.xs, fontFamily: Fonts.bodyBold, color: 'rgba(255,255,255,0.92)' },
  pillTextActive: { color: '#0868B6' },
  tagline: { color: 'rgba(255,255,255,0.95)', fontSize: FontSize.md, lineHeight: LineHeight.md, fontFamily: Fonts.body },
  sheet: {
    flexGrow: 1,
    borderTopLeftRadius: Radius.xl,
    borderTopRightRadius: Radius.xl,
    marginTop: -Spacing.lg,
    padding: Spacing.xl,
    gap: Spacing.lg,
  },
  intro: { gap: 4 },
  title: { fontSize: FontSize.xxl, fontFamily: Fonts.display },
  subtitle: { fontSize: FontSize.sm, lineHeight: LineHeight.sm, fontFamily: Fonts.body },
  credit: { textAlign: 'center', fontSize: FontSize.xs, fontFamily: Fonts.body, marginTop: 'auto', paddingTop: Spacing.lg },
});
