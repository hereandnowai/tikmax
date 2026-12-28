import { create } from 'zustand';

import type { WalletCode } from '@/constants/geography';
import type { IdDocumentType, LayoutSeat, OfferPreview, Passenger } from '@/types/domain';

export const MAX_SEATS = 6;

/**
 * The in-progress booking, carried across
 * seats → points → travellers → review → payment.
 *
 * Two things here come straight from the market research rather than from a
 * generic booking flow:
 *
 *  - `buyerIsPassenger`. "Payer pour autrui" is the norm on these corridors: a
 *    son in Abidjan books a seat for his mother in Bouaké. Buyer and traveller
 *    are separable from the first screen, not an edge case bolted on later.
 *  - `idDocument*` per traveller, required on a cross-border journey for the
 *    ECOWAS passenger manifest.
 */
interface BookingDraft {
  tripId: number | null;
  travelDate: string;
  fromCity: string;
  toCity: string;
  isCrossBorder: boolean;

  seats: LayoutSeat[];
  boardingPointId: number | null;
  droppingPointId: number | null;
  passengers: Passenger[];

  buyerIsPassenger: boolean;
  buyerName: string;
  contactPhone: string;
  contactEmail: string;

  wallet: WalletCode | null;
  payerPhone: string;

  holdExpiresAt: string | null;
  paymentIntentId: string | null;

  /**
   * A promo code the server has priced for exactly these seats. Changing the
   * seats drops it, because the discount was computed on the old basket.
   */
  offer: OfferPreview | null;

  start: (tripId: number, travelDate: string, fromCity: string, toCity: string, isCrossBorder: boolean) => void;
  toggleSeat: (seat: LayoutSeat) => void;
  dropSeat: (seatId: string) => void;
  clearSeats: () => void;
  setPoints: (boardingPointId: number, droppingPointId: number) => void;
  setPassengers: (passengers: Passenger[]) => void;
  setBuyer: (buyerIsPassenger: boolean, buyerName: string, contactPhone: string, contactEmail: string) => void;
  setWallet: (wallet: WalletCode, payerPhone: string) => void;
  setHold: (expiresAt: string | null) => void;
  setIntent: (intentId: string | null) => void;
  setOffer: (offer: OfferPreview | null) => void;
  reset: () => void;
}

const empty = {
  tripId: null,
  travelDate: '',
  fromCity: '',
  toCity: '',
  isCrossBorder: false,
  seats: [] as LayoutSeat[],
  boardingPointId: null,
  droppingPointId: null,
  passengers: [] as Passenger[],
  buyerIsPassenger: true,
  buyerName: '',
  contactPhone: '',
  contactEmail: '',
  wallet: null,
  payerPhone: '',
  holdExpiresAt: null,
  paymentIntentId: null,
  offer: null,
};

/** A blank traveller for a seat, pre-filled the way the seat implies. */
export function blankPassenger(seat: LayoutSeat): Passenger {
  return {
    seatId: seat.id,
    name: '',
    age: '',
    // A seat set aside for women can only be assigned to one.
    gender: seat.ladies ? 'F' : 'M',
    idDocumentType: 'CNI' as IdDocumentType,
    idDocumentNumber: '',
  };
}

export const useBookingDraft = create<BookingDraft>()((set, get) => ({
  ...empty,

  start: (tripId, travelDate, fromCity, toCity, isCrossBorder) => {
    const current = get();
    // Re-entering the same journey keeps the seats already picked; switching
    // journeys wipes everything, so a half-filled traveller form from another
    // route can never be submitted against this one.
    if (current.tripId === tripId && current.travelDate === travelDate) return;
    set({ ...empty, tripId, travelDate, fromCity, toCity, isCrossBorder });
  },

  toggleSeat: (seat) =>
    set((s) => {
      const chosen = s.seats.some((x) => x.id === seat.id);
      if (chosen) {
        return {
          seats: s.seats.filter((x) => x.id !== seat.id),
          passengers: s.passengers.filter((p) => p.seatId !== seat.id),
          offer: null,
        };
      }
      if (s.seats.length >= MAX_SEATS) return {};
      return { seats: [...s.seats, seat], passengers: [...s.passengers, blankPassenger(seat)], offer: null };
    }),

  dropSeat: (seatId) =>
    set((s) => ({
      seats: s.seats.filter((x) => x.id !== seatId),
      passengers: s.passengers.filter((p) => p.seatId !== seatId),
      offer: null,
    })),

  clearSeats: () => set({ seats: [], passengers: [], holdExpiresAt: null, paymentIntentId: null, offer: null }),
  setPoints: (boardingPointId, droppingPointId) => set({ boardingPointId, droppingPointId }),
  setPassengers: (passengers) => set({ passengers }),
  setBuyer: (buyerIsPassenger, buyerName, contactPhone, contactEmail) =>
    set({ buyerIsPassenger, buyerName, contactPhone, contactEmail }),
  setWallet: (wallet, payerPhone) => set({ wallet, payerPhone }),
  setHold: (holdExpiresAt) => set({ holdExpiresAt }),
  setIntent: (paymentIntentId) => set({ paymentIntentId }),
  setOffer: (offer) => set({ offer }),
  reset: () => set({ ...empty }),
}));
