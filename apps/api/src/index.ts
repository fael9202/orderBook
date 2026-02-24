import { Hono } from "hono";
import { cors } from "hono/cors";
import { connectDb } from "./db/connection.js";
import { markets } from "./routes/markets.js";
import { orders } from "./routes/orders.js";
import { demo } from "./routes/demo.js";
import { startOrderWorker } from "./queues/orderQueue.js";
import { startMatchSweepWorker, scheduleMatchSweep } from "./queues/matchSweep.js";

const app = new Hono();
const CORS_ORIGIN = process.env.CORS_ORIGIN ?? "http://localhost:3000";
const PORT = Number(process.env.PORT) || 4000;

app.use("*", cors({ origin: CORS_ORIGIN, credentials: true }));

app.route("/markets", markets);
app.route("/orders", orders);
app.route("/demo", demo);

app.get("/health", (c) => c.json({ ok: true }));

await connectDb();
console.log("MongoDB connected");

startOrderWorker();
console.log("Order worker started");

startMatchSweepWorker();
await scheduleMatchSweep();
console.log("Match sweep cron started");

export default {
  port: PORT,
  fetch: app.fetch,
};
