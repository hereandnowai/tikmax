import { Ionicons } from '@expo/vector-icons';

import type { Country, WalletCode } from '@/constants/geography';
import { supabase } from '@/lib/supabase';

/**
 * Mobile-money checkout.
 *
 * ─────────────────────────────────────────────────────────────────────────
 *  THE SIMULATION SEAM
 *
 *  `simulateWalletApproval` below stands in for the one piece of this product
 *  that cannot be built without live credentials: the provider's STK push and
 *  the callback it sends back. Everything around it — the payment intent, the
 *  seat hold that intent owns, the idempotent confirmation keyed on the
 *  provider's reference, the operator ledger entries — is real and runs in
 *  Postgres today.
 *
 *  To go live, replace this one function with:
 *    1. an edge function that reads the intent and calls the aggregator
 *       (CinetPay or PayDunya both cover Wave, Orange Money and MTN MoMo under
 *       a single BCEAO licence, which is why the wallet is a column and not a
 *       branch in the code);
 *    2. a webhook endpoint that calls `confirm_payment(intent_id, provider_ref)`
 *       with the service role on success, or `fail_payment` on refusal.
 *
 *  Nothing else has to change. The app already polls the intent rather than
 *  awaiting a response, because a traveller walking outside to find signal is
 *  the normal case here, not the exception.
 * ─────────────────────────────────────────────────────────────────────────
 */

export interface WalletMeta {
  icon: keyof typeof Ionicons.glyphMap;
  /** The wallet's own brand colour, used only as a small dot. */
  tint: string;
}

export const WALLET_META: Record<WalletCode, WalletMeta> = {
  WAVE: { icon: 'radio', tint: '#1DC8FF' },
  ORANGE_MONEY: { icon: 'phone-portrait', tint: '#FF7900' },
  MTN_MOMO: { icon: 'phone-portrait', tint: '#FFCC00' },
  MOOV_MONEY: { icon: 'phone-portrait', tint: '#0066B3' },
  FREE_MONEY: { icon: 'phone-portrait', tint: '#CD1C2A' },
  WIZALL: { icon: 'phone-portrait', tint: '#00A44B' },
  AIRTEL_MONEY: { icon: 'phone-portrait', tint: '#E4002B' },
  MPESA: { icon: 'phone-portrait', tint: '#4CAF50' },
  INWI_MONEY: { icon: 'phone-portrait', tint: '#8E2157' },
  MT_CASH: { icon: 'phone-portrait', tint: '#004E9A' },
  CIH_PAY: { icon: 'card', tint: '#00539B' },
  D17: { icon: 'phone-portrait', tint: '#E30613' },
  FLOUCI: { icon: 'phone-portrait', tint: '#2B3990' },
  BARIDIMOB: { icon: 'phone-portrait', tint: '#00843D' },
  SAMA_MONEY: { icon: 'phone-portrait', tint: '#F7941E' },
  CASH_COUNTER: { icon: 'cash', tint: '#067647' },
  CARD: { icon: 'card', tint: '#3D5166' },
};

/**
 * The wallets to show at checkout, in the order they should appear.
 *
 * The research is explicit that this list is ordered by corridor and not
 * alphabetically: Wave and Orange Money lead where they actually dominate,
 * MTN MoMo surfaces only in the two UEMOA countries where it exists, and card
 * — if offered at all — sits behind "more options". `country.wallets` is
 * already in that order, so this just splits it into the two groups.
 */
export function walletsForCountry(country: Country): { primary: WalletCode[]; more: WalletCode[] } {
  const primary: WalletCode[] = country.wallets
    .filter((w) => w !== 'CASH_COUNTER' && w !== 'CARD')
    .slice(0, 3);
  const more: WalletCode[] = country.wallets.filter((w) => !primary.includes(w));
  return { primary, more };
}

export type SimulatedOutcome = 'CONFIRMED' | 'FAILED';

/**
 * Stands in for the provider callback.
 *
 * Waits roughly as long as a real STK push takes to be approved, then calls
 * the same RPC the webhook will call. Resolving through the database rather
 * than through local state is deliberate: it means the confirmation path
 * exercised in testing is the production path.
 */
export async function simulateWalletApproval(
  intentId: string,
  outcome: SimulatedOutcome = 'CONFIRMED',
  delayMs = 4000,
): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, delayMs));

  if (outcome === 'FAILED') {
    await supabase.rpc('fail_payment', { p_intent_id: intentId, p_reason: 'SIMULATED_DECLINE' });
    return;
  }

  // A provider reference that looks like the real thing, so the idempotency
  // path in `confirm_payment` is genuinely exercised.
  const reference = `SIM-${Date.now().toString(36).toUpperCase()}-${Math.random()
    .toString(36)
    .slice(2, 8)
    .toUpperCase()}`;
  const { error } = await supabase.rpc('confirm_payment', {
    p_intent_id: intentId,
    p_provider_ref: reference,
  });
  if (error) throw error;
}

/** How long a payment request stays valid, in seconds, from an ISO expiry. */
export function secondsUntil(iso: string | null): number {
  if (!iso) return 0;
  return Math.max(0, Math.floor((new Date(iso).getTime() - Date.now()) / 1000));
}

export function formatCountdown(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}
