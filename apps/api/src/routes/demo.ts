import { Hono } from "hono";
import mongoose from "mongoose";
import { Market } from "../db/models/Market.js";
import { Order } from "../db/models/Order.js";
import { Trade } from "../db/models/Trade.js";
import { processOrder } from "../services/matchingEngine.js";

export const demo = new Hono();

const SLUG = "book-raso-demo";
const DEPTH = 2;
const TICK = 0.01;
const roundTick = (p: number) => Math.round(p / TICK) * TICK;
const BID_PRICE = 0.49;
const ASK_PRICE = 0.51;

/** Cenário 5 usuários: liquidez (__seed_demo__) vende; Ana, Bruno, Carla, Dan, Eva só compram → sem posição short. */
const CENARIO_5_STEPS: { userId: string; outcome: "YES" | "NO"; side: "bid" | "ask"; price: number; size: number }[] = [
  { userId: "__seed_demo__", outcome: "YES", side: "ask", price: 0.5, size: 5 },
  { userId: "__seed_demo__", outcome: "YES", side: "ask", price: 0.5, size: 5 },
  { userId: "Carla", outcome: "YES", side: "bid", price: 0.5, size: 5 },
  { userId: "Dan", outcome: "YES", side: "bid", price: 0.5, size: 5 },
  { userId: "__seed_demo__", outcome: "YES", side: "ask", price: 0.51, size: 5 },
  { userId: "__seed_demo__", outcome: "YES", side: "ask", price: 0.51, size: 5 },
  { userId: "Bruno", outcome: "YES", side: "bid", price: 0.51, size: 5 },
  { userId: "Carla", outcome: "YES", side: "bid", price: 0.51, size: 5 },
  { userId: "__seed_demo__", outcome: "YES", side: "ask", price: 0.52, size: 4 },
  { userId: "__seed_demo__", outcome: "YES", side: "ask", price: 0.52, size: 4 },
  { userId: "Ana", outcome: "YES", side: "bid", price: 0.52, size: 4 },
  { userId: "Bruno", outcome: "YES", side: "bid", price: 0.52, size: 4 },
  { userId: "__seed_demo__", outcome: "YES", side: "ask", price: 0.53, size: 3 },
  { userId: "__seed_demo__", outcome: "YES", side: "ask", price: 0.53, size: 3 },
  { userId: "Eva", outcome: "YES", side: "bid", price: 0.53, size: 3 },
  { userId: "Ana", outcome: "YES", side: "bid", price: 0.53, size: 3 },
];

/** POST /demo/reset-book-raso — reseta e recria liquidez (bid 49¢, ask 51¢, spread 2¢ para não auto-cruzar) */
demo.post("/reset-book-raso", async (c) => {
  const market = await Market.findOne({ slug: SLUG });
  if (!market) return c.json({ error: "Market not found" }, 404);

  await Order.deleteMany({ marketId: market._id });
  await Trade.deleteMany({ marketId: market._id });
  await Market.updateOne(
    { _id: market._id },
    { $set: { yesSupply: 500, noSupply: 500, yesLastPrice: null } }
  );

  const pBid = roundTick(BID_PRICE);
  const pAsk = roundTick(ASK_PRICE);
  const orders = [
    { marketId: market._id, userId: "__seed_demo__", outcome: "YES" as const, side: "ask" as const, type: "limit" as const, price: pAsk, size: DEPTH, filled: 0, status: "open" as const },
    { marketId: market._id, userId: "__seed_demo__", outcome: "YES" as const, side: "bid" as const, type: "limit" as const, price: pBid, size: DEPTH, filled: 0, status: "open" as const },
    { marketId: market._id, userId: "__seed_demo__", outcome: "NO" as const, side: "ask" as const, type: "limit" as const, price: roundTick(1 - pBid), size: DEPTH, filled: 0, status: "open" as const },
    { marketId: market._id, userId: "__seed_demo__", outcome: "NO" as const, side: "bid" as const, type: "limit" as const, price: roundTick(1 - pAsk), size: DEPTH, filled: 0, status: "open" as const },
  ];
  await Order.insertMany(orders);

  return c.json({ ok: true, orders: orders.length });
});

/** POST /demo/reset-futebol — reseta mercado futebol-demo (zera ordens/trades, repõe liquidez: ~$5 por lado, em vários preços). */
const FUTEBOL_SLUG = "futebol-demo";
const SEED_USER = "__seed_liquidity__";
const SEED_BID = 0.49;
/** Liquidez em 50¢, 51¢, 52¢ para que as trades não fiquem todas a 51¢. ~$5 por lado: 10 shares × ~50¢. */
const FUTEBOL_ASKS: { price: number; size: number }[] = [
  { price: 0.5, size: 3 },
  { price: 0.51, size: 4 },
  { price: 0.52, size: 3 },
];

demo.post("/reset-futebol", async (c) => {
  const market = await Market.findOne({ slug: FUTEBOL_SLUG });
  if (!market) return c.json({ error: "Market not found" }, 404);

  await Order.deleteMany({ marketId: market._id });
  await Trade.deleteMany({ marketId: market._id });
  await Market.updateOne(
    { _id: market._id },
    {
      $set: {
        status: "active",
        resolutionOutcome: null,
        yesSupply: 500,
        noSupply: 500,
        yesLastPrice: null,
      },
    }
  );

  const pBid = roundTick(SEED_BID);
  const orders: Parameters<typeof Order.insertMany>[0] = [
    { marketId: market._id, userId: SEED_USER, outcome: "YES", side: "bid", type: "limit", price: pBid, size: 10, filled: 0, status: "open" },
    { marketId: market._id, userId: SEED_USER, outcome: "NO", side: "bid", type: "limit", price: pBid, size: 10, filled: 0, status: "open" },
  ];
  for (const { price, size } of FUTEBOL_ASKS) {
    const p = roundTick(price);
    orders.push(
      { marketId: market._id, userId: SEED_USER, outcome: "YES", side: "ask", type: "limit", price: p, size, filled: 0, status: "open" },
      { marketId: market._id, userId: SEED_USER, outcome: "NO", side: "ask", type: "limit", price: p, size, filled: 0, status: "open" }
    );
  }
  await Order.insertMany(orders);

  return c.json({ ok: true, orders: orders.length });
});

/** POST /demo/reset-book-raso-empty — zera book e trades (sem liquidez inicial, para demo 5 usuários) */
demo.post("/reset-book-raso-empty", async (c) => {
  const market = await Market.findOne({ slug: SLUG });
  if (!market) return c.json({ error: "Market not found" }, 404);

  await Order.deleteMany({ marketId: market._id });
  await Trade.deleteMany({ marketId: market._id });
  await Market.updateOne(
    { _id: market._id },
    { $set: { yesSupply: 500, noSupply: 500, yesLastPrice: null } }
  );

  return c.json({ ok: true, orders: 0 });
});

/** POST /demo/run-scenario-5-users — executa o cenário dos 5 usuários no servidor, em ordem (sem fila). Cada ordem é criada e o matching roda na hora; as trades ficam 50¢ → 51¢ → 52¢ → 53¢. */
demo.post("/run-scenario-5-users", async (c) => {
  const market = await Market.findOne({ slug: SLUG });
  if (!market) return c.json({ error: "Market not found" }, 404);

  await Order.deleteMany({ marketId: market._id });
  await Trade.deleteMany({ marketId: market._id });
  await Market.updateOne(
    { _id: market._id },
    { $set: { yesSupply: 500, noSupply: 500, yesLastPrice: null } }
  );

  for (const step of CENARIO_5_STEPS) {
    const price = roundTick(step.price);
    const order = await Order.create({
      marketId: market._id,
      outcome: step.outcome,
      side: step.side,
      type: "limit",
      price,
      size: step.size,
      filled: 0,
      status: "open",
      userId: step.userId,
    });
    await processOrder(String(order._id));
  }

  return c.json({ ok: true, steps: CENARIO_5_STEPS.length });
});

/** GET /demo/markets/:marketId/user-shares — posições (YES/NO) por usuário derivadas dos trades */
demo.get("/markets/:marketId/user-shares", async (c) => {
  const marketId = c.req.param("marketId");
  if (!mongoose.Types.ObjectId.isValid(marketId)) return c.json({ error: "Invalid marketId" }, 400);

  const trades = await Trade.find({ marketId }).sort({ createdAt: 1 }).lean();
  if (trades.length === 0) return c.json({ positions: [] });

  const orderIds = [...new Set(trades.flatMap((t) => [t.takerOrderId, t.makerOrderId]))];
  const orders = await Order.find({ _id: { $in: orderIds } }).select("_id userId").lean();
  const orderById = Object.fromEntries(orders.map((o) => [String(o._id), o.userId ?? ""]));

  const positions: Record<string, { yesShares: number; noShares: number }> = {};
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
    // Taker compra (bid) → taker ganha; taker vende (ask) → taker perde. Maker é o oposto.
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

  const positionsList = Object.entries(positions)
    .filter(([userId]) => userId && !userId.startsWith("__"))
    .map(([userId, p]) => ({ userId, yesShares: p.yesShares, noShares: p.noShares }))
    .sort((a, b) => a.userId.localeCompare(b.userId));

  return c.json({ positions: positionsList });
});
