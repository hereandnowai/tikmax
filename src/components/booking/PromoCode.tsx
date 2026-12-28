import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Field } from '@/components/ui/Field';
import { Sheet } from '@/components/ui/Sheet';
import { FontSize, Fonts, LineHeight, Spacing } from '@/constants/theme';
import { useTheme } from '@/constants/useTheme';
import { useT } from '@/i18n/useT';
import { errorMessage } from '@/lib/errors';
import { useOffers, usePreviewOffer } from '@/lib/queries';
import type { Offer, OfferPreview } from '@/types/domain';

/**
 * The promo-code line at checkout.
 *
 * "Apply" asks the server what the code is worth on these exact seats; the
 * app never computes a discount it has not been told about. The server checks
 * the code again, and re-prices it, when the payment is actually started.
 */
export function PromoCode({
  tripId,
  seatIds,
  applied,
  onApplied,
  disabled,
}: {
  tripId: number;
  seatIds: string[];
  applied: OfferPreview | null;
  onApplied: (offer: OfferPreview | null) => void;
  disabled?: boolean;
}) {
  const { c } = useTheme();
  const { t, lang, moneyIn } = useT();
  const preview = usePreviewOffer();
  const { data: offers } = useOffers(tripId);
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | undefined>();
  const [listOpen, setListOpen] = useState(false);

  async function apply(value: string) {
    const trimmed = value.trim().toUpperCase();
    if (!trimmed) return;
    setError(undefined);
    try {
      onApplied(await preview.mutateAsync({ code: trimmed, tripId, seatIds }));
      setCode('');
      setListOpen(false);
    } catch (e) {
      setError(errorMessage(e, lang));
      setListOpen(false);
    }
  }

  if (applied) {
    return (
      <Card style={styles.card}>
        <View style={styles.appliedRow}>
          <Ionicons name="pricetag" size={18} color={c.success} />
          <View style={styles.appliedText}>
            <Text style={[styles.appliedTitle, { color: c.ink }]}>{t('offer.applied', { code: applied.code })}</Text>
            <Text style={[styles.meta, { color: c.inkMuted }]}>{applied.title}</Text>
          </View>
          <Text style={[styles.amount, { color: c.success }]}>
            {t('offer.flatOff', { amount: moneyIn(applied.discount, applied.currency) })}
          </Text>
        </View>
        {!disabled ? (
          <View style={styles.removeRow}>
            <Button title={t('offer.remove')} variant="ghost" size="sm" onPress={() => onApplied(null)} />
          </View>
        ) : null}
      </Card>
    );
  }

  if (disabled) return null;

  return (
    <Card style={styles.card}>
      <View style={styles.inputRow}>
        <View style={styles.input}>
          <Field
            label={t('offer.promoCode')}
            placeholder={t('offer.enterCode')}
            value={code}
            onChangeText={(v) => {
              setCode(v.toUpperCase().replace(/[^A-Z0-9]/g, ''));
              setError(undefined);
            }}
            autoCapitalize="characters"
            autoCorrect={false}
            maxLength={20}
            mono
            error={error}
          />
        </View>
        <Button
          title={t('offer.apply')}
          variant="outline"
          onPress={() => apply(code)}
          loading={preview.isPending}
          disabled={code.length < 3}
          style={styles.applyButton}
        />
      </View>
      {offers?.length ? (
        <Pressable onPress={() => setListOpen(true)} accessibilityRole="button" style={styles.seeOffers}>
          <Ionicons name="gift-outline" size={16} color={c.primary} />
          <Text style={[styles.seeOffersText, { color: c.primary }]}>
            {t('offer.seeOffers')} ({offers.length})
          </Text>
        </Pressable>
      ) : null}

      <Sheet visible={listOpen} title={t('offer.available')} onClose={() => setListOpen(false)}>
        {(offers ?? []).map((offer) => (
          <OfferRow key={offer.id} offer={offer} onUse={() => apply(offer.code)} busy={preview.isPending} />
        ))}
      </Sheet>
    </Card>
  );
}

/** One offer, described the way a traveller reads a poster at the gare. */
export function OfferRow({ offer, onUse, busy }: { offer: Offer; onUse?: () => void; busy?: boolean }) {
  const { c } = useTheme();
  const { t, moneyIn, dateShort } = useT();
  const headline =
    offer.discount_type === 'PERCENT'
      ? t('offer.percentOff', { value: offer.discount_value })
      : t('offer.flatOff', { amount: moneyIn(offer.discount_value, offer.currency) });
  const conditions = [
    offer.discount_type === 'PERCENT' && offer.max_discount
      ? t('offer.upTo', { amount: moneyIn(offer.max_discount, offer.currency) })
      : null,
    offer.min_fare > 0 ? t('offer.minFare', { amount: moneyIn(offer.min_fare, offer.currency) }) : null,
    offer.ends_at ? t('offer.until', { date: dateShort(offer.ends_at.slice(0, 10)) }) : null,
  ].filter(Boolean);

  return (
    <View style={[styles.offer, { borderColor: c.rule }]}>
      <View style={styles.offerHead}>
        <Text style={[styles.offerHeadline, { color: c.primary }]}>{headline}</Text>
        <Text style={[styles.offerCode, { color: c.ink, backgroundColor: c.sectionFill }]}>{offer.code}</Text>
      </View>
      <Text style={[styles.appliedTitle, { color: c.ink }]}>{offer.title}</Text>
      {offer.description ? <Text style={[styles.meta, { color: c.inkMuted }]}>{offer.description}</Text> : null}
      {conditions.length ? <Text style={[styles.meta, { color: c.inkFaint }]}>{conditions.join(' · ')}</Text> : null}
      <Text style={[styles.meta, { color: c.inkFaint }]}>
        {offer.funded_by === 'OPERATOR'
          ? t('offer.fundedByOperator', { operator: offer.operator_name ?? '' })
          : t('offer.fundedByTikmax')}
      </Text>
      {onUse ? (
        <View style={styles.removeRow}>
          <Button title={t('offer.use')} size="sm" onPress={onUse} loading={busy} />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { gap: Spacing.sm, marginHorizontal: 0 },
  inputRow: { flexDirection: 'row', alignItems: 'flex-end', gap: Spacing.sm },
  input: { flex: 1 },
  applyButton: { marginBottom: 2 },
  seeOffers: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 4 },
  seeOffersText: { fontSize: FontSize.sm, fontFamily: Fonts.bodySemiBold },
  appliedRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
  appliedText: { flex: 1, gap: 2 },
  appliedTitle: { fontSize: FontSize.md, fontFamily: Fonts.bodySemiBold },
  amount: { fontSize: FontSize.md, fontFamily: Fonts.monoBold },
  removeRow: { alignItems: 'flex-start' },
  meta: { fontSize: FontSize.sm, lineHeight: LineHeight.sm, fontFamily: Fonts.body },
  offer: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 12, padding: Spacing.md, gap: 4 },
  offerHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  offerHeadline: { fontSize: FontSize.xl, fontFamily: Fonts.monoBold },
  offerCode: { fontSize: FontSize.sm, fontFamily: Fonts.monoBold, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6, overflow: 'hidden' },
});
