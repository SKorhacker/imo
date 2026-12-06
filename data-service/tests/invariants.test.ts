import { describe, it, expect } from "vitest";
import fc from "fast-check";
import { makeEnv, json, runVerify } from "./helpers.js";
import { BetService } from "../src/bets/index.js";
import { betCommitment } from "../src/bets/index.js";

const AT = Date.parse("2026-12-08T14:00:00Z"); // a Tuesday, stocks open
const CARDS = ["bitcoin", "ethereum", "stock-nvidia", "stock-apple", "bonk"];

describe("database guards (P1, B3)", () => {
  it("price_ticks is append-only, bets are immutable", async () => {
    const env = makeEnv();
    await env.cache.poll();
    expect(() => env.db.prepare("UPDATE price_ticks SET price_usd = 1").run()).toThrow(/append-only/);
    expect(() => env.db.prepare("DELETE FROM price_ticks").run()).toThrow(/append-only/);
    env.db.exec(`INSERT INTO bets VALUES ('b1','u','bitcoin','2026-12-06','up',5,${Date.now()},(SELECT source_ts FROM price_ticks WHERE card_id='bitcoin'),1,0,${Date.now() + 1e6},'x')`);
    expect(() => env.db.prepare("UPDATE bets SET stake = 25").run()).toThrow(/immutable/);
    expect(() => env.db.prepare("DELETE FROM bets").run()).toThrow(/immutable/);
  });

  it("CHECKs reject a price ≤ 0 and a CoinGecko timestamp after receipt", async () => {
    const env = makeEnv();
    await env.cache.poll();
    expect(() => env.db.exec(`INSERT INTO price_ticks VALUES ('x', 1, 2, 0, NULL, 'coin', '', (SELECT MIN(poll_id) FROM polls))`)).toThrow(/CHECK/);
    expect(() => env.db.exec(`INSERT INTO price_ticks VALUES ('x', 3, 2, 1, NULL, 'coin', '', (SELECT MIN(poll_id) FROM polls))`)).toThrow(/CHECK/);
  });
});

describe("property: any sequence of polls, outages, clock skew and clicks keeps every invariant (P2, B2, B5)", () => {
  const step = fc.oneof(
    fc.record({ kind: fc.constant("poll" as const), dt: fc.integer({ min: 1_000, max: 120_000 }), moves: fc.array(fc.double({ min: -0.6, max: 0.6, noNaN: true }), { minLength: 5, maxLength: 5 }), lag: fc.integer({ min: -20_000, max: 400_000 }), fail: fc.boolean() }),
    fc.record({ kind: fc.constant("bet" as const), dt: fc.integer({ min: 0, max: 60_000 }), user: fc.constantFrom("u1", "u1", "u2"), card: fc.constantFrom(...CARDS), dir: fc.constantFrom("up" as const, "down" as const), stake: fc.oneof(fc.integer({ min: -2, max: 30 }), fc.constant(25), fc.constant(20)) }),
  );

  it("verify.sql finds 0 violations and frozen price = last known price at the click", async () => {
    const outcomes: Record<string, number> = {};
    await fc.assert(
      fc.asyncProperty(fc.array(step, { minLength: 10, maxLength: 80 }), async (steps) => {
        const prices: Record<string, number> = { bitcoin: 46000, ethereum: 1700, "nvidia-bstocks": 140, "apple-xstock": 230, bonk: 0.00001 };
        let lag = 0;
        let fail = false;
        const env = makeEnv({
          at: AT,
          handler: (u) => {
            if (fail) return json({ error: "down" }, 500);
            if (!u.pathname.endsWith("/simple/price")) return json({ data: { attributes: { token_prices: {} } } });
            const ts = Math.floor((env.clock.now() - lag) / 1000); // lag < 0 = CoinGecko clock ahead of ours
            return json(Object.fromEntries(Object.entries(prices).map(([id, usd]) => [id, { usd, usd_24h_change: 0, last_updated_at: ts }])));
          },
          cards: undefined,
        });
        const bets = new BetService(env.db, env.cache, env.clock);
        for (const s of steps) {
          env.clock.advance(s.dt);
          if (s.kind === "poll") {
            s.moves.forEach((m, i) => {
              const k = Object.keys(prices)[i]!;
              prices[k] = prices[k]! * Math.exp(m);
            });
            lag = s.lag;
            fail = s.fail;
            await env.cache.poll();
          } else {
            const known = env.cache.quote(s.card).tick;
            const r = bets.place({ userId: s.user, cardId: s.card, direction: s.dir, stake: s.stake });
            const key = r.ok ? (r.created ? "created" : "repeat") : r.error.code;
            outcomes[key] = (outcomes[key] ?? 0) + 1;
            if (r.ok && r.created) {
              expect(r.bet.frozenPrice.priceUsd).toBe(known!.priceUsd);
              expect(r.bet.frozenPrice.observedAt).toBeLessThanOrEqual(r.bet.placedAt);
              const { commitment, ...rest } = r.bet;
              expect(betCommitment(rest)).toBe(commitment);
            }
          }
        }
        const v = runVerify(env.db);
        expect(v).toEqual(Object.fromEntries(Object.keys(v).map((k) => [k, 0])));
        env.db.close();
      }),
      { numRuns: 300 },
    );
    console.log("bet outcomes over 300 random runs", outcomes);
    expect(outcomes.created).toBeGreaterThan(100);
    expect(outcomes.price_stale).toBeGreaterThan(0);
    expect(outcomes.daily_budget_exceeded).toBeGreaterThan(0);
  }, 60_000);
});

describe("regression found by the k6 run: bet placed while a poll awaits its second call", () => {
  it("the bet freezes the price players could read, and verify.sql stays at 0", async () => {
    const env = makeEnv({ at: AT });
    const bets = new BetService(env.db, env.cache, env.clock);
    let usd = 46000;
    const seen: ReturnType<BetService["place"]>[] = [];
    env.setHandler((u) => {
      if (u.pathname.endsWith("/simple/price")) return json({ bitcoin: { usd, usd_24h_change: 0, last_updated_at: Math.floor(env.clock.now() / 1000) } });
      // onchain call in flight: time passes and a player clicks on BTC meanwhile
      env.clock.advance(400);
      if (usd !== 46000) seen.push(bets.place({ userId: "racer", cardId: "bitcoin", direction: "up", stake: 5 }));
      return json({ data: { attributes: { token_prices: {} } } });
    });
    await env.cache.poll();
    env.clock.advance(30_000);
    usd = 47000;
    await env.cache.poll();
    const r = seen[0]!;
    expect(r.ok && r.bet.frozenPrice.priceUsd).toBe(46000); // 47000 was not published yet
    expect(runVerify(env.db).bet_not_latest_known_price).toBe(0);
  });
});
