// External proof #1: what players read from the cache vs what CoinGecko returns right now.
//   npm run compare            → reports/compare-live.md
// Polls once (real key), serves /v1/prices through the real HTTP layer, then asks CoinGecko directly for the same coins.
import { writeFileSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { loadConfig } from "../src/config.js";
import { openDb } from "../src/db/index.js";
import { systemClock } from "../src/clock.js";
import { loadCatalog } from "../src/catalog.js";
import { CoinGeckoClient, chunk, SIMPLE_PRICE_MAX_IDS } from "../src/coingecko/client.js";
import { PriceCache } from "../src/cache/index.js";
import { buildServer } from "../src/api/server.js";
import type { PricesResponse } from "../src/types/contract.js";

const cfg = loadConfig();
const db = openDb(":memory:");
const cards = loadCatalog(cfg.catalogPath);
const cache = new PriceCache(db, cards, new CoinGeckoClient(cfg), systemClock, cfg);
const poll = await cache.poll();
const app = buildServer({ db, cache, clock: systemClock, staleAfterMs: cfg.staleAfterMs });
const served = (await app.inject({ method: "GET", url: "/v1/prices" })).json() as PricesResponse;
const servedAt = Date.now();

const direct = new CoinGeckoClient(cfg);
const coinCards = cards.filter((c) => c.source?.type === "coin");
const truth: Record<string, { usd?: number | null; last_updated_at?: number }> = {};
for (const ids of chunk(coinCards.map((c) => (c.source as { coinId: string }).coinId), SIMPLE_PRICE_MAX_IDS)) Object.assign(truth, await direct.simplePrice(ids));
const truthAt = Date.now();

const rows = coinCards.map((c) => {
  const s = served.cards.find((x) => x.cardId === c.id)!;
  const t = truth[(c.source as { coinId: string }).coinId];
  const diffBp = s.priceUsd && t?.usd ? (Math.abs(s.priceUsd / t.usd - 1) * 1e4) : null;
  const sameTs = !!t?.last_updated_at && s.sourceTs === t.last_updated_at * 1000;
  return { id: c.id, served: s.priceUsd, live: t?.usd ?? null, diffBp, sameTs, status: s.status, ageS: s.ageMs === null ? null : Math.round(s.ageMs / 1000) };
});
const comparable = rows.filter((r) => r.diffBp !== null);
const exact = comparable.filter((r) => r.diffBp === 0).length;
const sorted = comparable.map((r) => r.diffBp!).sort((a, b) => a - b);
const pct = (q: number) => sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))]!.toFixed(2);
const onchain = served.cards.filter((c) => c.cardId.startsWith("sol-"));

// Worst case a player sees: the cached value just before the next poll, vs live CoinGecko at that moment.
await new Promise((r) => setTimeout(r, cfg.pollIntervalMs));
const later: typeof truth = {};
for (const ids of chunk(coinCards.map((c) => (c.source as { coinId: string }).coinId), SIMPLE_PRICE_MAX_IDS)) Object.assign(later, await direct.simplePrice(ids));
const drift = coinCards
  .map((c) => {
    const s = served.cards.find((x) => x.cardId === c.id)!;
    const t = later[(c.source as { coinId: string }).coinId];
    return s.priceUsd && t?.usd ? Math.abs(s.priceUsd / t.usd - 1) * 1e4 : null;
  })
  .filter((x): x is number => x !== null)
  .sort((a, b) => a - b);
const dq = (q: number) => drift[Math.min(drift.length - 1, Math.floor(q * drift.length))]!.toFixed(2);

const md = [
  `# Cache vs live CoinGecko — ${new Date(truthAt).toISOString()}`,
  ``,
  `- Poll: outcome **${poll.outcome}**, ${poll.cgCalls} CoinGecko calls, ${poll.inserted} journal rows.`,
  `- Served by \`GET /v1/prices\` at ${new Date(servedAt).toISOString()}, direct \`/simple/price\` ${((truthAt - servedAt) / 1000).toFixed(1)} s later.`,
  `- **${comparable.length}** coin-listed cards compared: **${exact}** identical prices (same last_updated_at on ${rows.filter((r) => r.sameTs).length}).`,
  `- Deviation (basis points): p50 ${pct(0.5)} · p95 ${pct(0.95)} · max ${pct(1)}.`,
  `- **Worst-case staleness** (cache vs live ${cfg.pollIntervalMs / 1000} s later, just before the next poll): p50 ${dq(0.5)} bp · p95 ${dq(0.95)} bp · max ${dq(1)} bp; ${drift.filter((d) => d > 0).length}/${drift.length} prices had moved.`,
  `- Onchain (GeckoTerminal) cards priced: ${onchain.filter((c) => c.priceUsd).length}/${onchain.length}. Status: ${["fresh", "stale", "excluded"].map((s) => `${s} ${served.cards.filter((c) => c.status === s).length}`).join(" · ")}.`,
  `- Stale cards (CoinGecko itself has an old price): ${served.cards.filter((c) => c.status === "stale").map((c) => `${c.cardId} (${Math.round(c.ageMs! / 60000)} min)`).join(", ") || "none"}.`,
  ``,
  `| card | cache USD | live USD | Δ bp | same CG ts | status | age s |`,
  `|---|---:|---:|---:|:---:|---|---:|`,
  ...rows.map((r) => `| ${r.id} | ${r.served} | ${r.live} | ${r.diffBp?.toFixed(2) ?? "–"} | ${r.sameTs ? "✓" : ""} | ${r.status} | ${r.ageS ?? "–"} |`),
  ``,
  `Data by CoinGecko API`,
].join("\n");
mkdirSync(resolve(import.meta.dirname, "../reports"), { recursive: true });
writeFileSync(resolve(import.meta.dirname, "../reports/compare-live.md"), md + "\n");
console.log(md.split("\n").slice(0, 10).join("\n"));
await app.close();
