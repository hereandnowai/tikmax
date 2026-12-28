# Architecture

Written for an engineer picking this codebase up cold.

## Shape

One Expo codebase serves Android, iOS and the web. Supabase is the whole
backend: Postgres, auth, and the row-level security that decides who sees what.
There is no server of our own to run.

```
Expo app (React Native + react-native-web)
        │
        │  PostgREST + RPC over HTTPS, with the user's JWT
        ▼
Supabase ── Postgres ── row level security
                    └── SECURITY DEFINER functions   ← every write goes here
```

The app is **Expo Go only**: no custom native modules. That constraint explains
several choices that would otherwise look odd — the bottom sheet is built from
`Modal`, the date picker is a scrollable list, and the seat map is absolutely
positioned `Pressable`s rather than a native grid.

## Client layers

| Layer | Path | Rule |
|---|---|---|
| Screens | `src/app/` | Routes only. No data shaping, no business rules. |
| Components | `src/components/` | Presentational. Take props, read the theme, render. |
| Data | `src/lib/queries.ts` | Every server call. Nothing else touches `supabase`. |
| Domain | `src/lib/{fare,refund,money,journey,ticket}.ts` | Pure functions, unit tested. |
| State | `src/store/` | zustand: settings, search, the in-progress booking. |
| Types | `src/types/domain.ts` | Mirrors the SQL. Changes in the same commit as a migration. |

Two conventions worth knowing before you read anything:

**Postgres `numeric` arrives as a string.** PostgREST sends it that way because
a double cannot hold every numeric losslessly. Left alone, `"12400.00" + 300`
produces `"12400.00300"` and a traveller sees a fare with a typo in it. Every
numeric field is coerced in a `normalise*` function in `queries.ts`, never in a
screen.

**Nothing writes a table directly.** Mutations call `SECURITY DEFINER` RPCs.
That is why the client has no `INSERT` or `UPDATE` grant on anything except six
named columns of its own profile.

## Theming

`src/constants/theme.ts` defines a `Palette` interface and two implementations,
light and dark. A component never imports `Colors`; it calls `useTheme()` for
the active palette or `useThemedStyles()` for a memoised per-scheme StyleSheet.

The palette comes from the tikmax brand pages: blue `#0A78D0` into cyan
`#0FDFE3` on a near-white canvas, with a four-step ink ramp. Cyan is never a
fill on its own — it only terminates the brand gradient, which appears on the
top-level screen of each area and nowhere else.

Type is three faces with one job each: Space Grotesk for display, IBM Plex Sans
for body (wide apertures, legible on cheap panels), and JetBrains Mono for
anything a traveller reads back aloud or compares column to column — money,
PNRs, seat numbers, times.

## Internationalisation

`src/i18n/fr.ts` holds every string and is the source of truth. `en.ts` is
typed `Record<TranslationKey, string>`, so the build fails the moment a key
exists in one and not the other. A test also checks that the `{placeholders}`
match between them.

`useT()` returns the translator, the plural helper, and locale-bound date and
money formatters in one hook, so a screen has one import and one re-render
trigger rather than four.

## Roles and routing

`src/app/_layout.tsx` gates on a session. Inside it, three areas coexist:

- `(tabs)` — the traveller's app, available to everyone including staff, who
  also travel;
- `operator/` — the coach company's back office;
- `admin/` — the tikmax console.

What each area holds:

| Area | Screens |
|---|---|
| Traveller | search, seats (with the operator's reviews), points, passengers, review (promo code, cancellation terms), payment, ticket (crew, refund status, rating, share), notifications, offers |
| Operator | dashboard, fleet, routes, manifest (crew assignment, CSV export), crew, promo codes, cancellation terms, reviews, reports (sales, statement, occupancy) |
| Admin | dashboard, operators, users, bookings, payments, refunds, network routes, cities, promo codes, reviews, broadcast, reports (revenue, settlements, cancellations, occupancy, codes), settings (limits, default terms, per-country VAT and fee), audit |

Reports share one shape — `{ kind, columns, money, rows }` — so
`components/portal/ReportView` renders and exports any of them. Exports are
semicolon-separated CSV with a BOM, because the people opening them use Excel
in a French locale (`src/lib/csv.ts`).

`RoleGuard` decides what gets drawn. It is a courtesy, not a control: every RPC
behind those screens checks authority again in the database, and RLS checks it
a third time. A client-side guard only decides what is rendered, and anyone
with a token can skip the rendering.

## The booking flow

```
search/results
   └─ trip/[tripId]/seats        hold nothing yet; just pick
      └─ .../points              pick-up, drop-off, and the named rest stops
         └─ .../passengers       buyer ≠ traveller; ID documents if cross-border
            └─ .../review        hold_seats() — an exclusive claim
               └─ .../payment    initiate_payment() → poll → confirm_payment()
                  └─ booking/[id]/confirmation
```

The seat hold is taken at **review**, not at payment: a traveller about to
enter a wallet PIN should already own the seats, and should find out now — not
after paying — if somebody beat them to one.

## What the market shaped

Several decisions here come from the market research rather than from a generic
booking app, and would look arbitrary without it:

- **Checkout leads with mobile money, ordered by corridor.** Wave and Orange
  Money where they dominate, MTN MoMo only in the two UEMOA countries where it
  exists, card behind "more options". `country.wallets` is already in that
  order.
- **Buyer and traveller are separable from the first booking screen.** Booking
  for a relative in another city is the norm here, not an edge case, and the
  WhatsApp ticket has to reach the phone that paid.
- **Arrival is a window, not a timestamp.** An exact arrival time reads as
  untrustworthy the first time it slips, and on a twenty-hour cross-border run
  it always slips.
- **Journeys show named rest stops.** "Arrêt prière & restauration" at the
  halfway mark is part of how these journeys are described.
- **Identity documents on cross-border trips.** The ECOWAS passenger manifest is
  a legal expectation, not a feature, and the app says why it is asking.

## Testing

`npm test` runs jest against the pure layers: fare (with promo discounts),
refund (with per-operator policies), money, i18n, geography, journey, CSV,
dates and error mapping — plus render smoke tests that mount the main components in
both languages and both colour schemes. The fare and refund tests exist
specifically to pin the client preview to the SQL; their expected values were
taken from running the migrations.

The database itself is tested by applying the whole migration series to a
throwaway Postgres and exercising the RPCs. See `docs/DATABASE.md`.
