import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { FlatList, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { RoleGuard } from '@/components/portal/RoleGuard';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { Field } from '@/components/ui/Field';
import { Loading } from '@/components/ui/Screen';
import { Sheet } from '@/components/ui/Sheet';
import { FontSize, Fonts, LineHeight, MIN_TAP, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/constants/useTheme';
import { useT } from '@/i18n/useT';
import { showAlert } from '@/lib/dialog';
import { errorMessage } from '@/lib/errors';
import { useDeleteBus, useOperatorBuses, useUpsertBus } from '@/lib/queries';
import { BUS_TYPE_KEY, type BusType, type LayoutTemplate, type OperatorBus } from '@/types/domain';

/**
 * The fleet.
 *
 * A coach is described by a template and a row count, never by raw layout
 * JSON: the server generates the seat map from those two numbers. That is what
 * stops an operator from describing a 60-seat coach that sells 80 seats, or
 * from marking every seat a berth to charge the sleeper multiplier on all of
 * them.
 */
const TEMPLATES: { key: LayoutTemplate; labelFr: string; perRow: number; busType: BusType }[] = [
  { key: 'SEATER_2X2', labelFr: '2 + 2', perRow: 4, busType: 'AC_SEATER' },
  { key: 'SEATER_3X2', labelFr: '3 + 2', perRow: 5, busType: 'NON_AC_SEATER' },
  { key: 'SEATER_2X1', labelFr: '2 + 1', perRow: 3, busType: 'AC_SEMI_SLEEPER' },
  { key: 'MINIBUS_3X1', labelFr: 'Minibus', perRow: 4, busType: 'MINIBUS' },
  { key: 'SLEEPER_2X1', labelFr: '2 + 1 couchettes', perRow: 3, busType: 'AC_SLEEPER' },
];

const AMENITIES = [
  'amenity.ac',
  'amenity.charging',
  'amenity.water',
  'amenity.wifi',
  'amenity.toilet',
  'amenity.tv',
  'amenity.blanket',
  'amenity.tracking',
  'amenity.luggage',
  'amenity.reclining',
];

export default function FleetScreen() {
  return (
    <RoleGuard allow={['OPERATOR', 'ADMIN']}>
      <Fleet />
    </RoleGuard>
  );
}

function Fleet() {
  const { c } = useTheme();
  const { t, lang } = useT();
  const { data: buses, isLoading } = useOperatorBuses(true);
  const upsert = useUpsertBus();
  const remove = useDeleteBus();

  const [editing, setEditing] = useState<OperatorBus | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [name, setName] = useState('');
  const [template, setTemplate] = useState<LayoutTemplate>('SEATER_2X2');
  const [rows, setRows] = useState('12');
  const [ladiesRows, setLadiesRows] = useState('1');
  const [amenities, setAmenities] = useState<string[]>(['amenity.ac', 'amenity.charging']);
  const [nameError, setNameError] = useState<string | undefined>();

  const chosen = TEMPLATES.find((x) => x.key === template)!;
  const rowCount = Number(rows) || 0;
  // Shown live, so an operator sees the coach they are describing.
  const seatPreview = rowCount * chosen.perRow * (template === 'SLEEPER_2X1' ? 2 : 1);

  function openNew() {
    setEditing(null);
    setName('');
    setTemplate('SEATER_2X2');
    setRows('12');
    setLadiesRows('1');
    setAmenities(['amenity.ac', 'amenity.charging']);
    setNameError(undefined);
    setSheetOpen(true);
  }

  function openEdit(bus: OperatorBus) {
    setEditing(bus);
    setName(bus.name);
    setTemplate(bus.template ?? 'SEATER_2X2');
    const perRow = TEMPLATES.find((x) => x.key === (bus.template ?? 'SEATER_2X2'))?.perRow ?? 4;
    setRows(String(Math.max(1, Math.round(bus.total_seats / perRow))));
    setLadiesRows('0');
    setAmenities(bus.amenities ?? []);
    setNameError(undefined);
    setSheetOpen(true);
  }

  async function save() {
    if (name.trim().length < 2) {
      setNameError(t('common.required'));
      return;
    }
    const count = Number(rows);
    if (!Number.isInteger(count) || count < 1 || count > 30) {
      showAlert(t('error.title'), t('op.busLayout'));
      return;
    }
    try {
      await upsert.mutateAsync({
        busId: editing?.id ?? null,
        name: name.trim(),
        busType: chosen.busType,
        template,
        rows: count,
        ladiesRows: Math.min(Number(ladiesRows) || 0, count),
        amenities,
      });
      setSheetOpen(false);
    } catch (e) {
      showAlert(t('error.title'), errorMessage(e, lang));
    }
  }

  function confirmDelete(bus: OperatorBus) {
    showAlert(t('common.delete'), bus.name, [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('common.delete'),
        style: 'destructive',
        onPress: () =>
          remove.mutateAsync(bus.id).catch((e) => showAlert(t('error.title'), errorMessage(e, lang))),
      },
    ]);
  }

  if (isLoading) return <Loading />;

  return (
    <View style={[styles.root, { backgroundColor: c.canvas }]}>
      <FlatList
        data={buses ?? []}
        keyExtractor={(b) => String(b.id)}
        contentContainerStyle={styles.list}
        renderItem={({ item }) => (
          <Card style={styles.busCard}>
            <View style={styles.busHeader}>
              <View style={styles.busText}>
                <Text style={[styles.busName, { color: c.ink }]}>{item.name}</Text>
                <Text style={[styles.busMeta, { color: c.inkMuted }]}>
                  {t(BUS_TYPE_KEY[item.bus_type] as 'busType.AC_SEATER')} ·{' '}
                  {t('op.busSeats', { count: item.total_seats })}
                </Text>
              </View>
              <Pressable onPress={() => openEdit(item)} accessibilityLabel={t('common.edit')} hitSlop={8}>
                <Ionicons name="create-outline" size={22} color={c.primary} />
              </Pressable>
              <Pressable
                onPress={() => confirmDelete(item)}
                accessibilityLabel={t('common.delete')}
                hitSlop={8}
                // Deleting a coach that still carries a route is refused by the
                // server; disabling it here explains why before the tap.
                disabled={item.trip_count > 0}
                style={item.trip_count > 0 && styles.disabled}>
                <Ionicons name="trash-outline" size={22} color={c.critical} />
              </Pressable>
            </View>
            {item.amenities?.length ? (
              <View style={styles.tags}>
                {item.amenities.map((a) => (
                  <View key={a} style={[styles.tag, { backgroundColor: c.sectionFill }]}>
                    <Text style={[styles.tagText, { color: c.inkMuted }]}>{t(a as 'amenity.wifi')}</Text>
                  </View>
                ))}
              </View>
            ) : null}
            {item.trip_count > 0 ? (
              <Text style={[styles.busMeta, { color: c.inkFaint }]}>
                {item.trip_count} {t('op.trips').toLowerCase()}
              </Text>
            ) : null}
          </Card>
        )}
        ListEmptyComponent={
          <EmptyState icon="bus-outline" title={t('op.noBuses')} message={t('op.noBusesBody')}>
            <Button title={t('op.addBus')} onPress={openNew} block />
          </EmptyState>
        }
      />

      <SafeAreaView edges={['bottom']} style={[styles.bar, { backgroundColor: c.surface, borderTopColor: c.rule }]}>
        <Button title={t('op.addBus')} icon="add" onPress={openNew} block />
      </SafeAreaView>

      <Sheet
        visible={sheetOpen}
        title={editing ? t('common.edit') : t('op.addBus')}
        onClose={() => setSheetOpen(false)}
        footer={<Button title={t('common.save')} onPress={save} loading={upsert.isPending} block />}>
        <Field label={t('op.busName')} value={name} onChangeText={setName} error={nameError} />

        <View style={styles.group}>
          <Text style={[styles.label, { color: c.inkMuted }]}>{t('op.busLayout')}</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.pills}>
            {TEMPLATES.map((x) => (
              <Pressable
                key={x.key}
                onPress={() => setTemplate(x.key)}
                accessibilityRole="radio"
                accessibilityState={{ selected: template === x.key }}
                style={[
                  styles.pill,
                  {
                    borderColor: template === x.key ? c.primary : c.rule,
                    backgroundColor: template === x.key ? c.primaryFill : c.surface,
                  },
                ]}>
                <Text style={[styles.pillText, { color: template === x.key ? c.primary : c.inkMuted }]}>
                  {x.labelFr}
                </Text>
              </Pressable>
            ))}
          </ScrollView>
        </View>

        <View style={styles.row}>
          <View style={styles.half}>
            <Field label="Rangées" value={rows} onChangeText={(v) => setRows(v.replace(/[^0-9]/g, ''))} keyboardType="number-pad" maxLength={2} mono />
          </View>
          <View style={styles.half}>
            <Field
              label={t('seats.legendLadies')}
              value={ladiesRows}
              onChangeText={(v) => setLadiesRows(v.replace(/[^0-9]/g, ''))}
              keyboardType="number-pad"
              maxLength={2}
              mono
            />
          </View>
        </View>

        <View style={[styles.preview, { backgroundColor: c.primaryFill }]}>
          <Ionicons name="grid-outline" size={18} color={c.primary} />
          <Text style={[styles.previewText, { color: c.primary }]}>
            {t('op.busSeats', { count: seatPreview })} · {t(BUS_TYPE_KEY[chosen.busType] as 'busType.AC_SEATER')}
          </Text>
        </View>

        <View style={styles.group}>
          <Text style={[styles.label, { color: c.inkMuted }]}>{t('results.filterAmenities')}</Text>
          <View style={styles.wrapPills}>
            {AMENITIES.map((a) => {
              const active = amenities.includes(a);
              return (
                <Pressable
                  key={a}
                  onPress={() =>
                    setAmenities((list) => (active ? list.filter((x) => x !== a) : [...list, a]))
                  }
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: active }}
                  style={[
                    styles.pill,
                    { borderColor: active ? c.primary : c.rule, backgroundColor: active ? c.primaryFill : c.surface },
                  ]}>
                  <Text style={[styles.pillText, { color: active ? c.primary : c.inkMuted }]}>
                    {t(a as 'amenity.wifi')}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      </Sheet>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  list: { padding: Spacing.lg, gap: Spacing.md, flexGrow: 1 },
  busCard: { gap: Spacing.sm, marginHorizontal: 0 },
  busHeader: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
  busText: { flex: 1, gap: 2 },
  busName: { fontSize: FontSize.md, fontFamily: Fonts.display },
  busMeta: { fontSize: FontSize.xs, fontFamily: Fonts.body },
  disabled: { opacity: 0.35 },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  tag: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: Radius.sm },
  tagText: { fontSize: 10, fontFamily: Fonts.bodyMedium },
  bar: { padding: Spacing.lg, borderTopWidth: StyleSheet.hairlineWidth },
  group: { gap: Spacing.sm },
  label: { fontSize: FontSize.sm, fontFamily: Fonts.bodyMedium },
  pills: { gap: Spacing.sm, paddingVertical: 2 },
  wrapPills: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  pill: {
    minHeight: MIN_TAP - 6,
    justifyContent: 'center',
    paddingHorizontal: Spacing.md,
    borderRadius: Radius.pill,
    borderWidth: 1.5,
  },
  pillText: { fontSize: FontSize.sm, fontFamily: Fonts.bodyMedium },
  row: { flexDirection: 'row', gap: Spacing.md },
  half: { flex: 1 },
  preview: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    padding: Spacing.md,
    borderRadius: Radius.md,
  },
  previewText: { flex: 1, fontSize: FontSize.sm, lineHeight: LineHeight.sm, fontFamily: Fonts.bodySemiBold },
});
