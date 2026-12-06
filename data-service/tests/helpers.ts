// Test harness: real catalog, real recorded CoinGecko bodies, fake network, fake clock, in-memory SQLite.
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { openDb, type DB } from "../src/db/index.js";
import { FakeClock } from "../src/clock.js";
import { loadCatalog, type CatalogCard } from "../src/catalog.js";
import { CoinGeckoClient, type FetchLike } from "../src/coingecko/client.js";
import { PriceCache } from "../src/cache/index.js";

export const FIX = resolve(import.meta.dirname, "../fixtures");
export const SEASON = resolve(import.meta.dirname, "../../lib/catalog/season.json");
export const fixture = <T = any>(p: string): T => JSON.parse(readFileSync(resolve(FIX, p), "utf8"));
export const fixtureDir = (d: string) => readdirSync(resolve(FIX, d)).filter((f) => f.endsWith(".json"));

export const SIMPLE = fixture<{ retrievedAt: string; body: Record<string, { usd: number; usd_24h_change: number; last_updated_at: number }> }>("simple-price.json");
export const ONCHAIN = fixture<{ body: Record<string, number> }>("onchain-price.json");
/** The instant the real simple/price fixture was recorded. */
export const RECORDED_AT = Date.parse(SIMPLE.retrievedAt);

export type Handler = (url: URL) => Response | Promise<Response>;

export const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });

/** Default handler: replays the real recorded bodies. */
export const recordedHandler: Handler = (url) => {
  if (url.pathname.endsWith("/simple/price")) {
    const ids = url.searchParams.get("ids")!.split(",");
    return json(Object.fromEntries(ids.filter((id) => SIMPLE.body[id]).map((id) => [id, SIMPLE.body[id]])));
  }
  if (url.pathname.includes("/onchain/simple/networks/solana/token_price/")) {
    const addrs = url.pathname.split("/").at(-1)!.split(",");
    return json({ data: { attributes: { token_prices: Object.fromEntries(addrs.filter((a) => ONCHAIN.body[a]).map((a) => [a, String(ONCHAIN.body[a])])) } } });
  }
  return json({ error: "not recorded" }, 404);
};

export interface Env {
  db: DB;
  clock: FakeClock;
  cards: CatalogCard[];
  cg: CoinGeckoClient;
  cache: PriceCache;
  setHandler(h: Handler): void;
  urls: string[];
}

export function makeEnv(opts: { db?: DB; at?: number; handler?: Handler; staleAfterMs?: number; pollIntervalMs?: number; timeoutMs?: number; cards?: CatalogCard[] } = {}): Env {
  const db = opts.db ?? openDb(":memory:");
  const clock = new FakeClock(opts.at ?? RECORDED_AT);
  const cards = opts.cards ?? loadCatalog(SEASON);
  let handler = opts.handler ?? recordedHandler;
  const urls: string[] = [];
  const fakeFetch: FetchLike = async (u, init) => {
    urls.push(u);
    if (init.signal.aborted) throw new DOMException("aborted", "AbortError");
    return await Promise.race([
      Promise.resolve(handler(new URL(u))),
      new Promise<never>((_, rej) => init.signal.addEventListener("abort", () => rej(new DOMException("aborted", "AbortError")))),
    ]);
  };
  const cg = new CoinGeckoClient({ baseUrl: "https://pro-api.coingecko.com/api/v3", apiKey: "test", plan: "pro", timeoutMs: opts.timeoutMs ?? 200, fetch: fakeFetch });
  const cache = new PriceCache(db, cards, cg, clock, { pollIntervalMs: opts.pollIntervalMs ?? 30_000, staleAfterMs: opts.staleAfterMs ?? 180_000 });
  return { db, clock, cards, cg, cache, urls, setHandler: (h) => (handler = h) };
}

export const VERIFY_SQL = readFileSync(resolve(import.meta.dirname, "../scripts/verify.sql"), "utf8");

/** Runs scripts/verify.sql and returns the violation counts it reports (all must be 0). */
export function runVerify(db: DB): Record<string, number> {
  const stmts = VERIFY_SQL.split(";").map((s) => s.replace(/--.*$/gm, "").trim()).filter((s) => /^select/i.test(s));
  const out: Record<string, number> = {};
  for (const s of stmts) {
    const row = db.prepare(s).get() as { check_name: string; violations: number };
    out[row.check_name] = row.violations;
  }
  return out;
}

/** Recorded prices with their CoinGecko timestamp moved to `ts` (to replay real prices at any date). */
export function retimed(ts: number): Handler {
  return async (url) => {
    const res = await recordedHandler(url);
    if (!url.pathname.endsWith("/simple/price")) return res;
    const body = (await res.json()) as Record<string, { last_updated_at: number }>;
    for (const v of Object.values(body)) v.last_updated_at = Math.floor(ts / 1000);
    return json(body);
  };
}
