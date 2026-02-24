/**
 * Cria o mercado "book-raso-demo" com liquidez perto de 50¢ (2 por lado).
 * Spread 49¢ bid / 51¢ ask para a liquidez NÃO se auto-cruzar (match sweep casaria bid=ask).
 */
import { connectDb } from "../db/connection.js";
import { Market } from "../db/models/Market.js";
import { Order } from "../db/models/Order.js";
import { Trade } from "../db/models/Trade.js";

const SLUG = "book-raso-demo";
const DEPTH = 2;
const TICK = 0.01;
const roundTick = (p: number) => Math.round(p / TICK) * TICK;
const BID_PRICE = 0.49; // bid 49¢
const ASK_PRICE = 0.51; // ask 51¢

async function seedShallowDemo() {
  await connectDb();

  let market = await Market.findOne({ slug: SLUG });
  if (!market) {
    market = await Market.create({
      slug: SLUG,
      question: "Demo: Book raso — Last salta com poucas ordens?",
      tickSize: TICK,
      minOrderSize: 1,
      yesSupply: 500,
      noSupply: 500,
      status: "active",
    });
    console.log("Created market:", SLUG);
  } else {
    console.log("Market already exists:", SLUG);
    const deletedOrders = await Order.deleteMany({ marketId: market._id });
    const deletedTrades = await Trade.deleteMany({ marketId: market._id });
    await Market.updateOne(
      { _id: market._id },
      { $set: { yesSupply: 500, noSupply: 500, yesLastPrice: null } }
    );
    console.log("Reset: removed", deletedOrders.deletedCount, "orders,", deletedTrades.deletedCount, "trades.");
  }

  const orders: Array<{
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

  // Spread 49¢/51¢ para não auto-cruzar (match sweep não casa bid < ask)
  const pBid = roundTick(BID_PRICE);
  const pAsk = roundTick(ASK_PRICE);
  orders.push(
    { marketId: market._id, userId: "__seed_demo__", outcome: "YES", side: "ask", type: "limit", price: pAsk, size: DEPTH, filled: 0, status: "open" },
    { marketId: market._id, userId: "__seed_demo__", outcome: "YES", side: "bid", type: "limit", price: pBid, size: DEPTH, filled: 0, status: "open" },
    { marketId: market._id, userId: "__seed_demo__", outcome: "NO", side: "ask", type: "limit", price: roundTick(1 - pBid), size: DEPTH, filled: 0, status: "open" },
    { marketId: market._id, userId: "__seed_demo__", outcome: "NO", side: "bid", type: "limit", price: roundTick(1 - pAsk), size: DEPTH, filled: 0, status: "open" }
  );
  await Order.insertMany(orders);
  console.log("Seed liquidity added: 4 orders (2 bid 49¢ + 2 ask 51¢, spread 2¢).");
  console.log("Frontend: acesse /demo/book-raso e clique em 'Executar cenário'.");
  process.exit(0);
}

seedShallowDemo().catch((e) => {
  console.error(e);
  process.exit(1);
});
