import { StyleSheet, Text, View } from 'react-native';

import { Card } from '@/components/ui/Card';
import { FontSize, Fonts, Spacing } from '@/constants/theme';
import { useTheme } from '@/constants/useTheme';
import { useT } from '@/i18n/useT';
import type { FareBreakdown } from '@/lib/fare';

export function FareSummary({ fare, offerCode }: { fare: FareBreakdown; offerCode?: string }) {
  const { c } = useTheme();
  const { t, tn, moneyIn } = useT();
  const money = (v: number) => moneyIn(v, fare.currency);

  return (
    <Card style={styles.card}>
      <Text style={[styles.title, { color: c.ink }]}>{t('review.fareTitle')}</Text>
      <Row label={tn('review.fareSeats', fare.seatCount)} value={money(fare.fare)} />
      {fare.discount > 0 ? (
        <Row label={t('review.fareDiscount', { code: offerCode ?? '' })} value={`−${money(fare.discount)}`} />
      ) : null}
      <Row label={t('review.fareBooking')} value={money(fare.bookingFee)} />
      {/* The VAT rate varies by country, so it is labelled rather than assumed. */}
      <Row label={t('review.fareTax', { rate: (fare.vatRate * 100).toFixed(0) })} value={money(fare.tax)} />
      <View style={[styles.divider, { backgroundColor: c.rule }]} />
      <Row label={t('review.fareTotal')} value={money(fare.total)} strong />
    </Card>
  );
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  const { c } = useTheme();
  return (
    <View style={styles.row}>
      <Text style={[strong ? styles.strongLabel : styles.label, { color: strong ? c.ink : c.inkMuted }]}>
        {label}
      </Text>
      <Text style={[strong ? styles.strongValue : styles.value, { color: c.ink }]}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { gap: Spacing.sm, marginHorizontal: 0 },
  title: { fontSize: FontSize.md, fontFamily: Fonts.display, marginBottom: 2 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: Spacing.md },
  label: { flex: 1, fontSize: FontSize.sm, fontFamily: Fonts.body },
  value: { fontSize: FontSize.sm, fontFamily: Fonts.mono },
  strongLabel: { flex: 1, fontSize: FontSize.md, fontFamily: Fonts.bodyBold },
  strongValue: { fontSize: FontSize.lg, fontFamily: Fonts.monoBold },
  divider: { height: StyleSheet.hairlineWidth, marginVertical: 4 },
});
