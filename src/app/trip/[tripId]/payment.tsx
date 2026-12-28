import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Banner } from '@/components/ui/Banner';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Field } from '@/components/ui/Field';
import { Loading } from '@/components/ui/Screen';
import { WALLET_LABEL, countryOrDefault, type WalletCode } from '@/constants/geography';
import { FontSize, Fonts, LineHeight, MIN_TAP, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/constants/useTheme';
import { useT } from '@/i18n/useT';
import { showAlert } from '@/lib/dialog';
import { errorCode, errorMessage } from '@/lib/errors';
import { computeFare } from '@/lib/fare';
import { isValidPhone, normalisePhone } from '@/lib/money';
import {
  WALLET_META,
  formatCountdown,
  secondsUntil,
  simulateWalletApproval,
  walletsForCountry,
} from '@/lib/payments';
import { useInitiatePayment, usePaymentIntent, useTripSeats } from '@/lib/queries';
import { useBookingDraft } from '@/store/bookingDraft';

/**
 * Checkout.
 *
 * Mobile money is asynchronous, so this screen has two states: choosing a
 * wallet, then waiting for the traveller to approve the push on their handset.
 * No booking exists until the money is confirmed; the seats are held by the
 * payment intent in the meantime, and released the moment it expires or fails.
 */
export default function PaymentScreen() {
  const { tripId, date } = useLocalSearchParams<{ tripId: string; date: string }>();
  const id = Number(tripId);
  const { c } = useTheme();
  const { t, lang, moneyIn } = useT();

  const { data } = useTripSeats(id, date);
  const draft = useBookingDraft();
  const initiate = useInitiatePayment();

  const country = countryOrDefault(data?.trip.from_country);
  const { primary, more } = useMemo(() => walletsForCountry(country), [country]);

  const [wallet, setWallet] = useState<WalletCode | null>(draft.wallet ?? primary[0] ?? null);
  const [showMore, setShowMore] = useState(false);
  const [payerPhone, setPayerPhone] = useState(draft.payerPhone || draft.contactPhone);
  const [phoneError, setPhoneError] = useState<string | undefined>();

  // The intent id lives in the draft store, not in local state, so there is
  // only one place that knows whether a payment is in flight.
  const intentId = draft.paymentIntentId;
  const { data: intent } = usePaymentIntent(intentId);
  const navigated = useRef(false);

  // The countdown is derived, not mirrored: a one-second tick re-renders, and
  // the remaining time is computed from the deadline each time. Storing it in
  // state would mean two sources of truth for the same clock.
  const [, tick] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(timer);
  }, []);
  const secondsLeft = secondsUntil(intent?.expires_at ?? draft.holdExpiresAt);

  // The intent is the source of truth for what happened, whether the answer
  // came from the poll or from the simulated callback.
  useEffect(() => {
    if (!intent || navigated.current) return;
    if (intent.status === 'CONFIRMED' && intent.booking_id) {
      navigated.current = true;
      draft.reset();
      router.replace({
        pathname: '/booking/[bookingId]/confirmation',
        params: { bookingId: intent.booking_id },
      });
    } else if (intent.status === 'FAILED' || intent.status === 'EXPIRED') {
      draft.setIntent(null);
      showAlert(
        t('payment.failedTitle'),
        intent.status === 'EXPIRED' ? t('payment.expired') : t('error.paymentFailed'),
      );
    }
  }, [intent]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!data) return <Loading />;
  const { trip } = data;

  const fare = computeFare(draft.seats, {
    baseFare: trip.base_fare,
    sleeperMultiplier: trip.sleeper_multiplier,
    currency: trip.currency,
    vatRate: trip.vat_rate,
    bookingFeePerSeat: trip.booking_fee_per_seat,
  }, draft.offer?.discount ?? 0);

  const expired = secondsLeft <= 0;
  const waiting = !!intent && (intent.status === 'PUSHED' || intent.status === 'PENDING');
  const cashSelected = wallet === 'CASH_COUNTER';

  function walletName(code: WalletCode): string {
    const label = WALLET_LABEL[code];
    return label.startsWith('wallet.') ? t(label as 'wallet.cash') : label;
  }

  async function pay() {
    if (!wallet || expired) return;
    // Cash at a counter is collected by a clerk, so no wallet number is needed.
    if (!cashSelected && !isValidPhone(payerPhone, country.code)) {
      setPhoneError(t('passengers.errPhone', { digits: country.phoneDigits }));
      return;
    }

    try {
      const created = await initiate.mutateAsync({
        tripId: id,
        date,
        seats: draft.passengers.map((p) => ({
          seat_id: p.seatId,
          name: p.name.trim(),
          age: Number(p.age),
          gender: p.gender,
          ...(draft.isCrossBorder
            ? { id_document_type: p.idDocumentType, id_document_number: p.idDocumentNumber.trim() }
            : {}),
        })),
        boardingPointId: draft.boardingPointId!,
        droppingPointId: draft.droppingPointId!,
        contactPhone: draft.contactPhone,
        contactEmail: draft.contactEmail,
        wallet,
        payerPhone: cashSelected ? draft.contactPhone : normalisePhone(payerPhone, country.code),
        buyerName: draft.buyerName || undefined,
        offerCode: draft.offer?.code,
      });

      draft.setWallet(wallet, payerPhone);
      draft.setIntent(created.id);

      // ── Simulation seam. In production the provider pushes to the handset
      // and calls back; see the header of src/lib/payments.ts.
      if (!cashSelected) {
        simulateWalletApproval(created.id).catch(() => {
          // The poll will surface whatever state the intent ends up in.
        });
      }
    } catch (e) {
      // A code that ran out or expired since it was applied costs the
      // traveller the discount, not their seats: drop it and let them pay.
      if (errorCode(e).startsWith('OFFER_')) {
        draft.setOffer(null);
        showAlert(t('payment.failedTitle'), errorMessage(e, lang));
        return;
      }
      showAlert(t('payment.failedTitle'), errorMessage(e, lang), [
        {
          text: t('review.pickAgain'),
          onPress: () => {
            draft.clearSeats();
            router.navigate({ pathname: '/trip/[tripId]/seats', params: { tripId, date } });
          },
        },
      ]);
    }
  }

  return (
    <View style={[styles.root, { backgroundColor: c.canvas }]}>
      <View
        style={[
          styles.timer,
          { backgroundColor: expired ? c.criticalFill : c.successFill },
        ]}>
        <Ionicons name="time-outline" size={16} color={expired ? c.critical : c.success} />
        <Text style={[styles.timerText, { color: expired ? c.critical : c.success }]}>
          {expired ? t('payment.expired') : t('payment.heldFor', { time: formatCountdown(secondsLeft) })}
        </Text>
      </View>

      <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        {waiting ? (
          <WaitingPanel
            wallet={walletName(intent!.wallet)}
            phone={`${country.dialCode} ${intent!.payer_phone}`}
            counterCode={cashSelected ? intent!.counter_code : null}
            minutes={Math.ceil(secondsLeft / 60)}
          />
        ) : (
          <>
            <Text style={[styles.question, { color: c.ink }]}>{t('payment.chooseWallet')}</Text>

            <Card flush>
              {primary.map((code) => (
                <WalletRow
                  key={code}
                  code={code}
                  label={walletName(code)}
                  selected={wallet === code}
                  onPress={() => setWallet(code)}
                />
              ))}
              {showMore
                ? more.map((code) => (
                    <WalletRow
                      key={code}
                      code={code}
                      label={walletName(code)}
                      selected={wallet === code}
                      onPress={() => setWallet(code)}
                    />
                  ))
                : null}
              {more.length && !showMore ? (
                <Pressable onPress={() => setShowMore(true)} style={styles.moreRow} accessibilityRole="button">
                  <Text style={[styles.moreText, { color: c.primary }]}>{t('payment.moreOptions')}</Text>
                  <Ionicons name="chevron-down" size={16} color={c.primary} />
                </Pressable>
              ) : null}
            </Card>

            {wallet && !cashSelected ? (
              <Card style={styles.card}>
                <Field
                  label={t('payment.walletNumber', { wallet: walletName(wallet) })}
                  hint={t('payment.walletHint')}
                  keyboardType="phone-pad"
                  prefix={country.dialCode}
                  mono
                  maxLength={country.phoneDigits}
                  value={payerPhone}
                  onChangeText={(v) => {
                    setPayerPhone(v.replace(/[^0-9]/g, ''));
                    setPhoneError(undefined);
                  }}
                  error={phoneError}
                />
              </Card>
            ) : null}

            {cashSelected ? (
              <Banner tone="info" title={t('payment.cashTitle')} message={t('payment.walletHint')} />
            ) : null}
          </>
        )}
      </ScrollView>

      <SafeAreaView edges={['bottom']} style={[styles.bar, { backgroundColor: c.surface, borderTopColor: c.rule }]}>
        <View style={styles.barText}>
          <Text style={[styles.barLabel, { color: c.inkMuted }]}>{t('payment.amountDue')}</Text>
          <Text style={[styles.barTotal, { color: c.ink }]}>{moneyIn(fare.total, trip.currency)}</Text>
        </View>
        {waiting ? (
          <View style={[styles.waitingButton, { backgroundColor: c.primaryFill }]}>
            <ActivityIndicator color={c.primary} />
            <Text style={[styles.waitingText, { color: c.primary }]}>{t('payment.processing')}</Text>
          </View>
        ) : (
          <Button
            title={t('payment.pay', { amount: moneyIn(fare.total, trip.currency) })}
            onPress={pay}
            loading={initiate.isPending}
            disabled={expired || !wallet}
            style={styles.barButton}
          />
        )}
      </SafeAreaView>
    </View>
  );
}

function WalletRow({
  code,
  label,
  selected,
  onPress,
}: {
  code: WalletCode;
  label: string;
  selected: boolean;
  onPress: () => void;
}) {
  const { c } = useTheme();
  const meta = WALLET_META[code];
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      style={({ pressed }) => [
        styles.walletRow,
        { borderBottomColor: c.rule, backgroundColor: selected ? c.primaryFill : c.surface },
        pressed && { opacity: 0.88 },
      ]}>
      <View style={[styles.walletDot, { backgroundColor: meta.tint }]}>
        <Ionicons name={meta.icon} size={16} color="#fff" />
      </View>
      <Text style={[styles.walletLabel, { color: c.ink }]}>{label}</Text>
      <Ionicons
        name={selected ? 'radio-button-on' : 'radio-button-off'}
        size={22}
        color={selected ? c.primary : c.inkFaint}
      />
    </Pressable>
  );
}

function WaitingPanel({
  wallet,
  phone,
  counterCode,
  minutes,
}: {
  wallet: string;
  phone: string;
  counterCode: string | null;
  minutes: number;
}) {
  const { c } = useTheme();
  const { t } = useT();
  return (
    <Card style={styles.waitingCard}>
      <ActivityIndicator size="large" color={c.primary} />
      <Text style={[styles.waitingTitle, { color: c.ink }]}>
        {counterCode ? t('payment.cashTitle') : t('payment.waitingWallet')}
      </Text>
      <Text style={[styles.waitingBody, { color: c.inkMuted }]}>
        {counterCode
          ? t('payment.cashBody', { minutes, code: counterCode })
          : t('payment.waitingWalletBody', { phone, wallet })}
      </Text>
      {counterCode ? (
        <View style={[styles.codeBox, { backgroundColor: c.sectionFill }]}>
          <Text style={[styles.code, { color: c.ink }]}>{counterCode}</Text>
        </View>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  timer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.sm,
  },
  timerText: { flex: 1, fontSize: FontSize.sm, fontFamily: Fonts.bodySemiBold },
  body: { padding: Spacing.lg, gap: Spacing.md },
  question: { fontSize: FontSize.lg, fontFamily: Fonts.display },
  card: { marginHorizontal: 0 },
  walletRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    minHeight: MIN_TAP + 14,
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  walletDot: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  walletLabel: { flex: 1, fontSize: FontSize.md, fontFamily: Fonts.bodySemiBold },
  moreRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, padding: Spacing.md },
  moreText: { fontSize: FontSize.sm, fontFamily: Fonts.bodySemiBold },
  waitingCard: { alignItems: 'center', gap: Spacing.md, paddingVertical: Spacing.xl, marginHorizontal: 0 },
  waitingTitle: { fontSize: FontSize.lg, fontFamily: Fonts.display, textAlign: 'center' },
  waitingBody: { fontSize: FontSize.sm, lineHeight: LineHeight.sm, fontFamily: Fonts.body, textAlign: 'center' },
  codeBox: { paddingHorizontal: Spacing.xl, paddingVertical: Spacing.md, borderRadius: Radius.md },
  code: { fontSize: FontSize.xxl, fontFamily: Fonts.monoBold, letterSpacing: 4 },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    padding: Spacing.lg,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  barText: { flex: 1 },
  barLabel: { fontSize: FontSize.xs, fontFamily: Fonts.body },
  barTotal: { fontSize: FontSize.xl, fontFamily: Fonts.monoBold },
  barButton: { minWidth: 160 },
  waitingButton: {
    minWidth: 160,
    height: 50,
    borderRadius: Radius.md,
    flexDirection: 'row',
    gap: Spacing.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  waitingText: { fontFamily: Fonts.bodySemiBold, fontSize: FontSize.sm },
});
