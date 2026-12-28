import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { CurrencyCode } from '@/constants/geography';
import { Fonts, Spacing } from '@/constants/theme';
import { useTheme } from '@/constants/useTheme';
import { useT } from '@/i18n/useT';
import { seatFare } from '@/lib/fare';
import { formatNumber } from '@/lib/money';
import type { Deck, LayoutSeat } from '@/types/domain';

export type SeatState = 'available' | 'taken' | 'selected';

const H_PADDING = Spacing.lg;
const GAP = 6;
/** Below this the seat label stops being legible, so the map scrolls instead. */
const MIN_CELL = 34;

/**
 * One deck of a coach, laid out from the `layout` JSON the server generated.
 *
 * Seats are positioned absolutely from their `row`/`col`, which is what lets a
 * berth span two grid rows and an aisle be a gap rather than a special case.
 * Every seat carries a spoken label, because the colour alone does not tell a
 * traveller using a screen reader whether a seat is free.
 */
export function SeatMap({
  deck,
  booked,
  held,
  selected,
  baseFare,
  sleeperMultiplier,
  currency,
  onToggle,
}: {
  deck: Deck;
  booked: Set<string>;
  held: Set<string>;
  selected: Set<string>;
  baseFare: number;
  sleeperMultiplier: number;
  currency: CurrencyCode;
  onToggle: (seat: LayoutSeat) => void;
}) {
  const { c } = useTheme();
  const { t } = useT();
  const [width, setWidth] = useState(0);

  const available = width > 0 ? width - H_PADDING * 2 : 0;
  const cell = available > 0 ? Math.max(MIN_CELL, available / deck.cols) : 0;
  const gridWidth = cell * deck.cols;
  const height = deck.rows * cell;

  return (
    <View
      style={[styles.wrap, { backgroundColor: c.surface }]}
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      <View style={styles.driverRow}>
        <MaterialCommunityIcons name="steering" size={22} color={c.inkFaint} />
      </View>

      {cell > 0 ? (
        <View style={{ height, width: gridWidth, alignSelf: 'center' }}>
          {deck.seats.map((seat) => {
            const state: SeatState = selected.has(seat.id)
              ? 'selected'
              : booked.has(seat.id) || held.has(seat.id)
                ? 'taken'
                : 'available';
            const disabled = state === 'taken';
            const ladies = seat.ladies && state === 'available';

            const background =
              state === 'selected' ? c.seatSelected : state === 'taken' ? c.seatTaken : ladies ? c.seatLadiesFill : c.seatAvailable;
            const border =
              state === 'selected' ? c.seatSelected : state === 'taken' ? c.seatTaken : ladies ? c.seatLadies : c.seatBorder;
            const label = state === 'selected' ? c.onPrimary : state === 'taken' ? c.inkFaint : ladies ? c.seatLadies : c.inkMuted;

            return (
              <Pressable
                key={seat.id}
                disabled={disabled}
                onPress={() => onToggle(seat)}
                accessibilityRole="button"
                accessibilityState={{ selected: state === 'selected', disabled }}
                accessibilityLabel={t('a11y.selectSeat', {
                  seat: seat.id,
                  state: t(
                    state === 'selected'
                      ? 'a11y.seatSelected'
                      : state === 'taken'
                        ? 'a11y.seatTaken'
                        : ladies
                          ? 'a11y.seatLadies'
                          : 'a11y.seatAvailable',
                  ),
                })}
                style={[
                  styles.seat,
                  {
                    left: seat.col * cell + GAP / 2,
                    top: seat.row * cell + GAP / 2,
                    width: cell - GAP,
                    height: cell * seat.rowSpan - GAP,
                    backgroundColor: background,
                    borderColor: border,
                  },
                ]}>
                {seat.kind === 'seater' ? (
                  <View style={[styles.headrest, { backgroundColor: border }]} />
                ) : null}
                <Text numberOfLines={1} style={[styles.seatLabel, { color: label }]}>
                  {seat.id}
                </Text>
                {seat.kind === 'sleeper' && state === 'available' ? (
                  <Text style={[styles.price, { color: c.inkFaint }]}>
                    {formatNumber(seatFare(baseFare, sleeperMultiplier, 'sleeper', currency), currency)}
                  </Text>
                ) : null}
              </Pressable>
            );
          })}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingBottom: Spacing.lg },
  driverRow: { alignItems: 'flex-end', paddingHorizontal: H_PADDING + 8, paddingVertical: Spacing.sm },
  seat: {
    position: 'absolute',
    borderWidth: 1.5,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headrest: { position: 'absolute', top: 3, width: '46%', height: 3, borderRadius: 2, opacity: 0.7 },
  seatLabel: { fontSize: 11, fontFamily: Fonts.monoBold },
  price: { fontSize: 9, fontFamily: Fonts.mono, marginTop: 1 },
});
