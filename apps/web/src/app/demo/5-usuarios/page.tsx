"use client";

import { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { OrderBookTable } from "@/components/OrderBookTable";
import {
  fetchMarketBySlug,
  fetchOrderBook,
  fetchTrades,
  fetchUserShares,
  createOrder,
  resetBookRasoDemoEmpty,
  type Market,
  type OrderBookResponse,
  type Trade,
  type UserShares,
} from "@/lib/api";

const DEMO_SLUG = "book-raso-demo";

/** Cenário: liquidez (__seed_demo__) vende; os 5 usuários só compram → ninguém fica short. Preço sobe 50→51→52→53¢. */
const CENARIO_STEPS: { userId: string; outcome: "YES" | "NO"; side: "bid" | "ask"; price: number; size: number }[] = [
  { userId: "__seed_demo__", outcome: "YES", side: "ask", price: 0.5, size: 5 },
  { userId: "__seed_demo__", outcome: "YES", side: "ask", price: 0.5, size: 5 },
  { userId: "Carla", outcome: "YES", side: "bid", price: 0.5, size: 5 },
  { userId: "Dan", outcome: "YES", side: "bid", price: 0.5, size: 5 },
  { userId: "__seed_demo__", outcome: "YES", side: "ask", price: 0.51, size: 5 },
  { userId: "__seed_demo__", outcome: "YES", side: "ask", price: 0.51, size: 5 },
  { userId: "Bruno", outcome: "YES", side: "bid", price: 0.51, size: 5 },
  { userId: "Carla", outcome: "YES", side: "bid", price: 0.51, size: 5 },
  { userId: "__seed_demo__", outcome: "YES", side: "ask", price: 0.52, size: 4 },
  { userId: "__seed_demo__", outcome: "YES", side: "ask", price: 0.52, size: 4 },
  { userId: "Ana", outcome: "YES", side: "bid", price: 0.52, size: 4 },
  { userId: "Bruno", outcome: "YES", side: "bid", price: 0.52, size: 4 },
  { userId: "__seed_demo__", outcome: "YES", side: "ask", price: 0.53, size: 3 },
  { userId: "__seed_demo__", outcome: "YES", side: "ask", price: 0.53, size: 3 },
  { userId: "Eva", outcome: "YES", side: "bid", price: 0.53, size: 3 },
  { userId: "Ana", outcome: "YES", side: "bid", price: 0.53, size: 3 },
];

/** Intervalo para polling após enviar ordens (worker processa em background). */
const POLL_INTERVAL_MS = 600;
const POLL_COUNT = 12;

function roundTick(p: number) {
  return Math.round(p * 100) / 100;
}

export default function Demo5UsuariosPage() {
  const [market, setMarket] = useState<Market | null>(null);
  const [book, setBook] = useState<OrderBookResponse | null>(null);
  const [trades, setTrades] = useState<Trade[]>([]);
  const [userShares, setUserShares] = useState<UserShares[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const [resetting, setResetting] = useState(false);

  const loadMarket = useCallback(async () => {
    try {
      setError(null);
      const m = await fetchMarketBySlug(DEMO_SLUG);
      setMarket(m);
      return m;
    } catch (e) {
      setMarket(null);
      setError("Mercado não encontrado. Rode o seed: bun run --cwd apps/api seed:shallow-demo");
      return null;
    }
  }, []);

  const loadBook = useCallback(async (marketId: string) => {
    try {
      const b = await fetchOrderBook(marketId);
      setBook(b);
    } catch (e) {
      console.error(e);
    }
  }, []);

  const loadTrades = useCallback(async (marketId: string) => {
    try {
      const t = await fetchTrades(marketId, 20);
      setTrades(t);
    } catch (e) {
      console.error(e);
    }
  }, []);

  const loadUserShares = useCallback(async (marketId: string) => {
    try {
      const positions = await fetchUserShares(marketId);
      setUserShares(positions);
    } catch (e) {
      console.error(e);
    }
  }, []);

  const refresh = useCallback(
    async (marketId: string) => {
      await loadBook(marketId);
      await loadTrades(marketId);
      await loadUserShares(marketId);
    },
    [loadBook, loadTrades, loadUserShares]
  );

  useEffect(() => {
    let cancelled = false;
    loadMarket().then((m) => {
      if (cancelled || !m) return;
      refresh(m._id);
    });
    setLoading(false);
    return () => {
      cancelled = true;
    };
  }, [loadMarket, refresh]);

  const handleZerarBook = useCallback(async () => {
    if (!market || resetting) return;
    setResetting(true);
    try {
      await resetBookRasoDemoEmpty();
      await refresh(market._id);
    } catch (e) {
      console.error(e);
    } finally {
      setResetting(false);
    }
  }, [market, refresh, resetting]);

  const runCenario = useCallback(async () => {
    if (!market || running) return;
    setRunning(true);
    try {
      await resetBookRasoDemoEmpty();
      await refresh(market._id);

      // Envia ordens em sequência (sem delay artificial): cada uma vai para a fila na ordem certa
      // para que o worker processe 50¢ → 51¢ → 52¢ → 53¢ e as trades subam de preço
      for (const step of CENARIO_STEPS) {
        await createOrder({
          marketId: market._id,
          outcome: step.outcome,
          side: step.side,
          type: "limit",
          price: roundTick(step.price),
          size: step.size,
          userId: step.userId,
        });
      }

      // Polling: o worker processa em background; atualiza a UI conforme as trades aparecem
      for (let i = 0; i < POLL_COUNT; i++) {
        await new Promise((r) => setTimeout(r, POLL_INTERVAL_MS));
        await refresh(market._id);
      }
    } catch (e) {
      console.error(e);
    } finally {
      setRunning(false);
    }
  }, [market, running, refresh]);

  if (loading) {
    return (
      <main className="container mx-auto max-w-5xl p-6">
        <p className="text-muted-foreground">Carregando...</p>
      </main>
    );
  }

  if (error || !market) {
    return (
      <main className="container mx-auto max-w-5xl p-6">
        <Link href="/" className="mb-4 inline-block text-sm text-muted-foreground hover:text-foreground">
          ← Voltar
        </Link>
        <Card>
          <CardHeader>
            <CardTitle>Demo: 5 usuários sem liquidez</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-destructive">{error}</p>
          </CardContent>
        </Card>
      </main>
    );
  }

  return (
    <main className="container mx-auto max-w-5xl p-6">
      <Link href="/" className="mb-4 inline-block text-sm text-muted-foreground hover:text-foreground">
        ← Voltar aos mercados
      </Link>
      <div className="mb-6 flex flex-wrap items-center gap-4">
        <h1 className="text-2xl font-semibold">Demo: 5 usuários, sem liquidez inicial</h1>
        <Link
          href={`/markets/${market.slug}`}
          className="text-sm text-muted-foreground underline hover:text-foreground"
        >
          Ver mercado completo
        </Link>
        <Link href="/demo/book-raso" className="text-sm text-muted-foreground underline hover:text-foreground">
          Demo book raso
        </Link>
      </div>

      <Card className="mb-6 border-blue-500/30 bg-blue-500/5">
        <CardHeader>
          <CardTitle className="text-lg">Preparar e executar</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="text-sm text-muted-foreground">
            Async (fila + worker), sem delay artificial. As ordens são enviadas em sequência (só espera o 201 da API), entram na fila na ordem certa e o worker processa 50¢ → 51¢ → 52¢ → 53¢. As trades devem aparecer nesses preços após o polling.
          </p>
          <div className="flex flex-wrap gap-3">
            <Button
              variant="outline"
              onClick={handleZerarBook}
              disabled={resetting || running}
            >
              {resetting ? "Zerando…" : "1. Zerar book (sem liquidez)"}
            </Button>
            <Button
              onClick={runCenario}
              disabled={running || resetting}
            >
              {running ? "2. Enviando e aguardando…" : "2. Executar cenário (async)"}
            </Button>
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">Order Book — {market.question}</CardTitle>
          </CardHeader>
          <CardContent>
            {book ? (
              <OrderBookTable book={book} />
            ) : (
              <p className="text-sm text-muted-foreground">Carregando book...</p>
            )}
            {book && book.bids.length === 0 && book.asks.length === 0 && (
              <p className="mt-2 text-sm text-muted-foreground">
                Book vazio. Clique em &quot;Zerar book&quot; e depois &quot;Executar&quot; para ver os 5 usuários atuando.
              </p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-lg">Trades do mercado</CardTitle>
            <p className="text-xs text-muted-foreground font-normal">
              Com o cenário correto, os preços sobem: 50¢ → 51¢ → 52¢ → 53¢ (demanda forte no YES).
            </p>
          </CardHeader>
          <CardContent>
            {trades.length === 0 ? (
              <p className="text-sm text-muted-foreground">Nenhum trade ainda.</p>
            ) : (
              <ul className="space-y-2 text-sm">
                {trades.slice(0, 15).map((t) => (
                  <li key={String(t._id)} className="flex flex-wrap gap-2 border-b pb-1">
                    <span className="font-medium">{t.matchType}</span>
                    <span>{t.takerSide === "bid" ? "Compra" : "Venda"}</span>
                    <span>{t.takerOutcome}</span>
                    <span>{Math.round((t.price as number) * 100)}¢</span>
                    <span>× {t.size}</span>
                    <span className="text-muted-foreground">
                      {t.createdAt ? new Date(t.createdAt).toLocaleTimeString("pt-BR") : ""}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>

      <Card className="mt-6">
        <CardHeader>
          <CardTitle className="text-lg">Shares por usuário</CardTitle>
        </CardHeader>
        <CardContent>
          {userShares.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Nenhuma posição ainda. Execute o cenário para ver quantas shares cada usuário tem (YES e NO).
            </p>
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b">
                      <th className="text-left py-2 font-medium">Usuário</th>
                      <th className="text-right py-2 font-medium">YES</th>
                      <th className="text-right py-2 font-medium">NO</th>
                    </tr>
                  </thead>
                  <tbody>
                    {userShares.map((p) => (
                      <tr key={p.userId} className="border-b">
                        <td className="py-2">{p.userId}</td>
                        <td className={`text-right py-2 ${p.yesShares < 0 ? "text-amber-600 dark:text-amber-400" : ""}`}>
                          {p.yesShares}
                          {p.yesShares < 0 && " (short)"}
                        </td>
                        <td className={`text-right py-2 ${p.noShares < 0 ? "text-amber-600 dark:text-amber-400" : ""}`}>
                          {p.noShares}
                          {p.noShares < 0 && " (short)"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="mt-2 text-xs text-muted-foreground">
                Negativo = posição short: o usuário vendeu mais do que comprou (ficou devendo tokens).
              </p>
            </>
          )}
        </CardContent>
      </Card>
    </main>
  );
}
