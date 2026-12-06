// Every tunable of bloc 4. Defaults are the values the README budget is computed from.
import "dotenv/config";

const num = (k: string, d: number) => {
  const v = process.env[k];
  if (v === undefined || v === "") return d;
  const n = Number(v);
  if (!Number.isFinite(n)) throw new Error(`${k} must be a number, got "${v}"`);
  return n;
};

export interface Config {
  apiKey: string;
  plan: "pro" | "demo";
  baseUrl: string;
  pollIntervalMs: number;
  staleAfterMs: number;
  timeoutMs: number;
  dbPath: string;
  port: number;
  catalogPath: string;
  /** A bet closes this long after it is placed: 24 h (Kevin's v2 doc). A demo server can use a few minutes. */
  betDurationMs: number;
}

export function loadConfig(env = process.env): Config {
  const plan = env.COINGECKO_PLAN === "demo" ? "demo" : "pro";
  return {
    apiKey: env.COINGECKO_API_KEY ?? "",
    plan,
    baseUrl: plan === "pro" ? "https://pro-api.coingecko.com/api/v3" : "https://api.coingecko.com/api/v3",
    pollIntervalMs: num("POLL_INTERVAL_MS", 20_000), // = CoinGecko CDN cache (s-maxage=20): polling faster re-reads the same answer
    staleAfterMs: num("STALE_AFTER_MS", 60_000), // CoinGecko updates every ~30 s (measured) + one poll + margin
    timeoutMs: num("CG_TIMEOUT_MS", 8_000),
    dbPath: env.DB_PATH ?? "data/imo.db",
    port: num("PORT", 8787),
    catalogPath: env.CATALOG_PATH ?? "../lib/catalog/season.json",
    betDurationMs: num("BET_DURATION_MS", 86_400_000),
  };
}

/** Game rules owned by bloc 4 because they must be enforced inside the bet transaction. */
export const BET_RULES = { minStake: 1, maxStakePerCard: 25, dailyBudget: 50 } as const;

/** Nervosity bounds (daily σ of log returns). */
/** A stock has ~20 NYSE sessions in 30 calendar days, so its minimum is lower. */
export const SIGMA = { min: 0.005, max: 0.2, minReturns: 20, minReturnsStock: 15, windowDays: 30 } as const;

/** |ln(p/prev)| above this is held until a second poll confirms it. */
export const SUSPECT_LOG_JUMP = 0.4;

export const ATTRIBUTION = "Data by CoinGecko API";
