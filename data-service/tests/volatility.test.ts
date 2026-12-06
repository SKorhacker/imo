import { describe, it, expect } from "vitest";
import fc from "fast-check";
import { closesFromMarketChart, closesFromOhlcv, dailyLogReturns, nervosity, sampleStd, withAlbumFallback, type DailyPoint, type Nervosity } from "../src/volatility/index.js";
import { loadCatalog } from "../src/catalog.js";
import { SIGMA } from "../src/config.js";
import { fixture, fixtureDir, SEASON } from "./helpers.js";

const DAY = 86_400_000;
const AS_OF = Date.UTC(2026, 11, 6);
const series = (prices: number[], end = AS_OF): DailyPoint[] => prices.map((p, i) => ({ t: end - (prices.length - 1 - i) * DAY, p }));

describe("formula (V1)", () => {
  it("hand-computed: closes 100, 110, 99, 100 → returns ln1.1, ln0.9, ln(100/99)", () => {
    const r = dailyLogReturns(series([100, 110, 99, 100]), "crypto", AS_OF);
    expect(r[0]).toBeCloseTo(0.0953102, 6);
    expect(r[1]).toBeCloseTo(-0.1053605, 6);
    expect(r[2]).toBeCloseTo(0.0100503, 6);
    // mean = 0, Σr² = 0.0090840+0.0111008+0.0001010 = 0.0202858 → σ = √(0.0202858 / 2) = 0.100712
    expect(sampleStd(r)).toBeCloseTo(0.100712, 5);
  });

  it("drops the 'now' point CoinGecko appends to market_chart", () => {
    const now = AS_OF + 15.5 * 3_600_000;
    expect(closesFromMarketChart([[AS_OF - DAY, 1], [AS_OF, 2], [now, 3]]).map((x) => x.p)).toEqual([1, 2]);
  });

  it("a missing day is one return normalised by √2, not two returns and not a zero", () => {
    const pts = series([100, 101, 102]).filter((_, i) => i !== 1);
    const r = dailyLogReturns(pts, "crypto", AS_OF);
    expect(r).toHaveLength(1);
    expect(r[0]).toBeCloseTo(Math.log(1.02) / Math.SQRT2, 10);
  });

  it("stocks (V4): only the close after an NYSE session counts; weekends and Thanksgiving are skipped", () => {
    // 31 points ending 6 Dec 2026, the tokenized stock drifts on weekends/holidays (noise we must ignore)
    const pts = series(Array.from({ length: 31 }, (_, i) => 100 * Math.exp(0.01 * Math.sin(i))));
    const asStock = dailyLogReturns(pts, "stock", AS_OF);
    const asCrypto = dailyLogReturns(pts, "crypto", AS_OF);
    expect(asCrypto).toHaveLength(30);
    expect(asStock.length).toBe(20); // 21 NYSE sessions between 6 Nov and 5 Dec 2026 (Thanksgiving off)
  });

  it("a GeckoTerminal day candle is stamped at the end of its day; today's unfinished candle is dropped", () => {
    const now = AS_OF + 3_600_000;
    const pts = closesFromOhlcv([[AS_OF / 1000, 1, 1, 1, 5, 0], [(AS_OF - DAY) / 1000, 1, 1, 1, 4, 0]], now);
    expect(pts).toEqual([{ t: AS_OF, p: 4 }]);
  });
});

describe("bounds and missing data (V2, V3)", () => {
  it("σ is always within [SIGMA.min, SIGMA.max], whatever the prices", () => {
    fc.assert(
      fc.property(fc.array(fc.double({ min: 1e-8, max: 1e6, noNaN: true }), { minLength: 0, maxLength: 40 }), fc.constantFrom("crypto" as const, "stock" as const), (ps, kind) => {
        const v = nervosity(series(ps), kind, AS_OF);
        return v.sigma >= SIGMA.min && v.sigma <= SIGMA.max;
      }),
      { numRuns: 2000 },
    );
  });

  it("a flat stablecoin-like series is clamped to the floor (leverage would explode otherwise)", () => {
    expect(nervosity(series(Array(31).fill(1)), "crypto", AS_OF)).toMatchObject({ sigma: SIGMA.min, status: "clamped_min" });
  });

  it("fewer than 20 returns → album median of the peers, or SIGMA.max with < 3 peers", () => {
    const cards = loadCatalog(SEASON).filter((c) => c.album === "sol-memes");
    const computed = new Map<string, Nervosity>();
    cards.forEach((c, i) => computed.set(c.id, i === 0 ? { sigma: SIGMA.max, rawSigma: 0.5, nReturns: 6, status: "fallback_max" } : { sigma: 0.05 + i * 0.001, rawSigma: null, nReturns: 30, status: "ok" }));
    const out = withAlbumFallback(cards, computed);
    expect(out.get(cards[0]!.id)!.status).toBe("fallback_album");
    const lonely = withAlbumFallback(cards.slice(0, 2), computed);
    expect(lonely.get(cards[0]!.id)).toMatchObject({ sigma: SIGMA.max, status: "fallback_max" });
  });
});

describe("real 30-day CoinGecko histories (fixtures/history, 96 cards)", () => {
  const cards = loadCatalog(SEASON);
  const computed = new Map<string, Nervosity>();
  for (const f of fixtureDir("history")) {
    const h = fixture(`history/${f}`);
    const card = cards.find((c) => c.id === h.cardId)!;
    const asOf = Math.floor(Date.parse(h.retrievedAt) / DAY) * DAY;
    const pts = h.body ? closesFromMarketChart(h.body.prices) : closesFromOhlcv(h.ohlcv, Date.parse(h.retrievedAt));
    computed.set(card.id, nervosity(pts, card.kind, asOf));
  }
  const final = withAlbumFallback(cards, computed);

  it("every card gets a bounded σ; coins have 30 returns, stocks ~20", () => {
    expect(final.size).toBe(96);
    for (const v of final.values()) expect(v.sigma).toBeGreaterThanOrEqual(SIGMA.min);
    expect(computed.get("bitcoin")!.nReturns).toBe(30);
    expect(computed.get("stock-nvidia")!.nReturns).toBeGreaterThanOrEqual(19);
  });

  it("prints the README example (BTC, NVDA xStock, a young meme)", () => {
    const show = (id: string) => {
      const v = final.get(id)!;
      return `${id.padEnd(48)} σ=${(v.sigma * 100).toFixed(2)}%/day  n=${v.nReturns}  ${v.status}`;
    };
    const meme = cards.find((c) => c.album === "sol-memes" && computed.get(c.id)!.status === "fallback_max")!;
    console.log(["bitcoin", "stock-nvidia", "dogecoin", meme.id].map(show).join("\n"));
    const counts: Record<string, number> = {};
    for (const v of final.values()) counts[v.status] = (counts[v.status] ?? 0) + 1;
    console.log("status counts", counts);
    expect(computed.get("bitcoin")!.status).toBe("ok");
  });
});
