-- 1. Lojas (Steam, GOG, Epic, etc.)
CREATE TABLE IF NOT EXISTS stores (
    id SMALLINT PRIMARY KEY,
    name VARCHAR(50) NOT NULL,
    is_active BOOLEAN DEFAULT TRUE
);

-- 2. Catálogo de Jogos
CREATE TABLE IF NOT EXISTS games (
    id SERIAL PRIMARY KEY,
    external_cheapshark_id VARCHAR(32) UNIQUE NOT NULL,
    steam_app_id INTEGER UNIQUE,
    title VARCHAR(255) NOT NULL,
    slug VARCHAR(255) UNIQUE NOT NULL,
    thumb_url TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_games_title ON games (title);

-- 3. Estado Atual (Leitura rápida para o Radar)
CREATE TABLE IF NOT EXISTS current_prices (
    game_id INTEGER NOT NULL REFERENCES games(id) ON DELETE CASCADE,
    store_id SMALLINT NOT NULL REFERENCES stores(id),
    price_cents INTEGER NOT NULL,
    normal_price_cents INTEGER NOT NULL,
    discount_percent SMALLINT NOT NULL,
    deal_url TEXT,
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    PRIMARY KEY (game_id, store_id)
);

CREATE INDEX IF NOT EXISTS idx_current_prices_discount ON current_prices (discount_percent DESC, price_cents ASC);

-- 4. Histórico de Preços (Append-only: só grava quando há mudança)
CREATE TABLE IF NOT EXISTS price_history (
    id BIGSERIAL PRIMARY KEY,
    game_id INTEGER NOT NULL REFERENCES games(id) ON DELETE CASCADE,
    store_id SMALLINT NOT NULL REFERENCES stores(id),
    price_cents INTEGER NOT NULL,
    discount_percent SMALLINT NOT NULL,
    recorded_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_price_history_lookup ON price_history (game_id, store_id, recorded_at DESC);

-- 5. Métricas de Jogadores (Snapshots da Steam Web API)
CREATE TABLE IF NOT EXISTS player_snapshots (
    id BIGSERIAL PRIMARY KEY,
    game_id INTEGER NOT NULL REFERENCES games(id) ON DELETE CASCADE,
    concurrent_players INTEGER NOT NULL,
    recorded_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_player_snapshots_lookup ON player_snapshots (game_id, recorded_at DESC);

-- Seed inicial das principais lojas da CheapShark
INSERT INTO stores (id, name, is_active) VALUES
    (1, 'Steam', TRUE),
    (2, 'GamersGate', TRUE),
    (3, 'GreenManGaming', TRUE),
    (7, 'GOG', TRUE),
    (11, 'Humble Store', TRUE),
    (25, 'Epic Games Store', TRUE)
ON CONFLICT (id) DO NOTHING;
