# tikmax

Intercity coach ticketing for Francophone Africa.

tikmax is a three-sided marketplace. Travellers search a corridor, pick a seat
and pay with mobile money. Coach companies register, are vetted, and then manage
their own fleet, routes and passenger manifests. tikmax staff approve the
companies, set the commission, and watch the network.

It runs on Android, iOS and the web from one codebase — Expo SDK 57 with
Supabase behind it — and it runs inside Expo Go, with no custom native modules.

| | |
|---|---|
| **Languages** | French (default), English |
| **Markets** | 23 Francophone African countries, 12 currencies |
| **Payments** | Wave, Orange Money, MTN MoMo, Moov, Airtel, M-Pesa, and cash at the counter — ordered per corridor |
| **Roles** | Traveller · Coach company · Administrator |

---

## Quick start

```bash
npm install
cp .env.example .env          # fill in your Supabase URL and publishable key
npm run tunnel                # then scan the QR code with Expo Go
```

`npm run tunnel` rather than `npm start`: a local firewall usually blocks the
LAN connection Expo Go needs, and the tunnel goes around it.

Before any commit:

```bash
npm run typecheck && npm run lint && npm test
```

---

## What is where

```
src/
  app/                 screens only — expo-router maps files to routes
    (auth)/            sign in, sign up
    (tabs)/            the traveller's app: search, tickets, help, account
    trip/[tripId]/     the booking flow: seats → points → travellers → review → payment
    booking/           confirmation and the ticket itself
    operator/          the coach company's back office
    admin/             the tikmax console
  components/          UI, all of it theme-aware
  constants/           brand, design tokens, the country catalogue
  i18n/                fr.ts is the source of truth; en.ts is typed against it
  lib/                 data access, money, dates, errors, payments
  store/               zustand: settings, search, the in-progress booking
supabase/migrations/   the database, in order. Never edit an applied one.
docs/                  architecture, database, handover
```

---

## The three roles

Everyone signs up as a **traveller**. That is the only role a client can end up
with by itself.

A traveller who runs a coach company submits an application — trading name,
registered name, company registration number, tax number, transport licence,
a contact, and a payout wallet. Submitting it makes them an **operator**, but an
operator whose company is still `PENDING` can do nothing: their routes do not
appear in a search and their seats cannot be sold.

An **administrator** reviews that file and approves, rejects or suspends the
company. Rejection and suspension both require a written reason. Suspension
pulls every one of that company's routes out of sale in the same transaction.

The role lives in `profiles.role`, and **no client can write it** — the
column-level grant in the policies migration omits that column deliberately. The
first administrator is made once, from the Supabase SQL editor:

```sql
select public.bootstrap_admin('you@yourcompany.com');
```

---

## How a booking actually works

Mobile money is asynchronous: a traveller gets a push, walks outside to find
signal, enters a PIN, and the confirmation arrives seconds or minutes later. So:

1. **`hold_seats`** takes a short exclusive claim while the traveller reviews.
2. **`initiate_payment`** parks the whole booking on a `payment_intent` and
   moves the seat hold onto it. No booking row exists yet.
3. The provider pushes to the handset. The app polls the intent.
4. **`confirm_payment`** turns the intent into a booking, atomically, and
   credits the operator's ledger less commission. It is idempotent on the
   provider's own reference, so a replayed webhook returns the booking that
   already exists rather than selling the seats twice.
5. If the traveller never answers, the intent expires and takes the seat hold
   with it.

A booking in this schema is always paid. There is no half-booked seat.

**Seats cannot be double-sold.** Every write to a journey takes a
transaction-scoped advisory lock on `(trip, date)`, and a partial unique index
on active `booking_seats` is the backstop if that lock is ever bypassed.

---

## Not yet live: payments

`src/lib/payments.ts` contains one function, `simulateWalletApproval`, standing
in for the provider's STK push and callback. Everything around it is real and
runs in Postgres today.

Going live is two pieces of work, and no schema change:

- an edge function that reads the intent and calls an aggregator — CinetPay or
  PayDunya both cover Wave, Orange Money and MTN MoMo under one BCEAO licence;
- a webhook that calls `confirm_payment(intent_id, provider_ref)` with the
  service role on success, or `fail_payment` on refusal.

See `docs/ARCHITECTURE.md` and `docs/DATABASE.md` for the deployment and
database details.

---

## Money, time and language

Three things that are easy to get wrong in this market, and are handled once:

- **Currency has different minor units.** XOF and XAF have none — there is no
  CFA centime in circulation — while TND has three. `src/lib/money.ts` is the
  only place that knows, and `round_money()` mirrors it in SQL.
- **A departure time is wall-clock local to the country it leaves from.**
  Resolving it in the device's timezone puts a traveller in the wrong
  cancellation band the moment they cross a border — which is exactly when they
  are most likely to be cancelling.
- **French treats 0 and 1 as singular.** `tn('results.seatsLeft', 0)` gives
  "0 place restante" in French and "0 seats left" in English.

VAT and the booking fee are per country, in `public.countries`, not constants.

---

## Deployment

| Target | Command |
|---|---|
| Database | add a file to `supabase/migrations/`, push to `main` |
| Web | `npx expo export --platform web --clear --output-dir web-build` then `npx wrangler deploy --assets web-build` |
| Expo Go | `npx eas update --branch preview --message "..."` |
| Android | `npx eas build -p android --profile preview` |

Always export web with `--clear`: without it a stale app config can leak into
the bundle.

---

© tikmax. Placeholder coach companies in the seed data are fictional — see the
warning at the top of `supabase/migrations/20260919100600_tikmax_seed_network.sql`.

## Public repository setup

This repository intentionally contains no credentials. Before running the app,
copy `.env.example` to `.env` and provide a Supabase project URL and
publishable key. For EAS builds, set the same `EXPO_PUBLIC_SUPABASE_URL` and
`EXPO_PUBLIC_SUPABASE_ANON_KEY` values in your build environment rather than
committing them to `eas.json`.

The deployment files contain placeholders for Expo, Cloudflare, and Supabase
project identifiers. Replace them with values from accounts you control before
deploying.
