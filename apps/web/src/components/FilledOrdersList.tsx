"use client";

import { useState, useEffect } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { fetchOrders, type Order } from "@/lib/api";

function formatDate(iso: string): string {
  return new Date(iso).toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

function formatUsd(value: number): string {
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}

export function FilledOrdersList({
  marketId,
  userId,
  refreshTrigger,
}: {
  marketId: string;
  userId: string;
  refreshTrigger?: number;
}) {
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      try {
        const filled = await fetchOrders({ marketId, userId, status: "filled" });
        const partial = await fetchOrders({ marketId, userId, status: "partial" });
        const withFill = [...filled, ...partial].filter((o) => o.filled > 0);
        withFill.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
        if (!cancelled) setOrders(withFill);
      } catch {
        if (!cancelled) setOrders([]);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, [marketId, userId, refreshTrigger]);

  const totalYes = orders
    .filter((o) => o.outcome === "YES" && o.side === "bid")
    .reduce((s, o) => s + o.filled, 0)
    - orders
        .filter((o) => o.outcome === "YES" && o.side === "ask")
        .reduce((s, o) => s + o.filled, 0);
  const totalNo = orders
    .filter((o) => o.outcome === "NO" && o.side === "bid")
    .reduce((s, o) => s + o.filled, 0)
    - orders
        .filter((o) => o.outcome === "NO" && o.side === "ask")
        .reduce((s, o) => s + o.filled, 0);

  if (loading) return <p className="text-sm text-muted-foreground">Carregando…</p>;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">Ordens preenchidas (tokens recebidos)</CardTitle>
      </CardHeader>
      <CardContent>
        {orders.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nenhuma ordem preenchida ainda.</p>
        ) : (
          <>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Tipo</TableHead>
                  <TableHead>Token</TableHead>
                  <TableHead className="text-right">Preço</TableHead>
                  <TableHead className="text-right">Preenchido</TableHead>
                  <TableHead className="text-right">Tokens recebidos</TableHead>
                  <TableHead className="text-right">Valor</TableHead>
                  <TableHead>Data</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {orders.map((o) => {
                  const isBid = o.side === "bid";
                  const tokensLabel = isBid
                    ? `${o.filled.toFixed(2)} ${o.outcome}`
                    : `${o.filled.toFixed(2)} ${o.outcome} → USDC`;
                  const value = o.filled * o.price;
                  return (
                    <TableRow key={o._id}>
                      <TableCell className="font-medium">{isBid ? "Compra" : "Venda"}</TableCell>
                      <TableCell>{o.outcome}</TableCell>
                      <TableCell className="text-right">{(o.price * 100).toFixed(0)}%</TableCell>
                      <TableCell className="text-right">{o.filled.toFixed(2)}</TableCell>
                      <TableCell className="text-right">{tokensLabel}</TableCell>
                      <TableCell className="text-right">{formatUsd(value)}</TableCell>
                      <TableCell className="text-muted-foreground text-xs">
                        {formatDate(o.createdAt)}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
            <div className="mt-3 rounded border bg-muted/30 p-2 text-sm">
              <span className="font-medium">Saldo líquido de tokens (este mercado): </span>
              <span>{totalYes >= 0 ? `+${totalYes.toFixed(2)} YES` : `${totalYes.toFixed(2)} YES`}</span>
              <span className="mx-2">|</span>
              <span>{totalNo >= 0 ? `+${totalNo.toFixed(2)} NO` : `${totalNo.toFixed(2)} NO`}</span>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}
