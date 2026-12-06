// Nervosity = σ of daily log returns over the last 30 days. Kevin's leverage = rarity / σ.
//
//   r_i = ln(P_i / P_{i-1}) / √Δ_i        Δ_i = days between the two closes (1 normally; >1 across a data hole)
//   σ   = √( Σ (r_i − r̄)² / (n − 1) )     sample standard deviation, n ≥ 20, then clamped to [0.5 %, 20 %]
//
// Daily closes are CoinGecko's 00:00 UTC points (interval=daily). The extra "now" point that
// market_chart appends is dropped. For a stock, only the 00:00 UTC point right after an NYSE session counts
// (00:00 UTC is after the 20:00/21:00 UTC close), and consecutive sessions are Δ = 1. Otherwise the flat
// weekends of a tokenized stock would dilute σ.
import type { DB } from "../db/index.js";
import type { Clock } from "../clock.js";
import type { CatalogCard } from "../catalog.js";
import type { CoinGeckoClient } from "../coingecko/client.js";
import { SIGMA } from "../config.js";
import { session, addDays, CalendarOutOfRangeError } from "../calendar/index.js";

const DAY = 86_400_000;

export type VolStatus = "ok" | "clamped_min" | "clamped_max" | "fallback_album" | "fallback_max";

export interface Nervosity {
  sigma: number;
  rawSigma: number | null;
  nReturns: number;
  status: VolStatus;
}

export interface DailyPoint {
  t: number;
  p: number;
}

/** CoinGecko market_chart prices -> 00:00 UTC closes only. */
export function closesFromMarketChart(prices: [number, number][]): DailyPoint[] {
  return prices.filter(([t, p]) => t % DAY === 0 && Number.isFinite(p) && p > 0).map(([t, p]) => ({ t, p }));
}

/** GeckoTerminal day OHLCV [ts_s, o, h, l, c, v] -> close stamped at the end of its day; drops the unfinished day. */
export function closesFromOhlcv(ohlcv: number[][], now: number): DailyPoint[] {
  return ohlcv
    .map((r) => ({ t: r[0]! * 1000 + DAY, p: r[4]! }))
    .filter((x) => x.t <= now && Number.isFinite(x.p) && x.p > 0);
}

function wasNyseSession(utcDayStart: number): boolean {
  const day = addDays(new Date(utcDayStart).toISOString().slice(0, 10), -1);
  try {
    return session(day).kind !== "crypto_day";
  } catch (e) {
    if (!(e instanceof CalendarOutOfRangeError)) throw e;
    const dow = new Date(`${day}T12:00:00Z`).getUTCDay();
    return dow !== 0 && dow !== 6;
  }
}

export function dailyLogReturns(points: DailyPoint[], kind: "crypto" | "stock", asOf: number): number[] {
  const byT = new Map<number, number>();
  for (const x of points) if (x.t <= asOf && x.t > asOf - (SIGMA.windowDays + 1) * DAY) byT.set(x.t, x.p);
  let pts = [...byT.entries()].sort((a, b) => a[0] - b[0]);
  if (kind === "stock") pts = pts.filter(([t]) => wasNyseSession(t));
  const out: number[] = [];
  for (let i = 1; i < pts.length; i++) {
    const [t0, p0] = pts[i - 1]!;
    const [t1, p1] = pts[i]!;
    const gap = kind === "stock" ? 1 : Math.round((t1 - t0) / DAY);
    out.push(Math.log(p1 / p0) / Math.sqrt(gap));
  }
  return out;
}

export function sampleStd(xs: number[]): number {
  const n = xs.length;
  const mean = xs.reduce((a, b) => a + b, 0) / n;
  return Math.sqrt(xs.reduce((a, x) => a + (x - mean) ** 2, 0) / (n - 1));
}

export function nervosity(points: DailyPoint[], kind: "crypto" | "stock", asOf: number): Nervosity {
  const r = dailyLogReturns(points, kind, asOf);
  if (r.length < (kind === "stock" ? SIGMA.minReturnsStock : SIGMA.minReturns)) return { sigma: SIGMA.max, rawSigma: r.length >= 2 ? sampleStd(r) : null, nReturns: r.length, status: "fallback_max" };
  const raw = sampleStd(r);
  if (raw < SIGMA.min) return { sigma: SIGMA.min, rawSigma: raw, nReturns: r.length, status: "clamped_min" };
  if (raw > SIGMA.max) return { sigma: SIGMA.max, rawSigma: raw, nReturns: r.length, status: "clamped_max" };
  return { sigma: raw, rawSigma: raw, nReturns: r.length, status: "ok" };
}

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
};

/** Cards without enough history take their album's median σ (still clamped), else SIGMA.max. */
export function withAlbumFallback(cards: CatalogCard[], computed: Map<string, Nervosity>): Map<string, Nervosity> {
  const out = new Map(computed);
  for (const c of cards) {
    const v = computed.get(c.id);
    if (v && v.status !== "fallback_max") continue;
    const peers = cards.filter((x) => x.album === c.album && x.id !== c.id).map((x) => computed.get(x.id)).filter((x): x is Nervosity => !!x && x.status !== "fallback_max");
    if (peers.length >= 3) {
      const m = Math.min(SIGMA.max, Math.max(SIGMA.min, median(peers.map((p) => p.sigma))));
      out.set(c.id, { sigma: m, rawSigma: v?.rawSigma ?? null, nReturns: v?.nReturns ?? 0, status: "fallback_album" });
    } else out.set(c.id, { sigma: SIGMA.max, rawSigma: v?.rawSigma ?? null, nReturns: v?.nReturns ?? 0, status: "fallback_max" });
  }
  return out;
}

/** Weekly job: one history call per card (~100 calls/week), stored as a new version. */
export async function refreshVolatility(db: DB, cg: CoinGeckoClient, cards: CatalogCard[], clock: Clock, pace = 150) {
  const asOf = Math.floor(clock.now() / DAY) * DAY;
  const computed = new Map<string, Nervosity>();
  for (const c of cards) {
    if (!c.source) continue;
    try {
      const pts =
        c.source.type === "coin"
          ? closesFromMarketChart((await cg.marketChartDaily(c.source.coinId, SIGMA.windowDays + 1)).prices)
          : closesFromOhlcv(await cg.poolOhlcvDay("solana", c.source.pool, SIGMA.windowDays + 1), clock.now());
      computed.set(c.id, nervosity(pts, c.kind, asOf));
    } catch {
      // a failed history keeps last week's version; nothing is written for this card
    }
    if (pace) await new Promise((r) => setTimeout(r, pace));
  }
  return storeVolatility(db, cards, withAlbumFallback(cards.filter((c) => computed.has(c.id)), computed), asOf, clock.now());
}

export function storeVolatility(db: DB, cards: CatalogCard[], vols: Map<string, Nervosity>, asOf: number, now: number) {
  const day = new Date(asOf).toISOString().slice(0, 10);
  const ins = db.prepare(
    `INSERT INTO volatility (card_id, as_of_day, sigma, raw_sigma, n_returns, status, computed_at) VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (card_id, as_of_day) DO NOTHING`,
  );
  db.transaction(() => {
    for (const c of cards) {
      const v = vols.get(c.id);
      if (v) ins.run(c.id, day, v.sigma, v.rawSigma, v.nReturns, v.status, now);
    }
  })();
  return vols;
}

export function latestVolatility(db: DB) {
  return db
    .prepare(
      `SELECT v.card_id, v.as_of_day, v.sigma, v.raw_sigma, v.n_returns, v.status FROM volatility v
       JOIN (SELECT card_id, MAX(as_of_day) d FROM volatility GROUP BY card_id) x ON x.card_id = v.card_id AND x.d = v.as_of_day`,
    )
    .all() as { card_id: string; as_of_day: string; sigma: number; raw_sigma: number | null; n_returns: number; status: VolStatus }[];
}
