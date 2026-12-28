import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Card } from '@/components/ui/Card';
import { Field } from '@/components/ui/Field';
import { FontSize, Fonts, MIN_TAP, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/constants/useTheme';
import { useT } from '@/i18n/useT';
import type { Gender, IdDocumentType, Passenger } from '@/types/domain';

export interface PassengerErrors {
  name?: string;
  age?: string;
  idDocumentNumber?: string;
}

const GENDERS: { key: Gender; labelKey: 'passengers.genderM' | 'passengers.genderF' | 'passengers.genderO' }[] = [
  { key: 'M', labelKey: 'passengers.genderM' },
  { key: 'F', labelKey: 'passengers.genderF' },
  { key: 'O', labelKey: 'passengers.genderO' },
];

const ID_TYPES: { key: IdDocumentType; labelKey: 'passengers.idCNI' | 'passengers.idPassport' | 'passengers.idResidence' }[] = [
  { key: 'CNI', labelKey: 'passengers.idCNI' },
  { key: 'PASSPORT', labelKey: 'passengers.idPassport' },
  { key: 'RESIDENCE_PERMIT', labelKey: 'passengers.idResidence' },
];

export function PassengerForm({
  index,
  passenger,
  ladiesSeat,
  requireIdDocument,
  errors,
  onChange,
}: {
  index: number;
  passenger: Passenger;
  ladiesSeat: boolean;
  /** True on a cross-border journey, where the manifest is a legal requirement. */
  requireIdDocument: boolean;
  errors: PassengerErrors;
  onChange: (next: Passenger) => void;
}) {
  const { c } = useTheme();
  const { t } = useT();

  return (
    <Card style={styles.card}>
      <View style={styles.header}>
        <Text style={[styles.title, { color: c.ink }]}>{t('passengers.passenger', { index: index + 1 })}</Text>
        <View style={[styles.seatTag, { backgroundColor: ladiesSeat ? c.seatLadiesFill : c.sectionFill }]}>
          <Text style={[styles.seatTagText, { color: ladiesSeat ? c.seatLadies : c.inkMuted }]}>
            {ladiesSeat
              ? t('passengers.seatTagLadies', { seat: passenger.seatId })
              : t('passengers.seatTag', { seat: passenger.seatId })}
          </Text>
        </View>
      </View>

      <Field
        label={t('passengers.name')}
        placeholder={t('passengers.namePlaceholder')}
        value={passenger.name}
        autoCapitalize="words"
        onChangeText={(name) => onChange({ ...passenger, name })}
        error={errors.name}
      />

      <View style={styles.row}>
        <View style={styles.ageColumn}>
          <Field
            label={t('passengers.age')}
            keyboardType="number-pad"
            maxLength={3}
            mono
            value={passenger.age}
            onChangeText={(age) => onChange({ ...passenger, age: age.replace(/[^0-9]/g, '') })}
            error={errors.age}
          />
        </View>
        <View style={styles.genderColumn}>
          <Text style={[styles.label, { color: c.inkMuted }]}>{t('passengers.gender')}</Text>
          <View style={styles.options}>
            {/* A seat set aside for women can only be assigned to one. */}
            {GENDERS.filter((g) => !ladiesSeat || g.key === 'F').map((g) => (
              <Option
                key={g.key}
                label={t(g.labelKey)}
                active={passenger.gender === g.key}
                onPress={() => onChange({ ...passenger, gender: g.key })}
              />
            ))}
          </View>
        </View>
      </View>

      {requireIdDocument ? (
        <View style={styles.idBlock}>
          <Text style={[styles.label, { color: c.inkMuted }]}>{t('passengers.idType')}</Text>
          <View style={styles.options}>
            {ID_TYPES.map((d) => (
              <Option
                key={d.key}
                label={t(d.labelKey)}
                active={passenger.idDocumentType === d.key}
                onPress={() => onChange({ ...passenger, idDocumentType: d.key })}
              />
            ))}
          </View>
          <Field
            label={t('passengers.idNumber')}
            value={passenger.idDocumentNumber}
            autoCapitalize="characters"
            autoCorrect={false}
            mono
            onChangeText={(idDocumentNumber) => onChange({ ...passenger, idDocumentNumber })}
            error={errors.idDocumentNumber}
          />
        </View>
      ) : null}
    </Card>
  );
}

function Option({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  const { c } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ selected: active }}
      style={[
        styles.option,
        { borderColor: active ? c.primary : c.ruleStrong, backgroundColor: active ? c.primaryFill : c.surface },
      ]}>
      <Text numberOfLines={1} style={[styles.optionText, { color: active ? c.primary : c.inkMuted }]}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { gap: Spacing.md, marginHorizontal: 0 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: Spacing.sm },
  title: { fontSize: FontSize.md, fontFamily: Fonts.display },
  seatTag: { paddingHorizontal: 9, paddingVertical: 4, borderRadius: Radius.sm },
  seatTagText: { fontSize: FontSize.xs, fontFamily: Fonts.monoBold },
  row: { flexDirection: 'row', gap: Spacing.md },
  ageColumn: { width: 96 },
  genderColumn: { flex: 1, gap: 6 },
  label: { fontSize: FontSize.sm, fontFamily: Fonts.bodyMedium },
  options: { flexDirection: 'row', gap: 6, flexWrap: 'wrap' },
  option: {
    flex: 1,
    minWidth: 78,
    minHeight: MIN_TAP,
    paddingHorizontal: Spacing.sm,
    borderWidth: 1.5,
    borderRadius: Radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  optionText: { fontSize: FontSize.sm, fontFamily: Fonts.bodyMedium },
  idBlock: { gap: Spacing.sm },
});
