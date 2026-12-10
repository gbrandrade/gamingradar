import { pool } from '../config/db';
import { cache } from './cache';

export interface DealItem {
  gameId: number;
  title: string;
  slug: string;
  thumbUrl: string;
  storeId: number;
  storeName: string;
  priceCents: number;
  normalPriceCents: number;
  discountPercent: number;
  dealUrl: string;
  updatedAt: string;
}

export interface PriceHistoryPoint {
  storeId: number;
  storeName: string;
  priceCents: number;
  discountPercent: number;
  recordedAt: string;
}

export interface GameDetails {
  id: number;
  title: string;
  slug: string;
  steamAppId: number | null;
  thumbUrl: string;
  currentPrices: DealItem[];
  history: PriceHistoryPoint[];
}

export type SortOption = 'relevance' | 'discount' | 'price';

export async function getActiveStores(): Promise<{ id: number; name: string }[]> {
  return cache.getOrSet('stores:active', 300, async () => {
    const res = await pool.query<{ id: number; name: string }>(
      `SELECT id, name FROM stores WHERE is_active = TRUE ORDER BY name ASC`
    );
    return res.rows;
  });
}

export async function getTopDeals(
  limit = 50,
  minDiscount = 0,
  storeId?: number,
  sortBy: SortOption = 'relevance'
): Promise<DealItem[]> {
  const cacheKey = `deals:${limit}:${minDiscount}:${storeId ?? 'all'}:${sortBy}`;

  return cache.getOrSet(cacheKey, 30, async () => {
    const params: unknown[] = [minDiscount, limit];
    let storeFilter = '';

    if (storeId) {
      params.push(storeId);
      storeFilter = `AND cp.store_id = $${params.length}`;
    }

    let orderBy = 'ORDER BY (cp.discount_percent * LOG(GREATEST(cp.normal_price_cents, 100))) DESC, cp.price_cents ASC';
    if (sortBy === 'discount') {
      orderBy = 'ORDER BY cp.discount_percent DESC, cp.price_cents ASC';
    } else if (sortBy === 'price') {
      orderBy = 'ORDER BY cp.price_cents ASC, cp.discount_percent DESC';
    }

    const query = `
      SELECT
        g.id AS "gameId",
        g.title,
        g.slug,
        g.thumb_url AS "thumbUrl",
        s.id AS "storeId",
        s.name AS "storeName",
        cp.price_cents AS "priceCents",
        cp.normal_price_cents AS "normalPriceCents",
        cp.discount_percent AS "discountPercent",
        cp.deal_url AS "dealUrl",
        cp.updated_at AS "updatedAt"
      FROM current_prices cp
      JOIN games g ON g.id = cp.game_id
      JOIN stores s ON s.id = cp.store_id
      WHERE cp.discount_percent >= $1
      ${storeFilter}
      ${orderBy}
      LIMIT $2
    `;

    const result = await pool.query<DealItem>(query, params);
    return result.rows;
  });
}

export async function getGameBySlug(slug: string): Promise<GameDetails | null> {
  const cacheKey = `game:${slug}`;

  return cache.getOrSet(cacheKey, 30, async () => {
    const gameRes = await pool.query<{
      id: number;
      title: string;
      slug: string;
      steamAppId: number | null;
      thumbUrl: string;
    }>(
      `SELECT id, title, slug, steam_app_id AS "steamAppId", thumb_url AS "thumbUrl"
       FROM games
       WHERE slug = $1`,
      [slug]
    );

    if (gameRes.rows.length === 0) {
      return null;
    }

    const game = gameRes.rows[0];

    const [pricesRes, historyRes] = await Promise.all([
      pool.query<DealItem>(
        `SELECT
          g.id AS "gameId",
          g.title,
          g.slug,
          g.thumb_url AS "thumbUrl",
          s.id AS "storeId",
          s.name AS "storeName",
          cp.price_cents AS "priceCents",
          cp.normal_price_cents AS "normalPriceCents",
          cp.discount_percent AS "discountPercent",
          cp.deal_url AS "dealUrl",
          cp.updated_at AS "updatedAt"
        FROM current_prices cp
        JOIN games g ON g.id = cp.game_id
        JOIN stores s ON s.id = cp.store_id
        WHERE cp.game_id = $1
        ORDER BY cp.price_cents ASC`,
        [game.id]
      ),
      pool.query<PriceHistoryPoint>(
        `SELECT
          ph.store_id AS "storeId",
          s.name AS "storeName",
          ph.price_cents AS "priceCents",
          ph.discount_percent AS "discountPercent",
          ph.recorded_at AS "recordedAt"
        FROM price_history ph
        JOIN stores s ON s.id = ph.store_id
        WHERE ph.game_id = $1
        ORDER BY ph.recorded_at DESC
        LIMIT 100`,
        [game.id]
      ),
    ]);

    return {
      ...game,
      currentPrices: pricesRes.rows,
      history: historyRes.rows,
    };
  });
}

export async function searchGamesByTitle(query: string) {
  const cleanQuery = query.trim();
  const cacheKey = `search:${cleanQuery.toLowerCase()}`;

  return cache.getOrSet(cacheKey, 60, async () => {
    const localRes = await pool.query<DealItem>(
      `SELECT
        g.id AS "gameId",
        g.title,
        g.slug,
        g.thumb_url AS "thumbUrl",
        s.id AS "storeId",
        s.name AS "storeName",
        cp.price_cents AS "priceCents",
        cp.normal_price_cents AS "normalPriceCents",
        cp.discount_percent AS "discountPercent",
        cp.deal_url AS "dealUrl",
        cp.updated_at AS "updatedAt"
      FROM games g
      JOIN current_prices cp ON cp.game_id = g.id
      JOIN stores s ON s.id = cp.store_id
      WHERE g.title ILIKE $1
      ORDER BY cp.price_cents ASC
      LIMIT 20`,
      [`%${cleanQuery}%`]
    );

    if (localRes.rows.length > 0) {
      return { source: 'database', results: localRes.rows };
    }

    const { searchGamesExternal, fetchGameDetailsExternal } = await import('../clients/cheapshark');
    const external = await searchGamesExternal(cleanQuery);

    if (external.length === 0) {
      return { source: 'cheapshark', results: [] };
    }

    const topMatches = external.slice(0, 4);
    const [detailsList, stores] = await Promise.all([
      Promise.all(topMatches.map((m) => fetchGameDetailsExternal(m.gameID))),
      getActiveStores(),
    ]);

    const storeMap = new Map(stores.map((s) => [s.id, s.name]));

    const results = detailsList.flatMap((details) =>
      details.deals.map((d) => ({
        title: details.info.title,
        thumbUrl: details.info.thumb,
        storeId: Number(d.storeID),
        storeName: storeMap.get(Number(d.storeID)) || `Store #${d.storeID}`,
        priceCents: Math.round(parseFloat(d.price) * 100),
        normalPriceCents: Math.round(parseFloat(d.retailPrice) * 100),
        discountPercent: Math.round(parseFloat(d.savings)),
        dealUrl: `https://www.cheapshark.com/redirect?dealID=${d.dealID}`,
      }))
    );

    return {
      source: 'cheapshark',
      results,
    };
  });
}
