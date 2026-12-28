import { router } from 'expo-router';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { Card } from '@/components/ui/Card';
import { ListRow } from '@/components/ui/ListRow';
import { RadioRow } from '@/components/ui/RadioRow';
import { SectionLabel } from '@/components/ui/Screen';
import { ToggleRow } from '@/components/ui/ToggleRow';
import { countryOrDefault } from '@/constants/geography';
import { FontSize, Fonts, LineHeight, Spacing } from '@/constants/theme';
import { useTheme } from '@/constants/useTheme';
import { LANGUAGES } from '@/i18n';
import { useT } from '@/i18n/useT';
import { useSession } from '@/lib/auth';
import { useProfile, useUpdateProfile } from '@/lib/queries';
import { useSettings, type ThemePreference } from '@/store/settingsStore';

/**
 * Settings.
 *
 * The language control is the reason this screen exists: tikmax ships in
 * French, and English is here for anglophone staff and for travellers who ask
 * for it. Changing it also writes the choice to the profile, so it follows the
 * person to another device rather than living only on this handset.
 */
export default function SettingsScreen() {
  const { c } = useTheme();
  const { t, lang } = useT();
  const session = useSession();
  const { data: profile } = useProfile(session?.user.id);
  const updateProfile = useUpdateProfile();

  const {
    language,
    setLanguage,
    country,
    theme,
    setTheme,
    whatsappNotifications,
    setWhatsappNotifications,
    smsNotifications,
    setSmsNotifications,
    dataSaver,
    setDataSaver,
  } = useSettings();

  function chooseLanguage(next: 'fr' | 'en') {
    setLanguage(next);
    if (session?.user.id) {
      // Best effort: the local setting has already applied, so a failed write
      // costs the traveller nothing right now.
      updateProfile.mutate({ id: session.user.id, preferred_language: next });
    }
  }

  const activeCountry = countryOrDefault(country);

  return (
    <ScrollView style={{ backgroundColor: c.canvas }} contentContainerStyle={styles.body}>
      <SectionLabel>{t('settings.language')}</SectionLabel>
      <Card flush>
        {LANGUAGES.map((l) => (
          <RadioRow
            key={l}
            title={l === 'fr' ? t('settings.languageFr') : t('settings.languageEn')}
            selected={language === l}
            onPress={() => chooseLanguage(l)}
          />
        ))}
      </Card>

      <SectionLabel>{t('settings.country')}</SectionLabel>
      <Card flush>
        <ListRow
          label={t('settings.country')}
          value={`${activeCountry.flag}  ${lang === 'fr' ? activeCountry.nameFr : activeCountry.nameEn}`}
          onPress={() => router.push('/country-picker')}
          last
        />
      </Card>
      <Text style={[styles.note, { color: c.inkFaint }]}>{t('country.subtitle')}</Text>

      <SectionLabel>{t('settings.appearance')}</SectionLabel>
      <Card flush>
        {(['system', 'light', 'dark'] as ThemePreference[]).map((option) => (
          <RadioRow
            key={option}
            title={
              option === 'system'
                ? t('settings.themeSystem')
                : option === 'light'
                  ? t('settings.themeLight')
                  : t('settings.themeDark')
            }
            selected={theme === option}
            onPress={() => setTheme(option)}
          />
        ))}
      </Card>

      <SectionLabel>{t('settings.notifications')}</SectionLabel>
      <Card flush>
        <ToggleRow
          label={t('settings.notifWhatsapp')}
          value={whatsappNotifications}
          onChange={setWhatsappNotifications}
        />
        <ToggleRow label={t('settings.notifSms')} value={smsNotifications} onChange={setSmsNotifications} />
        <ToggleRow
          label={t('settings.dataSaver')}
          hint={t('settings.dataSaverHint')}
          value={dataSaver}
          onChange={setDataSaver}
        />
      </Card>

      <View style={styles.footer}>
        <Text style={[styles.note, { color: c.inkFaint }]}>
          {profile?.email ?? ''}
        </Text>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  body: { paddingBottom: Spacing.xxl },
  note: {
    fontSize: FontSize.xs,
    lineHeight: LineHeight.xs,
    fontFamily: Fonts.body,
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.sm,
  },
  footer: { marginTop: Spacing.xl },
});
