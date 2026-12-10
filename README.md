# gaming radar

Monitor de preços e histórico de ofertas de jogos de PC em tempo real, construído com foco em engenharia de dados, SQL puro e cache de alta performance.

## Arquitetura

- **Worker de Ingestão (`src/workers/priceWorker.ts`):** Consulta a API pública da CheapShark periodicamente, executa transações SQL (`BEGIN`/`COMMIT`/`ROLLBACK`) com `UPSERT` (`ON CONFLICT DO UPDATE`) e aplica **Delta Check** para gravar em `price_history` apenas quando há mudança real de preço ou desconto.
- **Banco de Dados (`database/migrations/001_initial_schema.sql`):** PostgreSQL com separação entre estado atual (`current_prices`) e histórico (`price_history`), preços armazenados em centavos (`INTEGER`) e índices B-Tree compostos.
- **Camada de Cache (`src/services/cache.ts`):** Cache em memória (*Read-Through*) com TTL curto de 30s + headers HTTP `Cache-Control` (`stale-while-revalidate`).
- **API & Frontend (`src/api/server.ts`, `web/`):** Servidor HTTP nativo do Node.js (sem frameworks) servindo a API REST e a interface minimalista em HTML/CSS/JS puro com modo claro/escuro, conversão BRL/USD e gráfico SVG de histórico.

## Como rodar localmente

### Pré-requisitos
- Node.js 22+
- Docker Desktop

### Passos

1. Instale as dependências:
   ```bash
   npm install
   ```

2. Suba o PostgreSQL (as tabelas são criadas automaticamente):
   ```bash
   docker compose up -d
   ```

3. Inicie a API e o Worker:
   ```bash
   npm run dev:api
   ```

4. Acesse `http://localhost:3000` no navegador.
