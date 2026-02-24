import { Queue, Worker } from "bullmq";
import { processOrder } from "../services/matchingEngine.js";

const REDIS_URL = process.env.REDIS_URL ?? "redis://localhost:6379";
const connection = {
  host: new URL(REDIS_URL).hostname,
  port: Number(new URL(REDIS_URL).port) || 6379,
};

const QUEUE_NAME = "orderbook-orders";

export const orderQueue = new Queue<{ orderId: string }>(QUEUE_NAME, {
  connection,
  defaultJobOptions: { removeOnComplete: 100 },
});

export function startOrderWorker(): Worker<{ orderId: string }> {
  const worker = new Worker<{ orderId: string }>(
    QUEUE_NAME,
    async (job) => {
      const { orderId } = job.data;
      await processOrder(orderId);
    },
    { connection, concurrency: 1 }
  );
  worker.on("failed", (job, err) => console.error("Order job failed", job?.id, err));
  return worker;
}
