-- SQLite: append-only journal, immutable bets, versioned volatility.
CREATE TRIGGER IF NOT EXISTS price_ticks_no_update BEFORE UPDATE ON price_ticks
BEGIN SELECT RAISE(ABORT, 'price_ticks is append-only'); END;
CREATE TRIGGER IF NOT EXISTS price_ticks_no_delete BEFORE DELETE ON price_ticks
BEGIN SELECT RAISE(ABORT, 'price_ticks is append-only'); END;
CREATE TRIGGER IF NOT EXISTS bets_no_update BEFORE UPDATE ON bets
BEGIN SELECT RAISE(ABORT, 'bets are immutable'); END;
CREATE TRIGGER IF NOT EXISTS bets_no_delete BEFORE DELETE ON bets
BEGIN SELECT RAISE(ABORT, 'bets are immutable'); END;
CREATE TRIGGER IF NOT EXISTS volatility_no_update BEFORE UPDATE ON volatility
BEGIN SELECT RAISE(ABORT, 'volatility is versioned, insert a new as_of_day'); END;
