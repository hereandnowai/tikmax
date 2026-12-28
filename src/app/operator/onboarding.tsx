import { router } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Banner } from '@/components/ui/Banner';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Field } from '@/components/ui/Field';
import { SectionLabel } from '@/components/ui/Screen';
import { COUNTRIES_ALPHABETICAL, WALLET_LABEL, countryOrDefault, type WalletCode } from '@/constants/geography';
import { FontSize, Fonts, LineHeight, MIN_TAP, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/constants/useTheme';
import { useT } from '@/i18n/useT';
import { showAlert } from '@/lib/dialog';
import { errorMessage } from '@/lib/errors';
import { isValidPhone, normalisePhone } from '@/lib/money';
import { useCities, useOperatorApply, useOperatorMe } from '@/lib/queries';
import { useSettings } from '@/store/settingsStore';

/**
 * A coach company applies to sell on tikmax.
 *
 * The fields are the ones an administrator actually needs to decide: the trade
 * and registered names, the company registration (RCCM in UEMOA, ICE in
 * Morocco), the tax number, the transport licence, and a payout wallet. None
 * of it is decoration — a company that cannot produce a transport licence
 * should not be selling seats, and a company with no payout number cannot be
 * paid.
 */
export default function OperatorOnboardingScreen() {
  const { c } = useTheme();
  const { t, lang } = useT();
  const homeCountry = useSettings((s) => s.country);
  const { data: existing } = useOperatorMe();
  const apply = useOperatorApply();

  const [countryCode, setCountryCode] = useState(homeCountry);
  const [form, setForm] = useState({
    name: '',
    legal_name: '',
    registration_number: '',
    tax_id: '',
    transport_licence: '',
    contact_name: '',
    contact_phone: '',
    contact_email: '',
    payout_number: '',
  });
  const [payoutWallet, setPayoutWallet] = useState<WalletCode | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const country = countryOrDefault(countryCode);
  const { data: cities } = useCities(countryCode);
  const [headOfficeCityId, setHeadOfficeCityId] = useState<number | null>(null);

  // Re-applying after a rejection starts from the file already on record, so
  // nobody retypes a dossier to fix one field.
  //
  // This is the documented "adjusting state when a prop changes" pattern: the
  // comparison happens during render and the state is set once, rather than in
  // an effect that would render the empty form first and then replace it.
  const [hydratedFor, setHydratedFor] = useState<number | null>(null);
  if (existing && hydratedFor !== existing.id) {
    setHydratedFor(existing.id);
    setCountryCode(existing.country_code);
    setPayoutWallet(existing.payout_wallet);
    setHeadOfficeCityId(existing.head_office_city_id);
    setForm({
      name: existing.name ?? '',
      legal_name: existing.legal_name ?? '',
      registration_number: existing.registration_number ?? '',
      tax_id: existing.tax_id ?? '',
      transport_licence: existing.transport_licence ?? '',
      contact_name: existing.contact_name ?? '',
      contact_phone: existing.contact_phone ?? '',
      contact_email: existing.contact_email ?? '',
      payout_number: existing.payout_number ?? '',
    });
  }

  const payoutOptions = country.wallets.filter((w) => w !== 'CARD' && w !== 'CASH_COUNTER');
  const locked = existing?.status === 'APPROVED' || existing?.status === 'PENDING';

  function set(key: keyof typeof form, value: string) {
    setForm((f) => ({ ...f, [key]: value }));
    setErrors((e) => ({ ...e, [key]: '' }));
  }

  async function submit() {
    const next: Record<string, string> = {};
    if (form.name.trim().length < 2) next.name = t('passengers.errName');
    if (form.legal_name.trim().length < 2) next.legal_name = t('passengers.errName');
    if (form.registration_number.trim().length < 3) next.registration_number = t('common.required');
    if (form.transport_licence.trim().length < 3) next.transport_licence = t('common.required');
    if (form.contact_name.trim().length < 2) next.contact_name = t('passengers.errName');
    if (!isValidPhone(form.contact_phone, country.code)) {
      next.contact_phone = t('passengers.errPhone', { digits: country.phoneDigits });
    }
    if (!payoutWallet) next.payout_wallet = t('common.required');
    else if (!isValidPhone(form.payout_number, country.code)) {
      next.payout_number = t('passengers.errPhone', { digits: country.phoneDigits });
    }
    setErrors(next);
    if (Object.keys(next).length) return;

    try {
      await apply.mutateAsync({
        name: form.name.trim(),
        legal_name: form.legal_name.trim(),
        country_code: countryCode,
        registration_number: form.registration_number.trim(),
        tax_id: form.tax_id.trim() || undefined,
        transport_licence: form.transport_licence.trim(),
        contact_name: form.contact_name.trim(),
        contact_phone: normalisePhone(form.contact_phone, country.code),
        contact_email: form.contact_email.trim() || undefined,
        head_office_city_id: headOfficeCityId ?? undefined,
        payout_wallet: payoutWallet!,
        payout_number: normalisePhone(form.payout_number, country.code),
      });
      showAlert(t('op.applicationSent'), t('op.applicationSentBody'), [
        { text: t('common.done'), onPress: () => router.replace('/operator') },
      ]);
    } catch (e) {
      showAlert(t('error.title'), errorMessage(e, lang));
    }
  }

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={90}
      style={[styles.root, { backgroundColor: c.canvas }]}>
      <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        {existing?.status === 'PENDING' ? (
          <Banner tone="warning" title={t('op.statusPending')} message={t('op.pendingBanner')} />
        ) : existing?.status === 'REJECTED' ? (
          <Banner
            tone="critical"
            title={t('op.statusRejected')}
            message={t('op.rejectedBanner', { reason: existing.review_note ?? '—' })}
          />
        ) : (
          <Banner tone="info" message={t('op.onboardSubtitle')} />
        )}

        <SectionLabel>{t('op.company')}</SectionLabel>
        <Card style={styles.card}>
          <Field label={t('op.companyName')} value={form.name} onChangeText={(v) => set('name', v)} error={errors.name} editable={!locked} />
          <Field label={t('op.legalName')} value={form.legal_name} onChangeText={(v) => set('legal_name', v)} error={errors.legal_name} editable={!locked} />

          <Text style={[styles.label, { color: c.inkMuted }]}>{t('auth.country')}</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.pills}>
            {COUNTRIES_ALPHABETICAL.map((x) => (
              <Pill
                key={x.code}
                label={`${x.flag} ${lang === 'fr' ? x.nameFr : x.nameEn}`}
                active={countryCode === x.code}
                onPress={() => {
                  if (locked) return;
                  setCountryCode(x.code);
                  setPayoutWallet(null);
                  setHeadOfficeCityId(null);
                }}
              />
            ))}
          </ScrollView>

          {cities?.length ? (
            <>
              <Text style={[styles.label, { color: c.inkMuted }]}>{t('op.headOfficeCity')}</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.pills}>
                {cities.slice(0, 12).map((city) => (
                  <Pill
                    key={city.id}
                    label={city.name}
                    active={headOfficeCityId === city.id}
                    onPress={() => setHeadOfficeCityId(city.id)}
                  />
                ))}
              </ScrollView>
            </>
          ) : null}
        </Card>

        <SectionLabel>{t('admin.reviewApplication')}</SectionLabel>
        <Card style={styles.card}>
          <Field label={t('op.registrationNumber')} value={form.registration_number} onChangeText={(v) => set('registration_number', v)} autoCapitalize="characters" mono error={errors.registration_number} editable={!locked} />
          <Field label={`${t('op.taxId')} (${t('common.optional')})`} value={form.tax_id} onChangeText={(v) => set('tax_id', v)} autoCapitalize="characters" mono editable={!locked} />
          <Field label={t('op.transportLicence')} value={form.transport_licence} onChangeText={(v) => set('transport_licence', v)} autoCapitalize="characters" mono error={errors.transport_licence} editable={!locked} />
        </Card>

        <SectionLabel>{t('op.contactName')}</SectionLabel>
        <Card style={styles.card}>
          <Field label={t('op.contactName')} value={form.contact_name} onChangeText={(v) => set('contact_name', v)} autoCapitalize="words" error={errors.contact_name} />
          <Field label={t('op.contactPhone')} value={form.contact_phone} onChangeText={(v) => set('contact_phone', v.replace(/[^0-9]/g, ''))} keyboardType="phone-pad" prefix={country.dialCode} mono maxLength={country.phoneDigits} error={errors.contact_phone} />
          <Field label={`${t('op.contactEmail')} (${t('common.optional')})`} value={form.contact_email} onChangeText={(v) => set('contact_email', v)} keyboardType="email-address" autoCapitalize="none" />
        </Card>

        <SectionLabel>{t('op.payoutWallet')}</SectionLabel>
        <Card style={styles.card}>
          <Text style={[styles.hint, { color: c.inkMuted }]}>{t('op.payoutHint')}</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.pills}>
            {payoutOptions.map((w) => (
              <Pill
                key={w}
                label={WALLET_LABEL[w].startsWith('wallet.') ? t(WALLET_LABEL[w] as 'wallet.cash') : WALLET_LABEL[w]}
                active={payoutWallet === w}
                onPress={() => setPayoutWallet(w)}
              />
            ))}
          </ScrollView>
          {errors.payout_wallet ? <Text style={[styles.error, { color: c.critical }]}>{errors.payout_wallet}</Text> : null}
          <Field label={t('op.payoutNumber')} value={form.payout_number} onChangeText={(v) => set('payout_number', v.replace(/[^0-9]/g, ''))} keyboardType="phone-pad" prefix={country.dialCode} mono maxLength={country.phoneDigits} error={errors.payout_number} />
        </Card>
      </ScrollView>

      <SafeAreaView edges={['bottom']} style={[styles.bar, { backgroundColor: c.surface, borderTopColor: c.rule }]}>
        <Button
          title={t('op.submitApplication')}
          onPress={submit}
          loading={apply.isPending}
          disabled={existing?.status === 'APPROVED'}
          block
        />
      </SafeAreaView>
    </KeyboardAvoidingView>
  );
}

function Pill({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  const { c } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ selected: active }}
      style={[
        styles.pill,
        { borderColor: active ? c.primary : c.rule, backgroundColor: active ? c.primaryFill : c.surface },
      ]}>
      <Text style={[styles.pillText, { color: active ? c.primary : c.inkMuted }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  body: { padding: Spacing.lg, paddingBottom: Spacing.xl, gap: Spacing.sm },
  card: { gap: Spacing.md, marginHorizontal: 0 },
  label: { fontSize: FontSize.sm, fontFamily: Fonts.bodyMedium },
  hint: { fontSize: FontSize.xs, lineHeight: LineHeight.xs, fontFamily: Fonts.body },
  pills: { gap: Spacing.sm, paddingVertical: 2 },
  pill: {
    minHeight: MIN_TAP - 6,
    justifyContent: 'center',
    paddingHorizontal: Spacing.md,
    borderRadius: Radius.pill,
    borderWidth: 1.5,
  },
  pillText: { fontSize: FontSize.sm, fontFamily: Fonts.bodyMedium },
  error: { fontSize: FontSize.xs, fontFamily: Fonts.body },
  bar: { padding: Spacing.lg, borderTopWidth: StyleSheet.hairlineWidth },
});
