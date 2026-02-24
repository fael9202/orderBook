import mongoose from "mongoose";

const MONGODB_URI = process.env.MONGODB_URI ?? "mongodb://localhost:27017/orderbook";

export async function connectDb(): Promise<typeof mongoose> {
  return mongoose.connect(MONGODB_URI);
}
