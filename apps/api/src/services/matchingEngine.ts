import mongoose from "mongoose";
import { Order } from "../db/models/Order.js";
import { Trade } from "../db/models/Trade.js";
import { Market } from "../db/models/Market.js";
import { clampPrice } from "../constants.js";

const OPEN_STATUSES = ["open", "partial"] as const;
type Outcome = "YES" | "NO";

interface OrderDoc {
  _id: mongoose.Types.ObjectId;
  marketId: mongoose.Types.ObjectId;
  outcome: Outcome;
  side: "bid" | "ask";
  price: number;
  size: number;
  filled: number;
  status: string;
  createdAt: Date;
}

interface MarketDoc {
  _id: mongoose.Types.ObjectId;
  tickSize: number;
  baseFeeRate: number;
  status: string;
}

/**
 * CTF-style matching: NORMAL (bid A vs ask A), MINT (bid A vs bid A'), MERGE (ask A vs ask A').
 * Makers for taker (outcome, side, price):
 * - YES bid @ p → YES ask @ p (NORMAL) or NO bid @ (1-p) (MINT)
 * - YES ask @ p → YES bid @ p (NORMAL) or NO ask @ (1-p) (MERGE)
 * - NO bid @ p → NO ask @ p (NORMAL) or YES bid @ (1-p) (MINT)
 * - NO ask @ p → NO bid @ p (NORMAL) or YES ask @ (1-p) (MERGE)
 */
export async function processOrder(orderId: string): Promise<void> {
  const order = await Order.findById(orderId).lean() as OrderDoc | null;
  if (!order || order.status === "filled" || order.status === "cancelled") return;

  const remaining = order.size - order.filled;
  if (remaining <= 0) return;

  const market = await Market.findById(order.marketId).lean() as MarketDoc | null;
  if (!market || market.status !== "active") return;

  const tickSize = market.tickSize ?? 0.01;
  const eps = tickSize / 2;
  const round = (x: number) => Math.round(x / tickSize) * tickSize;
  const compPrice = round(1 - order.price);
  const compOutcome: Outcome = order.outcome === "YES" ? "NO" : "YES";

  const makerConditions: mongoose.FilterQuery<OrderDoc>[] = [];
  if (order.side === "bid") {
    makerConditions.push(
      { marketId: order.marketId, outcome: order.outcome, side: "ask", status: { $in: OPEN_STATUSES }, price: { $gte: order.price - eps, $lte: order.price + eps } },
      { marketId: order.marketId, outcome: compOutcome, side: "bid", status: { $in: OPEN_STATUSES }, price: { $gte: compPrice - eps, $lte: compPrice + eps } }
    );
  } else {
    makerConditions.push(
      { marketId: order.marketId, outcome: order.outcome, side: "bid", status: { $in: OPEN_STATUSES }, price: { $gte: order.price - eps, $lte: order.price + eps } },
      { marketId: order.marketId, outcome: compOutcome, side: "ask", status: { $in: OPEN_STATUSES }, price: { $gte: compPrice - eps, $lte: compPrice + eps } }
    );
  }

  const makers = await Order.find({ $or: makerConditions }).sort({ createdAt: 1 }).lean() as OrderDoc[];

  let toFill = remaining;
  for (const maker of makers) {
    if (toFill <= 0) break;
    const makerRemaining = maker.size - maker.filled;
    if (makerRemaining <= 0) continue;
    const fillSize = Math.min(toFill, makerRemaining);
    const isNormal = maker.outcome === order.outcome;
    const matchType = isNormal ? "NORMAL" : (order.side === "bid" ? "MINT" : "MERGE");
    await createTradeAndUpdateOrders(
      order.marketId,
      market as MarketDoc,
      matchType,
      order.price,
      fillSize,
      order.side,
      order.outcome,
      order._id,
      maker._id
    );
    toFill -= fillSize;
  }

  const newFilled = remaining - toFill;
  const totalFilled = order.filled + newFilled;
  const newStatus = totalFilled >= order.size ? "filled" : totalFilled > 0 ? "partial" : "open";
  await Order.updateOne({ _id: orderId }, { filled: totalFilled, status: newStatus });
}

/**
 * Symmetric fees (CTF): fee in output asset.
 * Selling (ask) → fee in COLLATERAL: baseRate * min(p,1-p) * size.
 * Buying (bid) → fee in outcome tokens: baseRate * min(p,1-p) * (size/p); asset = taker outcome.
 */
function computeFee(
  baseFeeRate: number,
  price: number,
  size: number,
  side: "bid" | "ask",
  takerOutcome: Outcome
): { feeAmount: number; feeAsset: "YES" | "NO" | "COLLATERAL" } | null {
  if (baseFeeRate <= 0) return null;
  const p = clampPrice(price);
  const m = Math.min(p, 1 - p);
  if (side === "ask") {
    const feeAmount = baseFeeRate * m * size;
    return feeAmount > 0 ? { feeAmount, feeAsset: "COLLATERAL" as const } : null;
  }
  const feeAmount = baseFeeRate * m * (size / p);
  return feeAmount > 0 ? { feeAmount, feeAsset: takerOutcome } : null;
}

async function createTradeAndUpdateOrders(
  marketId: mongoose.Types.ObjectId,
  market: MarketDoc,
  matchType: "NORMAL" | "MINT" | "MERGE",
  price: number,
  size: number,
  takerSide: "bid" | "ask",
  takerOutcome: Outcome,
  takerOrderId: mongoose.Types.ObjectId,
  makerOrderId: mongoose.Types.ObjectId
): Promise<void> {
  const safePrice = clampPrice(price);
  const fee = computeFee(market.baseFeeRate ?? 0, safePrice, size, takerSide, takerOutcome);
  await Trade.create([{
    marketId,
    matchType,
    price: safePrice,
    size,
    takerSide,
    takerOutcome,
    takerOrderId,
    makerOrderId,
    feeAmount: fee?.feeAmount ?? 0,
    feeAsset: fee?.feeAsset,
  }]);
  await Order.updateOne(
    { _id: makerOrderId },
    [
      { $set: { filled: { $add: ["$filled", size] } } },
      { $set: { status: { $cond: [{ $gte: ["$filled", "$size"] }, "filled", "partial"] } } },
    ]
  );
  if (matchType === "MINT") {
    await Market.updateOne(
      { _id: marketId },
      { $inc: { yesSupply: size, noSupply: size } }
    );
  } else if (matchType === "MERGE") {
    const m = await Market.findById(marketId).select("yesSupply noSupply").lean();
    if (m) {
      const yesSupply = Math.max(0, (m.yesSupply ?? 0) - size);
      const noSupply = Math.max(0, (m.noSupply ?? 0) - size);
      await Market.updateOne({ _id: marketId }, { $set: { yesSupply, noSupply } });
    }
  } else {
    const incYes = takerSide === "bid" && takerOutcome === "YES" ? size : takerSide === "ask" && takerOutcome === "YES" ? -size : 0;
    const incNo = takerSide === "bid" && takerOutcome === "NO" ? size : takerSide === "ask" && takerOutcome === "NO" ? -size : 0;
    if (incYes !== 0 || incNo !== 0) {
      const m = await Market.findById(marketId).select("yesSupply noSupply").lean();
      if (m) {
        const yesSupply = Math.max(0, (m.yesSupply ?? 0) + incYes);
        const noSupply = Math.max(0, (m.noSupply ?? 0) + incNo);
        await Market.updateOne({ _id: marketId }, { $set: { yesSupply, noSupply } });
      }
    }
  }

  // Polymarket-style: preço exibido = último trade (YES). NO = 1 - YES.
  const yesLastPrice = takerOutcome === "YES" ? safePrice : clampPrice(1 - safePrice);
  await Market.updateOne({ _id: marketId }, { $set: { yesLastPrice } });
}
