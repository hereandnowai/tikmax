import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { FontSize, Fonts, HIT_SLOP, Spacing } from '@/constants/theme';
import { useTheme } from '@/constants/useTheme';
import { useT } from '@/i18n/useT';

/**
 * The brand header: the blue-to-cyan gradient from the tikmax pages, used on
 * the top-level screens of each area and nowhere else. Everything below it
 * sits on the plain canvas, so the gradient stays an event rather than
 * wallpaper.
 */
export function GradientHeader({
  title,
  subtitle,
  right,
  back,
  children,
}: {
  title?: string;
  subtitle?: string;
  right?: React.ReactNode;
  back?: boolean;
  children?: React.ReactNode;
}) {
  const { c } = useTheme();
  const { t } = useT();

  return (
    <LinearGradient
      colors={[c.primaryDeep, c.primary, c.cyan]}
      locations={[0, 0.55, 1]}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}>
      <SafeAreaView edges={['top']} style={styles.header}>
        <View style={styles.headerRow}>
          {back ? (
            <Pressable onPress={() => router.back()} hitSlop={HIT_SLOP} accessibilityLabel={t('a11y.back')}>
              <Ionicons name="arrow-back" size={24} color="#fff" />
            </Pressable>
          ) : null}
          <View style={styles.headerText}>
            {title ? (
              <Text numberOfLines={1} style={styles.title}>
                {title}
              </Text>
            ) : null}
            {subtitle ? (
              <Text numberOfLines={1} style={styles.subtitle}>
                {subtitle}
              </Text>
            ) : null}
          </View>
          {right}
        </View>
        {children}
      </SafeAreaView>
    </LinearGradient>
  );
}

/** Full-screen loading state with an accessible label. */
export function Loading() {
  const { c } = useTheme();
  const { t } = useT();
  return (
    <View style={styles.loading} accessibilityLabel={t('a11y.loading')} accessibilityRole="progressbar">
      <ActivityIndicator color={c.primary} size="large" />
    </View>
  );
}

/** A quiet all-caps label above a group of rows. */
export function SectionLabel({ children }: { children: string }) {
  const { c } = useTheme();
  return <Text style={[styles.sectionLabel, { color: c.inkFaint }]}>{children}</Text>;
}

const styles = StyleSheet.create({
  header: { paddingHorizontal: Spacing.lg, paddingBottom: Spacing.lg, gap: Spacing.md },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, paddingTop: Spacing.sm, minHeight: 44 },
  headerText: { flex: 1 },
  title: { color: '#fff', fontSize: FontSize.xl, fontFamily: Fonts.display },
  subtitle: { color: 'rgba(255,255,255,0.88)', fontSize: FontSize.sm, fontFamily: Fonts.body, marginTop: 2 },
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: Spacing.xxl },
  sectionLabel: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.bodyBold,
    textTransform: 'uppercase',
    letterSpacing: 0.8,
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.lg,
    paddingBottom: Spacing.sm,
  },
});
