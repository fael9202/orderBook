"use client";

import { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { OrderBookTable } from "@/components/OrderBookTable";
import {
  fetchMarketBySlug,
  fetchOrderBook,
  createOrder,
  resetBookRasoDemo,
  type Market,
  type OrderBookResponse,
} from "@/lib/api";

const DEMO_SLUG = "book-raso-demo";
const DEPTH = 2; // mesmo tamanho que liquidez (2 por lado em 49¢/51¢)
const DELAY_MS = 2200;
const PHASE_DELAY_MS = 4000;
const BUY_YES_ONLY_COUNT = 2; // liquidez só em 50¢: 2 compradores YES consomem o ask

type Phase = "idle" | "phase0" | "phase1" | "phase2" | "done";

// Liquidez bid 49¢ / ask 51¢ (spread 2¢ para não auto-cruzar)
const PHASES: {
  id: Phase;
  label: string;
  orders: { outcome: "YES" | "NO"; price: number; side: "bid" | "ask" }[];
}[] = [
  {
    id: "phase0",
    label: "Fase 0 — NO (Buy NO 51¢ + Sell NO 49¢)",
    orders: [
      { outcome: "NO", price: 0.51, side: "bid" },
      { outcome: "NO", price: 0.49, side: "ask" },
    ],
  },
  {
    id: "phase1",
    label: "Fase 1 — BUY YES no ask 51¢ (2 × 2)",
    orders: [
      { outcome: "YES", price: 0.51, side: "bid" },
      { outcome: "YES", price: 0.51, side: "bid" },
    ],
  },
  {
    id: "phase2",
    label: "Fase 2 — SELL YES no bid 49¢ (2 × 2)",
    orders: [
      { outcome: "YES", price: 0.49, side: "ask" },
      { outcome: "YES", price: 0.49, side: "ask" },
    ],
  },
];

function roundTick(p: number) {
  return Math.round(p * 100) / 100;
}

export default function DemoBookRasoPage() {
  const [market, setMarket] = useState<Market | null>(null);
  const [book, setBook] = useState<OrderBookResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [buyYesOnlyStep, setBuyYesOnlyStep] = useState<number | null>(null); // 0..BUY_YES_ONLY_COUNT ou null
  const [phase, setPhase] = useState<Phase>("idle");
  const [step, setStep] = useState({ phaseIndex: 0, orderIndex: 0 });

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

  useEffect(() => {
    let cancelled = false;
    loadMarket().then((m) => {
      if (cancelled || !m) return;
      loadBook(m._id);
    });
    setLoading(false);
    return () => {
      cancelled = true;
    };
  }, [loadMarket, loadBook]);

  /** Cenário: muitas pessoas comprando só YES no ask 51¢. */
  const runBuyYesOnlyScenario = useCallback(async () => {
    if (!market || running) return;
    setRunning(true);
    setBuyYesOnlyStep(0);
    for (let i = 0; i < BUY_YES_ONLY_COUNT; i++) {
      setBuyYesOnlyStep(i + 1);
      try {
        await createOrder({
          marketId: market._id,
          outcome: "YES",
          side: "bid",
          type: "limit",
          price: roundTick(0.51),
          size: DEPTH,
          userId: `comprador-yes-${i + 1}`,
        });
      } catch (e) {
        console.error(e);
      }
      await new Promise((r) => setTimeout(r, DELAY_MS));
      await loadBook(market._id);
    }
    setBuyYesOnlyStep(null);
    setRunning(false);
  }, [market, running, loadBook]);

  const runScenario = useCallback(async () => {
    if (!market || running) return;
    setRunning(true);
    setBuyYesOnlyStep(null);
    setPhase("phase0");
    setStep({ phaseIndex: 0, orderIndex: 0 });

    for (let pIdx = 0; pIdx < PHASES.length; pIdx++) {
      const ph = PHASES[pIdx];
      setPhase(ph.id);
      for (let oIdx = 0; oIdx < ph.orders.length; oIdx++) {
        setStep({ phaseIndex: pIdx, orderIndex: oIdx });
        const { outcome, price, side } = ph.orders[oIdx];
        try {
          await createOrder({
            marketId: market._id,
            outcome,
            side,
            type: "limit",
            price: roundTick(price),
            size: DEPTH,
            userId: "demo-runner",
          });
        } catch (e) {
          console.error(e);
        }
        await new Promise((r) => setTimeout(r, DELAY_MS));
        await loadBook(market._id);
      }
      if (pIdx < PHASES.length - 1) {
        await new Promise((r) => setTimeout(r, PHASE_DELAY_MS));
        await loadBook(market._id);
      }
    }

    setPhase("done");
    setStep({ phaseIndex: PHASES.length - 1, orderIndex: PHASES[PHASES.length - 1]?.orders.length ?? 0 });
    await loadBook(market._id);
    setRunning(false);
  }, [market, running, loadBook]);

  const placeBuyYes = useCallback(async () => {
    if (!market || !book) return;
    try {
      await createOrder({
        marketId: market._id,
        outcome: "YES",
        side: "bid",
        type: "market",
        size: Math.min(2, book.asks[0]?.size ?? 2),
        userId: "demo-manual",
      });
      await new Promise((r) => setTimeout(r, 1500));
      await loadBook(market._id);
    } catch (e) {
      console.error(e);
    }
  }, [market, book, loadBook]);

  const placeBuyNo = useCallback(async () => {
    if (!market || !book) return;
    try {
      await createOrder({
        marketId: market._id,
        outcome: "NO",
        side: "bid",
        type: "market",
        size: 2,
        userId: "demo-manual",
      });
      await new Promise((r) => setTimeout(r, 1500));
      await loadBook(market._id);
    } catch (e) {
      console.error(e);
    }
  }, [market, book, loadBook]);

  const handleResetLiquidity = useCallback(async () => {
    if (!market || resetting) return;
    setResetting(true);
    try {
      await resetBookRasoDemo();
      await loadBook(market._id);
    } catch (e) {
      console.error(e);
    } finally {
      setResetting(false);
    }
  }, [market, loadBook, resetting]);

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
            <CardTitle>Demo: Book raso</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-destructive">{error}</p>
            <p className="mt-2 text-sm text-muted-foreground">
              Na raiz do repositório: <code className="rounded bg-muted px-1">bun run --cwd apps/api seed:shallow-demo</code>
            </p>
          </CardContent>
        </Card>
      </main>
    );
  }

  const currentPhase = phase !== "idle" && phase !== "done" ? PHASES.find((p) => p.id === phase) : null;
  const stepLabel =
    currentPhase && step.phaseIndex < PHASES.length
      ? `${currentPhase.label} — ordem ${step.orderIndex + 1}/${currentPhase.orders.length}`
      : phase === "done"
        ? "Concluído."
        : null;

  return (
    <main className="container mx-auto max-w-5xl p-6">
      <Link href="/" className="mb-4 inline-block text-sm text-muted-foreground hover:text-foreground">
        ← Voltar aos mercados
      </Link>
      <div className="mb-6 flex flex-wrap items-center gap-4">
        <h1 className="text-2xl font-semibold">Demo: Book raso (microestrutura)</h1>
        <Link
          href={`/markets/${market.slug}`}
          className="text-sm text-muted-foreground underline hover:text-foreground"
        >
          Ver mercado completo
        </Link>
      </div>

      <Card className="mb-6 border-amber-500/50 bg-amber-500/5">
        <CardHeader>
          <CardTitle className="text-lg">Cenário passo a passo</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          <p className="text-sm text-muted-foreground">
            Liquidez bid 49¢ / ask 51¢ (2 por lado, spread 2¢). Sequência YES e NO.
          </p>
          <Button onClick={runScenario} disabled={running}>
            {running && buyYesOnlyStep === null ? "Executando…" : "Executar cenário"}
          </Button>
          {stepLabel && (
            <p className="text-sm font-medium text-foreground">{stepLabel}</p>
          )}
        </CardContent>
      </Card>

      <Card className="mb-6 border-green-500/30 bg-green-500/5">
        <CardHeader>
          <CardTitle className="text-lg">Cenário: só compradores YES</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          <p className="text-sm text-muted-foreground">
            Duas compras YES no ask 51¢. Consome o ask.
          </p>
          <Button
            variant="default"
            className="bg-green-600 hover:bg-green-700"
            onClick={runBuyYesOnlyScenario}
            disabled={running || !book?.asks?.length}
          >
            {buyYesOnlyStep != null
              ? `Comprador YES ${buyYesOnlyStep}/${BUY_YES_ONLY_COUNT}…`
              : "Executar: muitas compras YES"}
          </Button>
        </CardContent>
      </Card>

      <Card className="mb-6">
        <CardHeader>
          <CardTitle className="text-lg">Ordem manual</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-3">
          <Button variant="default" onClick={placeBuyYes} disabled={running || !book?.asks?.length}>
            Buy YES
          </Button>
          <Button variant="secondary" onClick={placeBuyNo} disabled={running}>
            Buy NO
          </Button>
          <span className="text-sm text-muted-foreground">
            Buy YES = compra ao melhor ask. Buy NO = compra NO ao melhor preço (market).
          </span>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between space-y-0">
          <CardTitle className="text-lg">Order Book — {market.question}</CardTitle>
          <Button
            variant="outline"
            size="sm"
            onClick={handleResetLiquidity}
            disabled={resetting || running}
          >
            {resetting ? "Resetando…" : "Resetar liquidez"}
          </Button>
        </CardHeader>
        <CardContent>
          {book ? (
            <OrderBookTable book={book} />
          ) : (
            <p className="text-sm text-muted-foreground">Carregando book...</p>
          )}
          {book && book.bids.length === 0 && book.asks.length === 0 && (
            <p className="mt-2 text-sm text-muted-foreground">
              Book vazio. Clique em &quot;Resetar liquidez&quot; para recriar (bid 49¢, ask 51¢).
            </p>
          )}
        </CardContent>
      </Card>
    </main>
  );
}
