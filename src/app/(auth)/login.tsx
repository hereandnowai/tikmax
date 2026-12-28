import { Ionicons } from '@expo/vector-icons';
import { Link } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { AuthShell } from '@/components/AuthShell';
import { Button } from '@/components/ui/Button';
import { Field } from '@/components/ui/Field';
import { FontSize, Fonts, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/constants/useTheme';
import { useT } from '@/i18n/useT';
import { isValidEmail, signInWithGoogle, signInWithPassword } from '@/lib/auth';
import { showAlert } from '@/lib/dialog';
import { errorMessage } from '@/lib/errors';

export default function LoginScreen() {
  const { c } = useTheme();
  const { t, lang } = useT();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<{ email?: string; password?: string }>({});
  const [busy, setBusy] = useState<'google' | 'password' | null>(null);

  async function onGoogle() {
    setBusy('google');
    try {
      await signInWithGoogle();
    } catch (e) {
      showAlert(t('auth.signInFailed'), errorMessage(e, lang));
    } finally {
      setBusy(null);
    }
  }

  async function onPassword() {
    const next: typeof errors = {};
    if (!isValidEmail(email)) next.email = t('auth.invalidEmail');
    if (!password) next.password = t('auth.passwordTooShort');
    setErrors(next);
    if (Object.keys(next).length) return;

    setBusy('password');
    try {
      await signInWithPassword(email, password);
    } catch (e) {
      showAlert(t('auth.signInFailed'), errorMessage(e, lang));
    } finally {
      setBusy(null);
    }
  }

  return (
    <AuthShell title={t('auth.welcomeTitle')} subtitle={t('auth.welcomeSubtitle')}>
      <Pressable
        onPress={onGoogle}
        disabled={busy !== null}
        accessibilityRole="button"
        style={[styles.google, { borderColor: c.ruleStrong, backgroundColor: c.surface }]}>
        <Ionicons name="logo-google" size={20} color="#4285F4" />
        <Text style={[styles.googleText, { color: c.ink }]}>
          {busy === 'google' ? t('auth.openingGoogle') : t('auth.continueWithGoogle')}
        </Text>
      </Pressable>

      <View style={styles.orRow}>
        <View style={[styles.orLine, { backgroundColor: c.rule }]} />
        <Text style={[styles.orText, { color: c.inkFaint }]}>{t('auth.orEmail')}</Text>
        <View style={[styles.orLine, { backgroundColor: c.rule }]} />
      </View>

      <Field
        label={t('auth.email')}
        placeholder={t('auth.emailPlaceholder')}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="email-address"
        autoComplete="email"
        textContentType="emailAddress"
        value={email}
        onChangeText={setEmail}
        error={errors.email}
      />
      <Field
        label={t('auth.password')}
        placeholder="••••••••"
        secureTextEntry
        autoComplete="current-password"
        textContentType="password"
        value={password}
        onChangeText={setPassword}
        error={errors.password}
        onSubmitEditing={onPassword}
        returnKeyType="go"
      />
      <Button
        title={t('auth.signIn')}
        onPress={onPassword}
        loading={busy === 'password'}
        disabled={busy === 'google'}
        block
      />

      <Text style={[styles.footer, { color: c.inkMuted }]}>
        {t('auth.noAccount')}{' '}
        <Link href="/(auth)/signup" style={[styles.link, { color: c.primary }]}>
          {t('auth.signUp')}
        </Link>
      </Text>
    </AuthShell>
  );
}

const styles = StyleSheet.create({
  google: {
    height: 50,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.sm,
    borderRadius: Radius.md,
    borderWidth: 1.5,
  },
  googleText: { fontSize: FontSize.md, fontFamily: Fonts.bodySemiBold },
  orRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  orLine: { flex: 1, height: StyleSheet.hairlineWidth },
  orText: { fontSize: FontSize.xs, fontFamily: Fonts.body },
  footer: { textAlign: 'center', fontSize: FontSize.sm, fontFamily: Fonts.body, marginTop: Spacing.sm },
  link: { fontFamily: Fonts.bodyBold },
});
