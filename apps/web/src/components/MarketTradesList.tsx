"use client";

import { useState, useEffect, useCallback } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { fetchTrades, type Trade } from "@/lib/api";

const POLL_MS = 3000;

function formatDate(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

export function MarketTradesList({ marketId, refreshTrigger }: { marketId: string; refreshTrigger?: number }) {
  const [trades, setTrades] = useState<Trade[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    try {
      const list = await fetchTrades(marketId);
      setTrades(list);
    } catch (e) {
      console.error(e);
      setTrades([]);
    } finally {
      setLoading(false);
    }
  }, [marketId]);

  useEffect(() => {
    setLoading(true);
    load();
    const t = setInterval(load, POLL_MS);
    return () => clearInterval(t);
  }, [load, refreshTrigger]);

  if (loading && trades.length === 0) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Trades do mercado</CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground">Carregando...</p>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">Trades do mercado</CardTitle>
      </CardHeader>
      <CardContent>
        {trades.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nenhum trade ainda.</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Tipo</TableHead>
                <TableHead>Lado</TableHead>
                <TableHead className="text-right">Preço</TableHead>
                <TableHead className="text-right">Size</TableHead>
                <TableHead className="text-right">Fee</TableHead>
                <TableHead>Data</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {trades.map((t) => (
                <TableRow key={t._id}>
                  <TableCell className="font-medium">{t.matchType}</TableCell>
                  <TableCell>{t.takerSide === "bid" ? "Compra" : "Venda"}</TableCell>
                  <TableCell className="text-right">{(t.price * 100).toFixed(0)}%</TableCell>
                  <TableCell className="text-right">{t.size.toFixed(2)}</TableCell>
                  <TableCell className="text-right text-muted-foreground">
                    {t.feeAmount != null && t.feeAmount > 0 ? `${t.feeAmount.toFixed(4)} ${t.feeAsset ?? ""}` : "—"}
                  </TableCell>
                  <TableCell className="text-muted-foreground text-xs">{formatDate(t.createdAt)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  );
}
