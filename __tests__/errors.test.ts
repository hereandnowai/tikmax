import { errorCode, errorMessage } from '@/lib/errors';

/**
 * The server raises stable codes; the app words them. These pin the codes the
 * marketplace migrations added, and the `CODE: detail` form some carry.
 */
describe('errorMessage', () => {
  it('words a promo-code refusal in the reader’s language', () => {
    expect(errorMessage({ message: 'OFFER_ALREADY_USED' }, 'fr')).toBe('Vous avez déjà utilisé ce code.');
    expect(errorMessage({ message: 'OFFER_ALREADY_USED' }, 'en')).toBe('You have already used this code.');
  });

  it('puts the detail a code carries into the sentence', () => {
    expect(errorMessage({ message: 'LICENCE_EXPIRED: Koffi Yao' }, 'fr')).toContain('Koffi Yao');
    expect(errorMessage({ message: 'CREW_DOUBLE_BOOKED: Adjoua Bamba' }, 'en')).toBe(
      'Adjoua Bamba is already on another departure at the same time.',
    );
  });

  it('maps the ladies-seat refusal', () => {
    expect(errorMessage({ message: 'LADIES_SEAT: 3' }, 'en')).toMatch(/reserved for women/);
  });

  it('never shows an unknown code to a traveller', () => {
    expect(errorMessage({ message: 'SOMETHING_NEW' }, 'en')).toBe('Something went wrong. Please try again.');
  });
});

describe('errorCode', () => {
  it('extracts the stable code', () => {
    expect(errorCode({ message: 'OFFER_EXHAUSTED' })).toBe('OFFER_EXHAUSTED');
    expect(errorCode({ message: 'SEAT_UNAVAILABLE: 12' })).toBe('SEAT_UNAVAILABLE');
  });

  it('returns nothing for a sentence', () => {
    expect(errorCode({ message: 'Network request failed' })).toBe('');
  });
});
