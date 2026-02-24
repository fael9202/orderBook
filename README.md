# Orderbook — Mercado Preditivo (YES/NO)

Sistema de orderbook para mercados preditivos com dois lados (YES e NO). Backend em **Bun + Hono**, persistência em **MongoDB (Mongoose)**, filas em **Redis (BullMQ)**; frontend em **Next.js + shadcn/ui**.

## Pré-requisitos

- [Bun](https://bun.sh)
- Docker (para MongoDB e Redis em dev)

## Desenvolvimento

1. **Subir infraestrutura**
   ```bash
   docker-compose up -d
   ```

2. **Variáveis de ambiente**
   - API: copie `apps/api/.env.example` para `apps/api/.env` e ajuste se necessário.
   - Web: crie `apps/web/.env.local` com `NEXT_PUBLIC_API_URL=http://localhost:4000` (ou a URL da API).

3. **Instalar dependências**
   ```bash
   bun install
   ```

4. **Seed (criar mercados de exemplo)**
   ```bash
   bun run --cwd apps/api seed
   ```
   Para a **demo de book raso** (frontend): `bun run --cwd apps/api seed:shallow-demo`, depois acesse `/demo/book-raso` e clique em "Executar cenário".

5. **Rodar API e frontend**
   ```bash
   bun run dev:api    # API em http://localhost:4000
   bun run dev:web    # Next em http://localhost:3000
   ```

## API (Hono)

- `GET /markets` — lista mercados
- `GET /markets/by-slug/:slug` — mercado por slug
- `GET /markets/:marketId/orderbook` — orderbook agregado (YES/NO)
- `GET /markets/:marketId/midpoint?outcome=YES` — preço atual (midpoint)
- `GET /markets/:marketId/trades` — últimos trades
- `POST /orders` — criar ordem (body: marketId, outcome, side, type, price?, size, userId?)
- `DELETE /orders/:id` — cancelar ordem
- `GET /orders?marketId=&userId=&status=` — listar ordens

## Frontend

- **Home**: lista de mercados com preço atual (midpoint).
- **Mercado** (`/markets/[slug]`): orderbook (bids/asks YES e NO), formulário para colocar ordem e lista de ordens abertas com cancelar.

Preços são probabilidades entre 0 e 1 (ex.: 0,65 = 65%). YES + NO = 1 no match.

## Testes E2E (API)

Requer **Docker** (Testcontainers sobe um MongoDB novo para os testes). Rode **na raiz do repositório** (pasta `orderBook`):

```bash
bun run test:e2e
```

Se estiver dentro de `apps`, use:

```bash
bun run --cwd api test:e2e
```

Os testes validam o matching (NORMAL, MINT, MERGE), `filled` das ordens e a consistência de `yesSupply`/`noSupply` do mercado.