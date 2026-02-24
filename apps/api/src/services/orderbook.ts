import { Order } from "../db/models/Order.js";
import { Trade } from "../db/models/Trade.js";
import type { OrderLevel } from "@orderbook/shared";
import { clampPrice } from "../constants.js";

const OPEN_STATUSES = ["open", "partial"] as const;

function roundPrice(price: number, tickSize: number): number {
  return Math.round(price / tickSize) * tickSize;
}

/**
 * Aggregated book per outcome (A = YES, A' = NO). Used for CTF-style matching display.
 */
export interface AggregatedBook {
  YES: { bids: OrderLevel[]; asks: OrderLevel[] };
  NO: { bids: OrderLevel[]; asks: OrderLevel[] };
}

export async function getOrderBook(marketId: string, tickSize: number = 0.01): Promise<AggregatedBook> {
  const orders = await Order.find({
    marketId,
    status: { $in: OPEN_STATUSES },
  })
    .sort({ price: 1, createdAt: 1 })
    .lean();

  const result: AggregatedBook = {
    YES: { bids: [], asks: [] },
    NO: { bids: [], asks: [] },
  };

  const agg: Record<"YES" | "NO", Record<"bid" | "ask", Record<number, number>>> = {
    YES: { bid: {}, ask: {} },
    NO: { bid: {}, ask: {} },
  };

  for (const o of orders) {
    const outcome = o.outcome as "YES" | "NO";
    const side = o.side as "bid" | "ask";
    const remaining = o.size - o.filled;
    if (remaining <= 0) continue;
    const price = roundPrice(o.price, tickSize);
    agg[outcome][side][price] = (agg[outcome][side][price] ?? 0) + remaining;
  }

  for (const outcome of ["YES", "NO"] as const) {
    for (const side of ["bid", "ask"] as const) {
      const levels = Object.entries(agg[outcome][side])
        .map(([price, size]) => ({ price: Number(price), size }))
        .sort((a, b) => (side === "bid" ? b.price - a.price : a.price - b.price));
      result[outcome][side === "bid" ? "bids" : "asks"] = levels;
    }
  }

  return result;
}

/**
 * Unified book in YES (token A) price: one book for UI.
 * Bids = buy YES (YES bids + NO asks converted: NO ask @ p → bid YES @ 1-p).
 * Asks = sell YES (YES asks + NO bids converted: NO bid @ p → ask YES @ 1-p).
 */
export interface UnifiedBook {
  bids: OrderLevel[];
  asks: OrderLevel[];
}

export function getUnifiedOrderBook(raw: AggregatedBook, tickSize: number): UnifiedBook {
  const round = (x: number) => Math.round(x / tickSize) * tickSize;
  const bidAgg: Record<number, number> = {};
  const askAgg: Record<number, number> = {};

  for (const { price, size } of raw.YES.bids) {
    const p = round(price);
    bidAgg[p] = (bidAgg[p] ?? 0) + size;
  }
  for (const { price, size } of raw.NO.asks) {
    const p = round(1 - price);
    bidAgg[p] = (bidAgg[p] ?? 0) + size;
  }
  for (const { price, size } of raw.YES.asks) {
    const p = round(price);
    askAgg[p] = (askAgg[p] ?? 0) + size;
  }
  for (const { price, size } of raw.NO.bids) {
    const p = round(1 - price);
    askAgg[p] = (askAgg[p] ?? 0) + size;
  }

  const bids = Object.entries(bidAgg)
    .map(([price, size]) => ({ price: Number(price), size }))
    .sort((a, b) => b.price - a.price);
  const asks = Object.entries(askAgg)
    .map(([price, size]) => ({ price: Number(price), size }))
    .sort((a, b) => a.price - b.price);

  return { bids, asks };
}

/** Spread máximo para usar midpoint quando ainda não há trade (Polymarket: 10¢). */
const SPREAD_MIDPOINT_MAX = 0.1;

/**
 * Preço exibido YES (modelo Polymarket): apenas último trade ou midpoint/book, nunca supply.
 * 1. yesLastPrice (guardado no market ao executar trade)
 * 2. Último trade na collection → preço YES derivado (takerOutcome YES → price; NO → 1-price)
 * 3. Midpoint do book se há liquidez e spread ≤ 10¢
 * 4. 0.5
 */
export async function getImpliedPrice(
  marketId: string,
  book: UnifiedBook,
  _rawBook?: AggregatedBook,
  options?: { yesLastPrice?: number | null }
): Promise<number> {
  if (options?.yesLastPrice != null && options.yesLastPrice > 0 && options.yesLastPrice < 1) {
    return clampPrice(Math.round(100 * options.yesLastPrice) / 100);
  }

  const lastTrade = await Trade.findOne({ marketId }).sort({ createdAt: -1 }).lean();
  if (lastTrade && lastTrade.takerOutcome) {
    const yesPrice = lastTrade.takerOutcome === "YES" ? lastTrade.price : 1 - lastTrade.price;
    return clampPrice(Math.round(100 * yesPrice) / 100);
  }

  const bestBid = book.bids[0]?.price;
  const bestAsk = book.asks[0]?.price;
  const hasBoth = bestBid != null && bestAsk != null;
  const spread = hasBoth ? bestAsk - bestBid : 1;
  if (hasBoth && spread <= SPREAD_MIDPOINT_MAX) {
    const mid = (bestBid! + bestAsk!) / 2;
    return clampPrice(Math.round(100 * mid) / 100);
  }
  if (bestBid != null) return clampPrice(Math.round(100 * bestBid) / 100);
  if (bestAsk != null) return clampPrice(Math.round(100 * bestAsk) / 100);
  return 0.5;
}
