-- Run against the live database:  sqlite3 -header -column data/imo.db < scripts/verify.sql
-- Every line must show violations = 0. Read-only: no statement here writes.

-- B2: no bet was frozen at a price the server had not yet received when the bet was placed.
SELECT 'bet_price_observed_after_bet' AS check_name, COUNT(*) AS violations
FROM bets b JOIN price_ticks t ON t.card_id = b.card_id AND t.source_ts = b.tick_source_ts
WHERE t.observed_at > b.placed_at;

-- B2: no bet uses a CoinGecko value dated after the bet.
SELECT 'bet_price_source_after_bet' AS check_name, COUNT(*) AS violations
FROM bets b WHERE b.tick_source_ts > b.placed_at;

-- B2: the price copied into the bet is exactly the journal value it points to.
SELECT 'bet_price_differs_from_journal' AS check_name, COUNT(*) AS violations
FROM bets b JOIN price_ticks t ON t.card_id = b.card_id AND t.source_ts = b.tick_source_ts
WHERE t.price_usd <> b.price_usd OR t.observed_at <> b.price_observed_at;

-- B2: every bet points to a journal row that exists.
SELECT 'bet_without_journal_row' AS check_name, COUNT(*) AS violations
FROM bets b LEFT JOIN price_ticks t ON t.card_id = b.card_id AND t.source_ts = b.tick_source_ts
WHERE t.card_id IS NULL;

-- B2 (strong form): the frozen price was the newest value the server knew at placement time.
SELECT 'bet_not_latest_known_price' AS check_name, COUNT(*) AS violations
FROM bets b WHERE EXISTS (
  SELECT 1 FROM price_ticks t2
  WHERE t2.card_id = b.card_id AND t2.observed_at < b.placed_at AND t2.source_ts > b.tick_source_ts);

-- B4: no bet placed at or after its close.
SELECT 'bet_after_close' AS check_name, COUNT(*) AS violations
FROM bets WHERE placed_at >= close_at;

-- B1: one bet per (user, card, game day).
SELECT 'duplicate_bets' AS check_name, COUNT(*) AS violations
FROM (SELECT user_id, card_id, game_day FROM bets GROUP BY user_id, card_id, game_day HAVING COUNT(*) > 1) d;

-- B5: daily budget.
SELECT 'daily_budget_exceeded' AS check_name, COUNT(*) AS violations
FROM (SELECT user_id, game_day FROM bets GROUP BY user_id, game_day HAVING SUM(stake) > 50) d;

-- P2: journal never stores a CoinGecko timestamp later than our receipt time.
SELECT 'tick_source_after_observed' AS check_name, COUNT(*) AS violations
FROM price_ticks WHERE source_ts > observed_at;

-- P3: no zero, negative or missing price.
SELECT 'tick_bad_price' AS check_name, COUNT(*) AS violations
FROM price_ticks WHERE NOT (price_usd > 0);
