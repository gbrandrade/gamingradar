import { Pool } from 'pg';
import dotenv from 'dotenv';

dotenv.config();

// Connection Pool: reutiliza conexões TCP abertas com o PostgreSQL
export const pool = new Pool({
  host: process.env.DB_HOST || 'localhost',
  port: Number(process.env.DB_PORT) || 5432,
  user: process.env.DB_USER || 'gamingradar',
  password: process.env.DB_PASSWORD || 'gamingradar_dev',
  database: process.env.DB_NAME || 'gamingradar',
  max: 10,                // Máximo de conexões simultâneas no pool
  idleTimeoutMillis: 30000, // Fecha conexão ociosa após 30s
  connectionTimeoutMillis: 5000, // Falha rápido se o banco não responder em 5s
});

pool.on('error', (err) => {
  console.error('[DB] Erro inesperado no pool de conexões:', err);
});
