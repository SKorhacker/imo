// Boot: DB → catalog → poller (every POLL_INTERVAL_MS) → weekly nervosity → HTTP.
import { loadConfig } from "../config.js";
import { openDb } from "../db/index.js";
import { systemClock } from "../clock.js";
import { loadCatalog } from "../catalog.js";
import { CoinGeckoClient } from "../coingecko/client.js";
import { PriceCache } from "../cache/index.js";
import { refreshVolatility, latestVolatility } from "../volatility/index.js";
import { buildServer } from "./server.js";

const WEEK = 7 * 86_400_000;
const cfg = loadConfig();
if (!cfg.apiKey) console.warn("COINGECKO_API_KEY is empty: serving last known prices from the journal only");

const db = openDb(cfg.dbPath);
const cards = loadCatalog(cfg.catalogPath);
const cg = new CoinGeckoClient(cfg);
const cache = new PriceCache(db, cards, cg, systemClock, cfg);
const app = buildServer({ db, cache, clock: systemClock, staleAfterMs: cfg.staleAfterMs, logger: process.env.LOG === "1" });

if (cfg.apiKey && process.env.NO_POLL !== "1") {
  cache.start();
  const volatilityDue = () => {
    const last = latestVolatility(db).map((v) => Date.parse(v.as_of_day)).sort().at(-1);
    return last === undefined || systemClock.now() - last >= WEEK;
  };
  const weekly = async () => {
    if (volatilityDue()) await refreshVolatility(db, cg, cards, systemClock).catch((e) => console.error("volatility", e));
  };
  void weekly();
  setInterval(weekly, 6 * 3_600_000).unref();
}

await app.listen({ port: cfg.port, host: "0.0.0.0", backlog: 4096 }); // the OS may cap it (macOS somaxconn = 128)
console.log(`imo data-service on :${cfg.port} · ${cards.length} cards · poll ${cfg.pollIntervalMs} ms · stale after ${cfg.staleAfterMs} ms`);

const shutdown = () => {
  cache.stop();
  void app.close().then(() => db.close());
};
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
