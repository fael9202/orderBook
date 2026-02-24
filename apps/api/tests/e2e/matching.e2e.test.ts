/**
 * E2E tests for the matching engine with a fresh MongoDB (Testcontainers) per test.
 * Validates NORMAL, MINT, MERGE matches and that yesSupply/noSupply stay consistent.
 */
import { describe, test, beforeAll, afterAll, beforeEach, expect } from "bun:test";
import mongoose from "mongoose";
import { MongoDBContainer } from "@testcontainers/mongodb";
import { Market } from "../../src/db/models/Market.js";
import { Order } from "../../src/db/models/Order.js";
import { Trade } from "../../src/db/models/Trade.js";
import { processOrder } from "../../src/services/matchingEngine.js";
import { getOrderBook, getUnifiedOrderBook, getImpliedPrice } from "../../src/services/orderbook.js";

let container: MongoDBContainer;
const TICK = 0.01;

/** Loga estado do mercado: preço, book unificado, últimos trades e ordens abertas (para acompanhar o teste). */
async function logState(
  marketId: string,
  stepLabel: string,
  extra?: Record<string, unknown>
) {
  const market = await Market.findById(marketId).lean();
  const rawBook = await getOrderBook(marketId, TICK);
  const unified = getUnifiedOrderBook(rawBook, TICK);
  const impliedYes = await getImpliedPrice(marketId, unified, rawBook, {
    yesLastPrice: market?.yesLastPrice ?? undefined,
  });
  const trades = await Trade.find({ marketId }).sort({ createdAt: -1 }).limit(5).lean();
  const openOrders = await Order.find({ marketId, status: { $in: ["open", "partial"] } })
    .sort({ createdAt: 1 })
    .lean();

  const pct = (p: number) => `${Math.round(p * 100)}%`;
  console.log("\n" + "─".repeat(60));
  console.log(`  ${stepLabel}`);
  console.log("─".repeat(60));
  console.log("  Preço (YES):", pct(impliedYes), "| NO:", pct(1 - impliedYes));
  console.log("  market.yesLastPrice:", market?.yesLastPrice ?? "null");
  console.log("  Book (unificado YES):");
  console.log("    Bids:", unified.bids.slice(0, 5).map((l) => `${pct(l.price)} × ${l.size}`).join(" | ") || "—");
  console.log("    Asks:", unified.asks.slice(0, 5).map((l) => `${pct(l.price)} × ${l.size}`).join(" | ") || "—");
  console.log("  Últimos trades:", trades.length ? trades.map((t) => `${t.matchType} ${t.takerSide} ${t.takerOutcome} @ ${pct(t.price)} × ${t.size}`).join("; ") : "—");
  console.log("  Ordens abertas:", openOrders.length);
  openOrders.forEach((o, i) => {
    console.log(`    [${i + 1}] ${o.userId ?? "?"} ${o.side} ${o.outcome} @ ${pct(o.price)} size ${o.size} filled ${o.filled} restante ${o.size - o.filled}`);
  });
  if (extra && Object.keys(extra).length > 0) {
    console.log("  Extra:", JSON.stringify(extra));
  }
  console.log("");
}

const DB_NAME = "orderbook_e2e";

const MIN_TRADES = 100;
const TICK_PERCENT = Math.round(TICK * 100);

/** Arredonda preço ao tick (ex: 0.01). */
function roundTick(p: number): number {
  return Math.round(p / TICK) * TICK;
}

/** Valida estado após um trade: yesLastPrice, filled do taker, consistência. */
async function validateAfterTrade(
  marketId: string,
  takerOrderId: string,
  previousTradeCount: number,
  stepIndex: number
): Promise<{ newTradeCount: number }> {
  const market = await Market.findById(marketId).lean();
  const lastTrade = await Trade.findOne({ marketId }).sort({ createdAt: -1 }).lean();
  const takerOrder = await Order.findById(takerOrderId).lean();
  const tradesForTaker = await Trade.find({ marketId, takerOrderId }).lean();
  const totalTrades = await Trade.countDocuments({ marketId });

  expect(takerOrder).not.toBeNull();
  expect(lastTrade).not.toBeNull();
  if (!takerOrder || !lastTrade) throw new Error("Missing order or trade");

  const sumFilledFromTrades = tradesForTaker.reduce((s, t) => s + t.size, 0);
  expect(takerOrder.filled).toBe(sumFilledFromTrades);
  expect(takerOrder.filled).toBeLessThanOrEqual(takerOrder.size);
  expect(takerOrder.status).toMatch(/^(open|partial|filled)$/);

  const expectedYesLast = lastTrade.takerOutcome === "YES" ? lastTrade.price : 1 - lastTrade.price;
  const expectedRounded = roundTick(Math.max(0.01, Math.min(0.99, expectedYesLast)));
  expect(market?.yesLastPrice).not.toBeNull();
  expect(roundTick(market!.yesLastPrice!)).toBe(expectedRounded);

  expect(totalTrades).toBeGreaterThan(previousTradeCount);

  const rawBook = await getOrderBook(marketId, TICK);
  const unified = getUnifiedOrderBook(rawBook, TICK);
  const impliedYes = await getImpliedPrice(marketId, unified, rawBook, { yesLastPrice: market?.yesLastPrice ?? undefined });
  expect(Math.abs(impliedYes - (market?.yesLastPrice ?? 0))).toBeLessThanOrEqual(TICK + 1e-6);

  return { newTradeCount: totalTrades };
}

beforeAll(async () => {
  container = await new MongoDBContainer("mongo:7").start();
  const uri = container.getConnectionString();
  const connectUri = uri.includes("?") ? `${uri.replace(/\?.*/, "")}/${DB_NAME}?${uri.split("?")[1]}` : `${uri}${uri.endsWith("/") ? "" : "/"}${DB_NAME}`;
  await mongoose.connect(connectUri, { directConnection: true });
}, 60_000);

afterAll(async () => {
  if (mongoose.connection.readyState === 1) await mongoose.disconnect();
  if (container) await container.stop();
}, 15_000);

beforeEach(async () => {
  await mongoose.connection.dropDatabase();
});

describe("Matching E2E", () => {
  test("NORMAL match: bid YES vs ask YES — filled amounts and one trade", async () => {
    const market = await Market.create({
      slug: "test-normal",
      question: "Test?",
      tickSize: 0.01,
      minOrderSize: 1,
      yesSupply: 100,
      noSupply: 100,
      status: "active",
    });

    const makerAsk = await Order.create({
      marketId: market._id,
      outcome: "YES",
      side: "ask",
      type: "limit",
      price: 0.51,
      size: 10,
      filled: 0,
      status: "open",
    });
    const takerBid = await Order.create({
      marketId: market._id,
      outcome: "YES",
      side: "bid",
      type: "limit",
      price: 0.51,
      size: 10,
      filled: 0,
      status: "open",
    });

    await processOrder(String(takerBid._id));

    const trades = await Trade.find({ marketId: market._id }).lean();
    const makerAfter = await Order.findById(makerAsk._id).lean();
    const takerAfter = await Order.findById(takerBid._id).lean();
    const marketAfter = await Market.findById(market._id).lean();

    if (!makerAfter || !takerAfter || !marketAfter) throw new Error("Missing docs");

    expect(trades).toHaveLength(1);
    expect(trades[0].matchType).toBe("NORMAL");
    expect(trades[0].size).toBe(10);
    expect(trades[0].takerSide).toBe("bid");
    expect(trades[0].takerOutcome).toBe("YES");

    expect(makerAfter.filled).toBe(10);
    expect(makerAfter.status).toBe("filled");
    expect(takerAfter.filled).toBe(10);
    expect(takerAfter.status).toBe("filled");

    // NORMAL: taker bid YES → incYes = +size. yesSupply 100 + 10 = 110, noSupply unchanged
    expect(marketAfter.yesSupply).toBe(110);
    expect(marketAfter.noSupply).toBe(100);
  });

  test("MINT match: bid YES vs bid NO — yesSupply and noSupply both increase", async () => {
    const market = await Market.create({
      slug: "test-mint",
      question: "Test?",
      tickSize: 0.01,
      minOrderSize: 1,
      yesSupply: 50,
      noSupply: 50,
      status: "active",
    });

    // Maker: NO bid @ 0.49 (complement of YES 0.51). Taker: YES bid @ 0.51
    const makerBidNo = await Order.create({
      marketId: market._id,
      outcome: "NO",
      side: "bid",
      type: "limit",
      price: 0.49,
      size: 5,
      filled: 0,
      status: "open",
    });
    const takerBidYes = await Order.create({
      marketId: market._id,
      outcome: "YES",
      side: "bid",
      type: "limit",
      price: 0.51,
      size: 5,
      filled: 0,
      status: "open",
    });

    await processOrder(String(takerBidYes._id));

    const trades = await Trade.find({ marketId: market._id }).lean();
    const marketAfter = await Market.findById(market._id).lean();
    const makerAfter = await Order.findById(makerBidNo._id).lean();
    const takerAfter = await Order.findById(takerBidYes._id).lean();

    if (!marketAfter || !makerAfter || !takerAfter) throw new Error("Missing docs");

    expect(trades).toHaveLength(1);
    expect(trades[0].matchType).toBe("MINT");
    expect(trades[0].size).toBe(5);

    expect(makerAfter.filled).toBe(5);
    expect(makerAfter.status).toBe("filled");
    expect(takerAfter.filled).toBe(5);
    expect(takerAfter.status).toBe("filled");

    // MINT: both supplies increase by size
    expect(marketAfter.yesSupply).toBe(55);
    expect(marketAfter.noSupply).toBe(55);
  });

  test("MERGE match: ask YES vs ask NO — yesSupply and noSupply both decrease", async () => {
    const market = await Market.create({
      slug: "test-merge",
      question: "Test?",
      tickSize: 0.01,
      minOrderSize: 1,
      yesSupply: 100,
      noSupply: 100,
      status: "active",
    });

    // Maker: NO ask @ 0.49. Taker: YES ask @ 0.51
    const makerAskNo = await Order.create({
      marketId: market._id,
      outcome: "NO",
      side: "ask",
      type: "limit",
      price: 0.49,
      size: 10,
      filled: 0,
      status: "open",
    });
    const takerAskYes = await Order.create({
      marketId: market._id,
      outcome: "YES",
      side: "ask",
      type: "limit",
      price: 0.51,
      size: 10,
      filled: 0,
      status: "open",
    });

    await processOrder(String(takerAskYes._id));

    const trades = await Trade.find({ marketId: market._id }).lean();
    const marketAfter = await Market.findById(market._id).lean();
    const makerAfter = await Order.findById(makerAskNo._id).lean();
    const takerAfter = await Order.findById(takerAskYes._id).lean();

    if (!marketAfter || !makerAfter || !takerAfter) throw new Error("Missing docs");

    expect(trades).toHaveLength(1);
    expect(trades[0].matchType).toBe("MERGE");
    expect(trades[0].size).toBe(10);

    expect(makerAfter.filled).toBe(10);
    expect(makerAfter.status).toBe("filled");
    expect(takerAfter.filled).toBe(10);
    expect(takerAfter.status).toBe("filled");

    // MERGE: both supplies decrease by size
    expect(marketAfter.yesSupply).toBe(90);
    expect(marketAfter.noSupply).toBe(90);
  });

  test("Partial fill: taker larger than maker — maker filled, taker partial", async () => {
    const market = await Market.create({
      slug: "test-partial",
      question: "Test?",
      tickSize: 0.01,
      minOrderSize: 1,
      yesSupply: 100,
      noSupply: 100,
      status: "active",
    });

    const makerAsk = await Order.create({
      marketId: market._id,
      outcome: "YES",
      side: "ask",
      type: "limit",
      price: 0.51,
      size: 3,
      filled: 0,
      status: "open",
    });
    const takerBid = await Order.create({
      marketId: market._id,
      outcome: "YES",
      side: "bid",
      type: "limit",
      price: 0.51,
      size: 10,
      filled: 0,
      status: "open",
    });

    await processOrder(String(takerBid._id));

    const trades = await Trade.find({ marketId: market._id }).lean();
    const makerAfter = await Order.findById(makerAsk._id).lean();
    const takerAfter = await Order.findById(takerBid._id).lean();
    const marketAfter = await Market.findById(market._id).lean();

    if (!makerAfter || !takerAfter || !marketAfter) throw new Error("Missing docs");

    expect(trades).toHaveLength(1);
    expect(trades[0].size).toBe(3);

    expect(makerAfter.filled).toBe(3);
    expect(makerAfter.status).toBe("filled");
    expect(takerAfter.filled).toBe(3);
    expect(takerAfter.status).toBe("partial");

    expect(marketAfter.yesSupply).toBe(103);
    expect(marketAfter.noSupply).toBe(100);
  });

  test("Trade size and order filled sum: total traded matches sum of trade sizes", async () => {
    const market = await Market.create({
      slug: "test-sum",
      question: "Test?",
      tickSize: 0.01,
      minOrderSize: 1,
      yesSupply: 200,
      noSupply: 200,
      status: "active",
    });

    await Order.create({
      marketId: market._id,
      outcome: "YES",
      side: "ask",
      type: "limit",
      price: 0.50,
      size: 20,
      filled: 0,
      status: "open",
    });
    const taker = await Order.create({
      marketId: market._id,
      outcome: "YES",
      side: "bid",
      type: "limit",
      price: 0.50,
      size: 20,
      filled: 0,
      status: "open",
    });

    await processOrder(String(taker._id));

    const trades = await Trade.find({ marketId: market._id }).lean();
    const totalTraded = trades.reduce((s, t) => s + t.size, 0);
    const takerAfter = await Order.findById(taker._id).lean();
    if (!takerAfter) throw new Error("Missing taker");
    expect(totalTraded).toBe(takerAfter.filled);
    expect(takerAfter.filled).toBe(20);
  });

  test("Vários usuários: compras e vendas YES/NO — preço e orderbook evoluem corretamente (com logs)", async () => {
    const market = await Market.create({
      slug: "test-multi-user",
      question: "Preço evolui com trades?",
      tickSize: TICK,
      minOrderSize: 1,
      yesSupply: 100,
      noSupply: 100,
      status: "active",
    });
    const marketId = String(market._id);

    // Seed: liquidez inicial (YES e NO bid 49%, ask 51%)
    const seedOrders = [
      { marketId: market._id, userId: "__seed__", outcome: "YES" as const, side: "bid" as const, type: "limit" as const, price: 0.49, size: 100, filled: 0, status: "open" as const },
      { marketId: market._id, userId: "__seed__", outcome: "YES" as const, side: "ask" as const, type: "limit" as const, price: 0.51, size: 100, filled: 0, status: "open" as const },
      { marketId: market._id, userId: "__seed__", outcome: "NO" as const, side: "bid" as const, type: "limit" as const, price: 0.49, size: 100, filled: 0, status: "open" as const },
      { marketId: market._id, userId: "__seed__", outcome: "NO" as const, side: "ask" as const, type: "limit" as const, price: 0.51, size: 100, filled: 0, status: "open" as const },
    ];
    await Order.insertMany(seedOrders);
    await logState(marketId, "1. Estado inicial (seed: YES/NO bid 49%, ask 51%)");

    // User-1: Compra YES @ 51% (cruza com seed YES ask 51%)
    const order1 = await Order.create({
      marketId: market._id,
      userId: "user-1",
      outcome: "YES",
      side: "bid",
      type: "limit",
      price: 0.51,
      size: 20,
      filled: 0,
      status: "open",
    });
    await processOrder(String(order1._id));
    await logState(marketId, "2. User-1: Compra YES @ 51% × 20 (NORMAL)");
    let m = await Market.findById(marketId).lean();
    expect(m?.yesLastPrice).toBe(0.51);

    // User-2: Vende YES @ 49% (cruza com seed YES bid 49%)
    const order2 = await Order.create({
      marketId: market._id,
      userId: "user-2",
      outcome: "YES",
      side: "ask",
      type: "limit",
      price: 0.49,
      size: 10,
      filled: 0,
      status: "open",
    });
    await processOrder(String(order2._id));
    await logState(marketId, "3. User-2: Vende YES @ 49% × 10 (NORMAL)");
    m = await Market.findById(marketId).lean();
    expect(m?.yesLastPrice).toBe(0.49);

    // User-3: Compra NO @ 51% (cruza com seed NO ask 51% → equivalente a YES 49%; preço exibido YES = 1-0.51 = 0.49, mas o trade é NO)
    const order3 = await Order.create({
      marketId: market._id,
      userId: "user-3",
      outcome: "NO",
      side: "bid",
      type: "limit",
      price: 0.51,
      size: 15,
      filled: 0,
      status: "open",
    });
    await processOrder(String(order3._id));
    await logState(marketId, "4. User-3: Compra NO @ 51% × 15 (NORMAL com NO ask 51%)");
    m = await Market.findById(marketId).lean();
    // Último trade: takerOutcome NO, price 0.51 → yesLastPrice = 1 - 0.51 = 0.49
    expect(m?.yesLastPrice).toBe(0.49);

    // User-4: Vende NO @ 49% (cruza com seed NO bid 49%)
    const order4 = await Order.create({
      marketId: market._id,
      userId: "user-4",
      outcome: "NO",
      side: "ask",
      type: "limit",
      price: 0.49,
      size: 8,
      filled: 0,
      status: "open",
    });
    await processOrder(String(order4._id));
    await logState(marketId, "5. User-4: Vende NO @ 49% × 8 (NORMAL) → preço YES = 1-0.49 = 0.51");
    m = await Market.findById(marketId).lean();
    expect(m?.yesLastPrice).toBe(0.51);

    // User-5: Compra YES @ 51% de novo (pode cruzar com o que sobrou do seed ou com user-2 se houver)
    const order5 = await Order.create({
      marketId: market._id,
      userId: "user-5",
      outcome: "YES",
      side: "bid",
      type: "limit",
      price: 0.51,
      size: 5,
      filled: 0,
      status: "open",
    });
    await processOrder(String(order5._id));
    await logState(marketId, "6. User-5: Compra YES @ 51% × 5");
    m = await Market.findById(marketId).lean();
    expect(m?.yesLastPrice).toBe(0.51);

    // Validações finais
    const trades = await Trade.find({ marketId: market._id }).sort({ createdAt: 1 }).lean();
    const marketFinal = await Market.findById(marketId).lean();
    const rawBook = await getOrderBook(marketId, TICK);
    const unified = getUnifiedOrderBook(rawBook, TICK);
    const impliedYes = await getImpliedPrice(marketId, unified, rawBook, { yesLastPrice: marketFinal?.yesLastPrice ?? undefined });

    console.log("─".repeat(60));
    console.log("  RESUMO FINAL");
    console.log("─".repeat(60));
    console.log("  Total de trades:", trades.length);
    console.log("  market.yesLastPrice:", marketFinal?.yesLastPrice);
    console.log("  getImpliedPrice (YES):", impliedYes);
    console.log("  YES + NO = 1:", impliedYes + (1 - impliedYes));
    console.log("");

    expect(roundTick(marketFinal?.yesLastPrice ?? 0)).toBe(roundTick(impliedYes));
    expect(trades.length).toBeGreaterThanOrEqual(4);
    // Book deve refletir liquidez restante (ordens abertas/parciais)
    expect(unified.bids.length + unified.asks.length).toBeGreaterThan(0);
  });

  test("100+ trades aleatórios: vários usuários, validação a cada trade (com logs)", async () => {
    const market = await Market.create({
      slug: "test-100-trades",
      question: "100+ trades aleatórios",
      tickSize: TICK,
      minOrderSize: 1,
      yesSupply: 100,
      noSupply: 100,
      status: "active",
    });
    const marketId = String(market._id);

    // Makers para MINT e MERGE criados primeiro (createdAt anterior ao restante do seed)
    await Order.create({ marketId: market._id, userId: "__seed__", outcome: "NO", side: "bid", type: "limit", price: 0.48, size: 50, filled: 0, status: "open" });
    await Order.create({ marketId: market._id, userId: "__seed__", outcome: "NO", side: "ask", type: "limit", price: 0.52, size: 50, filled: 0, status: "open" });

    // Seed: liquidez em vários níveis (insertMany pode dar createdAt igual; NORMAL não depende de ordem)
    const seedOrders: Array<{
      marketId: typeof market._id;
      userId: string;
      outcome: "YES" | "NO";
      side: "bid" | "ask";
      type: "limit";
      price: number;
      size: number;
      filled: number;
      status: "open";
    }> = [];
    const seedLevels = [0.45, 0.46, 0.47, 0.48, 0.49, 0.5, 0.51, 0.52, 0.53, 0.54, 0.55];
    for (const p of seedLevels) {
      seedOrders.push(
        { marketId: market._id, userId: "__seed__", outcome: "YES", side: "bid", type: "limit", price: p, size: 500, filled: 0, status: "open" },
        { marketId: market._id, userId: "__seed__", outcome: "YES", side: "ask", type: "limit", price: p, size: 500, filled: 0, status: "open" },
        { marketId: market._id, userId: "__seed__", outcome: "NO", side: "bid", type: "limit", price: roundTick(1 - p), size: 500, filled: 0, status: "open" },
        { marketId: market._id, userId: "__seed__", outcome: "NO", side: "ask", type: "limit", price: roundTick(1 - p), size: 500, filled: 0, status: "open" }
      );
    }
    await Order.insertMany(seedOrders);

    // 3 trades forçados para garantir NORMAL, MINT e MERGE (e validar cada tipo)
    const forcedNormal = await Order.create({
      marketId: market._id,
      userId: "forced",
      outcome: "YES",
      side: "bid",
      type: "limit",
      price: 0.51,
      size: 1,
      filled: 0,
      status: "open",
    });
    await processOrder(String(forcedNormal._id));
    let lastTrade = await Trade.findOne({ marketId }).sort({ createdAt: -1 }).lean();
    expect(lastTrade?.matchType).toBe("NORMAL");
    await validateAfterTrade(marketId, String(forcedNormal._id), 0, -1);

    const forcedMint = await Order.create({
      marketId: market._id,
      userId: "forced",
      outcome: "YES",
      side: "bid",
      type: "limit",
      price: 0.52,
      size: 1,
      filled: 0,
      status: "open",
    });
    await processOrder(String(forcedMint._id));
    lastTrade = await Trade.findOne({ marketId }).sort({ createdAt: -1 }).lean();
    expect(lastTrade?.matchType).toBe("MINT");
    await validateAfterTrade(marketId, String(forcedMint._id), 1, -2);

    const forcedMerge = await Order.create({
      marketId: market._id,
      userId: "forced",
      outcome: "YES",
      side: "ask",
      type: "limit",
      price: 0.48,
      size: 1,
      filled: 0,
      status: "open",
    });
    await processOrder(String(forcedMerge._id));
    lastTrade = await Trade.findOne({ marketId }).sort({ createdAt: -1 }).lean();
    expect(lastTrade?.matchType).toBe("MERGE");
    await validateAfterTrade(marketId, String(forcedMerge._id), 2, -3);

    console.log("  [forçados] NORMAL, MINT e MERGE executados e validados.\n");

    const users = Array.from({ length: 12 }, (_, i) => `user-${i + 1}`);
    const outcomes = ["YES", "NO"] as const;
    const sides = ["bid", "ask"] as const;
    let totalTradeCount = 3;
    let lastLoggedAt = -1;
    const logInterval = 10;

    await logState(marketId, "Estado após 3 trades forçados (NORMAL, MINT, MERGE)");

    for (let i = 0; i < MIN_TRADES; i++) {
      const rawBook = await getOrderBook(marketId, TICK);
      const unified = getUnifiedOrderBook(rawBook, TICK);
      const bestBid = unified.bids[0]?.price ?? 0.49;
      const bestAsk = unified.asks[0]?.price ?? 0.51;

      const side = sides[Math.floor(Math.random() * 2)];
      const outcome = outcomes[Math.floor(Math.random() * 2)];
      const userId = users[Math.floor(Math.random() * users.length)];
      const size = Math.max(1, Math.floor(Math.random() * 8) + 1);

      let price: number;
      if (side === "bid") {
        price = bestAsk;
        if (unified.asks.length === 0) continue;
      } else {
        price = bestBid;
        if (unified.bids.length === 0) continue;
      }
      price = roundTick(price);
      if (outcome === "NO") price = roundTick(1 - price);

      const order = await Order.create({
        marketId: market._id,
        userId,
        outcome,
        side,
        type: "limit",
        price,
        size,
        filled: 0,
        status: "open",
      });

      await processOrder(String(order._id));
      const { newTradeCount } = await validateAfterTrade(marketId, String(order._id), totalTradeCount, i);
      totalTradeCount = newTradeCount;

      if (i - lastLoggedAt >= logInterval || i === 0 || i === MIN_TRADES - 1) {
        const m = await Market.findById(marketId).lean();
        const lastT = await Trade.findOne({ marketId }).sort({ createdAt: -1 }).lean();
        console.log(
          `  [trade ${i + 1}/${MIN_TRADES}] ${userId} ${side} ${outcome} @ ${Math.round(price * 100)}% × ${size} → yesLastPrice=${m?.yesLastPrice ?? "null"} | último: ${lastT?.matchType} @ ${lastT ? Math.round(lastT.price * 100) : 0}%`
        );
        lastLoggedAt = i;
      }
    }

    const finalTrades = await Trade.find({ marketId }).sort({ createdAt: 1 }).lean();
    const marketFinal = await Market.findById(marketId).lean();
    const rawBook = await getOrderBook(marketId, TICK);
    const unified = getUnifiedOrderBook(rawBook, TICK);
    const impliedYes = await getImpliedPrice(marketId, unified, rawBook, { yesLastPrice: marketFinal?.yesLastPrice ?? undefined });

    const byMatchType = { NORMAL: 0, MINT: 0, MERGE: 0 };
    for (const t of finalTrades) {
      if (t.matchType in byMatchType) byMatchType[t.matchType as keyof typeof byMatchType]++;
    }

    console.log("\n" + "═".repeat(60));
    console.log("  RESUMO 100+ TRADES");
    console.log("═".repeat(60));
    console.log("  Total de trades:", finalTrades.length);
    console.log("  Por tipo: NORMAL:", byMatchType.NORMAL, "| MINT:", byMatchType.MINT, "| MERGE:", byMatchType.MERGE);
    console.log("  market.yesLastPrice:", marketFinal?.yesLastPrice);
    console.log("  getImpliedPrice (YES):", impliedYes);
    console.log("  Volume total:", finalTrades.reduce((s, t) => s + t.size, 0));
    console.log("  Ordens abertas/parciais:", await Order.countDocuments({ marketId: market._id, status: { $in: ["open", "partial"] } }));
    console.log("");

    expect(finalTrades.length).toBeGreaterThanOrEqual(MIN_TRADES + 3);
    expect(byMatchType.NORMAL).toBeGreaterThanOrEqual(1);
    expect(byMatchType.MINT).toBeGreaterThanOrEqual(1);
    expect(byMatchType.MERGE).toBeGreaterThanOrEqual(1);
    expect(roundTick(marketFinal?.yesLastPrice ?? 0)).toBe(roundTick(impliedYes));

    for (const o of await Order.find({ marketId: market._id }).lean()) {
      const asTaker = await Trade.find({ marketId: market._id, takerOrderId: o._id }).lean();
      const asMaker = await Trade.find({ marketId: market._id, makerOrderId: o._id }).lean();
      const sum = asTaker.reduce((s, t) => s + t.size, 0) + asMaker.reduce((s, t) => s + t.size, 0);
      expect(o.filled).toBe(sum);
    }
  });

  test("Book raso: pouca profundidade por nível — last price salta vários centavos (microestrutura)", async () => {
    const DEPTH_PER_LEVEL = 20;
    const market = await Market.create({
      slug: "test-shallow-book",
      question: "Book raso — volatilidade por ordem grande?",
      tickSize: TICK,
      minOrderSize: 1,
      yesSupply: 500,
      noSupply: 500,
      status: "active",
    });
    const marketId = String(market._id);

    // Seed: liquidez rasa — 20 por nível (asks 0.50–0.64, bids 0.47–0.54)
    const seedOrders: Array<{
      marketId: typeof market._id;
      userId: string;
      outcome: "YES" | "NO";
      side: "bid" | "ask";
      type: "limit";
      price: number;
      size: number;
      filled: number;
      status: "open";
    }> = [];
    const askPrices = [0.5, 0.51, 0.52, 0.53, 0.54, 0.55, 0.56, 0.57, 0.58, 0.59, 0.6, 0.61, 0.62, 0.63, 0.64];
    const bidPrices = [0.49, 0.48, 0.47, 0.5, 0.51, 0.52, 0.53, 0.54];
    for (const p of askPrices) {
      seedOrders.push(
        { marketId: market._id, userId: "__seed__", outcome: "YES", side: "ask", type: "limit", price: roundTick(p), size: DEPTH_PER_LEVEL, filled: 0, status: "open" }
      );
    }
    for (const p of bidPrices) {
      seedOrders.push(
        { marketId: market._id, userId: "__seed__", outcome: "YES", side: "bid", type: "limit", price: roundTick(p), size: DEPTH_PER_LEVEL, filled: 0, status: "open" }
      );
    }
    await Order.insertMany(seedOrders);
    await logState(marketId, "0. Estado inicial — book raso (20 por nível)");

    // Validações estado inicial
    let rawBook = await getOrderBook(marketId, TICK);
    let unified = getUnifiedOrderBook(rawBook, TICK);
    let m = await Market.findById(marketId).lean();
    expect(m?.yesLastPrice).toBeNull();
    expect(unified.bids[0]?.price).toBe(0.54);
    expect(unified.asks[0]?.price).toBe(0.5);
    expect(await Order.countDocuments({ marketId: market._id, status: { $in: ["open", "partial"] } })).toBe(23);
    expect(await Trade.countDocuments({ marketId: market._id })).toBe(0);
    const initialYesSupply = m?.yesSupply ?? 0;
    const initialNoSupply = m?.noSupply ?? 0;
    expect(initialYesSupply).toBe(500);
    expect(initialNoSupply).toBe(500);

    // Fase 1 — BUY YES 100: consome 20 @ 0.51, 0.52, 0.53, 0.54, 0.55 → Last = 0.55
    for (const p of [0.51, 0.52, 0.53, 0.54, 0.55]) {
      const o = await Order.create({
        marketId: market._id,
        userId: "buyer-1",
        outcome: "YES",
        side: "bid",
        type: "limit",
        price: roundTick(p),
        size: DEPTH_PER_LEVEL,
        filled: 0,
        status: "open",
      });
      await processOrder(String(o._id));
    }
    m = await Market.findById(marketId).lean();
    rawBook = await getOrderBook(marketId, TICK);
    unified = getUnifiedOrderBook(rawBook, TICK);
    const tradesPhase1 = await Trade.find({ marketId: market._id }).sort({ createdAt: 1 }).lean();
    const lastTrade1 = await Trade.findOne({ marketId: market._id }).sort({ createdAt: -1 }).lean();

    expect(m?.yesLastPrice).toBe(0.55);
    expect(tradesPhase1.reduce((s, t) => s + t.size, 0)).toBe(100);
    expect(tradesPhase1.length).toBe(5);
    expect(lastTrade1?.matchType).toBe("NORMAL");
    expect(lastTrade1?.takerSide).toBe("bid");
    expect(lastTrade1?.takerOutcome).toBe("YES");
    expect(lastTrade1?.price).toBe(0.55);
    expect(lastTrade1?.size).toBe(DEPTH_PER_LEVEL);
    expect(unified.asks[0]?.price).toBe(0.5);
    expect(unified.bids[0]?.price).toBe(0.54);
    expect(unified.asks.some((l) => l.price >= 0.51 && l.price <= 0.55)).toBe(false);
    expect(m?.yesSupply).toBe(initialYesSupply + 100);
    expect(m?.noSupply).toBe(initialNoSupply);
    await logState(marketId, "1. BUY YES 100 (5 níveis × 20) → Last = 55¢");

    // Fase 2 — SELL YES 120: consome 20 @ 0.54, 0.53, 0.52, 0.51, 0.50, 0.49 → Last = 0.49
    for (const p of [0.54, 0.53, 0.52, 0.51, 0.5, 0.49]) {
      const o = await Order.create({
        marketId: market._id,
        userId: "seller-1",
        outcome: "YES",
        side: "ask",
        type: "limit",
        price: roundTick(p),
        size: DEPTH_PER_LEVEL,
        filled: 0,
        status: "open",
      });
      await processOrder(String(o._id));
    }
    m = await Market.findById(marketId).lean();
    rawBook = await getOrderBook(marketId, TICK);
    unified = getUnifiedOrderBook(rawBook, TICK);
    const tradesPhase2 = await Trade.find({ marketId: market._id }).sort({ createdAt: 1 }).lean();
    const lastTrade2 = await Trade.findOne({ marketId: market._id }).sort({ createdAt: -1 }).lean();

    expect(m?.yesLastPrice).toBe(0.49);
    expect(tradesPhase2.reduce((s, t) => s + t.size, 0)).toBe(100 + 120);
    expect(tradesPhase2.length).toBe(5 + 6);
    expect(lastTrade2?.matchType).toBe("NORMAL");
    expect(lastTrade2?.takerSide).toBe("ask");
    expect(lastTrade2?.takerOutcome).toBe("YES");
    expect(lastTrade2?.price).toBe(0.49);
    expect(lastTrade2?.size).toBe(DEPTH_PER_LEVEL);
    expect(unified.bids[0]?.price).toBe(0.48);
    expect(unified.asks[0]?.price).toBe(0.5);
    expect(m?.yesSupply).toBe(initialYesSupply + 100 - 120);
    expect(m?.noSupply).toBe(initialNoSupply);
    await logState(marketId, "2. SELL YES 120 (6 níveis × 20) → Last = 49¢");

    // Fase 3 — BUY YES 200: consome 20 @ 0.50, 0.56–0.64 → Last >= 0.60
    for (const p of [0.5, 0.56, 0.57, 0.58, 0.59, 0.6, 0.61, 0.62, 0.63, 0.64]) {
      const o = await Order.create({
        marketId: market._id,
        userId: "buyer-2",
        outcome: "YES",
        side: "bid",
        type: "limit",
        price: roundTick(p),
        size: DEPTH_PER_LEVEL,
        filled: 0,
        status: "open",
      });
      await processOrder(String(o._id));
    }
    m = await Market.findById(marketId).lean();
    rawBook = await getOrderBook(marketId, TICK);
    unified = getUnifiedOrderBook(rawBook, TICK);
    const trades = await Trade.find({ marketId: market._id }).sort({ createdAt: 1 }).lean();
    const lastTrade3 = await Trade.findOne({ marketId: market._id }).sort({ createdAt: -1 }).lean();
    const totalVolume = trades.reduce((s, t) => s + t.size, 0);

    expect(m?.yesLastPrice).toBeGreaterThanOrEqual(0.6);
    expect(m?.yesLastPrice).toBeLessThanOrEqual(0.65);
    expect(m?.yesLastPrice).toBe(0.64);
    expect(totalVolume).toBe(100 + 120 + 200);
    expect(trades.length).toBe(5 + 6 + 10);
    expect(lastTrade3?.matchType).toBe("NORMAL");
    expect(lastTrade3?.takerSide).toBe("bid");
    expect(lastTrade3?.takerOutcome).toBe("YES");
    expect(lastTrade3?.price).toBe(0.64);
    expect(lastTrade3?.size).toBe(DEPTH_PER_LEVEL);
    expect(unified.asks.length).toBe(0);
    expect(unified.bids[0]?.price).toBe(0.48);
    expect(m?.yesSupply).toBe(initialYesSupply + 100 - 120 + 200);
    expect(m?.noSupply).toBe(initialNoSupply);

    const impliedYes = await getImpliedPrice(marketId, unified, rawBook, { yesLastPrice: m?.yesLastPrice ?? undefined });
    expect(roundTick(m?.yesLastPrice ?? 0)).toBe(roundTick(impliedYes));

    for (const t of trades) {
      expect(t.matchType).toBe("NORMAL");
      expect(t.size).toBe(DEPTH_PER_LEVEL);
    }
    const openOrders = await Order.find({ marketId: market._id, status: { $in: ["open", "partial"] } }).lean();
    expect(openOrders.length).toBe(2);

    await logState(marketId, "3. BUY YES 200 (10 níveis × 20) → Last ≥ 60¢");
    console.log("  Book raso: 3 fases, last 55¢ → 49¢ → ≥60¢. Volume total:", totalVolume);
  });
});
