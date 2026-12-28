import { useMemo, useState } from 'react';
import { FlatList, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Chip } from '@/components/ui/Chip';
import { EmptyState } from '@/components/ui/EmptyState';
import { Field } from '@/components/ui/Field';
import { Pill } from '@/components/ui/Pill';
import { Loading } from '@/components/ui/Screen';
import { Segmented } from '@/components/ui/Segmented';
import { Sheet } from '@/components/ui/Sheet';
import type { CurrencyCode } from '@/constants/geography';
import { FontSize, Fonts, LineHeight, Spacing } from '@/constants/theme';
import { useTheme } from '@/constants/useTheme';
import { useT } from '@/i18n/useT';
import { isIsoDate } from '@/lib/dates';
import { showAlert } from '@/lib/dialog';
import { errorMessage } from '@/lib/errors';
import { useCountries, useManagedOffers, useSetOfferActive, useUpsertOffer } from '@/lib/queries';
import type { DiscountType, ManagedOffer, OfferInput } from '@/types/domain';

interface Form {
  id?: number;
  code: string;
  title: string;
  description: string;
  type: DiscountType;
  value: string;
  maxDiscount: string;
  minFare: string;
  endsAt: string;
  usageLimit: string;
  perUserLimit: string;
  currency: CurrencyCode;
}

const blank = (currency: CurrencyCode): Form => ({
  code: '',
  title: '',
  description: '',
  type: 'PERCENT',
  value: '',
  maxDiscount: '',
  minFare: '',
  endsAt: '',
  usageLimit: '',
  perUserLimit: '1',
  currency,
});

const numOrNull = (v: string) => (v.trim() === '' ? null : Number(v.replace(',', '.')));

/**
 * Promo codes, for both back offices.
 *
 * An operator manages its own codes, always in its own currency; the discount
 * comes out of its share of each sale. An administrator sees every code and
 * creates tikmax-funded ones in any currency. The server enforces both — this
 * component only decides which fields to show.
 */
export function OffersManager({ scope, defaultCurrency }: { scope: 'operator' | 'admin'; defaultCurrency: CurrencyCode }) {
  const { c } = useTheme();
  const { t, tn, lang, moneyIn, dateShort } = useT();
  const { data, isLoading, refetch, isRefetching } = useManagedOffers();
  const upsert = useUpsertOffer();
  const setActive = useSetOfferActive();
  const { data: countries } = useCountries();
  const currencies = useMemo(
    () => [...new Set((countries ?? []).map((ct) => ct.currency as CurrencyCode))].sort(),
    [countries],
  );

  const [form, setForm] = useState<Form | null>(null);
  const [errors, setErrors] = useState<Partial<Record<keyof Form, string>>>({});

  function open(offer?: ManagedOffer) {
    setErrors({});
    setForm(
      offer
        ? {
            id: offer.id,
            code: offer.code,
            title: offer.title,
            description: offer.description ?? '',
            type: offer.discount_type,
            value: String(offer.discount_value),
            maxDiscount: offer.max_discount != null ? String(offer.max_discount) : '',
            minFare: offer.min_fare ? String(offer.min_fare) : '',
            endsAt: offer.ends_at ? offer.ends_at.slice(0, 10) : '',
            usageLimit: offer.usage_limit != null ? String(offer.usage_limit) : '',
            perUserLimit: String(offer.per_user_limit),
            currency: offer.currency,
          }
        : blank(defaultCurrency),
    );
  }

  async function save() {
    if (!form) return;
    const next: typeof errors = {};
    const value = Number(form.value.replace(',', '.'));
    if (!/^[A-Z0-9]{3,20}$/.test(form.code)) next.code = t('offer.codeHint');
    if (form.title.trim().length < 2) next.title = t('error.invalidOffer');
    if (!(value > 0) || (form.type === 'PERCENT' && value > 90)) next.value = t('error.invalidOffer');
    if (form.endsAt && !isIsoDate(form.endsAt)) next.endsAt = t('error.invalidRange');
    setErrors(next);
    if (Object.keys(next).length) return;

    const input: OfferInput = {
      ...(form.id ? { id: form.id } : {}),
      code: form.code,
      title: form.title.trim(),
      description: form.description.trim(),
      discount_type: form.type,
      discount_value: value,
      max_discount: form.type === 'PERCENT' ? numOrNull(form.maxDiscount) : null,
      min_fare: numOrNull(form.minFare) ?? 0,
      // End of the chosen day, not its first second.
      ends_at: form.endsAt ? `${form.endsAt}T23:59:59` : null,
      usage_limit: numOrNull(form.usageLimit),
      per_user_limit: numOrNull(form.perUserLimit) ?? 1,
      ...(scope === 'admin' && !form.id ? { currency: form.currency, operator_id: null } : {}),
    };
    try {
      await upsert.mutateAsync(input);
      setForm(null);
    } catch (e) {
      showAlert(t('error.title'), errorMessage(e, lang));
    }
  }

  function status(offer: ManagedOffer): { label: string; tone: 'success' | 'neutral' | 'warning' } {
    if (!offer.active) return { label: t('offer.inactive'), tone: 'neutral' };
    if (offer.ends_at && new Date(offer.ends_at) < new Date()) return { label: t('offer.expired'), tone: 'warning' };
    return { label: t('offer.live'), tone: 'success' };
  }

  if (isLoading) return <Loading />;

  const patch = (p: Partial<Form>) => setForm((f) => (f ? { ...f, ...p } : f));

  return (
    <View style={[styles.root, { backgroundColor: c.canvas }]}>
      <FlatList
        data={data ?? []}
        keyExtractor={(o) => String(o.id)}
        contentContainerStyle={styles.list}
        refreshing={isRefetching}
        onRefresh={refetch}
        ListHeaderComponent={
          scope === 'admin' ? <Text style={[styles.hint, { color: c.inkMuted }]}>{t('offer.fundedHint')}</Text> : null
        }
        ListEmptyComponent={
          <EmptyState icon="pricetags-outline" title={t('offer.emptyManaged')} message={t('offer.emptyManagedBody')} />
        }
        renderItem={({ item }) => {
          const s = status(item);
          return (
            <Pressable onPress={() => open(item)} accessibilityRole="button">
              <Card style={styles.card}>
                <View style={styles.cardHead}>
                  <Text style={[styles.code, { color: c.ink }]}>{item.code}</Text>
                  <Pill label={s.label} tone={s.tone} />
                  <View style={styles.spacer} />
                  <Switch
                    value={item.active}
                    onValueChange={(active) =>
                      setActive
                        .mutateAsync({ offerId: item.id, active })
                        .catch((e) => showAlert(t('error.title'), errorMessage(e, lang)))
                    }
                    trackColor={{ true: c.primary, false: c.rule }}
                    accessibilityLabel={item.code}
                  />
                </View>
                <Text style={[styles.title, { color: c.ink }]}>{item.title}</Text>
                <Text style={[styles.meta, { color: c.inkMuted }]}>
                  {item.discount_type === 'PERCENT'
                    ? t('offer.percentOff', { value: item.discount_value })
                    : t('offer.flatOff', { amount: moneyIn(item.discount_value, item.currency) })}
                  {item.max_discount ? ` · ${t('offer.upTo', { amount: moneyIn(item.max_discount, item.currency) })}` : ''}
                  {item.ends_at ? ` · ${t('offer.until', { date: dateShort(item.ends_at.slice(0, 10)) })}` : ''}
                </Text>
                <Text style={[styles.meta, { color: c.inkFaint }]}>
                  {tn('offer.usage', item.redemptions, { amount: moneyIn(item.discount_total, item.currency) })}
                  {item.usage_limit ? ` / ${item.usage_limit}` : ''}
                  {scope === 'admin'
                    ? ` · ${item.operator_name ? t('offer.fundedByOperator', { operator: item.operator_name }) : t('offer.fundedByTikmax')}`
                    : ''}
                </Text>
              </Card>
            </Pressable>
          );
        }}
      />

      <SafeAreaView edges={['bottom']} style={[styles.bar, { backgroundColor: c.surface, borderTopColor: c.rule }]}>
        <Button title={t('offer.new')} icon="add" onPress={() => open()} block />
      </SafeAreaView>

      <Sheet
        visible={!!form}
        title={form?.id ? t('offer.edit') : t('offer.new')}
        onClose={() => setForm(null)}
        footer={<Button title={t('common.save')} onPress={save} loading={upsert.isPending} block />}>
        {form ? (
          <>
            <Field
              label={t('offer.code')}
              hint={t('offer.codeHint')}
              value={form.code}
              onChangeText={(v) => patch({ code: v.toUpperCase().replace(/[^A-Z0-9]/g, '') })}
              autoCapitalize="characters"
              autoCorrect={false}
              maxLength={20}
              mono
              error={errors.code}
            />
            <Field label={t('offer.titleLabel')} value={form.title} onChangeText={(v) => patch({ title: v })} maxLength={80} error={errors.title} />
            <Field label={t('offer.description')} value={form.description} onChangeText={(v) => patch({ description: v })} maxLength={300} multiline />

            <Segmented
              options={[
                { key: 'PERCENT', label: t('offer.typePercent') },
                { key: 'FLAT', label: t('offer.typeFlat') },
              ]}
              value={form.type}
              onChange={(type) => patch({ type })}
            />

            {scope === 'admin' && !form.id ? (
              <View style={styles.currencyBlock}>
                <Text style={[styles.label, { color: c.inkMuted }]}>{t('offer.currency')}</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
                  {currencies.map((cur) => (
                    <Chip key={cur} label={cur} selected={form.currency === cur} onPress={() => patch({ currency: cur })} />
                  ))}
                </ScrollView>
              </View>
            ) : null}

            <Field
              label={`${t('offer.value')} (${form.type === 'PERCENT' ? '%' : form.currency})`}
              value={form.value}
              onChangeText={(v) => patch({ value: v.replace(/[^0-9.,]/g, '') })}
              keyboardType="decimal-pad"
              mono
              error={errors.value}
            />
            {form.type === 'PERCENT' ? (
              <Field
                label={`${t('offer.maxDiscount')} (${form.currency})`}
                value={form.maxDiscount}
                onChangeText={(v) => patch({ maxDiscount: v.replace(/[^0-9.,]/g, '') })}
                keyboardType="decimal-pad"
                mono
              />
            ) : null}
            <Field
              label={`${t('offer.minFareLabel')} (${form.currency})`}
              value={form.minFare}
              onChangeText={(v) => patch({ minFare: v.replace(/[^0-9.,]/g, '') })}
              keyboardType="decimal-pad"
              mono
            />
            <Field
              label={t('offer.endsAt')}
              value={form.endsAt}
              onChangeText={(v) => patch({ endsAt: v.replace(/[^0-9-]/g, '') })}
              placeholder="2026-12-31"
              maxLength={10}
              mono
              error={errors.endsAt}
            />
            <View style={styles.pair}>
              <View style={styles.pairItem}>
                <Field
                  label={t('offer.usageLimit')}
                  value={form.usageLimit}
                  onChangeText={(v) => patch({ usageLimit: v.replace(/[^0-9]/g, '') })}
                  keyboardType="number-pad"
                  mono
                />
              </View>
              <View style={styles.pairItem}>
                <Field
                  label={t('offer.perUserLimit')}
                  value={form.perUserLimit}
                  onChangeText={(v) => patch({ perUserLimit: v.replace(/[^0-9]/g, '') })}
                  keyboardType="number-pad"
                  mono
                />
              </View>
            </View>
          </>
        ) : null}
      </Sheet>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  list: { padding: Spacing.lg, gap: Spacing.md, flexGrow: 1 },
  hint: { fontSize: FontSize.sm, lineHeight: LineHeight.sm, fontFamily: Fonts.body },
  card: { gap: 4, marginHorizontal: 0 },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  spacer: { flex: 1 },
  code: { fontSize: FontSize.lg, fontFamily: Fonts.monoBold, letterSpacing: 1 },
  title: { fontSize: FontSize.md, fontFamily: Fonts.bodySemiBold },
  meta: { fontSize: FontSize.sm, fontFamily: Fonts.body },
  bar: { padding: Spacing.lg, borderTopWidth: StyleSheet.hairlineWidth },
  currencyBlock: { gap: 6 },
  label: { fontSize: FontSize.sm, fontFamily: Fonts.bodyMedium },
  chips: { gap: Spacing.sm },
  pair: { flexDirection: 'row', gap: Spacing.sm },
  pairItem: { flex: 1 },
});
