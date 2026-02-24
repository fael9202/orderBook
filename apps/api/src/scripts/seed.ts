import { connectDb } from "../db/connection.js";
import { Market } from "../db/models/Market.js";
import { Order } from "../db/models/Order.js";

const SEED_USER_ID = "__seed_liquidity__";
const SEED_BID_PRICE = 0.49;
const SEED_ASK_PRICE = 0.51;
const SEED_SIZE = 100;

async function seed() {
  await connectDb();

  const markets = [
    {
      slug: "btc-above-100k-2025",
      question: "Bitcoin acima de US$ 100k em 2025?",
      tickSize: 0.01,
      minOrderSize: 1,
    },
    {
      slug: "lula-reeleicao-2026",
      question: "Lula reeleito em 2026?",
      tickSize: 0.01,
      minOrderSize: 1,
    },
    {
      slug: "futebol-demo",
      question: "Time A vence Time B? (YES = Time A, NO = Time B — 1 token vencedor = $1 ao resgatar)",
      tickSize: 0.01,
      minOrderSize: 1,
    },
  ];

  for (const m of markets) {
    let market = await Market.findOne({ slug: m.slug });
    if (!market) {
      market = await Market.create(m);
      console.log("Created market:", m.slug);
    } else {
      console.log("Market already exists:", m.slug);
    }

    const hasSeed = await Order.exists({
      marketId: market._id,
      userId: SEED_USER_ID,
    });
    if (!hasSeed) {
      await Order.insertMany([
        {
          marketId: market._id,
          userId: SEED_USER_ID,
          outcome: "YES",
          side: "bid",
          type: "limit",
          price: SEED_BID_PRICE,
          size: SEED_SIZE,
          filled: 0,
          status: "open",
        },
        {
          marketId: market._id,
          userId: SEED_USER_ID,
          outcome: "YES",
          side: "ask",
          type: "limit",
          price: SEED_ASK_PRICE,
          size: SEED_SIZE,
          filled: 0,
          status: "open",
        },
        {
          marketId: market._id,
          userId: SEED_USER_ID,
          outcome: "NO",
          side: "bid",
          type: "limit",
          price: SEED_BID_PRICE,
          size: SEED_SIZE,
          filled: 0,
          status: "open",
        },
        {
          marketId: market._id,
          userId: SEED_USER_ID,
          outcome: "NO",
          side: "ask",
          type: "limit",
          price: SEED_ASK_PRICE,
          size: SEED_SIZE,
          filled: 0,
          status: "open",
        },
      ]);
      console.log("Seed liquidity added for:", m.slug);
    }
  }

  console.log("Seed done.");
  process.exit(0);
}

seed().catch((e) => {
  console.error(e);
  process.exit(1);
});
