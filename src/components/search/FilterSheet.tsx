import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Sheet } from '@/components/ui/Sheet';
import { EMPTY_FILTERS, type DepartureBand, type Filters } from '@/components/search/filters';
import type { CurrencyCode } from '@/constants/geography';
import { FontSize, Fonts, Spacing } from '@/constants/theme';
import { useTheme } from '@/constants/useTheme';
import { useT } from '@/i18n/useT';
import { BUS_TYPE_KEY, type BusType } from '@/types/domain';

const BANDS: DepartureBand[] = ['morning', 'afternoon', 'evening', 'night'];

export function FilterSheet({
  visible,
  filters,
  operators,
  busTypes,
  amenities,
  fareSteps,
  currency,
  onChange,
  onClose,
}: {
  visible: boolean;
  filters: Filters;
  operators: string[];
  busTypes: BusType[];
  amenities: string[];
  fareSteps: number[];
  currency: CurrencyCode;
  onChange: (next: Filters) => void;
  onClose: () => void;
}) {
  const { c } = useTheme();
  const { t, moneyIn } = useT();

  function toggle<K extends 'bands' | 'busTypes' | 'operators' | 'amenities'>(
    key: K,
    value: Filters[K][number],
  ) {
    const list = filters[key] as (typeof value)[];
    const next = list.includes(value) ? list.filter((x) => x !== value) : [...list, value];
    onChange({ ...filters, [key]: next } as Filters);
  }

  return (
    <Sheet
      visible={visible}
      title={t('results.filters')}
      onClose={onClose}
      footer={
        <View style={styles.footer}>
          <Button
            title={t('results.clearFilters')}
            variant="ghost"
            onPress={() => onChange(EMPTY_FILTERS)}
            style={styles.footerButton}
          />
          <Button title={t('results.applyFilters')} onPress={onClose} style={styles.footerButton} />
        </View>
      }>
      <Group label={t('results.filterDeparture')}>
        {BANDS.map((band) => (
          <Chip
            key={band}
            label={t(`results.${band}` as 'results.morning')}
            selected={filters.bands.includes(band)}
            onPress={() => toggle('bands', band)}
          />
        ))}
      </Group>

      {busTypes.length > 1 ? (
        <Group label={t('results.filterBusType')}>
          {busTypes.map((bt) => (
            <Chip
              key={bt}
              label={t(BUS_TYPE_KEY[bt] as 'busType.AC_SEATER')}
              selected={filters.busTypes.includes(bt)}
              onPress={() => toggle('busTypes', bt)}
            />
          ))}
        </Group>
      ) : null}

      {fareSteps.length ? (
        <Group label={t('results.filterMaxPrice')}>
          {fareSteps.map((step) => (
            <Chip
              key={step}
              label={`≤ ${moneyIn(step, currency)}`}
              selected={filters.maxFare === step}
              // Tapping the active step clears it, so the filter is never a trap.
              onPress={() => onChange({ ...filters, maxFare: filters.maxFare === step ? null : step })}
            />
          ))}
        </Group>
      ) : null}

      {operators.length > 1 ? (
        <Group label={t('results.filterOperator')}>
          {operators.map((name) => (
            <Chip
              key={name}
              label={name}
              selected={filters.operators.includes(name)}
              onPress={() => toggle('operators', name)}
            />
          ))}
        </Group>
      ) : null}

      {amenities.length ? (
        <Group label={t('results.filterAmenities')}>
          {amenities.map((a) => (
            <Chip
              key={a}
              label={t(a as 'amenity.wifi')}
              selected={filters.amenities.includes(a)}
              onPress={() => toggle('amenities', a)}
            />
          ))}
        </Group>
      ) : null}

      <Group label={t('common.status')}>
        <Chip
          label={t('results.seatsLeft_other', { count: '' }).replace('{count}', '').trim() || t('common.all')}
          selected={filters.availableOnly}
          onPress={() => onChange({ ...filters, availableOnly: !filters.availableOnly })}
        />
      </Group>

      <Text style={[styles.hint, { color: c.inkFaint }]}>{t('results.noMatchBody')}</Text>
    </Sheet>
  );
}

function Group({ label, children }: { label: string; children: React.ReactNode }) {
  const { c } = useTheme();
  return (
    <View style={styles.group}>
      <Text style={[styles.groupLabel, { color: c.inkMuted }]}>{label}</Text>
      <ScrollView horizontal={false} contentContainerStyle={styles.chips}>
        {children}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  group: { gap: Spacing.sm },
  groupLabel: { fontSize: FontSize.sm, fontFamily: Fonts.bodyBold, textTransform: 'uppercase', letterSpacing: 0.5 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  footer: { flexDirection: 'row', gap: Spacing.sm },
  footerButton: { flex: 1 },
  hint: { fontSize: FontSize.xs, fontFamily: Fonts.body },
});
