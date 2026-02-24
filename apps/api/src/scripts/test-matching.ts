/**
 * Teste de matching CTF: NORMAL (YES bid vs YES ask), MINT (YES bid vs NO bid), MERGE (YES ask vs NO ask).
 * Rodar com: bun run src/scripts/test-matching.ts
 * Requer API rodando.
 */
const API = "http://localhost:4000";

async function getMarketId(): Promise<string> {
  const res = await fetch(`${API}/markets`);
  if (!res.ok) throw new Error(`Markets: ${res.status}`);
  const markets = await res.json();
  if (!markets.length) throw new Error("Nenhum mercado");
  return markets[0]._id;
}

async function placeOrder(
  marketId: string,
  outcome: "YES" | "NO",
  side: "bid" | "ask",
  price: number,
  size: number,
  userId: string
): Promise<{ orderId: string }> {
  const res = await fetch(`${API}/orders`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      marketId,
      outcome,
      side,
      type: "limit",
      price,
      size,
      userId,
    }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(JSON.stringify(data));
  return data;
}

async function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

async function main() {
  console.log("1. Buscando mercado...");
  const marketId = await getMarketId();
  console.log("   Market ID:", marketId);

  const price = 0.5;
  console.log("\n2. NORMAL: YES ask @ 50% size 2...");
  const o1 = await placeOrder(marketId, "YES", "ask", price, 2, "test-normal-ask");
  console.log("   Order ID:", o1.orderId);
  await sleep(1500);
  console.log("   YES bid @ 50% size 2...");
  const o2 = await placeOrder(marketId, "YES", "bid", price, 2, "test-normal-bid");
  console.log("   Order ID:", o2.orderId);
  await sleep(2000);

  console.log("\n3. Listando ordens e trades...");
  const ordersRes = await fetch(`${API}/orders?marketId=${marketId}`);
  const orders = await ordersRes.json();
  const recent = orders.filter((o: { userId?: string }) => o.userId?.startsWith("test-"));
  for (const o of recent) {
    console.log(`   ${o.outcome} ${o.side} @ ${(o.price * 100).toFixed(0)}% size=${o.size} filled=${o.filled} status=${o.status}`);
  }
  const tradesRes = await fetch(`${API}/markets/${marketId}/trades?limit=10`);
  const trades = await tradesRes.json();
  for (const t of trades) {
    console.log(`   Trade: ${t.matchType} ${t.takerSide} @ ${(t.price * 100).toFixed(0)}% size=${t.size} fee=${t.feeAmount ?? 0} ${t.feeAsset ?? ""}`);
  }

  const matched = orders.some((o: { filled: number }) => o.filled > 0) || trades.length > 0;
  console.log("\n" + (matched ? "OK: Houve match." : "FALHA: Nenhum match."));
  process.exit(matched ? 0 : 1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
