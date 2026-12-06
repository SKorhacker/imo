// Replays a real recorded day: CoinGecko 5-minute prices of the last 24 h (fixtures/replay, captured with the real key)
// served as /simple/price answers, polled every 30 s on a simulated clock: 2,880 polls in about a second.
import { describe, it, expect } from "vitest";
import { makeEnv, json, fixture, fixtureDir, runVerify } from "./helpers.js";
import { BetService } from "../src/bets/index.js";
import { seededRng } from "../../lib/packs.js";

interface Day { cardId: string; coinId: string; body: { prices: [number, number][] } }
const days: Day[] = fixtureDir("replay").map((f) => fixture<Day>(`replay/${f}`));
const byCoin = new Map(days.map((d) => [d.coinId, d.body.prices.slice(0, -1)])); // last point = "now" of the capture
const start = Math.max(...days.map((d) => d.body.prices[0]![0]));
const end = Math.min(...days.map((d) => d.body.prices.at(-2)![0]));
const POLL = 30_000;

const lastAt = (coinId: string, t: number) => {
  const pts = byCoin.get(coinId)!;
  let best: [number, number] | undefined;
  for (const p of pts) if (p[0] <= t) best = p;
  return best;
};

function replayEnv(mutate: (coinId: string, t: number, p: number) => number = (_c, _t, p) => p) {
  const env = makeEnv({
    at: start,
    staleAfterMs: 360_000, // the recording has a 5-minute resolution
    handler: (u) => {
      if (!u.pathname.endsWith("/simple/price")) return json({ data: { attributes: { token_prices: {} } } });
      const out: Record<string, unknown> = {};
      for (const id of u.searchParams.get("ids")!.split(",")) {
        const pt = byCoin.has(id) ? lastAt(id, env.clock.now()) : undefined;
        if (pt) out[id] = { usd: mutate(id, pt[0], pt[1]), usd_24h_change: null, last_updated_at: Math.floor(pt[0] / 1000) };
      }
      return json(out);
    },
  });
  return env;
}

describe(`replay of a recorded day (${days.length} cards, ${new Date(start).toISOString()} → ${new Date(end).toISOString()})`, () => {
  it("journal = recording; CoinGecko calls = 2 per poll whatever happens; bets freeze the right price", async () => {
    const env = replayEnv();
    const DURATION = 6 * 3_600_000; // 6 h bets so that settlements fall inside the 24 h recording
    const bets = new BetService(env.db, env.cache, env.clock, DURATION);
    const rng = seededRng(42);
    let polls = 0;
    const placed: { cardId: string; coinId: string; pollAt: number; price: number }[] = [];
    let lastPoll = start;
    for (let t = start; t <= end; t += POLL) {
      env.clock.set(t);
      await env.cache.poll();
      polls++;
      lastPoll = t;
      // a few players click at random instants between two polls
      for (let k = 0; k < 2; k++) {
        env.clock.set(t + Math.floor(rng() * POLL));
        const d = days[Math.floor(rng() * days.length)]!;
        const r = bets.place({ userId: `p${Math.floor(rng() * 400)}`, cardId: d.cardId, direction: rng() < 0.5 ? "up" : "down", stake: 1 + Math.floor(rng() * 25) });
        if (r.ok && r.created) placed.push({ cardId: d.cardId, coinId: d.coinId, pollAt: lastPoll, price: r.bet.frozenPrice.priceUsd });
        else if (!r.ok && d.cardId.startsWith("stock-")) expect(r.error.code).toBe("stocks_closed"); // the window is a weekend (Paris Sat–Sun)
      }
    }
    expect(env.cg.stats.calls).toBe(polls * 2);

    for (const d of days) {
      const expected = byCoin.get(d.coinId)!.filter((p) => p[0] <= end).length;
      const rows = (env.db.prepare("SELECT COUNT(*) n FROM price_ticks WHERE card_id = ?").get(d.cardId) as { n: number }).n;
      expect(rows, d.cardId).toBe(expected);
    }
    expect(placed.length).toBeGreaterThan(1000);
    for (const b of placed) expect(b.price).toBe(lastAt(b.coinId, b.pollAt)![1]);
    expect(Object.values(runVerify(env.db)).every((v) => v === 0)).toBe(true);

    // settlement: every bet whose 6 h ended inside the recording closes at the recorded price at its closeAt
    const settled = env.db.prepare("SELECT bet_id, card_id, close_at FROM bets WHERE close_at <= ?").all(end) as { bet_id: string; card_id: string; close_at: number }[];
    expect(settled.length).toBeGreaterThan(500);
    for (const b of settled) {
      const q = env.cache.closingPrice(b.card_id, b.close_at);
      expect(q.tick!.priceUsd, b.bet_id).toBe(lastAt(days.find((d) => d.cardId === b.card_id)!.coinId, b.close_at)![1]);
    }
    // C4: a card absent from every answer is excluded, never priced at 0
    expect(env.cache.quote("cardano")).toMatchObject({ status: "excluded", reason: "never_priced" });
    console.log(`replayed ${polls} polls, ${env.cg.stats.calls} CoinGecko calls, ${placed.length} bets, ${settled.length} settlements, verify.sql all 0`);
  }, 30_000);

  it("C5: a one-poll ×10 bad tick on BTC is never journaled; a real level change is accepted after confirmation", async () => {
    const spikeAt = start + 6 * 3_600_000;
    const stepAt = start + 12 * 3_600_000;
    const env = replayEnv((id, t, p) => {
      if (id === "bitcoin" && t >= spikeAt && t < spikeAt + 300_000) return p * 10;
      if (id === "dogecoin" && t >= stepAt) return p * 2;
      return p;
    });
    for (let t = start; t <= end; t += POLL) {
      env.clock.set(t);
      await env.cache.poll();
    }
    const btcMax = (env.db.prepare("SELECT MAX(price_usd) m FROM price_ticks WHERE card_id = 'bitcoin'").get() as { m: number }).m;
    expect(btcMax).toBeLessThan(Math.max(...byCoin.get("bitcoin")!.map((p) => p[1])) * 1.01);
    const jump = env.db.prepare("SELECT flags FROM price_ticks WHERE card_id = 'dogecoin' AND flags LIKE '%jump%'").all();
    expect(jump).toHaveLength(1);
  });
});
