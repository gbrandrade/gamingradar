import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { getActiveStores, getGameBySlug, getTopDeals, searchGamesByTitle, SortOption } from '../services/radarService';

function sendJson(
  res: http.ServerResponse,
  statusCode: number,
  payload: unknown,
  cacheControl = 'no-store'
): void {
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Cache-Control': cacheControl,
  });
  res.end(JSON.stringify(payload));
}

const STATIC_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
};

async function serveStatic(res: http.ServerResponse, fileName: string): Promise<void> {
  const filePath = path.join(process.cwd(), 'web', fileName);
  const ext = path.extname(fileName);
  const content = await fs.readFile(filePath);
  res.writeHead(200, {
    'Content-Type': STATIC_TYPES[ext] || 'application/octet-stream',
    'Cache-Control': 'public, max-age=60',
  });
  res.end(content);
}

export function createApiServer(): http.Server {
  return http.createServer(async (req, res) => {
    const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);

    try {
      if (req.method === 'GET' && url.pathname === '/') {
        return await serveStatic(res, 'index.html');
      }
      if (req.method === 'GET' && (url.pathname === '/styles.css' || url.pathname === '/app.js')) {
        return await serveStatic(res, url.pathname.slice(1));
      }

      if (req.method === 'GET' && url.pathname === '/health') {
        return sendJson(res, 200, { status: 'ok', timestamp: new Date().toISOString() });
      }

      if (req.method === 'GET' && url.pathname === '/api/stores') {
        const stores = await getActiveStores();
        return sendJson(res, 200, { data: stores }, 'public, max-age=300');
      }

      if (req.method === 'GET' && url.pathname === '/api/deals') {
        const limit = Math.min(Number(url.searchParams.get('limit')) || 50, 100);
        const minDiscount = Number(url.searchParams.get('minDiscount')) || 0;
        const storeIdParam = url.searchParams.get('storeId');
        const storeId = storeIdParam ? Number(storeIdParam) : undefined;
        const sortBy = (url.searchParams.get('sortBy') as SortOption) || 'relevance';

        const deals = await getTopDeals(limit, minDiscount, storeId, sortBy);
        // Cache HTTP de 30s + stale-while-revalidate de 60s para suportar picos
        return sendJson(
          res,
          200,
          { count: deals.length, data: deals },
          'public, max-age=30, stale-while-revalidate=60'
        );
      }

      if (req.method === 'GET' && url.pathname.startsWith('/api/games/')) {
        const slug = url.pathname.replace('/api/games/', '').trim();
        if (!slug) {
          return sendJson(res, 400, { error: 'Slug inválido' });
        }

        const game = await getGameBySlug(slug);
        if (!game) {
          return sendJson(res, 404, { error: 'Jogo não encontrado' });
        }

        return sendJson(
          res,
          200,
          { data: game },
          'public, max-age=30, stale-while-revalidate=60'
        );
      }

      if (req.method === 'GET' && url.pathname === '/api/search') {
        const q = url.searchParams.get('q')?.trim() || '';
        if (q.length < 2) {
          return sendJson(res, 400, { error: 'Parâmetro q deve ter pelo menos 2 caracteres' });
        }

        const data = await searchGamesByTitle(q);
        return sendJson(res, 200, data, 'public, max-age=60');
      }

      return sendJson(res, 404, { error: 'Rota não encontrada' });
    } catch (err) {
      console.error('[API] Erro ao processar requisição:', err);
      return sendJson(res, 500, { error: 'Erro interno do servidor' });
    }
  });
}
