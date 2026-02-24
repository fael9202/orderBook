/**
 * Diagnóstico: lista ordens do mercado, roda a query de makers e processOrder (CTF NORMAL/MINT/MERGE).
 * Uso: bun run src/scripts/debug-matching.ts
 */
import { connectDb } from "../db/connection.js";
import { Order } from "../db/models/Order.js";
import { Market } from "../db/models/Market.js";
import { Trade } from "../db/models/Trade.js";
import { processOrder } from "../services/matchingEngine.js";

const OPEN_STATUSES = ["open", "partial"];

async function main() {
  await connectDb();
  const market = await Market.findOne({ slug: "lula-reeleicao-2026" }).lean();
  if (!market) {
    console.log("Market lula-reeleicao-2026 not found");
    process.exit(1);
  }
  const marketId = market._id;
  console.log("Market:", market.slug, "tickSize:", market.tickSize, "status:", market.status);

  const orders = await Order.find({ marketId, status: { $in: OPEN_STATUSES } })
    .sort({ createdAt: 1 })
    .lean();
  console.log("\nOpen/partial orders:", orders.length);
  for (const o of orders) {
    console.log(
      "  ",
      o._id.toString().slice(-6),
      o.outcome,
      o.side,
      "price:",
      o.price,
      "size:",
      o.size,
      "filled:",
      o.filled,
      "remaining:",
      o.size - o.filled
    );
  }

  const yesBid50 = orders.find((o) => o.outcome === "YES" && o.side === "bid" && Math.abs(o.price - 0.5) < 0.01);
  if (!yesBid50) {
    console.log("\nNo YES bid @ ~50¢ found");
    process.exit(0);
  }

  const beforeTrades = await Trade.countDocuments({ marketId });
  console.log("\nTrades before processOrder:", beforeTrades);
  await processOrder(String(yesBid50._id));
  const afterTrades = await Trade.countDocuments({ marketId });
  console.log("Trades after processOrder:", afterTrades);

  const ordersAfter = await Order.find({ marketId, status: { $in: OPEN_STATUSES } }).lean();
  console.log("Open/partial orders after:", ordersAfter.length);
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
