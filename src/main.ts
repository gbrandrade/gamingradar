import dotenv from 'dotenv';
import { createApiServer } from './api/server';
import { runPriceWorker } from './workers/priceWorker';

dotenv.config();

const PORT = Number(process.env.PORT) || 3000;
const WORKER_INTERVAL_MS = 5 * 60 * 1000; // 5 minutos

const server = createApiServer();

server.listen(PORT, () => {
  console.log(`[API] Gaming Radar rodando em http://localhost:${PORT}`);
});

// Executa o worker na inicialização e agenda a cada 5 minutos
runPriceWorker().catch((err) => console.error('[Worker] Erro inicial:', err));
setInterval(() => {
  runPriceWorker().catch((err) => console.error('[Worker] Erro agendado:', err));
}, WORKER_INTERVAL_MS);
