-- IMO bloc 4 schema. Portable DDL: runs unchanged on SQLite 3.4x and PostgreSQL 16
-- (proved by tests/schema-postgres.test.ts on PGlite). Times are UTC epoch milliseconds.
-- Dialect-specific guards (append-only / immutability triggers) live in guards.sqlite.sql and guards.pg.sql.

-- One row per poll attempt: the audit trail behind "CoinGecko calls do not depend on traffic".
CREATE TABLE IF NOT EXISTS polls (
  poll_id      BIGINT PRIMARY KEY,           -- = started_at
  started_at   BIGINT NOT NULL,
  finished_at  BIGINT NOT NULL,
  outcome      TEXT   NOT NULL CHECK (outcome IN ('ok', 'partial', 'failed', 'skipped_backoff')),
  cg_calls     INTEGER NOT NULL CHECK (cg_calls >= 0),
  cards_priced INTEGER NOT NULL CHECK (cards_priced >= 0),
  error        TEXT
);

-- Append-only price journal. A row = one distinct CoinGecko value for one card.
-- source_ts: CoinGecko last_updated_at (onchain endpoint has none -> observed_at).
CREATE TABLE IF NOT EXISTS price_ticks (
  card_id     TEXT   NOT NULL,
  source_ts   BIGINT NOT NULL,
  observed_at BIGINT NOT NULL,
  price_usd   DOUBLE PRECISION NOT NULL CHECK (price_usd > 0),
  change_24h  DOUBLE PRECISION,
  source      TEXT   NOT NULL CHECK (source IN ('coin', 'onchain')),
  flags       TEXT   NOT NULL DEFAULT '',     -- 'skew' (future source_ts clamped), 'jump' (confirmed suspect move)
  poll_id     BIGINT NOT NULL REFERENCES polls (poll_id),
  PRIMARY KEY (card_id, source_ts),
  CHECK (source_ts <= observed_at)
);
CREATE INDEX IF NOT EXISTS price_ticks_card_observed ON price_ticks (card_id, observed_at);

-- One bet per (user, card, game day). The price is frozen by pointing at an existing journal row
-- and copying its value; all columns are immutable once written.
CREATE TABLE IF NOT EXISTS bets (
  bet_id            TEXT    PRIMARY KEY,
  user_id           TEXT    NOT NULL,
  card_id           TEXT    NOT NULL,
  game_day          TEXT    NOT NULL,        -- YYYY-MM-DD, Paris pack day of the bet
  direction         TEXT    NOT NULL CHECK (direction IN ('up', 'down')),
  stake             INTEGER NOT NULL CHECK (stake BETWEEN 1 AND 25),
  placed_at         BIGINT  NOT NULL,
  tick_source_ts    BIGINT  NOT NULL,
  price_usd         DOUBLE PRECISION NOT NULL CHECK (price_usd > 0),
  price_observed_at BIGINT  NOT NULL,
  close_at          BIGINT  NOT NULL,        -- placed_at + 24 h
  commitment        TEXT    NOT NULL,        -- sha256 of the canonical bet, ready to be written on Solana
  UNIQUE (user_id, card_id, game_day),
  FOREIGN KEY (card_id, tick_source_ts) REFERENCES price_ticks (card_id, source_ts),
  CHECK (price_observed_at <= placed_at),
  CHECK (tick_source_ts <= placed_at),
  CHECK (placed_at < close_at)
);
CREATE INDEX IF NOT EXISTS bets_user_day ON bets (user_id, game_day);
CREATE INDEX IF NOT EXISTS bets_close_at ON bets (close_at);

-- Nervosity, versioned: a new row per card per weekly run; readers take the latest as_of_day.
CREATE TABLE IF NOT EXISTS volatility (
  card_id     TEXT    NOT NULL,
  as_of_day   TEXT    NOT NULL,
  sigma       DOUBLE PRECISION NOT NULL CHECK (sigma > 0),
  raw_sigma   DOUBLE PRECISION,
  n_returns   INTEGER NOT NULL,
  status      TEXT    NOT NULL CHECK (status IN ('ok', 'clamped_min', 'clamped_max', 'fallback_album', 'fallback_max')),
  computed_at BIGINT  NOT NULL,
  PRIMARY KEY (card_id, as_of_day)
);

-- Solana anchors (devnet). One row per confirmed Memo transaction: a Merkle root over bet commitments
-- (kind = 'bets') or over the settlement (close price) of bets whose 24 h are over (kind = 'settle').
CREATE TABLE IF NOT EXISTS anchors (
  signature  TEXT    PRIMARY KEY,
  kind       TEXT    NOT NULL CHECK (kind IN ('bets', 'settle')),
  root       TEXT    NOT NULL,
  leaf_count INTEGER NOT NULL CHECK (leaf_count > 0),
  memo       TEXT    NOT NULL,
  slot       BIGINT  NOT NULL,
  cluster    TEXT    NOT NULL,
  created_at BIGINT  NOT NULL
);

-- Which anchor holds each bet, and its Merkle proof (JSON array of {h, s}).
CREATE TABLE IF NOT EXISTS bet_anchors (
  bet_id     TEXT    PRIMARY KEY REFERENCES bets (bet_id),
  signature  TEXT    NOT NULL REFERENCES anchors (signature),
  leaf_index INTEGER NOT NULL,
  proof      TEXT    NOT NULL
);

-- Close price of each bet, fixed once its 24 h are over, and the anchor that holds it.
-- status 'stale' = no fresh price at close_at → the stake is refunded.
CREATE TABLE IF NOT EXISTS settlements (
  bet_id     TEXT    PRIMARY KEY REFERENCES bets (bet_id),
  close_at   BIGINT  NOT NULL,
  status     TEXT    NOT NULL CHECK (status IN ('fresh', 'stale', 'excluded')),
  price_usd  DOUBLE PRECISION,
  source_ts  BIGINT,
  leaf       TEXT    NOT NULL,
  signature  TEXT    NOT NULL REFERENCES anchors (signature),
  leaf_index INTEGER NOT NULL,
  proof      TEXT    NOT NULL,
  CHECK (source_ts IS NULL OR source_ts <= close_at)
);
