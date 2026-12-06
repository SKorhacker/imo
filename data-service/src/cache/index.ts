// Price cache: the only code that talks to CoinGecko for prices.
// One poll = one batched /simple/price call (≤500 ids) + one onchain call per 30 Solana tokens, whatever the traffic.
// Players read `snapshot()` / `quote()` from memory; the journal (price_ticks) is the durable copy.
import type { DB } from "../db/index.js";
import type { Clock } from "../clock.js";
import type { CatalogCard } from "../catalog.js";
import { CoinGeckoClient, CoinGeckoError, chunk, SIMPLE_PRICE_MAX_IDS, ONCHAIN_MAX_ADDRESSES } from "../coingecko/client.js";
import { SUSPECT_LOG_JUMP } from "../config.js";

export interface Tick {
  cardId: string;
  sourceTs: number;
  observedAt: number;
  priceUsd: number;
  change24h: number | null;
  source: "coin" | "onchain";
  flags: string;
}

export type Freshness = "fresh" | "stale" | "excluded";

export interface CardQuote {
  cardId: string;
  status: Freshness;
  /** Why the card is excluded or stale; null when fresh. */
  reason: "no_coingecko_listing" | "never_priced" | "price_too_old" | null;
  tick: Tick | null;
  ageMs: number | null;
}

export interface PollResult {
  pollId: number;
  outcome: "ok" | "partial" | "failed" | "skipped_backoff";
  cgCalls: number;
  inserted: number;
  error: string | null;
}

const MAX_BACKOFF_MS = 5 * 60_000;

export class PriceCache {
  private latest = new Map<string, Tick>();
  private suspect = new Map<string, { price: number; sourceTs: number }>();
  private inFlight: Promise<PollResult> | null = null;
  private timer: NodeJS.Timeout | null = null;
  private failures = 0;
  private nextAllowedAt = 0;
  private byCoinId = new Map<string, CatalogCard[]>();
  private byToken = new Map<string, CatalogCard>();
  lastSuccessAt: number | null = null;
  lastError: string | null = null;

  constructor(
    private db: DB,
    readonly cards: CatalogCard[],
    private cg: CoinGeckoClient,
    private clock: Clock,
    private opts: { pollIntervalMs: number; staleAfterMs: number },
  ) {
    for (const c of cards) {
      if (c.source?.type === "coin") this.byCoinId.set(c.source.coinId, [...(this.byCoinId.get(c.source.coinId) ?? []), c]);
      if (c.source?.type === "onchain") this.byToken.set(c.source.token, c);
    }
    this.warmFromJournal();
  }

  /** Last known prices survive a restart, even if CoinGecko is down at boot. */
  private warmFromJournal() {
    const rows = this.db
      .prepare(
        `SELECT t.card_id, t.source_ts, t.observed_at, t.price_usd, t.change_24h, t.source, t.flags FROM price_ticks t
         JOIN (SELECT card_id, MAX(source_ts) m FROM price_ticks GROUP BY card_id) x ON x.card_id = t.card_id AND x.m = t.source_ts`,
      )
      .all() as { card_id: string; source_ts: number; observed_at: number; price_usd: number; change_24h: number | null; source: "coin" | "onchain"; flags: string }[];
    for (const r of rows) this.latest.set(r.card_id, { cardId: r.card_id, sourceTs: r.source_ts, observedAt: r.observed_at, priceUsd: r.price_usd, change24h: r.change_24h, source: r.source, flags: r.flags });
  }

  start() {
    const loop = async () => {
      await this.poll().catch(() => undefined);
      this.timer = setTimeout(loop, this.opts.pollIntervalMs);
      this.timer.unref?.();
    };
    void loop();
  }

  stop() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  /** Single-flight: concurrent callers share the same in-flight poll. */
  poll(): Promise<PollResult> {
    this.inFlight ??= this.runPoll().finally(() => (this.inFlight = null));
    return this.inFlight;
  }

  private async runPoll(): Promise<PollResult> {
    const pollId = this.uniquePollId(this.clock.now());
    if (this.clock.now() < this.nextAllowedAt) return this.record({ pollId, outcome: "skipped_backoff", cgCalls: 0, inserted: 0, error: null }, []);

    const callsBefore = this.cg.stats.calls;
    const fresh: Tick[] = [];
    const errors: CoinGeckoError[] = [];
    let batches = 0;

    for (const ids of chunk([...this.byCoinId.keys()], SIMPLE_PRICE_MAX_IDS)) {
      batches++;
      try {
        const body = await this.cg.simplePrice(ids);
        const observedAt = this.clock.now();
        for (const [coinId, row] of Object.entries(body)) {
          const p = row.usd;
          if (typeof p !== "number" || !Number.isFinite(p) || p <= 0) continue;
          const srcTs = typeof row.last_updated_at === "number" ? row.last_updated_at * 1000 : observedAt;
          for (const card of this.byCoinId.get(coinId) ?? []) {
            fresh.push({ cardId: card.id, sourceTs: Math.min(srcTs, observedAt), observedAt, priceUsd: p, change24h: row.usd_24h_change ?? null, source: "coin", flags: srcTs > observedAt ? "skew" : "" });
          }
        }
      } catch (e) {
        errors.push(asCgError(e));
        if (asCgError(e).kind === "rate_limited") break; // do not hammer a 429 with the next chunk
      }
    }
    if (!errors.some((e) => e.kind === "rate_limited")) {
      for (const tokens of chunk([...this.byToken.keys()], ONCHAIN_MAX_ADDRESSES)) {
        batches++;
        try {
          const prices = await this.cg.onchainTokenPrice("solana", tokens);
          const observedAt = this.clock.now();
          for (const [token, p] of Object.entries(prices)) {
            const card = this.byToken.get(token);
            if (card && p > 0) fresh.push({ cardId: card.id, sourceTs: observedAt, observedAt, priceUsd: p, change24h: null, source: "onchain", flags: "" });
          }
        } catch (e) {
          errors.push(asCgError(e));
          if (asCgError(e).kind === "rate_limited") break;
        }
      }
    }

    const cgCalls = this.cg.stats.calls - callsBefore;
    const accepted = fresh.filter((t) => this.acceptJump(t));
    const outcome = errors.length === 0 ? "ok" : errors.length < batches ? "partial" : "failed";
    const error = errors.length ? errors.map((e) => e.message).join(" | ").slice(0, 500) : null;

    if (outcome === "failed") {
      this.failures++;
      const first = errors[0]!;
      const backoff = first.kind === "rate_limited" && first.retryAfterS ? first.retryAfterS * 1000 : Math.min(this.opts.pollIntervalMs * 2 ** this.failures, MAX_BACKOFF_MS);
      this.nextAllowedAt = this.clock.now() + backoff;
      this.lastError = error;
    } else {
      this.failures = 0;
      this.nextAllowedAt = 0;
      this.lastSuccessAt = this.clock.now();
      this.lastError = error;
    }
    return this.record({ pollId, outcome, cgCalls, inserted: 0, error }, accepted);
  }

  private lastPollId = 0;
  private uniquePollId(t: number) {
    this.lastPollId = Math.max(t, this.lastPollId + 1);
    return this.lastPollId;
  }

  /** Bad-tick guard: a move of more than e^0.4 is held until a NEWER CoinGecko value confirms it.
   *  Re-reading the same value on the next poll is not a confirmation (CoinGecko caches 20-60 s). */
  private acceptJump(t: Tick): boolean {
    const prev = this.latest.get(t.cardId);
    if (!prev || prev.sourceTs === t.sourceTs) {
      this.suspect.delete(t.cardId);
      return true;
    }
    if (Math.abs(Math.log(t.priceUsd / prev.priceUsd)) <= SUSPECT_LOG_JUMP) {
      this.suspect.delete(t.cardId);
      return true;
    }
    const pending = this.suspect.get(t.cardId);
    if (pending && t.sourceTs === pending.sourceTs) return false;
    if (pending && Math.abs(Math.log(t.priceUsd / pending.price)) <= SUSPECT_LOG_JUMP / 2) {
      this.suspect.delete(t.cardId);
      t.flags = t.flags ? `${t.flags},jump` : "jump";
      return true;
    }
    this.suspect.set(t.cardId, { price: t.priceUsd, sourceTs: t.sourceTs });
    return false;
  }

  private record(r: PollResult, ticks: Tick[]): PollResult {
    const insPoll = this.db.prepare(
      `INSERT INTO polls (poll_id, started_at, finished_at, outcome, cg_calls, cards_priced, error) VALUES (?, ?, ?, ?, ?, ?, ?)`,
    );
    const insTick = this.db.prepare(
      `INSERT INTO price_ticks (card_id, source_ts, observed_at, price_usd, change_24h, source, flags, poll_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (card_id, source_ts) DO NOTHING`,
    );
    let inserted = 0;
    this.db.transaction(() => {
      insPoll.run(r.pollId, r.pollId, this.clock.now(), r.outcome, r.cgCalls, ticks.length, r.error);
      // observed_at = the instant the value becomes readable by players (this commit), not the HTTP receipt:
      // a bet placed while the poll is still awaiting its second call must not see a "newer" unpublished price.
      const publishedAt = this.clock.now();
      for (const t of ticks) {
        t.observedAt = Math.max(t.observedAt, publishedAt);
        const prev = this.latest.get(t.cardId);
        if (prev && t.sourceTs <= prev.sourceTs) continue; // same CoinGecko value, or an older one arriving late
        inserted += insTick.run(t.cardId, t.sourceTs, t.observedAt, t.priceUsd, t.change24h, t.source, t.flags, r.pollId).changes;
        this.latest.set(t.cardId, t);
      }
    })();
    return { ...r, inserted };
  }

  quote(cardId: string): CardQuote {
    const card = this.cards.find((c) => c.id === cardId);
    if (!card?.source) return { cardId, status: "excluded", reason: "no_coingecko_listing", tick: null, ageMs: null };
    const tick = this.latest.get(cardId) ?? null;
    if (!tick) return { cardId, status: "excluded", reason: "never_priced", tick: null, ageMs: null };
    const ageMs = this.clock.now() - tick.sourceTs;
    const stale = ageMs > this.opts.staleAfterMs;
    return { cardId, status: stale ? "stale" : "fresh", reason: stale ? "price_too_old" : null, tick, ageMs };
  }

  snapshot(): CardQuote[] {
    return this.cards.map((c) => this.quote(c.id));
  }

  /** Close price for settlement: the last journal value observed at or before closeAt. */
  closingPrice(cardId: string, closeAt: number): CardQuote {
    const r = this.db
      .prepare(
        `SELECT card_id, source_ts, observed_at, price_usd, change_24h, source, flags FROM price_ticks
         WHERE card_id = ? AND observed_at <= ? ORDER BY source_ts DESC LIMIT 1`,
      )
      .get(cardId, closeAt) as { card_id: string; source_ts: number; observed_at: number; price_usd: number; change_24h: number | null; source: "coin" | "onchain"; flags: string } | undefined;
    if (!r) return { cardId, status: "excluded", reason: "never_priced", tick: null, ageMs: null };
    const tick: Tick = { cardId, sourceTs: r.source_ts, observedAt: r.observed_at, priceUsd: r.price_usd, change24h: r.change_24h, source: r.source, flags: r.flags };
    const ageMs = closeAt - tick.sourceTs;
    const stale = ageMs > this.opts.staleAfterMs;
    return { cardId, status: stale ? "stale" : "fresh", reason: stale ? "price_too_old" : null, tick, ageMs };
  }

  get staleAfterMs() {
    return this.opts.staleAfterMs;
  }

  health() {
    return { lastSuccessAt: this.lastSuccessAt, lastError: this.lastError, consecutiveFailures: this.failures, nextAllowedAt: this.nextAllowedAt || null, cg: this.cg.stats };
  }
}

function asCgError(e: unknown): CoinGeckoError {
  return e instanceof CoinGeckoError ? e : new CoinGeckoError("network", null, String((e as Error)?.message ?? e));
}
