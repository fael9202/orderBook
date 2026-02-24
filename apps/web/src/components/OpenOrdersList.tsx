"use client";

import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { fetchOrders, cancelOrder, type Order } from "@/lib/api";

function segundosAtras(createdAt: string): number {
  const created = new Date(createdAt).getTime();
  return Math.max(0, Math.floor((Date.now() - created) / 1000));
}

export function OpenOrdersList({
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
  const [, setTick] = useState(0);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      try {
        const list = await fetchOrders({ marketId, userId, status: "open" });
        const partial = await fetchOrders({ marketId, userId, status: "partial" });
        if (!cancelled) setOrders([...list, ...partial]);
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

  useEffect(() => {
    if (orders.length === 0) return;
    const interval = setInterval(() => setTick((t) => t + 1), 1000);
    return () => clearInterval(interval);
  }, [orders.length]);

  async function handleCancel(orderId: string) {
    try {
      await cancelOrder(orderId);
      setOrders((prev) => prev.filter((o) => o._id !== orderId));
    } catch (e) {
      console.error(e);
    }
  }

  if (loading) return <p className="text-sm text-muted-foreground">Carregando ordens…</p>;
  if (orders.length === 0) return <p className="text-sm text-muted-foreground">Nenhuma ordem aberta.</p>;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">Suas ordens abertas</CardTitle>
      </CardHeader>
      <CardContent>
        <ul className="space-y-2">
          {orders.map((o) => (
            <li
              key={o._id}
              className="flex flex-wrap items-center justify-between gap-2 rounded border p-2 text-sm"
            >
              <span>
                {o.side === "bid" ? "Compra" : "Venda"} {o.outcome} @ {(o.price * 100).toFixed(0)}% — {o.size - o.filled} restante
                {o.createdAt && (
                  <span className="ml-2 text-muted-foreground">
                    (há {segundosAtras(o.createdAt)} s)
                  </span>
                )}
              </span>
              <Button variant="destructive" size="sm" onClick={() => handleCancel(o._id)}>
                Cancelar
              </Button>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}
