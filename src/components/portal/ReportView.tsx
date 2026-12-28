import { Ionicons } from '@expo/vector-icons';
import { FlatList, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Chip } from '@/components/ui/Chip';
import { EmptyState } from '@/components/ui/EmptyState';
import { Loading } from '@/components/ui/Screen';
import type { CurrencyCode } from '@/constants/geography';
import { FontSize, Fonts, Spacing } from '@/constants/theme';
import { useTheme } from '@/constants/useTheme';
import { hhmm, translate, type Language, type TranslationKey } from '@/i18n';
import { useT } from '@/i18n/useT';
import { toCsv } from '@/lib/csv';
import { addDays, todayIso } from '@/lib/dates';
import { showAlert } from '@/lib/dialog';
import { errorMessage } from '@/lib/errors';
import { shareText } from '@/lib/share';
import type { Report } from '@/types/domain';

export type RangeKey = '7' | '30' | '90' | 'next30';

/** A preset period as inclusive calendar days. */
export function rangeDates(range: RangeKey, today = todayIso()): { from: string; to: string } {
  switch (range) {
    case 'next30':
      return { from: today, to: addDays(today, 29) };
    default:
      return { from: addDays(today, -(Number(range) - 1)), to: today };
  }
}

const RANGE_LABEL: Record<RangeKey, TranslationKey> = {
  '7': 'report.range7',
  '30': 'report.range30',
  '90': 'report.range90',
  next30: 'report.rangeNext30',
};

export function columnLabel(column: string, lang: Language): string {
  return translate(lang, `report.col.${column}` as TranslationKey);
}

/**
 * Any report from `operator_report` or `admin_report`.
 *
 * Every report has the same shape — columns, money columns, rows — so this one
 * view renders and exports all of them. A phone cannot show a twelve-column
 * table, so each row is a card: the first column is its title, the rest are
 * label/value pairs.
 */
export function ReportView<K extends string>({
  kinds,
  kind,
  onKind,
  ranges,
  range,
  onRange,
  report,
  isLoading,
  error,
  onRowPress,
}: {
  kinds: K[];
  kind: K;
  onKind: (kind: K) => void;
  ranges: RangeKey[];
  range: RangeKey;
  onRange: (range: RangeKey) => void;
  report: Report | undefined;
  isLoading: boolean;
  error: unknown;
  onRowPress?: (row: Record<string, string | number | null>) => void;
}) {
  const { c } = useTheme();
  const { t, tn, lang, dateShort } = useT();
  const { from, to } = rangeDates(range);

  async function exportCsv() {
    if (!report) return;
    const columns = [...report.columns];
    if (report.money.length && !columns.includes('currency')) columns.push('currency');
    const headers = Object.fromEntries(columns.map((col) => [col, columnLabel(col, lang)]));
    try {
      await shareText(`tikmax-${report.kind}-${from}-${to}.csv`, toCsv(columns, report.rows, headers));
    } catch (e) {
      showAlert(t('error.title'), errorMessage(e, lang));
    }
  }

  return (
    <View style={styles.root}>
      <View style={[styles.toolbar, { borderBottomColor: c.rule, backgroundColor: c.surface }]}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
          {kinds.map((k) => (
            <Chip
              key={k}
              label={t(`report.kind.${k}` as TranslationKey)}
              selected={k === kind}
              onPress={() => onKind(k)}
            />
          ))}
        </ScrollView>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
          {ranges.map((r) => (
            <Chip key={r} label={t(RANGE_LABEL[r])} selected={r === range} onPress={() => onRange(r)} icon="calendar-outline" />
          ))}
        </ScrollView>
        <View style={styles.periodRow}>
          <Text style={[styles.period, { color: c.inkMuted }]}>
            {t('report.period', { from: dateShort(from), to: dateShort(to) })}
            {report ? ` · ${tn('report.rows', report.rows.length)}` : ''}
          </Text>
          <Button
            title={t('report.export')}
            icon="download-outline"
            variant="ghost"
            size="sm"
            onPress={exportCsv}
            disabled={!report?.rows.length}
          />
        </View>
      </View>

      {isLoading ? (
        <Loading />
      ) : error ? (
        <EmptyState icon="cloud-offline" title={t('error.title')} message={errorMessage(error, lang)} />
      ) : (
        <FlatList
          data={report?.rows ?? []}
          keyExtractor={(_row, i) => String(i)}
          contentContainerStyle={styles.list}
          ListHeaderComponent={report?.totals?.length ? <Totals report={report} /> : null}
          ListEmptyComponent={<EmptyState icon="document-text-outline" title={t('report.empty')} />}
          renderItem={({ item }) => (
            <ReportRow report={report!} row={item} onPress={onRowPress && item.booking_id ? () => onRowPress(item) : undefined} />
          )}
        />
      )}
    </View>
  );
}

function useCell() {
  const { lang, moneyIn, dateShort } = useT();
  return (report: Report, column: string, row: Record<string, string | number | null>): string => {
    const value = row[column];
    if (value == null || value === '') return '—';
    if (report.money.includes(column)) return moneyIn(Number(value), (row.currency as CurrencyCode) ?? 'XOF');
    if (column === 'occupancy_pct' || column === 'avg_percent') return `${value} %`;
    if (column === 'departure_time') return hhmm(String(value));
    if (/^\d{4}-\d{2}-\d{2}$/.test(String(value))) return dateShort(String(value));
    if (column === 'status' || column === 'entry_type' || column === 'channel') {
      const key = `report.value.${value}`;
      const label = translate(lang, key as TranslationKey);
      return label === key ? String(value) : label;
    }
    return String(value);
  };
}

function ReportRow({
  report,
  row,
  onPress,
}: {
  report: Report;
  row: Record<string, string | number | null>;
  onPress?: () => void;
}) {
  const { c } = useTheme();
  const { lang } = useT();
  const cell = useCell();
  const [first, ...rest] = report.columns;

  const body = (
    <Card style={styles.card}>
      <View style={styles.cardHead}>
        <Text numberOfLines={1} style={[styles.cardTitle, { color: c.ink }]}>
          {cell(report, first, row)}
        </Text>
        {onPress ? <Ionicons name="chevron-forward" size={16} color={c.inkFaint} /> : null}
      </View>
      <View style={styles.grid}>
        {rest.map((col) => (
          <View key={col} style={styles.cell}>
            <Text style={[styles.cellLabel, { color: c.inkFaint }]}>{columnLabel(col, lang)}</Text>
            <Text
              numberOfLines={2}
              style={[
                styles.cellValue,
                { color: c.ink, fontFamily: report.money.includes(col) ? Fonts.mono : Fonts.bodySemiBold },
              ]}>
              {cell(report, col, row)}
            </Text>
          </View>
        ))}
      </View>
    </Card>
  );

  return onPress ? (
    <Pressable onPress={onPress} accessibilityRole="button">
      {body}
    </Pressable>
  ) : (
    body
  );
}

function Totals({ report }: { report: Report }) {
  const { c } = useTheme();
  const { t, lang } = useT();
  const cell = useCell();
  const columns = Object.keys(report.totals?.[0] ?? {}).filter((k) => k !== 'currency');
  return (
    <>
      {report.totals!.map((row) => (
        <Card key={String(row.currency)} style={[styles.card, { borderColor: c.primary }]}>
          <Text style={[styles.cardTitle, { color: c.primary }]}>
            {t('report.totals')} · {String(row.currency)}
          </Text>
          <View style={styles.grid}>
            {columns.map((col) => (
              <View key={col} style={styles.cell}>
                <Text style={[styles.cellLabel, { color: c.inkFaint }]}>{columnLabel(col, lang)}</Text>
                <Text style={[styles.cellValue, { color: c.ink, fontFamily: Fonts.monoBold }]}>{cell(report, col, row)}</Text>
              </View>
            ))}
          </View>
        </Card>
      ))}
    </>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  toolbar: { borderBottomWidth: StyleSheet.hairlineWidth, paddingTop: Spacing.sm },
  chips: { gap: Spacing.sm, paddingHorizontal: Spacing.lg, paddingVertical: 6 },
  periodRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingLeft: Spacing.lg,
    paddingRight: Spacing.sm,
  },
  period: { flex: 1, fontSize: FontSize.xs, fontFamily: Fonts.body },
  list: { padding: Spacing.lg, gap: Spacing.md, flexGrow: 1 },
  card: { gap: Spacing.sm, marginHorizontal: 0 },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  cardTitle: { flex: 1, fontSize: FontSize.md, fontFamily: Fonts.bodyBold },
  grid: { flexDirection: 'row', flexWrap: 'wrap', rowGap: Spacing.sm },
  cell: { width: '50%', paddingRight: Spacing.sm, gap: 1 },
  cellLabel: { fontSize: FontSize.xs, fontFamily: Fonts.body },
  cellValue: { fontSize: FontSize.sm },
});
