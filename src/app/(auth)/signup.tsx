import { Ionicons } from '@expo/vector-icons';
import { Link, router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { AuthShell } from '@/components/AuthShell';
import { Button } from '@/components/ui/Button';
import { Field } from '@/components/ui/Field';
import { COUNTRIES_ALPHABETICAL } from '@/constants/geography';
import { FontSize, Fonts, LineHeight, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/constants/useTheme';
import { useT } from '@/i18n/useT';
import { isValidEmail, passwordProblem, signUpWithPassword } from '@/lib/auth';
import { showAlert } from '@/lib/dialog';
import { errorMessage } from '@/lib/errors';
import { useSettings } from '@/store/settingsStore';

type AccountType = 'PASSENGER' | 'OPERATOR';

export default function SignupScreen() {
  const { c } = useTheme();
  const { t, lang } = useT();
  const country = useSettings((s) => s.country);
  const setCountry = useSettings((s) => s.setCountry);
  const setOperatorIntent = useSettings((s) => s.setOperatorIntent);

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [accountType, setAccountType] = useState<AccountType>('PASSENGER');
  const [errors, setErrors] = useState<{ name?: string; email?: string; password?: string }>({});
  const [busy, setBusy] = useState(false);

  async function onSubmit() {
    const next: typeof errors = {};
    if (name.trim().length < 2) next.name = t('passengers.errName');
    if (!isValidEmail(email)) next.email = t('auth.invalidEmail');
    const pw = passwordProblem(password);
    if (pw === 'short') next.password = t('auth.passwordTooShort');
    if (pw === 'weak') next.password = t('auth.passwordWeak');
    setErrors(next);
    if (Object.keys(next).length) return;

    setBusy(true);
    try {
      // The account is always created as a traveller. Choosing "I run a coach
      // company" only records an intent; the role changes when the company's
      // application is submitted, and is only worth anything once an
      // administrator approves it.
      setOperatorIntent(accountType === 'OPERATOR');
      const { needsEmailConfirmation } = await signUpWithPassword({
        fullName: name,
        email,
        password,
        countryCode: country,
        language: lang,
      });
      if (needsEmailConfirmation) {
        showAlert(t('auth.confirmEmailTitle'), t('auth.confirmEmailBody'), [
          { text: t('common.done'), onPress: () => router.back() },
        ]);
      }
    } catch (e) {
      showAlert(t('auth.signUpFailed'), errorMessage(e, lang));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthShell title={t('auth.signUpTitle')} subtitle={t('auth.signUpSubtitle')}>
      <View style={styles.choices}>
        <Text style={[styles.groupLabel, { color: c.inkMuted }]}>{t('auth.accountType')}</Text>
        <AccountChoice
          icon="person"
          title={t('auth.accountTypePassenger')}
          hint={t('auth.accountTypePassengerHint')}
          active={accountType === 'PASSENGER'}
          onPress={() => setAccountType('PASSENGER')}
        />
        <AccountChoice
          icon="bus"
          title={t('auth.accountTypeOperator')}
          hint={t('auth.accountTypeOperatorHint')}
          active={accountType === 'OPERATOR'}
          onPress={() => setAccountType('OPERATOR')}
        />
      </View>

      <Field
        label={t('auth.fullName')}
        placeholder={t('auth.fullNamePlaceholder')}
        autoCapitalize="words"
        autoComplete="name"
        value={name}
        onChangeText={setName}
        error={errors.name}
      />

      <Pressable onPress={() => router.push('/country-picker')} accessibilityRole="button">
        <View pointerEvents="none">
          <Field
            label={t('auth.country')}
            editable={false}
            value={`${COUNTRIES_ALPHABETICAL.find((x) => x.code === country)?.flag ?? ''}  ${
              COUNTRIES_ALPHABETICAL.find((x) => x.code === country)?.[lang === 'fr' ? 'nameFr' : 'nameEn'] ?? country
            }`}
            onChangeText={() => setCountry(country)}
          />
        </View>
      </Pressable>

      <Field
        label={t('auth.email')}
        placeholder={t('auth.emailPlaceholder')}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="email-address"
        autoComplete="email"
        value={email}
        onChangeText={setEmail}
        error={errors.email}
      />
      <Field
        label={t('auth.password')}
        placeholder={t('auth.passwordPlaceholder')}
        secureTextEntry
        autoComplete="new-password"
        value={password}
        onChangeText={setPassword}
        error={errors.password}
      />

      <Button title={t('auth.signUp')} onPress={onSubmit} loading={busy} block />

      <Text style={[styles.footer, { color: c.inkMuted }]}>
        {t('auth.hasAccount')}{' '}
        <Link href="/(auth)/login" style={[styles.link, { color: c.primary }]}>
          {t('auth.signIn')}
        </Link>
      </Text>
    </AuthShell>
  );
}

function AccountChoice({
  icon,
  title,
  hint,
  active,
  onPress,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  hint: string;
  active: boolean;
  onPress: () => void;
}) {
  const { c } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ selected: active }}
      style={[
        styles.choice,
        { borderColor: active ? c.primary : c.rule, backgroundColor: active ? c.primaryFill : c.surface },
      ]}>
      <Ionicons name={icon} size={22} color={active ? c.primary : c.inkMuted} />
      <View style={styles.choiceBody}>
        <Text style={[styles.choiceTitle, { color: active ? c.primary : c.ink }]}>{title}</Text>
        <Text style={[styles.choiceHint, { color: c.inkMuted }]}>{hint}</Text>
      </View>
      <Ionicons
        name={active ? 'radio-button-on' : 'radio-button-off'}
        size={20}
        color={active ? c.primary : c.inkFaint}
      />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  choices: { gap: Spacing.sm },
  groupLabel: { fontSize: FontSize.sm, fontFamily: Fonts.bodyMedium },
  choice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    padding: Spacing.md,
    borderWidth: 1.5,
    borderRadius: Radius.md,
  },
  choiceBody: { flex: 1, gap: 2 },
  choiceTitle: { fontSize: FontSize.md, fontFamily: Fonts.bodySemiBold },
  choiceHint: { fontSize: FontSize.xs, lineHeight: LineHeight.xs, fontFamily: Fonts.body },
  footer: { textAlign: 'center', fontSize: FontSize.sm, fontFamily: Fonts.body, marginTop: Spacing.sm },
  link: { fontFamily: Fonts.bodyBold },
});
