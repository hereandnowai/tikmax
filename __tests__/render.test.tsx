import { act, create, type ReactTestRenderer } from 'react-test-renderer';

import { Banner } from '@/components/ui/Banner';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { StatCard } from '@/components/ui/StatCard';
import { Wordmark } from '@/components/brand/Wordmark';
import { FareSummary } from '@/components/booking/FareSummary';
import { OfferRow } from '@/components/booking/PromoCode';
import { RefundPolicyCard } from '@/components/booking/RefundPolicyCard';
import { Pill } from '@/components/ui/Pill';
import { Stars } from '@/components/ui/Stars';
import { SeatMap } from '@/components/seats/SeatMap';
import { computeFare } from '@/lib/fare';
import { useSettings } from '@/store/settingsStore';
import type { Deck } from '@/types/domain';

/**
 * Smoke tests.
 *
 * These do not assert on markup — they assert that a component can be rendered
 * at all, in both languages and both colour schemes. That is enough to catch
 * the failures a type-check cannot: a missing theme token, a translation key
 * used where a plural pair was meant, a style referencing a colour that only
 * exists in one scheme.
 */

function renderWith(node: React.ReactElement): ReactTestRenderer {
  let tree: ReactTestRenderer | undefined;
  act(() => {
    tree = create(node);
  });
  return tree!;
}

const DECK: Deck = {
  key: 'lower',
  rows: 3,
  cols: 5,
  seats: [
    { id: '1', row: 0, col: 0, kind: 'seater', rowSpan: 1, ladies: true },
    { id: '2', row: 0, col: 1, kind: 'seater', rowSpan: 1, ladies: false },
    { id: '3', row: 0, col: 3, kind: 'seater', rowSpan: 1, ladies: false },
    { id: '4', row: 1, col: 0, kind: 'sleeper', rowSpan: 2, ladies: false },
  ],
};

describe.each(['fr', 'en'] as const)('renders in %s', (language) => {
  describe.each(['light', 'dark'] as const)('in %s mode', (theme) => {
    beforeEach(() => {
      // Wrapped in act(): the settings store drives the theme, so writing to
      // it re-renders every mounted component subscribed to it.
      act(() => {
        useSettings.setState({ language, theme, country: 'CI' });
      });
    });

    it('renders the wordmark', () => {
      expect(renderWith(<Wordmark />).toJSON()).toBeTruthy();
    });

    it('renders every button variant', () => {
      for (const variant of ['primary', 'secondary', 'outline', 'ghost', 'danger'] as const) {
        expect(renderWith(<Button title="Payer" variant={variant} />).toJSON()).toBeTruthy();
      }
    });

    it('renders every banner tone', () => {
      for (const tone of ['info', 'success', 'warning', 'critical'] as const) {
        expect(renderWith(<Banner tone={tone} title="Titre" message="Message" />).toJSON()).toBeTruthy();
      }
    });

    it('renders a stat card and an empty state', () => {
      expect(renderWith(<StatCard label="Recettes" value="12 500 FCFA" icon="cash-outline" />).toJSON()).toBeTruthy();
      expect(renderWith(<EmptyState icon="bus-outline" title="Rien" message="Rien du tout" />).toJSON()).toBeTruthy();
    });

    it('renders a fare breakdown with a country-specific VAT rate', () => {
      const fare = computeFare([{ kind: 'seater' }, { kind: 'sleeper' }], {
        baseFare: 5000,
        sleeperMultiplier: 1.35,
        currency: 'XOF',
        vatRate: 0.18,
        bookingFeePerSeat: 300,
      });
      expect(renderWith(<FareSummary fare={fare} />).toJSON()).toBeTruthy();
    });

    it('renders a discounted fare breakdown', () => {
      const fare = computeFare(
        [{ kind: 'seater' }, { kind: 'seater' }],
        { baseFare: 5000, sleeperMultiplier: 1.35, currency: 'XOF', vatRate: 0.18, bookingFeePerSeat: 300 },
        800,
      );
      expect(renderWith(<FareSummary fare={fare} offerCode="BIENVENUE" />).toJSON()).toBeTruthy();
    });

    it('renders a cancellation policy, including an operator’s own', () => {
      expect(renderWith(<RefundPolicyCard tiers={null} />).toJSON()).toBeTruthy();
      expect(
        renderWith(<RefundPolicyCard tiers={[{ hours: 6, percent: 50 }, { hours: 72, percent: 100 }]} />).toJSON(),
      ).toBeTruthy();
    });

    it('renders stars, pills and an offer', () => {
      expect(renderWith(<Stars value={3.6} />).toJSON()).toBeTruthy();
      expect(renderWith(<Stars value={0} onChange={() => {}} />).toJSON()).toBeTruthy();
      for (const tone of ['neutral', 'primary', 'success', 'warning', 'critical'] as const) {
        expect(renderWith(<Pill label="Effectué" tone={tone} />).toJSON()).toBeTruthy();
      }
      expect(
        renderWith(
          <OfferRow
            offer={{
              id: 1,
              code: 'BIENVENUE',
              title: 'Bienvenue',
              description: null,
              discount_type: 'PERCENT',
              discount_value: 10,
              max_discount: 800,
              min_fare: 2000,
              currency: 'XOF',
              ends_at: '2026-12-31T23:59:59Z',
              funded_by: 'TIKMAX',
              operator_name: null,
            }}
          />,
        ).toJSON(),
      ).toBeTruthy();
    });

    it('renders a seat map with taken, ladies and berth seats', () => {
      expect(
        renderWith(
          <SeatMap
            deck={DECK}
            booked={new Set(['2'])}
            held={new Set(['3'])}
            selected={new Set(['1'])}
            baseFare={5000}
            sleeperMultiplier={1.35}
            currency="XOF"
            onToggle={() => {}}
          />,
        ).toJSON(),
      ).toBeTruthy();
    });
  });
});
