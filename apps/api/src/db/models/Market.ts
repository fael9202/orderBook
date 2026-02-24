import mongoose from "mongoose";

const marketSchema = new mongoose.Schema(
  {
    slug: { type: String, required: true, unique: true },
    question: { type: String, required: true },
    outcomes: { type: [String], default: ["YES", "NO"] },
    tickSize: { type: Number, default: 0.01 },
    minOrderSize: { type: Number, default: 1 },
    baseFeeRate: { type: Number, default: 0 },
    /** Total de tokens YES em circulação (mint - merge); lastro/liquidez, não precificação. */
    yesSupply: { type: Number, default: 0 },
    /** Total de tokens NO em circulação (mint - merge). */
    noSupply: { type: Number, default: 0 },
    /** Preço YES do último trade (modelo Polymarket). NO = 1 - yesLastPrice. Null até primeiro trade. */
    yesLastPrice: { type: Number, default: null },
    status: { type: String, default: "active", enum: ["active", "closed", "resolved"] },
    /** Quando status === "resolved", qual outcome venceu: 1 token vencedor = $1 (estilo Polymarket). */
    resolutionOutcome: { type: String, enum: ["YES", "NO"], default: null },
  },
  { timestamps: true }
);

export const Market = mongoose.model("Market", marketSchema);
