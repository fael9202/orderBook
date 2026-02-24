/**
 * Preços YES/NO calculados a partir dos supplies (não armazenados).
 * Quando os supplies vêm da blockchain: yesSupply/noSupply do estado do mercado.
 * Fórmula: yesPrice = (yesSupply / totalSupply) * 100, noPrice = 100 - yesPrice.
 */

/**
 * Calcula preço YES e NO (0–100) a partir dos supplies.
 * Se ambos forem 0, retorna 50/50.
 */
export function calculateMarketPrices(
  yesSupply: number,
  noSupply: number
): { yesPrice: number; noPrice: number } {
  if (yesSupply === 0 && noSupply === 0) {
    return { yesPrice: 50, noPrice: 50 };
  }
  const totalSupply = yesSupply + noSupply;
  const yesPrice = (yesSupply / totalSupply) * 100;
  const noPrice = 100 - yesPrice;
  return { yesPrice, noPrice };
}

/** Converte preço 0–100 para 0–1 (uso interno). */
export function priceToDecimal(yesPricePercent: number): number {
  return Math.max(0, Math.min(1, yesPricePercent / 100));
}
