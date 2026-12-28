import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useState } from 'react';
import { Linking, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Field } from '@/components/ui/Field';
import { ListRow } from '@/components/ui/ListRow';
import { GradientHeader, SectionLabel } from '@/components/ui/Screen';
import { Sheet } from '@/components/ui/Sheet';
import { BRAND } from '@/constants/brand';
import { countryOrDefault } from '@/constants/geography';
import { FontSize, Fonts, LineHeight, Spacing } from '@/constants/theme';
import { useTheme } from '@/constants/useTheme';
import { useT } from '@/i18n/useT';
import { changePassword, passwordProblem, signOut, useSession } from '@/lib/auth';
import { showAlert } from '@/lib/dialog';
import { errorMessage } from '@/lib/errors';
import { isValidPhone, normalisePhone } from '@/lib/money';
import { useOperatorMe, useProfile, useUnreadCount, useUpdateProfile } from '@/lib/queries';

export default function AccountScreen() {
  const { c } = useTheme();
  const { t, lang, country } = useT();
  const session = useSession();
  const userId = session?.user.id;
  const { data: profile } = useProfile(userId);
  const update = useUpdateProfile();

  const role = profile?.role ?? 'PASSENGER';
  // Only fetched for accounts that could have a company behind them.
  const { data: operator } = useOperatorMe();

  const { data: unread } = useUnreadCount(!!userId);

  const [passwordOpen, setPasswordOpen] = useState(false);
  const [password, setPassword] = useState('');
  const [password2, setPassword2] = useState('');
  const [passwordError, setPasswordError] = useState<string | undefined>();
  const [savingPassword, setSavingPassword] = useState(false);

  const [editing, setEditing] = useState(false);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [phoneError, setPhoneError] = useState<string | undefined>();

  const displayName = profile?.full_name || session?.user.user_metadata?.full_name || t('account.traveller');
  const email = profile?.email || session?.user.email || '';
  const avatar = profile?.avatar_url || session?.user.user_metadata?.avatar_url;
  const provider = session?.user.app_metadata?.provider ?? 'email';
  const phoneCountry = countryOrDefault(profile?.phone_country ?? profile?.country_code ?? country.code);

  function openEdit() {
    setName(profile?.full_name ?? '');
    setPhone(profile?.phone ?? '');
    setPhoneError(undefined);
    setEditing(true);
  }

  async function save() {
    if (!userId) return;
    if (phone && !isValidPhone(phone, phoneCountry.code)) {
      setPhoneError(t('passengers.errPhone', { digits: phoneCountry.phoneDigits }));
      return;
    }
    try {
      await update.mutateAsync({
        id: userId,
        full_name: name.trim() || undefined,
        phone: phone ? normalisePhone(phone, phoneCountry.code) : undefined,
        phone_country: phoneCountry.code,
      });
      setEditing(false);
    } catch (e) {
      showAlert(t('account.saveFailed'), errorMessage(e, lang));
    }
  }

  async function savePassword() {
    const problem = passwordProblem(password);
    if (problem) {
      setPasswordError(t(problem === 'short' ? 'auth.passwordTooShort' : 'auth.passwordWeak'));
      return;
    }
    if (password !== password2) {
      setPasswordError(t('account.passwordMismatch'));
      return;
    }
    setSavingPassword(true);
    try {
      await changePassword(password);
      setPasswordOpen(false);
      setPassword('');
      setPassword2('');
      showAlert(t('account.passwordChanged'), '');
    } catch (e) {
      setPasswordError(errorMessage(e, lang));
    } finally {
      setSavingPassword(false);
    }
  }

  return (
    <View style={[styles.root, { backgroundColor: c.canvas }]}>
      <GradientHeader>
        <View style={styles.identity}>
          <View style={styles.avatarWrap}>
            {avatar ? (
              <Image source={{ uri: avatar }} style={styles.avatar} contentFit="cover" />
            ) : (
              <Ionicons name="person" size={32} color="#fff" />
            )}
          </View>
          <View style={styles.identityText}>
            <Text numberOfLines={1} style={styles.name}>
              {displayName}
            </Text>
            <Text numberOfLines={1} style={styles.email}>
              {email}
            </Text>
          </View>
        </View>
      </GradientHeader>

      <ScrollView contentContainerStyle={styles.body}>
        {/* The doors into the back office. They appear only for accounts that
            have one, and the portal re-checks the role on entry regardless. */}
        {role === 'OPERATOR' ? (
          <Card flush>
            <ListRow
              icon="bus"
              label={operator?.name ?? t('role.operator')}
              value={t('role.switchToOperator')}
              onPress={() => router.push('/operator')}
              last
            />
          </Card>
        ) : role === 'ADMIN' ? (
          <Card flush>
            <ListRow
              icon="shield-checkmark"
              label={t('role.admin')}
              value={t('role.switchToAdmin')}
              onPress={() => router.push('/admin')}
              last
            />
          </Card>
        ) : (
          <Card flush>
            <ListRow
              icon="bus"
              label={t('auth.accountTypeOperator')}
              value={t('auth.accountTypeOperatorHint')}
              onPress={() => router.push('/operator/onboarding')}
              last
            />
          </Card>
        )}

        <Card flush>
          <ListRow
            icon="notifications-outline"
            label={t('account.notifications')}
            value={unread ? String(unread) : undefined}
            onPress={() => router.push('/notifications')}
          />
          <ListRow
            icon="gift-outline"
            label={t('account.offers')}
            onPress={() => router.push('/offers')}
            last
          />
        </Card>

        <SectionLabel>{t('account.profile')}</SectionLabel>
        <Card flush>
          <ListRow icon="person-outline" label={t('account.name')} value={displayName} onPress={openEdit} />
          <ListRow
            icon="call-outline"
            label={t('account.phone')}
            value={profile?.phone ? `${phoneCountry.dialCode} ${profile.phone}` : t('common.add')}
            onPress={openEdit}
          />
          <ListRow
            icon="key-outline"
            label={t('account.signedInWith')}
            value={provider === 'google' ? t('account.providerGoogle') : t('account.providerEmail')}
            last={provider === 'google'}
          />
          {/* A Google account has no tikmax password to change. */}
          {provider !== 'google' ? (
            <ListRow
              icon="lock-closed-outline"
              label={t('account.changePassword')}
              onPress={() => {
                setPasswordError(undefined);
                setPasswordOpen(true);
              }}
              last
            />
          ) : null}
        </Card>

        <SectionLabel>{t('settings.title')}</SectionLabel>
        <Card flush>
          <ListRow
            icon="settings-outline"
            label={t('settings.title')}
            value={`${t(lang === 'fr' ? 'settings.languageFr' : 'settings.languageEn')} · ${country.flag} ${
              lang === 'fr' ? country.nameFr : country.nameEn
            }`}
            onPress={() => router.push('/settings')}
            last
          />
        </Card>

        <SectionLabel>{t('account.about')}</SectionLabel>
        <Card style={styles.about}>
          <Text style={[styles.aboutText, { color: c.inkBody }]}>{t('account.aboutBody')}</Text>
          <Text style={[styles.aboutMeta, { color: c.inkMuted }]}>
            {BRAND.website} · {BRAND.supportEmail}
          </Text>
          <Text style={[styles.aboutMeta, { color: c.inkFaint }]}>{BRAND.legalName}</Text>
        </Card>
        <Card flush>
          <ListRow
            icon="document-text-outline"
            label={t('account.terms')}
            onPress={() => Linking.openURL(`https://${BRAND.website}/cgu`).catch(() => {})}
          />
          <ListRow
            icon="lock-closed-outline"
            label={t('account.privacy')}
            onPress={() => Linking.openURL(`https://${BRAND.website}/confidentialite`).catch(() => {})}
            last
          />
        </Card>

        <View style={styles.signOut}>
          <Button title={t('auth.signOut')} variant="outline" onPress={() => signOut()} block />
        </View>
      </ScrollView>

      <Sheet
        visible={editing}
        title={t('account.editProfile')}
        onClose={() => setEditing(false)}
        footer={<Button title={t('common.save')} onPress={save} loading={update.isPending} block />}>
        <Field label={t('auth.fullName')} value={name} onChangeText={setName} autoCapitalize="words" />
        <Field
          label={t('account.phone')}
          value={phone}
          onChangeText={(v) => {
            setPhone(v.replace(/[^0-9]/g, ''));
            setPhoneError(undefined);
          }}
          keyboardType="phone-pad"
          prefix={phoneCountry.dialCode}
          mono
          maxLength={phoneCountry.phoneDigits}
          error={phoneError}
        />
      </Sheet>

      <Sheet
        visible={passwordOpen}
        title={t('account.changePassword')}
        onClose={() => setPasswordOpen(false)}
        footer={<Button title={t('common.save')} onPress={savePassword} loading={savingPassword} block />}>
        <Field
          label={t('account.newPassword')}
          value={password}
          onChangeText={(v) => {
            setPassword(v);
            setPasswordError(undefined);
          }}
          secureTextEntry
          autoCapitalize="none"
          textContentType="newPassword"
        />
        <Field
          label={t('account.confirmPassword')}
          value={password2}
          onChangeText={(v) => {
            setPassword2(v);
            setPasswordError(undefined);
          }}
          secureTextEntry
          autoCapitalize="none"
          textContentType="newPassword"
          error={passwordError}
        />
      </Sheet>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  identity: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
  avatarWrap: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: 'rgba(255,255,255,0.2)',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  avatar: { width: 60, height: 60 },
  identityText: { flex: 1 },
  name: { color: '#fff', fontSize: FontSize.xl, fontFamily: Fonts.display },
  email: { color: 'rgba(255,255,255,0.88)', fontSize: FontSize.sm, fontFamily: Fonts.body, marginTop: 2 },
  body: { paddingBottom: Spacing.xxl, paddingTop: Spacing.md, gap: 0 },
  about: { gap: Spacing.sm, marginHorizontal: 0 },
  aboutText: { fontSize: FontSize.sm, lineHeight: LineHeight.sm, fontFamily: Fonts.body },
  aboutMeta: { fontSize: FontSize.xs, fontFamily: Fonts.body },
  signOut: { padding: Spacing.lg, marginTop: Spacing.md },
});
