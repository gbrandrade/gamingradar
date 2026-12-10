import { pool } from '../config/db';
import { fetchStores, fetchTopDeals, NormalizedDeal } from '../clients/cheapshark';

/**
 * Gera um slug limpo para URLs a partir do título do jogo.
 * Ex: "Hollow Knight: Silksong" -> "hollow-knight-silksong"
 */
function slugify(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/**
 * Persiste uma oferta usando Transação + UPSERT + Delta Check.
 * Só grava no histórico (price_history) se o preço ou desconto mudou.
 */
async function processDeal(deal: NormalizedDeal): Promise<{ historyInserted: boolean }> {
  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    // 1. Garante que a loja existe (evita erro de Foreign Key caso surja loja nova)
    await client.query(
      `INSERT INTO stores (id, name, is_active)
       VALUES ($1, $2, TRUE)
       ON CONFLICT (id) DO NOTHING`,
      [deal.storeId, `Store #${deal.storeId}`]
    );

    // 2. UPSERT do jogo na tabela 'games'
    const slug = `${slugify(deal.title)}-${deal.externalCheapsharkId}`;
    const gameRes = await client.query<{ id: number }>(
      `INSERT INTO games (external_cheapshark_id, steam_app_id, title, slug, thumb_url)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (external_cheapshark_id)
       DO UPDATE SET
         title = EXCLUDED.title,
         thumb_url = EXCLUDED.thumb_url,
         steam_app_id = COALESCE(EXCLUDED.steam_app_id, games.steam_app_id)
       RETURNING id`,
      [deal.externalCheapsharkId, deal.steamAppId, deal.title, slug, deal.thumbUrl]
    );
    const gameId = gameRes.rows[0].id;

    // 3. Busca o estado atual para fazer o Delta Check
    const currentRes = await client.query<{ price_cents: number; discount_percent: number }>(
      `SELECT price_cents, discount_percent
       FROM current_prices
       WHERE game_id = $1 AND store_id = $2`,
      [gameId, deal.storeId]
    );

    const previous = currentRes.rows[0];
    const hasChanged =
      !previous ||
      previous.price_cents !== deal.priceCents ||
      previous.discount_percent !== deal.discountPercent;

    // 4. Atualiza ou insere o estado atual (tabela quente)
    await client.query(
      `INSERT INTO current_prices (game_id, store_id, price_cents, normal_price_cents, discount_percent, deal_url, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, NOW())
       ON CONFLICT (game_id, store_id)
       DO UPDATE SET
         price_cents = EXCLUDED.price_cents,
         normal_price_cents = EXCLUDED.normal_price_cents,
         discount_percent = EXCLUDED.discount_percent,
         deal_url = EXCLUDED.deal_url,
         updated_at = NOW()`,
      [
        gameId,
        deal.storeId,
        deal.priceCents,
        deal.normalPriceCents,
        deal.discountPercent,
        deal.dealUrl,
      ]
    );

    // 5. Delta Check: só grava no histórico se houve alteração real
    if (hasChanged) {
      await client.query(
        `INSERT INTO price_history (game_id, store_id, price_cents, discount_percent)
         VALUES ($1, $2, $3, $4)`,
        [gameId, deal.storeId, deal.priceCents, deal.discountPercent]
      );
    }

    await client.query('COMMIT');
    return { historyInserted: hasChanged };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

async function syncStores(): Promise<void> {
  const stores = await fetchStores();
  for (const store of stores) {
    await pool.query(
      `INSERT INTO stores (id, name, is_active)
       VALUES ($1, $2, $3)
       ON CONFLICT (id)
       DO UPDATE SET name = EXCLUDED.name, is_active = EXCLUDED.is_active`,
      [store.id, store.name, store.isActive]
    );
  }
}

export async function runPriceWorker(): Promise<void> {
  const start = Date.now();
  console.log('[Worker] Sincronizando lojas e iniciando coleta na CheapShark...');

  await syncStores();
  const deals = await fetchTopDeals(60);
  let historyCount = 0;

  for (const deal of deals) {
    const result = await processDeal(deal);
    if (result.historyInserted) {
      historyCount++;
    }
  }

  const elapsedMs = Date.now() - start;
  console.log(
    `[Worker] Concluído em ${elapsedMs}ms: ${deals.length} ofertas processadas, ${historyCount} alterações gravadas no histórico.`
  );
}

// Permite rodar diretamente via `npm run dev:worker`
if (require.main === module) {
  runPriceWorker()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('[Worker] Falha fatal:', err);
      process.exit(1);
    });
}
