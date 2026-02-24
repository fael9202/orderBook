/** Preços nunca em 0% ou 100% — mínimo 1¢, máximo 99¢ */
export const PRICE_MIN = 0.01;
export const PRICE_MAX = 0.99;

export function clampPrice(price: number): number {
  return Math.max(PRICE_MIN, Math.min(PRICE_MAX, price));
}
