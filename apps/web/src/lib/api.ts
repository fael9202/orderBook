const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";

export interface Market {
  _id: string;
  slug: string;
  question: string;
  outcomes: string[];
  tickSize: number;
  minOrderSize: number;
  status: string;
  resolutionOutcome?: "YES" | "NO" | null;
  createdAt: string;
}

export interface OrderLevel {
  price: number;
  size: number;
}

/** Orderbook unificado (estilo Polymarket): um token YES, Bids = comprar YES, Asks = vender YES */
export interface OrderBookResponse {
  bids: OrderLevel[];
  asks: OrderLevel[];
  impliedPriceYes: number;
  impliedPriceNo: number;
}

export interface MidpointResult {
  mid: number;
  spread?: number;
  useLastTrade: boolean;
  impliedPriceYes: number;
}

export interface Order {
  _id: string;
  marketId: string;
  outcome: "YES" | "NO";
  side: "bid" | "ask";
  type: "limit" | "market";
  price: number;
  size: number;
  filled: number;
  status: string;
  userId?: string;
  createdAt: string;
}

export interface Trade {
  _id: string;
  marketId: string;
  matchType: "NORMAL" | "MINT" | "MERGE";
  price: number;
  size: number;
  takerSide: "bid" | "ask";
  takerOutcome?: "YES" | "NO";
  takerOrderId: string;
  makerOrderId: string;
  feeAmount?: number;
  feeAsset?: "YES" | "NO" | "COLLATERAL";
  createdAt: string;
}

export async function fetchMarkets(): Promise<Market[]> {
  const res = await fetch(`${API_BASE}/markets`);
  if (!res.ok) throw new Error("Failed to fetch markets");
  return res.json();
}

export async function fetchMarketBySlug(slug: string): Promise<Market | null> {
  const res = await fetch(`${API_BASE}/markets/by-slug/${slug}`);
  if (res.status === 404) return null;
  if (!res.ok) throw new Error("Failed to fetch market");
  return res.json();
}

export async function fetchOrderBook(marketId: string): Promise<OrderBookResponse> {
  const res = await fetch(`${API_BASE}/markets/${marketId}/orderbook?_=${Date.now()}`, {
    cache: "no-store",
  });
  if (!res.ok) throw new Error("Failed to fetch orderbook");
  return res.json();
}

export async function fetchMidpoint(marketId: string): Promise<MidpointResult> {
  const res = await fetch(`${API_BASE}/markets/${marketId}/midpoint`);
  if (!res.ok) throw new Error("Failed to fetch midpoint");
  return res.json();
}

export async function fetchOrders(params: { marketId?: string; userId?: string; status?: string }): Promise<Order[]> {
  const search = new URLSearchParams();
  if (params.marketId) search.set("marketId", params.marketId);
  if (params.userId) search.set("userId", params.userId);
  if (params.status) search.set("status", params.status);
  const res = await fetch(`${API_BASE}/orders?${search}`);
  if (!res.ok) throw new Error("Failed to fetch orders");
  return res.json();
}

export async function createOrder(body: {
  marketId: string;
  outcome: "YES" | "NO";
  side: "bid" | "ask";
  type: "limit" | "market";
  price?: number;
  size: number;
  userId?: string;
}): Promise<{ orderId: string; status: string }> {
  const res = await fetch(`${API_BASE}/orders`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error ?? "Failed to create order");
  return data;
}

export async function cancelOrder(orderId: string): Promise<void> {
  const res = await fetch(`${API_BASE}/orders/${orderId}`, { method: "DELETE" });
  const data = res.ok ? {} : await res.json();
  if (!res.ok) throw new Error(data.error ?? "Failed to cancel order");
}

export async function fetchTrades(marketId: string, limit = 50): Promise<Trade[]> {
  const res = await fetch(`${API_BASE}/markets/${marketId}/trades?limit=${limit}`);
  if (!res.ok) throw new Error("Failed to fetch trades");
  return res.json();
}

/** Reseta e recria liquidez do mercado book-raso-demo (bid 49¢, ask 51¢). */
export async function resetBookRasoDemo(): Promise<{ ok: boolean; orders: number }> {
  const res = await fetch(`${API_BASE}/demo/reset-book-raso`, { method: "POST" });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error ?? "Failed to reset demo");
  return data;
}

/** Zera book do book-raso-demo (sem liquidez inicial, para demo 5 usuários). */
export async function resetBookRasoDemoEmpty(): Promise<{ ok: boolean; orders: number }> {
  const res = await fetch(`${API_BASE}/demo/reset-book-raso-empty`, { method: "POST" });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error ?? "Failed to reset demo empty");
  return data;
}

/** Executa o cenário dos 5 usuários no servidor (síncrono). Trades ficam 50¢ → 51¢ → 52¢ → 53¢, sem delay. */
export async function runScenario5Users(): Promise<{ ok: boolean; steps: number }> {
  const res = await fetch(`${API_BASE}/demo/run-scenario-5-users`, { method: "POST" });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error ?? "Failed to run scenario");
  return data;
}

export interface UserShares {
  userId: string;
  yesShares: number;
  noShares: number;
}

/** Posições (shares YES/NO) por usuário no mercado, derivadas dos trades. */
export async function fetchUserShares(marketId: string): Promise<UserShares[]> {
  const res = await fetch(`${API_BASE}/demo/markets/${marketId}/user-shares?_=${Date.now()}`, {
    cache: "no-store",
  });
  if (!res.ok) throw new Error("Failed to fetch user shares");
  const data = await res.json();
  return data.positions ?? [];
}

export interface PayoutRow {
  userId: string;
  yesShares: number;
  noShares: number;
  payoutUsd: number;
}

/** Posições + valor a resgatar (1 token vencedor = $1). resolutionOutcome = null se mercado ainda ativo. */
export async function fetchPayouts(marketId: string): Promise<{ resolutionOutcome: "YES" | "NO" | null; payouts: PayoutRow[] }> {
  const res = await fetch(`${API_BASE}/markets/${marketId}/payouts?_=${Date.now()}`, { cache: "no-store" });
  if (!res.ok) throw new Error("Failed to fetch payouts");
  return res.json();
}

/** Resolve o mercado (ex.: fim do jogo). outcome = qual lado venceu; 1 token vencedor = $1 ao resgatar. */
export async function resolveMarket(marketId: string, outcome: "YES" | "NO"): Promise<{ ok: boolean; resolutionOutcome: string }> {
  const res = await fetch(`${API_BASE}/markets/${marketId}/resolve`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ outcome }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error ?? "Failed to resolve market");
  return data;
}

/** Reseta o mercado futebol-demo (zera ordens/trades, repõe liquidez). */
export async function resetFutebolDemo(): Promise<{ ok: boolean; orders: number }> {
  const res = await fetch(`${API_BASE}/demo/reset-futebol`, { method: "POST" });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error ?? "Failed to reset futebol demo");
  return data;
}

export interface TradeWithUsers {
  _id: string;
  price: number;
  size: number;
  takerSide: string;
  takerOutcome?: "YES" | "NO";
  takerUserId: string;
  makerUserId: string;
  createdAt: string;
}

/** Trades com nomes de taker e maker (para log). */
export async function fetchTradesWithUsers(marketId: string, limit = 150): Promise<TradeWithUsers[]> {
  const res = await fetch(`${API_BASE}/markets/${marketId}/trades-with-users?limit=${limit}`);
  if (!res.ok) throw new Error("Failed to fetch trades with users");
  const data = await res.json();
  return data.trades ?? [];
}
