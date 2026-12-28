import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';

import { RoleGuard } from '@/components/portal/RoleGuard';
import { Banner } from '@/components/ui/Banner';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { Loading } from '@/components/ui/Screen';
import { Sheet } from '@/components/ui/Sheet';
import { FontSize, Fonts, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/constants/useTheme';
import { hhmm } from '@/i18n';
import { useT } from '@/i18n/useT';
import { toCsv } from '@/lib/csv';
import { showAlert } from '@/lib/dialog';
import { errorMessage } from '@/lib/errors';
import { useAssignCrew, useCheckIn, useCrew, useManifest } from '@/lib/queries';
import { shareText } from '@/lib/share';

/**
 * The passenger manifest for one departure.
 *
 * On a cross-border run this is the list ECOWAS requires — names and identity
 * documents, so travellers can be identified after an accident. On a domestic
 * run it is the boarding list. Either way it is what the clerk works from at
 * the gate, so it is built for a bright forecourt: big rows, one tap to check
 * someone in, and the seat number in mono so it can be read at arm's length.
 */
export default function ManifestScreen() {
  return (
    <RoleGuard allow={['OPERATOR', 'ADMIN']}>
      <Manifest />
    </RoleGuard>
  );
}

function Manifest() {
  const { tripId, date } = useLocalSearchParams<{ tripId: string; date: string }>();
  const { c } = useTheme();
  const { t, lang, dateLong, moneyIn } = useT();
  const { data, isLoading } = useManifest(Number(tripId), date);
  const checkIn = useCheckIn();
  const [crewOpen, setCrewOpen] = useState(false);

  const boarded = useMemo(
    () => (data?.passengers ?? []).filter((p) => p.boarded_at).length,
    [data],
  );

  if (isLoading || !data) return <Loading />;

  return (
    <View style={[styles.root, { backgroundColor: c.canvas }]}>
      <Card style={styles.header}>
        <Text style={[styles.route, { color: c.ink }]}>{data.route}</Text>
        <Text style={[styles.meta, { color: c.inkMuted }]}>
          {t('op.manifestFor', { date: dateLong(data.date), time: hhmm(data.departure_time) })}
        </Text>
        <Text style={[styles.meta, { color: c.inkMuted }]}>{data.bus_name}</Text>
        <View style={styles.counters}>
          <Counter label={t('op.seatsSold')} value={`${data.passengers.length}/${data.total_seats}`} />
          <Counter label={t('op.manifestBoarded')} value={`${boarded}/${data.passengers.length}`} tone="success" />
        </View>
        <View style={styles.crewRow}>
          <Ionicons name="car-outline" size={16} color={c.inkMuted} />
          <Text style={[styles.meta, styles.crewText, { color: data.crew.length ? c.inkBody : c.inkFaint }]}>
            {data.crew.length
              ? data.crew.map((m) => `${m.full_name} (${t(`crew.role.${m.role}` as 'crew.role.DRIVER')})`).join(', ')
              : t('op.noCrewAssigned')}
          </Text>
        </View>
        <View style={styles.actions}>
          <Button title={t('op.assignCrew')} icon="people-outline" variant="outline" size="sm" onPress={() => setCrewOpen(true)} />
          <Button
            title={t('op.manifestExport')}
            icon="download-outline"
            variant="ghost"
            size="sm"
            disabled={!data.passengers.length}
            onPress={() => exportManifest(data, t).catch((e) => showAlert(t('error.title'), errorMessage(e, lang)))}
          />
        </View>
      </Card>

      <CrewSheet
        visible={crewOpen}
        onClose={() => setCrewOpen(false)}
        tripId={data.trip_id}
        date={data.date}
        assigned={data.crew.map((m) => m.id)}
      />

      {data.is_cross_border ? (
        <View style={styles.bannerWrap}>
          <Banner tone="info" title={t('passengers.manifestTitle')} message={t('passengers.manifestBody')} />
        </View>
      ) : null}

      <FlatList
        data={data.passengers}
        keyExtractor={(p) => String(p.booking_seat_id)}
        contentContainerStyle={styles.list}
        ListEmptyComponent={<EmptyState icon="people-outline" title={t('op.manifestEmpty')} />}
        renderItem={({ item }) => {
          const isBoarded = !!item.boarded_at;
          return (
            <Pressable
              onPress={() =>
                checkIn
                  .mutateAsync({ bookingSeatId: item.booking_seat_id, boarded: !isBoarded })
                  .catch((e) => showAlert(t('error.title'), errorMessage(e, lang)))
              }
              accessibilityRole="checkbox"
              accessibilityState={{ checked: isBoarded }}
              accessibilityLabel={`${item.name}, ${t('ticket.seats')} ${item.seat_id}`}
              style={({ pressed }) => [
                styles.row,
                {
                  backgroundColor: isBoarded ? c.successFill : c.surface,
                  borderColor: isBoarded ? c.success : c.rule,
                },
                pressed && { opacity: 0.88 },
              ]}>
              <View style={[styles.seatBadge, { backgroundColor: isBoarded ? c.success : c.sectionFill }]}>
                <Text style={[styles.seatText, { color: isBoarded ? '#fff' : c.inkMuted }]}>{item.seat_id}</Text>
              </View>

              <View style={styles.rowBody}>
                <Text numberOfLines={1} style={[styles.name, { color: c.ink }]}>
                  {item.name}
                </Text>
                <Text numberOfLines={1} style={[styles.meta, { color: c.inkMuted }]}>
                  {item.age} {lang === 'fr' ? 'ans' : 'yrs'} ·{' '}
                  {t(
                    item.gender === 'F'
                      ? 'passengers.genderF'
                      : item.gender === 'M'
                        ? 'passengers.genderM'
                        : 'passengers.genderO',
                  )}{' '}
                  · {item.pnr}
                </Text>
                {item.id_document_number ? (
                  <Text numberOfLines={1} style={[styles.document, { color: c.inkFaint }]}>
                    {item.id_document_type} {item.id_document_number}
                  </Text>
                ) : null}
                <Text style={[styles.document, { color: c.inkFaint }]}>
                  {item.contact_phone} · {moneyIn(item.fare, data.currency)}
                </Text>
              </View>

              <Ionicons
                name={isBoarded ? 'checkmark-circle' : 'ellipse-outline'}
                size={28}
                color={isBoarded ? c.success : c.ruleStrong}
              />
            </Pressable>
          );
        }}
      />
    </View>
  );
}

/**
 * The manifest as a spreadsheet. On a cross-border run this is the ECOWAS
 * list the operator hands over at the border post.
 */
async function exportManifest(
  data: NonNullable<ReturnType<typeof useManifest>['data']>,
  t: ReturnType<typeof useT>['t'],
) {
  const columns = ['seat_id', 'name', 'age', 'gender', 'id_document_type', 'id_document_number', 'pnr', 'contact_phone', 'boarding_point', 'boarded'];
  const headers = {
    seat_id: t('ticket.seats'),
    name: t('passengers.name'),
    age: t('passengers.age'),
    gender: t('passengers.gender'),
    id_document_type: t('passengers.idType'),
    id_document_number: t('passengers.idNumber'),
    pnr: 'PNR',
    contact_phone: t('op.crewPhone'),
    boarding_point: t('ticket.boarding'),
    boarded: t('op.manifestBoarded'),
  };
  const rows = data.passengers.map((p) => ({ ...p, boarded: p.boarded_at ? t('common.yes') : t('common.no') }));
  await shareText(`manifeste-${data.trip_id}-${data.date}.csv`, toCsv(columns, rows, headers));
}

/** Pick who drives and staffs this departure. */
function CrewSheet({
  visible,
  onClose,
  tripId,
  date,
  assigned,
}: {
  visible: boolean;
  onClose: () => void;
  tripId: number;
  date: string;
  assigned: number[];
}) {
  const { c } = useTheme();
  const { t, lang } = useT();
  const { data: crew } = useCrew(visible);
  const assign = useAssignCrew();
  const [picked, setPicked] = useState<number[] | null>(null);
  const chosen = picked ?? assigned;

  function toggle(id: number) {
    setPicked(chosen.includes(id) ? chosen.filter((x) => x !== id) : [...chosen, id]);
  }

  async function save() {
    try {
      await assign.mutateAsync({ tripId, date, crewIds: chosen });
      setPicked(null);
      onClose();
    } catch (e) {
      showAlert(t('error.title'), errorMessage(e, lang));
    }
  }

  return (
    <Sheet
      visible={visible}
      title={t('op.assignCrew')}
      onClose={() => {
        setPicked(null);
        onClose();
      }}
      footer={<Button title={t('common.save')} onPress={save} loading={assign.isPending} block />}>
      {(crew ?? []).filter((m) => m.active).length ? (
        (crew ?? [])
          .filter((m) => m.active)
          .map((m) => {
            const on = chosen.includes(m.id);
            return (
              <Pressable
                key={m.id}
                onPress={() => toggle(m.id)}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: on }}
                style={[styles.crewPick, { borderColor: on ? c.primary : c.rule, backgroundColor: on ? c.primaryFill : c.surface }]}>
                <Ionicons name={on ? 'checkbox' : 'square-outline'} size={22} color={on ? c.primary : c.inkFaint} />
                <View style={styles.rowBody}>
                  <Text style={[styles.name, { color: c.ink }]}>{m.full_name}</Text>
                  <Text style={[styles.meta, { color: c.inkMuted }]}>{t(`crew.role.${m.role}` as 'crew.role.DRIVER')}</Text>
                </View>
              </Pressable>
            );
          })
      ) : (
        <Text style={[styles.meta, { color: c.inkMuted }]}>{t('op.crewEmptyBody')}</Text>
      )}
    </Sheet>
  );
}

function Counter({ label, value, tone }: { label: string; value: string; tone?: 'success' }) {
  const { c } = useTheme();
  return (
    <View style={[styles.counter, { backgroundColor: c.sectionFill }]}>
      <Text style={[styles.counterLabel, { color: c.inkMuted }]}>{label}</Text>
      <Text style={[styles.counterValue, { color: tone === 'success' ? c.success : c.ink }]}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: { margin: Spacing.lg, marginBottom: 0, gap: 4 },
  route: { fontSize: FontSize.lg, fontFamily: Fonts.display },
  meta: { fontSize: FontSize.sm, fontFamily: Fonts.body },
  counters: { flexDirection: 'row', gap: Spacing.sm, marginTop: Spacing.sm },
  counter: { flex: 1, padding: Spacing.md, borderRadius: Radius.md, gap: 2 },
  counterLabel: { fontSize: FontSize.xs, fontFamily: Fonts.body },
  counterValue: { fontSize: FontSize.xl, fontFamily: Fonts.monoBold },
  bannerWrap: { padding: Spacing.lg, paddingBottom: 0 },
  list: { padding: Spacing.lg, gap: Spacing.sm, flexGrow: 1 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    padding: Spacing.md,
    borderRadius: Radius.md,
    borderWidth: 1.5,
  },
  seatBadge: { minWidth: 48, paddingHorizontal: 8, paddingVertical: 8, borderRadius: Radius.sm, alignItems: 'center' },
  seatText: { fontSize: FontSize.lg, fontFamily: Fonts.monoBold },
  rowBody: { flex: 1, gap: 2 },
  name: { fontSize: FontSize.md, fontFamily: Fonts.bodyBold },
  document: { fontSize: FontSize.xs, fontFamily: Fonts.mono },
  crewRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 6, marginTop: Spacing.sm },
  crewText: { flex: 1 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm, marginTop: Spacing.sm },
  crewPick: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    padding: Spacing.md,
    borderRadius: Radius.md,
    borderWidth: 1.5,
  },
});
