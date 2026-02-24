"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import Link from "next/link";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { OrderBookTable } from "@/components/OrderBookTable";
import {
  fetchMarketBySlug,
  fetchOrderBook,
  fetchPayouts,
  resolveMarket,
  createOrder,
  resetFutebolDemo,
  fetchTradesWithUsers,
  type Market,
  type OrderBookResponse,
  type PayoutRow,
} from "@/lib/api";

type LogEntry =
  | { type: "aposta"; userId: string; outcome: "YES" | "NO"; size: number; at: number }
  | { type: "trade"; takerUserId: string; makerUserId: string; outcome: "YES" | "NO"; size: number; price: number; at: number; tradeId: string };

const SLUG = "futebol-demo";

/** Simulação realista: muitas pessoas, apostas aos poucos (delay entre ordens), como numa partida. YES = Time A, NO = Time B. */
const CENARIO_TORCEDORES: { userId: string; outcome: "YES" | "NO"; side: "bid"; price: number; size: number }[] = [
  { userId: "Maria (Time A)", outcome: "YES", side: "bid", price: 0.51, size: 4 },
  { userId: "João (Time B)", outcome: "NO", side: "bid", price: 0.51, size: 3 },
  { userId: "Pedro (Time A)", outcome: "YES", side: "bid", price: 0.51, size: 6 },
  { userId: "Ana (Time B)", outcome: "NO", side: "bid", price: 0.51, size: 5 },
  { userId: "Lucas (Time A)", outcome: "YES", side: "bid", price: 0.51, size: 2 },
  { userId: "Carla (Time B)", outcome: "NO", side: "bid", price: 0.51, size: 8 },
  { userId: "Rafael (Time A)", outcome: "YES", side: "bid", price: 0.51, size: 5 },
  { userId: "Julia (Time B)", outcome: "NO", side: "bid", price: 0.51, size: 4 },
  { userId: "Fernanda (Time A)", outcome: "YES", side: "bid", price: 0.51, size: 10 },
  { userId: "Bruno (Time B)", outcome: "NO", side: "bid", price: 0.51, size: 6 },
  { userId: "Gabriel (Time A)", outcome: "YES", side: "bid", price: 0.51, size: 3 },
  { userId: "Larissa (Time B)", outcome: "NO", side: "bid", price: 0.51, size: 7 },
  { userId: "Diego (Time A)", outcome: "YES", side: "bid", price: 0.51, size: 8 },
  { userId: "Camila (Time B)", outcome: "NO", side: "bid", price: 0.51, size: 2 },
  { userId: "Thiago (Time A)", outcome: "YES", side: "bid", price: 0.51, size: 5 },
  { userId: "Mariana (Time B)", outcome: "NO", side: "bid", price: 0.51, size: 4 },
  { userId: "Felipe (Time A)", outcome: "YES", side: "bid", price: 0.51, size: 6 },
  { userId: "Beatriz (Time B)", outcome: "NO", side: "bid", price: 0.51, size: 9 },
  { userId: "Rodrigo (Time A)", outcome: "YES", side: "bid", price: 0.51, size: 3 },
  { userId: "Isabela (Time B)", outcome: "NO", side: "bid", price: 0.51, size: 5 },
  { userId: "Gustavo (Time A)", outcome: "YES", side: "bid", price: 0.51, size: 7 },
  { userId: "Amanda (Time B)", outcome: "NO", side: "bid", price: 0.51, size: 3 },
  { userId: "Leonardo (Time A)", outcome: "YES", side: "bid", price: 0.51, size: 4 },
  { userId: "Patricia (Time B)", outcome: "NO", side: "bid", price: 0.51, size: 6 },
  { userId: "Daniel (Time A)", outcome: "YES", side: "bid", price: 0.51, size: 2 },
  { userId: "Renata (Time B)", outcome: "NO", side: "bid", price: 0.51, size: 4 },
  { userId: "Marcos (Time A)", outcome: "YES", side: "bid", price: 0.51, size: 9 },
  { userId: "Sandra (Time B)", outcome: "NO", side: "bid", price: 0.51, size: 2 },
  { userId: "André (Time A)", outcome: "YES", side: "bid", price: 0.51, size: 5 },
  { userId: "Claudia (Time B)", outcome: "NO", side: "bid", price: 0.51, size: 7 },
  { userId: "Ricardo (Time A)", outcome: "YES", side: "bid", price: 0.51, size: 3 },
  { userId: "Tatiana (Time B)", outcome: "NO", side: "bid", price: 0.51, size: 5 },
  { userId: "Eduardo (Time A)", outcome: "YES", side: "bid", price: 0.51, size: 6 },
  { userId: "Fernando (Time B)", outcome: "NO", side: "bid", price: 0.51, size: 4 },
  { userId: "Paulo (Time A)", outcome: "YES", side: "bid", price: 0.51, size: 4 },
  { userId: "Aline (Time B)", outcome: "NO", side: "bid", price: 0.51, size: 3 },
  { userId: "Roberto (Time A)", outcome: "YES", side: "bid", price: 0.51, size: 7 },
  { userId: "Cristina (Time B)", outcome: "NO", side: "bid", price: 0.51, size: 6 },
  { userId: "Vinicius (Time A)", outcome: "YES", side: "bid", price: 0.51, size: 2 },
  { userId: "Luciana (Time B)", outcome: "NO", side: "bid", price: 0.51, size: 8 },
  { userId: "Marcelo (Time A)", outcome: "YES", side: "bid", price: 0.51, size: 5 },
  { userId: "Adriana (Time B)", outcome: "NO", side: "bid", price: 0.51, size: 2 },
  { userId: "Henrique (Time A)", outcome: "YES", side: "bid", price: 0.51, size: 6 },
  { userId: "Priscila (Time B)", outcome: "NO", side: "bid", price: 0.51, size: 5 },
  { userId: "Caio (Time A)", outcome: "YES", side: "bid", price: 0.51, size: 3 },
  { userId: "Simone (Time B)", outcome: "NO", side: "bid", price: 0.51, size: 4 },
  { userId: "Igor (Time A)", outcome: "YES", side: "bid", price: 0.51, size: 4 },
  { userId: "Denise (Time B)", outcome: "NO", side: "bid", price: 0.51, size: 6 },
  { userId: "Renan (Time A)", outcome: "YES", side: "bid", price: 0.51, size: 8 },
  { userId: "Helena (Time B)", outcome: "NO", side: "bid", price: 0.51, size: 3 },
  { userId: "Bruno A. (Time A)", outcome: "YES", side: "bid", price: 0.51, size: 2 },
  { userId: "Otávio (Time B)", outcome: "NO", side: "bid", price: 0.51, size: 5 },
  { userId: "Natalia (Time A)", outcome: "YES", side: "bid", price: 0.51, size: 5 },
  { userId: "Wellington (Time B)", outcome: "NO", side: "bid", price: 0.51, size: 4 },
  { userId: "Carolina (Time A)", outcome: "YES", side: "bid", price: 0.51, size: 3 },
  { userId: "Fábio (Time B)", outcome: "NO", side: "bid", price: 0.51, size: 7 },
];

/** Delay entre uma ordem e outra (ms) — simula apostas chegando aos poucos durante a partida. */
const DELAY_ENTRE_ORDENS_MS = 1400;
/** Após enviar todas, polling para atualizar a UI. */
const POLL_MS = 400;
const POLL_COUNT = 8;

function roundTick(p: number) {
  return Math.round(p * 100) / 100;
}

export default function DemoFutebolPage() {
  const [market, setMarket] = useState<Market | null>(null);
  const [book, setBook] = useState<OrderBookResponse | null>(null);
  const [resolutionOutcome, setResolutionOutcome] = useState<"YES" | "NO" | null>(null);
  const [payouts, setPayouts] = useState<PayoutRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [resolving, setResolving] = useState(false);
  const [simulating, setSimulating] = useState(false);
  const [simulandoStep, setSimulandoStep] = useState<number | null>(null);
  const [log, setLog] = useState<LogEntry[]>([]);
  const [loggedTradeIds, setLoggedTradeIds] = useState<Set<string>>(new Set());
  const loggedTradeIdsRef = useRef<Set<string>>(new Set());
  const [resetting, setResetting] = useState(false);

  const loadMarket = useCallback(async () => {
    try {
      setError(null);
      const m = await fetchMarketBySlug(SLUG);
      setMarket(m);
      if (m) {
        setResolutionOutcome((m as Market & { resolutionOutcome?: "YES" | "NO" | null }).resolutionOutcome ?? null);
      }
      return m;
    } catch (e) {
      setMarket(null);
      setError("Mercado não encontrado. Rode o seed: bun run --cwd apps/api seed");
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

  const loadPayouts = useCallback(async (marketId: string) => {
    try {
      const data = await fetchPayouts(marketId);
      setResolutionOutcome(data.resolutionOutcome);
      setPayouts(data.payouts ?? []);
    } catch (e) {
      console.error(e);
    }
  }, []);

  const refresh = useCallback(
    async (marketId: string) => {
      await loadMarket();
      await loadBook(marketId);
      await loadPayouts(marketId);
    },
    [loadMarket, loadBook, loadPayouts]
  );

  const refreshAndAppendTradesToLog = useCallback(
    async (marketId: string) => {
      await refresh(marketId);
      const trades = await fetchTradesWithUsers(marketId);
      const newEntries: LogEntry[] = [];
      const next = new Set(loggedTradeIdsRef.current);
      for (const t of trades) {
        const id = String(t._id);
        if (next.has(id)) continue;
        next.add(id);
        newEntries.push({
          type: "trade",
          takerUserId: t.takerUserId,
          makerUserId: t.makerUserId,
          outcome: t.takerOutcome ?? "YES",
          size: t.size,
          price: t.price,
          at: Date.now(),
          tradeId: id,
        });
      }
      loggedTradeIdsRef.current = next;
      setLoggedTradeIds(next);
      if (newEntries.length > 0) setLog((l) => [...l, ...newEntries]);
    },
    [refresh]
  );

  const handleReset = useCallback(async () => {
    if (!market || resetting) return;
    setResetting(true);
    try {
      await resetFutebolDemo();
      setLog([]);
      const empty = new Set<string>();
      loggedTradeIdsRef.current = empty;
      setLoggedTradeIds(empty);
      await refresh(market._id);
    } catch (e) {
      console.error(e);
    } finally {
      setResetting(false);
    }
  }, [market, resetting, refresh]);

  useEffect(() => {
    let cancelled = false;
    loadMarket().then(async (m) => {
      if (cancelled || !m) return;
      loadBook(m._id);
      loadPayouts(m._id);
      const trades = await fetchTradesWithUsers(m._id).catch(() => []);
      const ids = new Set(trades.map((t) => String(t._id)));
      if (!cancelled) {
        loggedTradeIdsRef.current = ids;
        setLoggedTradeIds(ids);
      }
    });
    setLoading(false);
    return () => {
      cancelled = true;
    };
  }, [loadMarket, loadBook, loadPayouts]);

  const handleResolve = useCallback(
    async (outcome: "YES" | "NO") => {
      if (!market || resolving || market.status !== "active") return;
      setResolving(true);
      try {
        await resolveMarket(market._id, outcome);
        await refresh(market._id);
      } catch (e) {
        console.error(e);
      } finally {
        setResolving(false);
      }
    },
    [market, resolving, refresh]
  );

  const handleSimularTorcedores = useCallback(async () => {
    if (!market || simulating || market.status !== "active") return;
    setSimulating(true);
    try {
      for (let i = 0; i < CENARIO_TORCEDORES.length; i++) {
        setSimulandoStep(i + 1);
        const step = CENARIO_TORCEDORES[i];
        setLog((l) => [
          ...l,
          { type: "aposta", userId: step.userId, outcome: step.outcome, size: step.size, at: Date.now() },
        ]);
        await createOrder({
          marketId: market._id,
          outcome: step.outcome,
          side: step.side,
          type: "limit",
          price: roundTick(step.price),
          size: step.size,
          userId: step.userId,
        });
        await new Promise((r) => setTimeout(r, DELAY_ENTRE_ORDENS_MS));
        await refreshAndAppendTradesToLog(market._id);
      }
      setSimulandoStep(null);
      for (let i = 0; i < POLL_COUNT; i++) {
        await new Promise((r) => setTimeout(r, POLL_MS));
        await refreshAndAppendTradesToLog(market._id);
      }
    } catch (e) {
      console.error(e);
      setSimulandoStep(null);
    } finally {
      setSimulating(false);
    }
  }, [market, simulating, refreshAndAppendTradesToLog]);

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
            <CardTitle>Demo: Jogo de futebol</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-destructive">{error}</p>
          </CardContent>
        </Card>
      </main>
    );
  }

  const isResolved = market.status === "resolved" && resolutionOutcome;

  return (
    <main className="container mx-auto max-w-5xl p-6">
      <Link href="/" className="mb-4 inline-block text-sm text-muted-foreground hover:text-foreground">
        ← Voltar aos mercados
      </Link>
      <div className="mb-6 flex flex-wrap items-center gap-4">
        <h1 className="text-2xl font-semibold">Demo: Jogo de futebol (Time A vs Time B)</h1>
        <Link
          href={`/markets/${market.slug}`}
          className="text-sm text-muted-foreground underline hover:text-foreground"
        >
          Ver mercado completo
        </Link>
      </div>

      <Card className="mb-6 border-amber-500/30 bg-amber-500/5">
        <CardHeader>
          <CardTitle className="text-lg">Como funciona (estilo Polymarket)</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2 text-sm text-muted-foreground">
          <p>
            <strong>YES</strong> = Time A vence. <strong>NO</strong> = Time B vence. Cada token é um contrato: ao
            final do jogo, <strong>1 token vencedor = $1</strong> ao resgatar; o perdedor vale $0.
          </p>
          <p>
            Ex.: você comprou 2 shares de YES a 54¢. Se Time A ganhar, você resgata 2 × $1 = <strong>$2</strong> (lucro
            $2 − $1,08 = $0,92). Se Time B ganhar, seus tokens YES valem $0.
          </p>
        </CardContent>
      </Card>

      {market.status === "active" && (
        <Card className="mb-6 border-green-500/20 bg-green-500/5">
          <CardHeader>
            <CardTitle className="text-lg">Simular torcedores apostando</CardTitle>
            <p className="text-sm font-normal text-muted-foreground">
              {CENARIO_TORCEDORES.length} torcedores apostam aos poucos (~{DELAY_ENTRE_ORDENS_MS / 1000}s entre cada ordem), como numa partida. YES = Time A, NO = Time B. Resete o mercado para repor liquidez e limpar o log.
            </p>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-3">
            <Button onClick={handleSimularTorcedores} disabled={simulating}>
              {simulating
                ? `Apostas… ${simulandoStep ?? "-"}/${CENARIO_TORCEDORES.length}`
                : "Simular torcedores apostando"}
            </Button>
            <Button variant="outline" onClick={handleReset} disabled={resetting || simulating}>
              {resetting ? "Resetando…" : "Resetar mercado (zerar e repor liquidez)"}
            </Button>
          </CardContent>
        </Card>
      )}

      <Card className="mb-6">
        <CardHeader>
          <CardTitle className="text-lg">Log — apostas e trades</CardTitle>
          <p className="text-sm font-normal text-muted-foreground">
            Apostas enviadas e trades executados (ordem de X com ordem de Y).
          </p>
        </CardHeader>
        <CardContent>
          <div className="max-h-[320px] overflow-y-auto rounded-md border bg-muted/30 p-3 font-mono text-xs">
            {log.length === 0 ? (
              <p className="text-muted-foreground">Nenhuma entrada ainda. Resete o mercado e simule torcedores.</p>
            ) : (
              <ul className="space-y-1">
                {log.map((entry, i) =>
                  entry.type === "aposta" ? (
                    <li key={`aposta-${i}-${entry.at}`} className="text-foreground">
                      <span className="text-green-600 dark:text-green-400">Aposta</span> — {entry.userId} apostou{" "}
                      <strong>{entry.size}</strong> em <strong>{entry.outcome}</strong> (Time {entry.outcome === "YES" ? "A" : "B"})
                    </li>
                  ) : (
                    <li key={`trade-${entry.tradeId}`} className="text-foreground">
                      <span className="text-blue-600 dark:text-blue-400">Trade</span> — ordem de{" "}
                      <strong>{entry.takerUserId}</strong> com ordem de{" "}
                      <strong>{entry.makerUserId.startsWith("__") ? "liquidez" : entry.makerUserId}</strong>: compra de{" "}
                      <strong>{entry.size} {entry.outcome}</strong> a {Math.round(entry.price * 100)}¢
                    </li>
                  )
                )}
              </ul>
            )}
          </div>
        </CardContent>
      </Card>

      <div className="mb-6 grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">Order Book — {market.question}</CardTitle>
            {isResolved && (
              <p className="text-sm font-normal text-amber-600 dark:text-amber-400">
                Mercado resolvido: {resolutionOutcome === "YES" ? "Time A venceu" : "Time B venceu"}.
              </p>
            )}
          </CardHeader>
          <CardContent>
            {book ? (
              <OrderBookTable book={book} />
            ) : (
              <p className="text-sm text-muted-foreground">Carregando book...</p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-lg">
              {isResolved ? "Pagamento ao resgatar (1 token vencedor = $1)" : "Posições (torcedores apostando)"}
            </CardTitle>
          </CardHeader>
          <CardContent>
            {payouts.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                Nenhuma posição ainda. Aposte no mercado e depois finalize o jogo para ver quem recebe quanto.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b">
                      <th className="text-left py-2 font-medium">Usuário</th>
                      <th className="text-right py-2 font-medium">YES (Time A)</th>
                      <th className="text-right py-2 font-medium">NO (Time B)</th>
                      {isResolved && (
                        <th className="text-right py-2 font-medium">Recebe (USD)</th>
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    {payouts.map((p) => (
                      <tr key={p.userId} className="border-b">
                        <td className="py-2">{p.userId}</td>
                        <td className="text-right py-2">{p.yesShares}</td>
                        <td className="text-right py-2">{p.noShares}</td>
                        {isResolved && (
                          <td className="text-right py-2 font-medium">
                            ${p.payoutUsd.toFixed(2)}
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {market.status === "active" && (
        <Card className="border-red-500/20">
          <CardHeader>
            <CardTitle className="text-lg">Finalizar jogo (resolver mercado)</CardTitle>
            <p className="text-sm font-normal text-muted-foreground">
              Ao resolver, quem tem tokens do lado vencedor resgata $1 por token; o outro lado vale $0.
            </p>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-3">
            <Button
              onClick={() => handleResolve("YES")}
              disabled={resolving}
              variant="default"
            >
              {resolving ? "Resolvendo…" : "Time A vence (YES)"}
            </Button>
            <Button
              onClick={() => handleResolve("NO")}
              disabled={resolving}
              variant="secondary"
            >
              {resolving ? "Resolvendo…" : "Time B vence (NO)"}
            </Button>
          </CardContent>
        </Card>
      )}
    </main>
  );
}
