import { Ionicons } from '@expo/vector-icons';
import { addDays, format, isSameDay } from 'date-fns';
import { enGB, fr as frLocale } from 'date-fns/locale';
import { useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';

import { Chip } from '@/components/ui/Chip';
import { Sheet } from '@/components/ui/Sheet';
import { FontSize, Fonts, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/constants/useTheme';
import { parseIsoDate } from '@/i18n';
import { useT } from '@/i18n/useT';

const DAYS_AHEAD = 90;

/** 'YYYY-MM-DD' in local time. Never `toISOString()`, which is UTC. */
export function toISODate(d: Date): string {
  return format(d, 'yyyy-MM-dd');
}

/**
 * Today and tomorrow as one-tap chips, with a scrollable list behind them.
 * Built from a plain list rather than a native calendar module, because the
 * app has to run in Expo Go.
 */
export function DatePicker({ value, onChange }: { value: string; onChange: (iso: string) => void }) {
  const { c } = useTheme();
  const { t, lang } = useT();
  const [open, setOpen] = useState(false);

  const locale = lang === 'fr' ? frLocale : enGB;
  const today = useMemo(() => new Date(), []);
  const tomorrow = useMemo(() => addDays(today, 1), [today]);
  const selected = parseIsoDate(value);
  const days = useMemo(() => Array.from({ length: DAYS_AHEAD }, (_, i) => addDays(today, i)), [today]);
  const selectedIndex = Math.max(0, days.findIndex((d) => isSameDay(d, selected)));

  return (
    <View style={styles.wrap}>
      <Pressable onPress={() => setOpen(true)} accessibilityRole="button" style={styles.trigger}>
        <Ionicons name="calendar" size={20} color={c.primary} />
        <View style={styles.triggerBody}>
          <Text style={[styles.label, { color: c.inkFaint }]}>{t('home.dateLabel')}</Text>
          <Text style={[styles.value, { color: c.ink }]}>
            {format(selected, lang === 'fr' ? 'EEEE d MMMM yyyy' : 'EEEE d MMMM yyyy', { locale })}
          </Text>
        </View>
        <Ionicons name="chevron-down" size={18} color={c.inkFaint} />
      </Pressable>

      <View style={styles.quick}>
        <Chip label={t('common.today')} selected={isSameDay(selected, today)} onPress={() => onChange(toISODate(today))} />
        <Chip
          label={t('common.tomorrow')}
          selected={isSameDay(selected, tomorrow)}
          onPress={() => onChange(toISODate(tomorrow))}
        />
      </View>

      <Sheet visible={open} title={t('home.dateLabel')} onClose={() => setOpen(false)}>
        <FlatList
          data={days}
          scrollEnabled={false}
          keyExtractor={(d) => toISODate(d)}
          initialNumToRender={Math.min(30, selectedIndex + 12)}
          renderItem={({ item }) => {
            const active = isSameDay(item, selected);
            return (
              <Pressable
                onPress={() => {
                  onChange(toISODate(item));
                  setOpen(false);
                }}
                accessibilityRole="radio"
                accessibilityState={{ selected: active }}
                style={[
                  styles.dayRow,
                  { borderBottomColor: c.rule, backgroundColor: active ? c.primaryFill : 'transparent' },
                ]}>
                <Text style={[styles.dayName, { color: active ? c.primary : c.ink }]}>
                  {format(item, 'EEEE', { locale })}
                </Text>
                <Text style={[styles.dayDate, { color: active ? c.primary : c.inkMuted }]}>
                  {format(item, 'd MMM yyyy', { locale })}
                </Text>
              </Pressable>
            );
          }}
        />
      </Sheet>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: Spacing.sm },
  trigger: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, paddingVertical: Spacing.sm },
  triggerBody: { flex: 1 },
  label: { fontSize: FontSize.xs, fontFamily: Fonts.bodyMedium, textTransform: 'uppercase', letterSpacing: 0.5 },
  value: { fontSize: FontSize.lg, fontFamily: Fonts.displayMedium, marginTop: 2 },
  quick: { flexDirection: 'row', gap: Spacing.sm },
  dayRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.md,
    borderRadius: Radius.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  dayName: { fontSize: FontSize.md, fontFamily: Fonts.bodySemiBold, textTransform: 'capitalize' },
  dayDate: { fontSize: FontSize.md, fontFamily: Fonts.mono },
});
