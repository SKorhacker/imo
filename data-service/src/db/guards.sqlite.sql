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
CREATE TRIGGER IF NOT EXISTS anchors_no_update BEFORE UPDATE ON anchors
BEGIN SELECT RAISE(ABORT, 'anchors are append-only'); END;
CREATE TRIGGER IF NOT EXISTS anchors_no_delete BEFORE DELETE ON anchors
BEGIN SELECT RAISE(ABORT, 'anchors are append-only'); END;
CREATE TRIGGER IF NOT EXISTS bet_anchors_no_update BEFORE UPDATE ON bet_anchors
BEGIN SELECT RAISE(ABORT, 'bet_anchors are append-only'); END;
CREATE TRIGGER IF NOT EXISTS bet_anchors_no_delete BEFORE DELETE ON bet_anchors
BEGIN SELECT RAISE(ABORT, 'bet_anchors are append-only'); END;
CREATE TRIGGER IF NOT EXISTS settlements_no_update BEFORE UPDATE ON settlements
BEGIN SELECT RAISE(ABORT, 'settlements are append-only'); END;
CREATE TRIGGER IF NOT EXISTS settlements_no_delete BEFORE DELETE ON settlements
BEGIN SELECT RAISE(ABORT, 'settlements are append-only'); END;
