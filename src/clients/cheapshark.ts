export interface CheapSharkDeal {
  gameID: string;
  steamAppID: string | null;
  title: string;
  storeID: string;
  salePrice: string;
  normalPrice: string;
  savings: string;
  dealID: string;
  thumb: string;
}

export interface NormalizedDeal {
  externalCheapsharkId: string;
  steamAppId: number | null;
  title: string;
  storeId: number;
  priceCents: number;
  normalPriceCents: number;
  discountPercent: number;
  dealUrl: string;
  thumbUrl: string;
}

const CHEAPSHARK_BASE_URL = 'https://www.cheapshark.com/api/1.0';

/**
 * Converte string de preço em dólar ("19.99") para centavos inteiros (1999).
 * Evita erros de ponto flutuante (IEEE 754) usando Math.round.
 */
function toCents(priceStr: string): number {
  return Math.round(parseFloat(priceStr) * 100);
}

const HEADERS = {
  'Accept': 'application/json',
  'User-Agent': 'GamingRadar/1.0 (student-project)',
};

/**
 * Busca as ofertas mais recentes/relevantes na CheapShark.
 * Aplica timeout de 8s para não travar o worker em caso de lentidão externa.
 */
export async function fetchTopDeals(limit = 60): Promise<NormalizedDeal[]> {
  const url = `${CHEAPSHARK_BASE_URL}/deals?pageSize=${limit}&sortBy=Deal%20Rating&onSale=1`;

  const response = await fetch(url, {
    signal: AbortSignal.timeout(8000),
    headers: HEADERS,
  });

  if (!response.ok) {
    throw new Error(`CheapShark API retornou status ${response.status}`);
  }

  const rawDeals = (await response.json()) as CheapSharkDeal[];

  return rawDeals.map((deal) => ({
    externalCheapsharkId: deal.gameID,
    steamAppId: deal.steamAppID ? Number(deal.steamAppID) : null,
    title: deal.title,
    storeId: Number(deal.storeID),
    priceCents: toCents(deal.salePrice),
    normalPriceCents: toCents(deal.normalPrice),
    discountPercent: Math.round(parseFloat(deal.savings)),
    dealUrl: `https://www.cheapshark.com/redirect?dealID=${deal.dealID}`,
    thumbUrl: deal.thumb,
  }));
}

export interface CheapSharkStore {
  storeID: string;
  storeName: string;
  isActive: number;
}

export async function fetchStores(): Promise<{ id: number; name: string; isActive: boolean }[]> {
  const response = await fetch(`${CHEAPSHARK_BASE_URL}/stores`, {
    signal: AbortSignal.timeout(8000),
    headers: HEADERS,
  });

  if (!response.ok) {
    throw new Error(`CheapShark /stores retornou status ${response.status}`);
  }

  const raw = (await response.json()) as CheapSharkStore[];
  return raw.map((s) => ({
    id: Number(s.storeID),
    name: s.storeName,
    isActive: s.isActive === 1,
  }));
}

export interface CheapSharkGameSearch {
  gameID: string;
  steamAppID: string | null;
  cheapest: string;
  cheapestDealID: string;
  external: string;
  thumb: string;
}

export async function searchGamesExternal(query: string): Promise<CheapSharkGameSearch[]> {
  const url = `${CHEAPSHARK_BASE_URL}/games?title=${encodeURIComponent(query)}&limit=15`;
  const response = await fetch(url, {
    signal: AbortSignal.timeout(8000),
    headers: HEADERS,
  });

  if (!response.ok) {
    throw new Error(`CheapShark /games retornou status ${response.status}`);
  }

  return (await response.json()) as CheapSharkGameSearch[];
}

export interface CheapSharkGameDetail {
  info: {
    title: string;
    steamAppID: string | null;
    thumb: string;
  };
  deals: {
    storeID: string;
    dealID: string;
    price: string;
    retailPrice: string;
    savings: string;
  }[];
}

export async function fetchGameDetailsExternal(gameId: string): Promise<CheapSharkGameDetail> {
  const url = `${CHEAPSHARK_BASE_URL}/games?id=${encodeURIComponent(gameId)}`;
  const response = await fetch(url, {
    signal: AbortSignal.timeout(8000),
    headers: HEADERS,
  });

  if (!response.ok) {
    throw new Error(`CheapShark /games?id=${gameId} retornou status ${response.status}`);
  }

  return (await response.json()) as CheapSharkGameDetail;
}
