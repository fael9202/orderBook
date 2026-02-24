"use client";

import { useState, useEffect, useCallback } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { OrderBookTable } from "@/components/OrderBookTable";
import { PlaceOrderForm } from "@/components/PlaceOrderForm";
import { OpenOrdersList } from "@/components/OpenOrdersList";
import { FilledOrdersList } from "@/components/FilledOrdersList";
import { MarketTradesList } from "@/components/MarketTradesList";
import { fetchOrderBook, type Market } from "@/lib/api";

const POLL_MS = 3000;

const USERS = [
  { id: "user-1", label: "Usuário 1" },
  { id: "user-2", label: "Usuário 2" },
  { id: "user-3", label: "Usuário 3" },
  { id: "user-4", label: "Usuário 4" },
  { id: "user-5", label: "Usuário 5" },
] as const;

export function OrderBookSection({ market }: { market: Market }) {
  const [book, setBook] = useState<Awaited<ReturnType<typeof fetchOrderBook>> | null>(null);
  const [refresh, setRefresh] = useState(0);
  const [userId, setUserId] = useState<string>(USERS[0].id);

  const load = useCallback(async () => {
    try {
      const b = await fetchOrderBook(market._id);
      setBook(b);
    } catch (e) {
      console.error(e);
    }
  }, [market._id]);

  useEffect(() => {
    load();
    const t = setInterval(load, POLL_MS);
    return () => clearInterval(t);
  }, [load]);

  return (
    <>
      <div className="space-y-4">
        <div className="flex items-center gap-4">
          <label className="text-sm font-medium">Usuário</label>
          <Select value={userId} onValueChange={setUserId}>
            <SelectTrigger className="w-[180px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {USERS.map((u) => (
                <SelectItem key={u.id} value={u.id}>
                  {u.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="space-y-4">
            <Card>
              <CardHeader>
                <CardTitle className="text-lg">Order Book</CardTitle>
              </CardHeader>
              <CardContent>
                {book ? (
                  <OrderBookTable book={book} />
                ) : (
                  <p className="text-sm text-muted-foreground">Carregando...</p>
                )}
              </CardContent>
            </Card>
            <OpenOrdersList marketId={market._id} userId={userId} refreshTrigger={refresh} />
            <FilledOrdersList marketId={market._id} userId={userId} refreshTrigger={refresh} />
            <MarketTradesList marketId={market._id} refreshTrigger={refresh} />
          </div>
          <div>
            <Card>
              <CardHeader>
                <CardTitle className="text-lg">Colocar ordem</CardTitle>
              </CardHeader>
              <CardContent>
                <PlaceOrderForm
                  marketId={market._id}
                  minOrderSize={market.minOrderSize ?? 1}
                  impliedPriceYes={book?.impliedPriceYes ?? 0.5}
                  userId={userId}
                  onSuccess={() => {
                    setRefresh((r) => r + 1);
                    load();
                    setTimeout(load, 1500);
                    setTimeout(load, 3500);
                  }}
                />
              </CardContent>
            </Card>
          </div>
        </div>
      </div>
    </>
  );
}
