import mongoose from "mongoose";

const orderSchema = new mongoose.Schema(
  {
    marketId: { type: mongoose.Schema.Types.ObjectId, ref: "Market", required: true },
    outcome: { type: String, required: true, enum: ["YES", "NO"] },
    side: { type: String, required: true, enum: ["bid", "ask"] },
    type: { type: String, required: true, enum: ["limit", "market"] },
    price: { type: Number, required: true },
    size: { type: Number, required: true },
    filled: { type: Number, default: 0 },
    status: { type: String, default: "open", enum: ["open", "partial", "filled", "cancelled"] },
    userId: { type: String },
  },
  { timestamps: true }
);

orderSchema.index({ marketId: 1, status: 1, createdAt: 1 });
orderSchema.index({ marketId: 1, outcome: 1, side: 1, price: 1 });

export const Order = mongoose.model("Order", orderSchema);
