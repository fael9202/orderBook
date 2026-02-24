import Link from "next/link";
import { fetchMarkets, fetchMidpoint } from "@/lib/api";
import { MarketCard } from "@/components/MarketCard";

export const revalidate = 5;

export default async function HomePage() {
  const markets = await fetchMarkets();
  const withMidpoint = await Promise.all(
    markets.map(async (m) => {
      const mid = await fetchMidpoint(m._id).catch(() => ({ mid: 0.5, impliedPriceYes: 0.5 }));
      return { ...m, midpoint: mid.impliedPriceYes ?? mid.mid ?? 0.5 };
    })
  );

  return (
    <main className="container mx-auto max-w-4xl p-6">
      <div className="mb-6 flex flex-wrap items-center gap-4">
        <h1 className="text-2xl font-bold">Mercados</h1>
        <Link
          href="/demo/book-raso"
          className="text-sm text-muted-foreground underline hover:text-foreground"
        >
          Demo: Book raso (microestrutura)
        </Link>
        <Link
          href="/demo/5-usuarios"
          className="text-sm text-muted-foreground underline hover:text-foreground"
        >
          Demo: 5 usuários sem liquidez
        </Link>
        <Link
          href="/demo/futebol"
          className="text-sm text-muted-foreground underline hover:text-foreground"
        >
          Demo: Jogo de futebol (resolver e pagar)
        </Link>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        {withMidpoint.map((market) => (
          <MarketCard key={market._id} market={market} midpoint={market.midpoint} />
        ))}
      </div>
      {markets.length === 0 && (
        <p className="text-muted-foreground">Nenhum mercado criado. Use a API ou o seed para criar mercados.</p>
      )}
    </main>
  );
}
