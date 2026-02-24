import { Hono } from "hono";
import { Order } from "../db/models/Order.js";
import { Market } from "../db/models/Market.js";
import { orderQueue } from "../queues/orderQueue.js";
import { clampPrice } from "../constants.js";

export const orders = new Hono();

orders.get("/", async (c) => {
  const marketId = c.req.query("marketId");
  const userId = c.req.query("userId");
  const status = c.req.query("status");
  const filter: Record<string, unknown> = {};
  if (marketId) filter.marketId = marketId;
  if (userId) filter.userId = userId;
  if (status) filter.status = status;
  const list = await Order.find(filter).sort({ createdAt: -1 }).lean();
  return c.json(list);
});

orders.get("/:id", async (c) => {
  const id = c.req.param("id");
  const order = await Order.findById(id).lean();
  if (!order) return c.json({ error: "Order not found" }, 404);
  return c.json(order);
});

orders.post("/", async (c) => {
  const body = await c.req.json<{
    marketId: string;
    outcome: "YES" | "NO";
    side: "bid" | "ask";
    type: "limit" | "market";
    price?: number;
    size: number;
    userId?: string;
  }>();
  const { marketId, outcome, side, type, size, userId, price: bodyPrice } = body;
  let price: number;

  if (!marketId || !outcome || !side || !type || size == null || size <= 0) {
    return c.json({ error: "Missing or invalid: marketId, outcome, side, type, size (positive)" }, 400);
  }

  const market = await Market.findById(marketId).lean();
  if (!market) return c.json({ error: "Market not found" }, 404);
  if (market.status !== "active") return c.json({ error: "Market not active" }, 400);

  const tickSize = market.tickSize ?? 0.01;
  const minOrderSize = market.minOrderSize ?? 1;
  if (size < minOrderSize) return c.json({ error: `Min order size is ${minOrderSize}` }, 400);

  const { getOrderBook, getUnifiedOrderBook, getImpliedPrice } = await import("../services/orderbook.js");
  const rawBook = await getOrderBook(marketId, tickSize);
  const unified = getUnifiedOrderBook(rawBook, tickSize);
  const priceOptions = { yesLastPrice: market.yesLastPrice ?? undefined };

  if (type === "market") {
    const bookForOutcome = outcome === "YES" ? unified : rawBook[outcome];
    const levels = side === "bid" ? bookForOutcome.asks : bookForOutcome.bids;
    const best = levels[0];
    if (!best) return c.json({ error: "No liquidity for market order" }, 400);
    price = clampPrice(Math.round(best.price / tickSize) * tickSize);
  } else {
    // Limit: usa o preço do body se vier; senão best ask/bid ou implied
    if (bodyPrice != null && typeof bodyPrice === "number" && bodyPrice >= 0 && bodyPrice <= 1) {
      const rounded = Math.round(bodyPrice / tickSize) * tickSize;
      price = outcome === "YES" ? clampPrice(rounded) : clampPrice(Math.round(100 * (1 - rounded)) / 100);
    } else {
      const bestBid = unified.bids[0]?.price;
      const bestAsk = unified.asks[0]?.price;
      let yesPrice: number;
      if (side === "bid" && bestAsk != null) yesPrice = bestAsk;
      else if (side === "ask" && bestBid != null) yesPrice = bestBid;
      else yesPrice = await getImpliedPrice(marketId, unified, rawBook, priceOptions);
      yesPrice = Math.round(yesPrice / tickSize) * tickSize;
      price = outcome === "YES" ? clampPrice(yesPrice) : clampPrice(Math.round(100 * (1 - yesPrice)) / 100);
    }
  }

  const order = await Order.create({
    marketId,
    outcome,
    side,
    type,
    price,
    size,
    filled: 0,
    status: "open",
    userId: userId ?? "anonymous",
  });

  await orderQueue.add("process", { orderId: String(order._id) });

  return c.json({ orderId: order._id, status: order.status }, 201);
});

orders.delete("/:id", async (c) => {
  const id = c.req.param("id");
  const order = await Order.findById(id);
  if (!order) return c.json({ error: "Order not found" }, 404);
  if (order.status !== "open" && order.status !== "partial") {
    return c.json({ error: "Only open or partial orders can be cancelled" }, 400);
  }
  order.status = "cancelled";
  await order.save();
  return c.json({ orderId: id, status: "cancelled" });
});
