"use client";

import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { OrderBookResponse } from "@/lib/api";

interface OrderBookTableProps {
  book: OrderBookResponse;
}

function formatCents(price: number): string {
  const cents = Math.round(price * 100);
  return `${cents}¢`;
}

function formatUsd(value: number): string {
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}

/**
 * Order Book no estilo Polymarket: um token (YES).
 * Verde = Bids (maior preço que compradores pagam por YES).
 * Vermelho = Asks (menor preço que vendedores aceitam por YES).
 * Spread = gap entre melhor bid e melhor ask.
 */
export function OrderBookTable({ book }: OrderBookTableProps) {
  const bestBid = book.bids[0]?.price ?? 0;
  const bestAsk = book.asks[0]?.price ?? 1;
  const spread = bestAsk > bestBid ? bestAsk - bestBid : 0;
  const last = book.impliedPriceYes ?? 0.5;

  return (
    <div className="space-y-4">
      <div className="flex gap-4 text-sm">
        <span className="text-muted-foreground">
          Last: <span className="font-medium text-foreground">{formatCents(last)}</span>
        </span>
        <span className="text-muted-foreground">
          Spread: <span className="font-medium text-foreground">{formatCents(spread)}</span>
        </span>
      </div>
      <div className="space-y-2">
        <p className="text-xs font-medium text-muted-foreground">
          Bids — maior preço que compradores pagam por YES
        </p>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Price</TableHead>
              <TableHead className="text-right">Shares</TableHead>
              <TableHead className="text-right">Total</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {book.bids.length === 0 ? (
              <TableRow>
                <TableCell colSpan={3} className="text-center text-muted-foreground text-sm">
                  —
                </TableCell>
              </TableRow>
            ) : (
              book.bids.map((level, i) => (
                <TableRow key={i}>
                  <TableCell className="text-green-600 dark:text-green-400">
                    {formatCents(level.price)}
                  </TableCell>
                  <TableCell className="text-right">
                    {level.size.toLocaleString("pt-BR", {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    })}
                  </TableCell>
                  <TableCell className="text-right">
                    {formatUsd(level.price * level.size)}
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>
      <div className="space-y-2">
        <p className="text-xs font-medium text-muted-foreground">
          Asks — menor preço que vendedores aceitam por YES
        </p>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Price</TableHead>
              <TableHead className="text-right">Shares</TableHead>
              <TableHead className="text-right">Total</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {book.asks.length === 0 ? (
              <TableRow>
                <TableCell colSpan={3} className="text-center text-muted-foreground text-sm">
                  —
                </TableCell>
              </TableRow>
            ) : (
              book.asks.map((level, i) => (
                <TableRow key={i}>
                  <TableCell className="text-red-600 dark:text-red-400">
                    {formatCents(level.price)}
                  </TableCell>
                  <TableCell className="text-right">
                    {level.size.toLocaleString("pt-BR", {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    })}
                  </TableCell>
                  <TableCell className="text-right">
                    {formatUsd(level.price * level.size)}
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
