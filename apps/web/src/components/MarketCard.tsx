import Link from "next/link";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { Market } from "@/lib/api";

export function MarketCard({ market, midpoint }: { market: Market; midpoint: number }) {
  return (
    <Link href={`/markets/${market.slug}`}>
      <Card className="transition-colors hover:bg-muted/50">
        <CardHeader className="pb-2">
          <CardTitle className="line-clamp-2 text-base">{market.question}</CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground">
            Preço atual (YES): <span className="font-medium text-foreground">{Math.round(midpoint * 100)}%</span>
          </p>
          <p className="mt-1 text-xs text-muted-foreground">{market.slug}</p>
        </CardContent>
      </Card>
    </Link>
  );
}
