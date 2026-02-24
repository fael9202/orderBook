"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { createOrder } from "@/lib/api";

interface PlaceOrderFormProps {
  marketId: string;
  minOrderSize: number;
  /** Preço implícito YES (token A); usado como sugestão para limit. */
  impliedPriceYes?: number;
  userId?: string;
  onSuccess?: () => void;
}

export function PlaceOrderForm({
  marketId,
  minOrderSize,
  impliedPriceYes = 0.5,
  userId = "anonymous",
  onSuccess,
}: PlaceOrderFormProps) {
  const [outcome, setOutcome] = useState<"YES" | "NO">("YES");
  const [side, setSide] = useState<"bid" | "ask">("bid");
  const [type, setType] = useState<"limit" | "market">("limit");
  const suggestedYes = Number((impliedPriceYes ?? 0.5).toFixed(2));
  const suggestedNo = Number((1 - suggestedYes).toFixed(2));
  const imposedPrice = outcome === "YES" ? suggestedYes : suggestedNo;
  const minValueUsd = minOrderSize * imposedPrice;
  const [valueUsd, setValueUsd] = useState(String(minValueUsd.toFixed(2)));
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const valueUsdNum = Number(valueUsd) || 0;
  const sizeFromValue = imposedPrice > 0 ? valueUsdNum / imposedPrice : 0;
  const sizeRounded = Math.round(sizeFromValue * 100) / 100;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!valueUsdNum || valueUsdNum <= 0) {
      setError("Informe o valor em US$.");
      return;
    }
    if (sizeRounded < minOrderSize) {
      const formatUsd = (v: number) =>
        new Intl.NumberFormat("pt-BR", { style: "currency", currency: "USD", minimumFractionDigits: 2 }).format(v);
      setError(`Valor mínimo: ${formatUsd(minValueUsd)} (${minOrderSize} tokens)`);
      return;
    }
    setLoading(true);
    try {
      await createOrder({
        marketId,
        outcome,
        side,
        type,
        size: sizeRounded,
        userId,
        ...(type === "limit" && { price: imposedPrice }),
      });
      setValueUsd(String(minValueUsd.toFixed(2)));
      onSuccess?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao criar ordem");
    } finally {
      setLoading(false);
    }
  }

  const imposedPct = Math.round(imposedPrice * 100);

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {error && <p className="text-sm text-destructive">{error}</p>}
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="mb-1 block text-sm font-medium">Outcome (token)</label>
          <Select value={outcome} onValueChange={(v) => setOutcome(v as "YES" | "NO")}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="YES">YES (A)</SelectItem>
              <SelectItem value="NO">NO (A&apos;)</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div>
          <label className="mb-1 block text-sm font-medium">Lado</label>
          <Select value={side} onValueChange={(v) => setSide(v as "bid" | "ask")}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="bid">Comprar (bid)</SelectItem>
              <SelectItem value="ask">Vender (ask)</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="mb-1 block text-sm font-medium">Tipo</label>
          <Select value={type} onValueChange={(v) => setType(v as "limit" | "market")}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="limit">Limit</SelectItem>
              <SelectItem value="market">Market</SelectItem>
            </SelectContent>
          </Select>
        </div>
        {type === "limit" && (
          <div>
            <label className="mb-1 block text-sm font-medium">Preço (imposto pelo sistema)</label>
            <div className="flex h-10 w-full items-center rounded-md border border-input bg-muted/50 px-3 py-2 text-sm font-medium">
              {imposedPrice.toFixed(2)} ({imposedPct}%)
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              {outcome === "YES" ? "Preço token A (YES)." : "Preço token A' (NO)."}
            </p>
          </div>
        )}
      </div>
      <div>
        <label className="mb-1 block text-sm font-medium">
          {side === "bid" ? "Valor a pagar (US$)" : "Valor a receber (US$)"}
        </label>
        <Input
          type="number"
          step="0.01"
          min={minValueUsd}
          value={valueUsd}
          onChange={(e) => setValueUsd(e.target.value)}
          placeholder={minValueUsd.toFixed(2)}
          required
        />
        <p className="mt-1 text-xs text-muted-foreground">
          Mínimo {new Intl.NumberFormat("pt-BR", { style: "currency", currency: "USD", minimumFractionDigits: 2 }).format(minValueUsd)} ({minOrderSize} tokens)
        </p>
      </div>
      {valueUsdNum >= minValueUsd && sizeRounded >= minOrderSize && (
        <div className="rounded-lg border border-primary/30 bg-primary/5 p-3 text-sm">
          <p className="font-medium text-foreground">Resumo da ordem</p>
          {side === "bid" ? (
            <p className="mt-1 text-muted-foreground">
              Você paga {new Intl.NumberFormat("pt-BR", { style: "currency", currency: "USD", minimumFractionDigits: 2 }).format(valueUsdNum)} e recebe <strong>{sizeRounded.toFixed(2)}</strong> tokens {outcome}.
            </p>
          ) : (
            <p className="mt-1 text-muted-foreground">
              Você entrega <strong>{sizeRounded.toFixed(2)}</strong> tokens {outcome} e recebe {new Intl.NumberFormat("pt-BR", { style: "currency", currency: "USD", minimumFractionDigits: 2 }).format(valueUsdNum)}.
            </p>
          )}
        </div>
      )}
      <Button type="submit" disabled={loading}>
        {loading ? "Enviando…" : "Colocar ordem"}
      </Button>
    </form>
  );
}
