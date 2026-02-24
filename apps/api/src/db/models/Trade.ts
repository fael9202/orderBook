import mongoose from "mongoose";

const tradeSchema = new mongoose.Schema(
  {
    marketId: { type: mongoose.Schema.Types.ObjectId, ref: "Market", required: true },
    matchType: { type: String, required: true, enum: ["NORMAL", "MINT", "MERGE"] },
    price: { type: Number, required: true },
    size: { type: Number, required: true },
    takerSide: { type: String, required: true, enum: ["bid", "ask"] },
    takerOutcome: { type: String, required: true, enum: ["YES", "NO"] },
    takerOrderId: { type: mongoose.Schema.Types.ObjectId, ref: "Order", required: true },
    makerOrderId: { type: mongoose.Schema.Types.ObjectId, ref: "Order", required: true },
    feeAmount: { type: Number, default: 0 },
    feeAsset: { type: String, enum: ["YES", "NO", "COLLATERAL"] },
  },
  { timestamps: true }
);

tradeSchema.index({ marketId: 1, createdAt: -1 });

export const Trade = mongoose.model("Trade", tradeSchema);
