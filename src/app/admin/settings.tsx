import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { RefundPolicyEditor } from '@/components/portal/RefundPolicyEditor';
import { RoleGuard } from '@/components/portal/RoleGuard';
import { Banner } from '@/components/ui/Banner';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Field } from '@/components/ui/Field';
import { Loading, SectionLabel } from '@/components/ui/Screen';
import { Sheet } from '@/components/ui/Sheet';
import { ToggleRow } from '@/components/ui/ToggleRow';
import { FontSize, Fonts, Spacing } from '@/constants/theme';
import { useTheme } from '@/constants/useTheme';
import type { TranslationKey } from '@/i18n';
import { useT } from '@/i18n/useT';
import { showAlert } from '@/lib/dialog';
import { errorMessage } from '@/lib/errors';
import { DEFAULT_REFUND_TIERS, type RefundTier } from '@/lib/refund';
import { useAdminCountries, useAdminSettings, useSetSetting, useUpdateCountry } from '@/lib/queries';
import type { AdminCountry } from '@/types/domain';

const NUMERIC_KEYS = ['seat_hold_minutes', 'max_seats_per_booking', 'default_commission_rate'] as const;

/**
 * Values an administrator can change without a deploy: the engine's limits,
 * the default cancellation terms, and each market's VAT rate and service fee.
 * Every change is bounded on the server and written to the audit log.
 */
export default function AdminSettingsScreen() {
  return (
    <RoleGuard allow={['ADMIN']}>
      <Settings />
    </RoleGuard>
  );
}

function Settings() {
  const { c } = useTheme();
  const { t, lang, moneyIn } = useT();
  const { data: settings, isLoading } = useAdminSettings(true);
  const { data: countries } = useAdminCountries(true);
  const setSetting = useSetSetting();
  const updateCountry = useUpdateCountry();
  const [values, setValues] = useState<Record<string, string>>({});
  const [editing, setEditing] = useState<AdminCountry | null>(null);
  const [vat, setVat] = useState('');
  const [fee, setFee] = useState('');
  const [active, setActive] = useState(true);

  if (isLoading || !settings) return <Loading />;

  const current = (key: string) => settings.find((s) => s.key === key)?.value;

  async function saveSetting(key: string, value: unknown) {
    try {
      await setSetting.mutateAsync({ key, value });
      showAlert(t('admin.saved'), '');
    } catch (e) {
      showAlert(t('error.title'), errorMessage(e, lang));
    }
  }

  function openCountry(country: AdminCountry) {
    setVat(String(Math.round(country.vat_rate * 10000) / 100));
    setFee(String(country.booking_fee_per_seat));
    setActive(country.active);
    setEditing(country);
  }

  async function saveCountry() {
    if (!editing) return;
    try {
      await updateCountry.mutateAsync({
        code: editing.code,
        vatRate: Number(vat.replace(',', '.')) / 100,
        bookingFee: Number(fee.replace(',', '.')),
        active,
      });
      setEditing(null);
    } catch (e) {
      showAlert(t('error.title'), errorMessage(e, lang));
    }
  }

  const tiers = (current('refund_tiers') as RefundTier[] | undefined) ?? DEFAULT_REFUND_TIERS;

  return (
    <ScrollView style={{ backgroundColor: c.canvas }} contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
      <Card style={styles.card}>
        {NUMERIC_KEYS.map((key) => {
          const saved = String(current(key) ?? '');
          const value = values[key] ?? saved;
          return (
            <View key={key} style={styles.settingRow}>
              <View style={styles.flex}>
                <Field
                  label={t(`admin.setting.${key}` as TranslationKey)}
                  value={value}
                  onChangeText={(v) => setValues((s) => ({ ...s, [key]: v.replace(/[^0-9.]/g, '') }))}
                  keyboardType="decimal-pad"
                  mono
                />
              </View>
              <Button
                title={t('common.save')}
                size="sm"
                variant="outline"
                disabled={value === saved || value === ''}
                onPress={() => saveSetting(key, Number(value))}
                style={styles.saveButton}
              />
            </View>
          );
        })}
      </Card>

      <SectionLabel>{t('admin.setting.refund_tiers')}</SectionLabel>
      <RefundPolicyEditor
        key={JSON.stringify(tiers)}
        initial={tiers}
        onSave={(next) => saveSetting('refund_tiers', next)}
        saving={setSetting.isPending}
      />

      <SectionLabel>{t('admin.countries')}</SectionLabel>
      <Banner tone="warning" message={t('admin.countryHint')} />
      <Card flush>
        {(countries ?? []).map((country, i, all) => (
          <Pressable
            key={country.code}
            onPress={() => openCountry(country)}
            accessibilityRole="button"
            style={[
              styles.countryRow,
              { borderBottomColor: c.rule, borderBottomWidth: i === all.length - 1 ? 0 : StyleSheet.hairlineWidth },
              !country.active && { opacity: 0.55 },
            ]}>
            <Text style={styles.flag}>{country.flag}</Text>
            <View style={styles.flex}>
              <Text style={[styles.countryName, { color: c.ink }]}>{lang === 'fr' ? country.name_fr : country.name_en}</Text>
              <Text style={[styles.meta, { color: c.inkMuted }]}>
                {country.currency} · {t('admin.vatRate')} {(country.vat_rate * 100).toFixed(2).replace(/\.?0+$/, '')} ·{' '}
                {moneyIn(country.booking_fee_per_seat, country.currency)}
              </Text>
            </View>
          </Pressable>
        ))}
      </Card>

      <Sheet
        visible={!!editing}
        title={editing ? `${editing.flag} ${lang === 'fr' ? editing.name_fr : editing.name_en}` : ''}
        onClose={() => setEditing(null)}
        footer={<Button title={t('common.save')} onPress={saveCountry} loading={updateCountry.isPending} block />}>
        <Field label={t('admin.vatRate')} value={vat} onChangeText={(v) => setVat(v.replace(/[^0-9.,]/g, ''))} keyboardType="decimal-pad" mono />
        <Field
          label={`${t('admin.bookingFee')} (${editing?.currency ?? ''})`}
          value={fee}
          onChangeText={(v) => setFee(v.replace(/[^0-9.,]/g, ''))}
          keyboardType="decimal-pad"
          mono
        />
        <ToggleRow label={t('admin.countryActive')} value={active} onChange={setActive} />
      </Sheet>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  body: { padding: Spacing.lg, gap: Spacing.md, paddingBottom: Spacing.xxl },
  card: { gap: Spacing.md, marginHorizontal: 0 },
  settingRow: { flexDirection: 'row', alignItems: 'flex-end', gap: Spacing.sm },
  saveButton: { marginBottom: 4 },
  flex: { flex: 1 },
  countryRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, paddingHorizontal: Spacing.lg, paddingVertical: Spacing.md },
  flag: { fontSize: 22 },
  countryName: { fontSize: FontSize.md, fontFamily: Fonts.bodySemiBold },
  meta: { fontSize: FontSize.sm, fontFamily: Fonts.body },
});
