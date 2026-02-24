import { Hono } from "hono";
import mongoose from "mongoose";
import { Market } from "../db/models/Market.js";
import { Order } from "../db/models/Order.js";
import { Trade } from "../db/models/Trade.js";
import { getOrderBook, getUnifiedOrderBook, getImpliedPrice } from "../services/orderbook.js";
import { getMidpoint } from "../services/midpoint.js";

export const markets = new Hono();

markets.get("/", async (c) => {
  const list = await Market.find().sort({ createdAt: -1 }).lean();
  return c.json(list);
});

markets.get("/by-slug/:slug", async (c) => {
  const slug = c.req.param("slug");
  const market = await Market.findOne({ slug }).lean();
  if (!market) return c.json({ error: "Market not found" }, 404);
  return c.json(market);
});

markets.get("/:id", async (c) => {
  const id = c.req.param("id");
  const market = await Market.findById(id).lean();
  if (!market) return c.json({ error: "Market not found" }, 404);
  return c.json(market);
});

markets.get("/:marketId/orderbook", async (c) => {
  const marketId = c.req.param("marketId");
  const market = await Market.findById(marketId).lean();
  if (!market) return c.json({ error: "Market not found" }, 404);
  const tickSize = market.tickSize ?? 0.01;
  const rawBook = await getOrderBook(marketId, tickSize);
  const unified = getUnifiedOrderBook(rawBook, tickSize);
  const impliedPrice = await getImpliedPrice(marketId, unified, rawBook, {
    yesLastPrice: market.yesLastPrice ?? undefined,
  });
  return c.json({
    bids: unified.bids,
    asks: unified.asks,
    impliedPriceYes: impliedPrice,
    impliedPriceNo: 1 - impliedPrice,
  });
});

markets.get("/:marketId/midpoint", async (c) => {
  const marketId = c.req.param("marketId");
  const market = await Market.findById(marketId).lean();
  if (!market) return c.json({ error: "Market not found" }, 404);
  const tickSize = market.tickSize ?? 0.01;
  const rawBook = await getOrderBook(marketId, tickSize);
  const unified = getUnifiedOrderBook(rawBook, tickSize);
  const result = await getMidpoint(marketId, unified, rawBook, {
    yesLastPrice: market.yesLastPrice ?? undefined,
  });
  return c.json(result);
});

markets.get("/:marketId/trades", async (c) => {
  const marketId = c.req.param("marketId");
  const limit = Math.min(Number(c.req.query("limit")) || 50, 100);
  const trades = await Trade.find({ marketId }).sort({ createdAt: -1 }).limit(limit).lean();
  return c.json(trades);
});

/** GET /markets/:marketId/trades-with-users — trades com takerUserId e makerUserId (para log: "X comprou de Y"). */
markets.get("/:marketId/trades-with-users", async (c) => {
  const marketId = c.req.param("marketId");
  if (!mongoose.Types.ObjectId.isValid(marketId)) return c.json({ error: "Invalid marketId" }, 400);
  const limit = Math.min(Number(c.req.query("limit")) || 100, 200);
  const trades = await Trade.find({ marketId }).sort({ createdAt: 1 }).limit(limit).lean();
  if (trades.length === 0) return c.json({ trades: [] });

  const orderIds = [...new Set(trades.flatMap((t) => [t.takerOrderId, t.makerOrderId]))];
  const orders = await Order.find({ _id: { $in: orderIds } }).select("_id userId").lean();
  const orderById = Object.fromEntries(orders.map((o) => [String(o._id), o.userId ?? "?"]));

  const tradesWithUsers = trades.map((t) => ({
    _id: t._id,
    price: t.price,
    size: t.size,
    takerSide: t.takerSide,
    takerOutcome: t.takerOutcome,
    takerUserId: orderById[String(t.takerOrderId)],
    makerUserId: orderById[String(t.makerOrderId)],
    createdAt: t.createdAt,
  }));

  return c.json({ trades: tradesWithUsers });
});

/** POST /markets/:marketId/resolve — resolve o mercado (ex.: fim do jogo). outcome = "YES" | "NO" → 1 token vencedor = $1. */
markets.post("/:marketId/resolve", async (c) => {
  const marketId = c.req.param("marketId");
  if (!mongoose.Types.ObjectId.isValid(marketId)) return c.json({ error: "Invalid marketId" }, 400);
  const body = await c.req.json<{ outcome: "YES" | "NO" }>().catch(() => ({}));
  const outcome = body?.outcome;
  if (outcome !== "YES" && outcome !== "NO") return c.json({ error: "Body must include outcome: 'YES' or 'NO'" }, 400);

  const market = await Market.findById(marketId);
  if (!market) return c.json({ error: "Market not found" }, 404);
  if (market.status !== "active") return c.json({ error: "Market already closed or resolved" }, 400);

  market.status = "resolved";
  market.resolutionOutcome = outcome;
  await market.save();

  return c.json({ ok: true, resolutionOutcome: outcome });
});

/** GET /markets/:marketId/payouts — posições + quanto cada um recebe ao resgatar (1 token vencedor = $1). */
markets.get("/:marketId/payouts", async (c) => {
  const marketId = c.req.param("marketId");
  if (!mongoose.Types.ObjectId.isValid(marketId)) return c.json({ error: "Invalid marketId" }, 400);

  const market = await Market.findById(marketId).lean();
  if (!market) return c.json({ error: "Market not found" }, 404);

  const trades = await Trade.find({ marketId }).sort({ createdAt: 1 }).lean();
  const positions: Record<string, { yesShares: number; noShares: number }> = {};
  if (trades.length > 0) {
    const orderIds = [...new Set(trades.flatMap((t) => [t.takerOrderId, t.makerOrderId]))];
    const orders = await Order.find({ _id: { $in: orderIds } }).select("_id userId").lean();
    const orderById = Object.fromEntries(orders.map((o) => [String(o._id), o.userId ?? ""]));
    const add = (userId: string, deltaYes: number, deltaNo: number) => {
      if (!userId) return;
      if (!positions[userId]) positions[userId] = { yesShares: 0, noShares: 0 };
      positions[userId].yesShares += deltaYes;
      positions[userId].noShares += deltaNo;
    };
    for (const t of trades) {
      const takerUserId = orderById[String(t.takerOrderId)] ?? "";
      const makerUserId = orderById[String(t.makerOrderId)] ?? "";
      const size = t.size ?? 0;
      if (t.takerOutcome === "YES") {
        const delta = t.takerSide === "bid" ? size : -size;
        add(takerUserId, delta, 0);
        add(makerUserId, -delta, 0);
      } else {
        const delta = t.takerSide === "bid" ? size : -size;
        add(takerUserId, 0, delta);
        add(makerUserId, 0, -delta);
      }
    }
  }

  const resolutionOutcome = market.status === "resolved" ? (market as { resolutionOutcome?: "YES" | "NO" }).resolutionOutcome ?? null : null;
  const payoutsList = Object.entries(positions)
    .filter(([userId]) => userId && !userId.startsWith("__"))
    .map(([userId, p]) => {
      const winningShares = resolutionOutcome === "YES" ? p.yesShares : resolutionOutcome === "NO" ? p.noShares : 0;
      const payoutUsd = Math.max(0, winningShares) * 1; // 1 token = $1 (Polymarket-style)
      return { userId, yesShares: p.yesShares, noShares: p.noShares, payoutUsd };
    })
    .sort((a, b) => a.userId.localeCompare(b.userId));

  return c.json({ resolutionOutcome, payouts: payoutsList });
});
