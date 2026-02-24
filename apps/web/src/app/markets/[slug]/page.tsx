import Link from "next/link";
import { notFound } from "next/navigation";
import { fetchMarketBySlug } from "@/lib/api";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { OrderBookSection } from "./OrderBookSection";

export const revalidate = 0;

export default async function MarketPage({ params }: { params: { slug: string } }) {
  const market = await fetchMarketBySlug(params.slug);
  if (!market) notFound();

  return (
    <main className="container mx-auto max-w-5xl p-6">
      <Link href="/" className="mb-4 inline-block text-sm text-muted-foreground hover:text-foreground">
        ← Voltar aos mercados
      </Link>
      <Card className="mb-6">
        <CardHeader>
          <CardTitle>{market.question}</CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground">Slug: {market.slug}</p>
        </CardContent>
      </Card>
      <OrderBookSection market={market} />
    </main>
  );
}
