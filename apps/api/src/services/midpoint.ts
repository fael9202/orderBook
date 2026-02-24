import { Trade } from "../db/models/Trade.js";
import type { AggregatedBook, UnifiedBook } from "./orderbook.js";
import { getImpliedPrice } from "./orderbook.js";

const SPREAD_THRESHOLD = 0.1;

export interface MidpointResult {
  mid: number;
  spread?: number;
  useLastTrade: boolean;
  impliedPriceYes: number;
}

export function midpointFromBook(book: UnifiedBook): { mid: number; spread: number } | null {
  const bestBid = book.bids[0]?.price ?? 0;
  const bestAsk = book.asks[0]?.price ?? 1;
  if (bestBid === 0 && bestAsk === 1) return null;
  const spread = bestAsk - bestBid;
  const mid = spread > 0 ? (bestBid + bestAsk) / 2 : bestBid || bestAsk;
  return { mid, spread };
}

export async function getMidpoint(
  marketId: string,
  book: UnifiedBook,
  rawBook?: AggregatedBook,
  options?: { yesLastPrice?: number | null }
): Promise<MidpointResult> {
  const impliedPriceYes = await getImpliedPrice(marketId, book, rawBook, options);
  const fromBook = midpointFromBook(book);
  if (fromBook && fromBook.spread <= SPREAD_THRESHOLD) {
    return {
      mid: fromBook.mid,
      spread: fromBook.spread,
      useLastTrade: false,
      impliedPriceYes,
    };
  }
  const lastTrade = await Trade.findOne({ marketId }).sort({ createdAt: -1 }).lean();
  if (lastTrade) {
    return {
      mid: impliedPriceYes,
      useLastTrade: true,
      impliedPriceYes,
    };
  }
  if (fromBook) {
    return {
      mid: fromBook.mid,
      spread: fromBook.spread,
      useLastTrade: false,
      impliedPriceYes,
    };
  }
  return { mid: impliedPriceYes, useLastTrade: false, impliedPriceYes };
}
