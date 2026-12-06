-- PostgreSQL: same guards as guards.sqlite.sql.
CREATE OR REPLACE FUNCTION imo_forbid() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION '% is append-only/immutable (% refused)', TG_TABLE_NAME, TG_OP; END $$;
CREATE OR REPLACE TRIGGER price_ticks_append_only BEFORE UPDATE OR DELETE ON price_ticks FOR EACH ROW EXECUTE FUNCTION imo_forbid();
CREATE OR REPLACE TRIGGER bets_immutable BEFORE UPDATE OR DELETE ON bets FOR EACH ROW EXECUTE FUNCTION imo_forbid();
CREATE OR REPLACE TRIGGER volatility_versioned BEFORE UPDATE ON volatility FOR EACH ROW EXECUTE FUNCTION imo_forbid();
CREATE OR REPLACE TRIGGER anchors_append_only BEFORE UPDATE OR DELETE ON anchors FOR EACH ROW EXECUTE FUNCTION imo_forbid();
CREATE OR REPLACE TRIGGER bet_anchors_append_only BEFORE UPDATE OR DELETE ON bet_anchors FOR EACH ROW EXECUTE FUNCTION imo_forbid();
CREATE OR REPLACE TRIGGER settlements_append_only BEFORE UPDATE OR DELETE ON settlements FOR EACH ROW EXECUTE FUNCTION imo_forbid();
