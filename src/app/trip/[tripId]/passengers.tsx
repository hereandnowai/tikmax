import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { PassengerForm, type PassengerErrors } from '@/components/booking/PassengerForm';
import { Banner } from '@/components/ui/Banner';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Field } from '@/components/ui/Field';
import { Loading } from '@/components/ui/Screen';
import { countryOrDefault } from '@/constants/geography';
import { FontSize, Fonts, LineHeight, MIN_TAP, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/constants/useTheme';
import { useT } from '@/i18n/useT';
import { isValidEmail, useSession } from '@/lib/auth';
import { isValidPhone } from '@/lib/money';
import { useProfile, useTripSeats } from '@/lib/queries';
import { blankPassenger, useBookingDraft } from '@/store/bookingDraft';
import type { Passenger } from '@/types/domain';

/**
 * Travellers, and who is paying.
 *
 * The buyer/traveller split at the top is not decoration: on these corridors a
 * booking is routinely made by a relative in another city, and the ticket has
 * to reach the person holding the phone that paid. Getting that wrong sends
 * the WhatsApp ticket to the wrong handset.
 */
export default function PassengersScreen() {
  const { tripId, date } = useLocalSearchParams<{ tripId: string; date: string }>();
  const { c } = useTheme();
  const { t } = useT();
  const session = useSession();
  const { data: profile } = useProfile(session?.user.id);
  const { data: trip } = useTripSeats(Number(tripId), date);
  const draft = useBookingDraft();

  const phoneCountry = countryOrDefault(
    profile?.phone_country ?? profile?.country_code ?? trip?.trip.from_country,
  );

  const [passengers, setPassengers] = useState<Passenger[]>(() =>
    draft.seats.map((seat) => draft.passengers.find((p) => p.seatId === seat.id) ?? blankPassenger(seat)),
  );
  const [buyerIsPassenger, setBuyerIsPassenger] = useState(draft.buyerIsPassenger);
  const [buyerName, setBuyerName] = useState(draft.buyerName);
  // `null` means "untouched", so the profile can still fill it in once loaded.
  const [phoneInput, setPhone] = useState<string | null>(draft.contactPhone || null);
  const [emailInput, setEmail] = useState<string | null>(draft.contactEmail || null);
  const phone = phoneInput ?? profile?.phone ?? '';
  const email = emailInput ?? profile?.email ?? session?.user.email ?? '';

  const [errors, setErrors] = useState<Record<string, PassengerErrors>>({});
  const [contactErrors, setContactErrors] = useState<{ phone?: string; email?: string; buyerName?: string }>({});

  const requireId = trip?.trip.is_cross_border ?? draft.isCrossBorder;
  const ladiesBySeat = useMemo(
    () => new Map(draft.seats.map((s) => [s.id, s.ladies])),
    [draft.seats],
  );

  if (!trip) return <Loading />;

  function submit() {
    const nextErrors: Record<string, PassengerErrors> = {};
    for (const p of passengers) {
      const e: PassengerErrors = {};
      if (p.name.trim().length < 2) e.name = t('passengers.errName');
      const age = Number(p.age);
      if (!p.age || !Number.isInteger(age) || age < 1 || age > 120) e.age = t('passengers.errAge');
      // Enforced here as well as in the database, so the traveller sees which
      // field is missing rather than a rejection after they have paid.
      if (requireId && p.idDocumentNumber.trim().length < 4) e.idDocumentNumber = t('passengers.errIdNumber');
      if (Object.keys(e).length) nextErrors[p.seatId] = e;
    }

    const contact: typeof contactErrors = {};
    if (!isValidPhone(phone, phoneCountry.code)) {
      contact.phone = t('passengers.errPhone', { digits: phoneCountry.phoneDigits });
    }
    if (email.trim() && !isValidEmail(email)) contact.email = t('passengers.errEmail');
    if (!buyerIsPassenger && buyerName.trim().length < 2) contact.buyerName = t('passengers.errName');

    setErrors(nextErrors);
    setContactErrors(contact);
    if (Object.keys(nextErrors).length || Object.keys(contact).length) return;

    draft.setPassengers(passengers);
    draft.setBuyer(buyerIsPassenger, buyerIsPassenger ? '' : buyerName.trim(), phone.trim(), email.trim());
    router.push({ pathname: '/trip/[tripId]/review', params: { tripId, date } });
  }

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={90}
      style={[styles.root, { backgroundColor: c.canvas }]}>
      <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        {requireId ? (
          <Banner tone="info" title={t('passengers.manifestTitle')} message={t('passengers.manifestBody')} />
        ) : null}

        <Card style={styles.card}>
          <Text style={[styles.cardTitle, { color: c.ink }]}>{t('passengers.buyerTitle')}</Text>
          <Text style={[styles.cardHint, { color: c.inkMuted }]}>{t('passengers.buyerBody')}</Text>
          <View style={styles.buyerOptions}>
            <BuyerOption
              label={t('passengers.buyerSelf')}
              active={buyerIsPassenger}
              onPress={() => setBuyerIsPassenger(true)}
            />
            <BuyerOption
              label={t('passengers.buyerOther')}
              active={!buyerIsPassenger}
              onPress={() => setBuyerIsPassenger(false)}
            />
          </View>
          {!buyerIsPassenger ? (
            <Field
              label={t('passengers.buyerTitle')}
              placeholder={t('auth.fullNamePlaceholder')}
              value={buyerName}
              autoCapitalize="words"
              onChangeText={setBuyerName}
              error={contactErrors.buyerName}
            />
          ) : null}
          <Field
            label={t('passengers.contactPhone')}
            hint={t('passengers.contactPhoneHint')}
            keyboardType="phone-pad"
            prefix={phoneCountry.dialCode}
            mono
            maxLength={phoneCountry.phoneDigits}
            value={phone}
            onChangeText={(v) => setPhone(v.replace(/[^0-9]/g, ''))}
            error={contactErrors.phone}
          />
          <Field
            label={`${t('passengers.contactEmail')} (${t('common.optional')})`}
            placeholder={t('auth.emailPlaceholder')}
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
            value={email}
            onChangeText={setEmail}
            error={contactErrors.email}
          />
        </Card>

        {passengers.map((p, i) => (
          <PassengerForm
            key={p.seatId}
            index={i}
            passenger={p}
            ladiesSeat={ladiesBySeat.get(p.seatId) ?? false}
            requireIdDocument={requireId}
            errors={errors[p.seatId] ?? {}}
            onChange={(next) =>
              setPassengers((list) => list.map((x) => (x.seatId === next.seatId ? next : x)))
            }
          />
        ))}
      </ScrollView>

      <SafeAreaView edges={['bottom']} style={[styles.bar, { backgroundColor: c.surface, borderTopColor: c.rule }]}>
        <Button title={t('common.continue')} onPress={submit} block />
      </SafeAreaView>
    </KeyboardAvoidingView>
  );
}

function BuyerOption({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  const { c } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ selected: active }}
      style={[
        styles.buyerOption,
        { borderColor: active ? c.primary : c.ruleStrong, backgroundColor: active ? c.primaryFill : c.surface },
      ]}>
      <Text style={[styles.buyerOptionText, { color: active ? c.primary : c.inkMuted }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  body: { padding: Spacing.lg, gap: Spacing.md, paddingBottom: Spacing.xl },
  card: { gap: Spacing.md, marginHorizontal: 0 },
  cardTitle: { fontSize: FontSize.md, fontFamily: Fonts.display },
  cardHint: { fontSize: FontSize.xs, lineHeight: LineHeight.xs, fontFamily: Fonts.body, marginTop: -Spacing.sm },
  buyerOptions: { gap: Spacing.sm },
  buyerOption: {
    minHeight: MIN_TAP,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    borderWidth: 1.5,
    borderRadius: Radius.md,
    justifyContent: 'center',
  },
  buyerOptionText: { fontSize: FontSize.sm, fontFamily: Fonts.bodyMedium },
  bar: { padding: Spacing.lg, borderTopWidth: StyleSheet.hairlineWidth },
});
