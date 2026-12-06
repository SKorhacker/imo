// Frozen-price bets. One synchronous SQLite IMMEDIATE transaction does all of this:
// read the existing bet, check the daily budget, insert. Two clicks can't both pass the checks.
// The price is the cached journal row at the moment of the bet, never a later one.
// The bet closes BET_DURATION_MS (24 h) after it is placed; its "day" is the Paris pack day.
import { createHash, randomUUID } from "node:crypto";
import type { DB } from "../db/index.js";
import type { Clock } from "../clock.js";
import type { PriceCache } from "../cache/index.js";
import { BET_RULES } from "../config.js";
import { packDayAt, CalendarOutOfRangeError, type PackDay } from "../calendar/index.js";
import type { Bet, BetError, BetErrorCode, PlaceBetRequest } from "../types/contract.js";

export type PlaceBetResult = { ok: true; created: boolean; bet: Bet } | { ok: false; error: BetError };

const fail = (code: BetErrorCode, message: string, httpStatus: number): PlaceBetResult => ({ ok: false, error: { code, message, httpStatus } });

interface BetRow {
  bet_id: string; user_id: string; card_id: string; game_day: string; direction: "up" | "down"; stake: number;
  placed_at: number; tick_source_ts: number; price_usd: number; price_observed_at: number; close_at: number; commitment: string;
}

const toBet = (r: BetRow): Bet => ({
  betId: r.bet_id, userId: r.user_id, cardId: r.card_id, gameDay: r.game_day, direction: r.direction, stake: r.stake,
  placedAt: r.placed_at, frozenPrice: { priceUsd: r.price_usd, sourceTs: r.tick_source_ts, observedAt: r.price_observed_at },
  closeAt: r.close_at, commitment: r.commitment,
});

/** sha256 over a fixed field order: anyone can recompute it from the bet row (and later from Solana). */
export function betCommitment(b: Omit<Bet, "commitment">): string {
  const canonical = [b.betId, b.userId, b.cardId, b.gameDay, b.direction, b.stake, b.placedAt, b.frozenPrice.priceUsd, b.frozenPrice.sourceTs, b.closeAt].join("|");
  return createHash("sha256").update(canonical).digest("hex");
}

export class BetService {
  private findOne;
  private sumDay;
  private insert;

  constructor(private db: DB, private cache: PriceCache, private clock: Clock, readonly betDurationMs = 86_400_000) {
    this.findOne = db.prepare(`SELECT * FROM bets WHERE user_id = ? AND card_id = ? AND game_day = ?`);
    this.sumDay = db.prepare(`SELECT COALESCE(SUM(stake), 0) AS s FROM bets WHERE user_id = ? AND game_day = ?`);
    this.insert = db.prepare(
      `INSERT INTO bets (bet_id, user_id, card_id, game_day, direction, stake, placed_at, tick_source_ts, price_usd, price_observed_at, close_at, commitment)
       VALUES (@betId, @userId, @cardId, @gameDay, @direction, @stake, @placedAt, @sourceTs, @priceUsd, @observedAt, @closeAt, @commitment)`,
    );
  }

  place(req: PlaceBetRequest): PlaceBetResult {
    if (typeof req.userId !== "string" || !/^[\w:-]{1,64}$/.test(req.userId)) return fail("invalid_request", "userId: 1-64 chars [A-Za-z0-9_:-]", 400);
    if (req.direction !== "up" && req.direction !== "down") return fail("invalid_request", "direction must be 'up' or 'down'", 400);
    if (!Number.isInteger(req.stake) || req.stake < BET_RULES.minStake || req.stake > BET_RULES.maxStakePerCard)
      return fail("invalid_stake", `stake must be an integer in [${BET_RULES.minStake}, ${BET_RULES.maxStakePerCard}]`, 400);

    const card = this.cache.cards.find((c) => c.id === req.cardId);
    if (!card) return fail("unknown_card", `unknown card ${req.cardId}`, 404);

    let s: PackDay;
    try {
      s = packDayAt(this.clock.now());
    } catch (e) {
      if (e instanceof CalendarOutOfRangeError) return fail("calendar_out_of_range", e.message, 503);
      throw e;
    }
    if (card.kind === "stock" && s.kind === "crypto_day") return fail("stocks_closed", `${s.day} is a Crypto Day (${s.reason}): stocks can't be bet`, 409);

    const q = this.cache.quote(card.id);
    if (q.status === "excluded") return fail("card_excluded", `card excluded: ${q.reason}`, 409);
    if (q.status === "stale") return fail("price_stale", `price is ${Math.round(q.ageMs! / 1000)} s old, bets suspended on this card`, 503);
    const tick = q.tick!;

    const tx = this.db.transaction((): PlaceBetResult => {
      const existing = this.findOne.get(req.userId, card.id, s.day) as BetRow | undefined;
      if (existing) {
        if (existing.direction === req.direction && existing.stake === req.stake) return { ok: true, created: false, bet: toBet(existing) };
        return fail("already_bet", `one bet per card per day: already ${existing.direction} ${existing.stake} on ${card.id}`, 409);
      }
      const spent = (this.sumDay.get(req.userId, s.day) as { s: number }).s;
      if (spent + req.stake > BET_RULES.dailyBudget) return fail("daily_budget_exceeded", `daily budget ${BET_RULES.dailyBudget}: ${spent} already staked`, 409);

      const placedAt = Math.max(this.clock.now(), tick.observedAt);
      const base = {
        betId: randomUUID(), userId: req.userId, cardId: card.id, gameDay: s.day, direction: req.direction, stake: req.stake, placedAt,
        frozenPrice: { priceUsd: tick.priceUsd, sourceTs: tick.sourceTs, observedAt: tick.observedAt }, closeAt: placedAt + this.betDurationMs,
      };
      const bet: Bet = { ...base, commitment: betCommitment(base) };
      this.insert.run({ ...bet, ...bet.frozenPrice });
      return { ok: true, created: true, bet };
    });
    return tx.immediate();
  }

  get(betId: string): Bet | null {
    const r = this.db.prepare(`SELECT * FROM bets WHERE bet_id = ?`).get(betId) as BetRow | undefined;
    return r ? toBet(r) : null;
  }

  list(userId: string, gameDay?: string): Bet[] {
    const rows = gameDay
      ? this.db.prepare(`SELECT * FROM bets WHERE user_id = ? AND game_day = ? ORDER BY placed_at`).all(userId, gameDay)
      : this.db.prepare(`SELECT * FROM bets WHERE user_id = ? ORDER BY placed_at`).all(userId);
    return (rows as BetRow[]).map(toBet);
  }
}
