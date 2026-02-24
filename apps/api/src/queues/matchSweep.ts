import { Queue, Worker } from "bullmq";
import { Order } from "../db/models/Order.js";
import { processOrder } from "../services/matchingEngine.js";

const REDIS_URL = process.env.REDIS_URL ?? "redis://localhost:6379";
const connection = {
  host: new URL(REDIS_URL).hostname,
  port: Number(new URL(REDIS_URL).port) || 6379,
};

const QUEUE_NAME = "match-sweep";
const SWEEP_INTERVAL_MS = Number(process.env.MATCH_SWEEP_INTERVAL_MS) || 60_000;

export const matchSweepQueue = new Queue(QUEUE_NAME, {
  connection,
  defaultJobOptions: { removeOnComplete: 10 },
});

export async function scheduleMatchSweep(): Promise<void> {
  await matchSweepQueue.add(
    "sweep",
    {},
    {
      repeat: { every: SWEEP_INTERVAL_MS },
      jobId: "match-sweep-repeat",
    }
  );
  await matchSweepQueue.add("sweep-now", {}, { jobId: "match-sweep-now" });
  console.log(`Match sweep scheduled every ${SWEEP_INTERVAL_MS / 1000}s (first run immediate)`);
}

export function startMatchSweepWorker(): Worker {
  const worker = new Worker(
    QUEUE_NAME,
    async () => {
      const orders = await Order.find({ status: { $in: ["open", "partial"] } })
        .select("_id")
        .lean();
      for (const o of orders) {
        try {
          await processOrder(String(o._id));
        } catch (err) {
          console.error("Match sweep processOrder failed", o._id, err);
        }
      }
    },
    { connection, concurrency: 1 }
  );
  worker.on("failed", (job, err) => console.error("Match sweep job failed", job?.id, err));
  return worker;
}
