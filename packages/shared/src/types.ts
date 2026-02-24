export type Outcome = "YES" | "NO";
export type OrderSide = "bid" | "ask";
export type OrderType = "limit" | "market";
export type OrderStatus = "open" | "partial" | "filled" | "cancelled";
export type MarketStatus = "active" | "closed" | "resolved";
export type MatchType = "NORMAL" | "MINT" | "MERGE";

export interface Market {
  _id: string;
  slug: string;
  question: string;
  outcomes: ["YES", "NO"];
  tickSize: number;
  minOrderSize: number;
  status: MarketStatus;
  createdAt: Date;
}

export interface Order {
  _id: string;
  marketId: string;
  outcome: Outcome;
  side: OrderSide;
  type: OrderType;
  price: number;
  size: number;
  filled: number;
  status: OrderStatus;
  userId?: string;
  createdAt: Date;
}

export interface Trade {
  _id: string;
  marketId: string;
  matchType: MatchType;
  price: number;
  size: number;
  takerSide: OrderSide;
  takerOutcome?: Outcome;
  takerOrderId: string;
  makerOrderId: string;
  feeAmount?: number;
  feeAsset?: "YES" | "NO" | "COLLATERAL";
  createdAt: Date;
}

export interface OrderLevel {
  price: number;
  size: number;
}

export interface OrderBookSide {
  bids: OrderLevel[];
  asks: OrderLevel[];
}

export interface CreateOrderBody {
  marketId: string;
  outcome: Outcome;
  side: OrderSide;
  type: OrderType;
  price?: number;
  size: number;
  userId?: string;
}
