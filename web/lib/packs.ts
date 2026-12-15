// Dream packs for sale. One dream = one dream made into a 20-second film.
// This list is the only place prices live: the browser sends a pack id, never a price,
// and the server makes the Stripe Checkout Session from these numbers.
// Safe to import anywhere (no keys here).

export const FREE_DREAMS = 1; // given at sign-up by the database (foundation SQL file)

export type Pack = {
  id: 'dreams_5' | 'dreams_8';
  dreams: number;
  /** Price in cents. */
  amountMinor: number;
  currency: 'usd';
  price: string;
  note: string;
};

export const PACKS: readonly Pack[] = [
  { id: 'dreams_5', dreams: 5, amountMinor: 699, currency: 'usd', price: '$6.99', note: '$1.40 a dream' },
  { id: 'dreams_8', dreams: 8, amountMinor: 999, currency: 'usd', price: '$9.99', note: '$1.25 a dream, best value' }
];

export function findPack(id: unknown): Pack | null {
  return PACKS.find(p => p.id === id) ?? null;
}
