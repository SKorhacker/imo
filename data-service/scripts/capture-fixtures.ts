// Run once with a real key: records real CoinGecko responses that the tests replay.
//   npm run capture
// Writes fixtures/ (no key inside: headers are never recorded). ~230 calls on a 500k/month plan.
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { loadConfig } from "../src/config.js";
import { CoinGeckoClient, CoinGeckoError, chunk, SIMPLE_PRICE_MAX_IDS, ONCHAIN_MAX_ADDRESSES } from "../src/coingecko/client.js";
import { loadCatalog, STOCK_MAP_PATH } from "../src/catalog.js";

const cfg = loadConfig();
if (!cfg.apiKey) throw new Error("COINGECKO_API_KEY missing in .env");
const cg = new CoinGeckoClient(cfg);
const F = resolve(import.meta.dirname, "../fixtures");
for (const d of ["history", "replay", "errors"]) mkdirSync(resolve(F, d), { recursive: true });
const save = (p: string, data: unknown) => writeFileSync(resolve(F, p), JSON.stringify(data, null, 1) + "\n");
const meta = (endpoint: string) => ({ endpoint, retrievedAt: new Date().toISOString(), plan: cfg.plan });
const pace = () => new Promise((r) => setTimeout(r, 150)); // ≤ 400 calls/min, under the 500 rpm limit

// 1. Stock cards -> coin ids. The catalog kept the logo URL, which is unique per coin.
const STOCK_CATEGORIES = ["tokenized-stock", "xstocks-ecosystem", "ondo-tokenized-assets", "bstocks-ecosystem"];
const byImage = new Map<string, string>();
for (const cat of STOCK_CATEGORIES) {
  for (const page of [1, 2]) {
    const rows = await cg.coinsMarkets(`${cat}&page=${page}`);
    for (const r of rows) byImage.set(r.image.split("?")[0]!, r.id);
    await pace();
    if (rows.length < 250) break;
  }
}
const season = (await import(resolve(cfg.catalogPath), { with: { type: "json" } })).default as { cards: { id: string; album: string; image: string }[] };
const map: Record<string, string> = {};
const unmatched: string[] = [];
for (const c of season.cards.filter((c) => c.album === "stocks")) {
  const id = byImage.get(c.image.split("?")[0]!);
  if (id) map[c.id] = id;
  else unmatched.push(c.id);
}
writeFileSync(STOCK_MAP_PATH, JSON.stringify({ ...meta("/coins/markets?category=" + STOCK_CATEGORIES.join("|")), method: "logo URL match", map, unmatched }, null, 1) + "\n");
console.log(`stock map: ${Object.keys(map).length} matched, ${unmatched.length} unmatched ${unmatched.join(" ")}`);

// 2. One real poll: exactly what the poller asks for.
const cards = loadCatalog(cfg.catalogPath);
const coinIds = cards.flatMap((c) => (c.source?.type === "coin" ? [c.source.coinId] : []));
const tokens = cards.flatMap((c) => (c.source?.type === "onchain" ? [c.source.token] : []));
const simple: Record<string, unknown> = {};
for (const ids of chunk(coinIds, SIMPLE_PRICE_MAX_IDS)) Object.assign(simple, await cg.simplePrice(ids));
save("simple-price.json", { ...meta("/simple/price"), requested: coinIds, body: simple });
const onchain: Record<string, number> = {};
for (const a of chunk(tokens, ONCHAIN_MAX_ADDRESSES)) Object.assign(onchain, await cg.onchainTokenPrice("solana", a));
save("onchain-price.json", { ...meta("/onchain/simple/networks/solana/token_price"), requested: tokens, body: onchain });
console.log(`simple/price: ${Object.keys(simple).length}/${coinIds.length} · onchain: ${Object.keys(onchain).length}/${tokens.length}`);

// 3. 31 daily closes (= 30 returns) per card, for the nervosity.
let hist = 0;
for (const c of cards) {
  if (!c.source) continue;
  try {
    if (c.source.type === "coin") save(`history/${c.id}.json`, { ...meta(`/coins/${c.source.coinId}/market_chart?days=31&interval=daily`), cardId: c.id, kind: c.kind, body: await cg.marketChartDaily(c.source.coinId, 31) });
    else save(`history/${c.id}.json`, { ...meta(`/onchain/networks/solana/pools/${c.source.pool}/ohlcv/day?limit=31`), cardId: c.id, kind: c.kind, ohlcv: await cg.poolOhlcvDay("solana", c.source.pool, 31) });
    hist++;
  } catch (e) {
    console.warn(`history ${c.id}: ${(e as Error).message}`);
  }
  await pace();
}
console.log(`history: ${hist} cards`);

// 4. Recorded days for the replay test: real 5-minute prices over the last 24 h.
const REPLAY = ["bitcoin", "ethereum", "solana", "dogecoin", "bonk", "fartcoin", "stock-nvidia", "stock-tesla", "stock-apple", "tether-gold"];
for (const id of REPLAY) {
  const c = cards.find((x) => x.id === id);
  if (c?.source?.type !== "coin") continue;
  save(`replay/${id}.json`, { ...meta(`/coins/${c.source.coinId}/market_chart?days=1`), cardId: id, coinId: c.source.coinId, body: await cg.marketChart1d(c.source.coinId) });
  await pace();
}

// 5. Real error bodies (status + JSON), for the error-path tests.
async function captureError(name: string, run: () => Promise<unknown>) {
  try {
    await run();
    console.warn(`error fixture ${name}: call unexpectedly succeeded`);
  } catch (e) {
    const err = e as CoinGeckoError;
    save(`errors/${name}.json`, { retrievedAt: new Date().toISOString(), kind: err.kind, status: err.status, message: err.message });
  }
}
await captureError("unknown-coin", () => cg.marketChartDaily("this-coin-does-not-exist-imo", 31));
await captureError("bad-param", () => cg.marketChartDaily("bitcoin", -5));
await captureError("wrong-root", () => new CoinGeckoClient({ ...cfg, baseUrl: "https://api.coingecko.com/api/v3", plan: "demo" }).simplePrice(["bitcoin"]));

console.log(`done: ${cg.stats.calls} calls`, cg.stats.byStatus);
