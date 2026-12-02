// Phase 0 data audit over the snapshots written by scripts/audit_fetch.py.
// Run: npx tsx scripts/audit.ts [YYYY-MM-DD]  -> docs/phase0/audit.json + console summary
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { flagName, stockUnderlying, stockKind, isFlat, MISSING_LOGO } from "../lib/coingecko/rules";

const date = process.argv[2] ?? new Date().toISOString().slice(0, 10);
const dir = `data/raw/${date}`;
const load = (f: string) => (existsSync(`${dir}/${f}`) ? JSON.parse(readFileSync(`${dir}/${f}`, "utf8")) : null);

type Coin = {
  id: string; symbol: string; name: string; image: string; market_cap_rank: number | null; market_cap: number | null;
  total_volume: number | null; current_price: number | null;
  price_change_percentage_24h: number | null; price_change_percentage_7d_in_currency: number | null;
};
const top: Coin[] = load("markets_top1000.json");
const cat = (id: string): Coin[] => load(`cat_${id}.json`) ?? [];
const ids = (...cats: string[]) => new Set(cats.flatMap((c) => cat(c).map((x) => x.id)));

const stable = ids("stablecoins");
const wrapped = ids("wrapped-tokens", "bridged-tokens", "tokenized-btc");
const lst = ids("liquid-staking-tokens");
const gold = cat("tokenized-gold");
const goldIds = new Set(gold.map((g) => g.id));
const stockCats = ["tokenized-stock", "xstocks-ecosystem", "ondo-tokenized-assets", "bstocks-ecosystem"];
const stocksAll = new Map<string, Coin>();
for (const c of stockCats) for (const x of cat(c)) stocksAll.set(x.id, x);
const stockIds = new Set(stocksAll.keys());
const ai = ids("artificial-intelligence");
const solMemes = ids("solana-meme-coins");

const r7 = (c: Coin) => c.price_change_percentage_7d_in_currency;
const pctOf = (n: number, d: number) => (d ? Math.round((n / d) * 1000) / 10 : 0);

// --- 1. Draft rarity mapping on the raw top 1000 -------------------------------------------------
const exclusionReason = (c: Coin) =>
  stable.has(c.id) ? "stablecoin" : wrapped.has(c.id) ? "wrapped/bridged" : lst.has(c.id) ? "liquid-staked" : isFlat(c) ? "flat (<1% 7d)" : null;

const draftTier = (rank: number) => (rank <= 20 ? "legendary" : rank <= 150 ? "epic" : "rare");
const tiers: Record<string, { total: number; excluded: Record<string, string[]>; stocksInside: number; goldInside: number }> = {};
for (const c of top) {
  const t = draftTier(c.market_cap_rank ?? 999);
  tiers[t] ??= { total: 0, excluded: {}, stocksInside: 0, goldInside: 0 };
  tiers[t].total++;
  const why = exclusionReason(c);
  if (why) (tiers[t].excluded[why] ??= []).push(`${c.symbol.toUpperCase()} (#${c.market_cap_rank})`);
  if (stockIds.has(c.id)) tiers[t].stocksInside++;
  if (goldIds.has(c.id)) tiers[t].goldInside++;
}

// --- 2. Tokenized stocks grouped by underlying ----------------------------------------------------
const groups = new Map<string, Coin[]>();
for (const s of stocksAll.values()) {
  const key = stockUnderlying(s.name);
  if (!key) continue;
  groups.set(key, [...(groups.get(key) ?? []), s]);
}
const MIN_STOCK_VOLUME = 50_000;
const stockGroups = [...groups.entries()]
  .map(([underlying, issuers]) => {
    const sorted = issuers.sort((a, b) => (b.market_cap ?? 0) - (a.market_cap ?? 0));
    const totalCap = sorted.reduce((s, x) => s + (x.market_cap ?? 0), 0);
    const totalVol = sorted.reduce((s, x) => s + (x.total_volume ?? 0), 0);
    return { underlying, kind: stockKind(sorted[0].name), issuers: sorted.length, totalCap, totalVol, pick: sorted[0] };
  })
  .sort((a, b) => b.totalCap - a.totalCap);
const liquidStocks = stockGroups.filter((g) => g.totalVol >= MIN_STOCK_VOLUME && g.kind === "common");

// --- 3. Solana long tail -----------------------------------------------------------------------
type Pool = { id: string; attributes: Record<string, any>; relationships: any };
const topCgIds = new Set(top.map((c) => c.id));
const BASE_SKIP = new Set(["So11111111111111111111111111111111111111112", "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB"]);
function longTail(kind: string) {
  const raw = load(`sol_${kind}.json`) ?? { pools: [], tokens: {} };
  const pools: Pool[] = raw.pools;
  const now = Date.now();
  const tokens = new Map<string, any>();
  let lowLiq = 0, baseIsMajor = 0, inTop1000 = 0;
  for (const p of pools) {
    const tokId = p.relationships.base_token.data.id as string;
    const tok = raw.tokens[tokId]?.attributes;
    if (!tok) continue;
    if (BASE_SKIP.has(tok.address)) { baseIsMajor++; continue; }
    if (Number(p.attributes.reserve_in_usd) < 5000) { lowLiq++; continue; }
    if (tok.coingecko_coin_id && topCgIds.has(tok.coingecko_coin_id)) { inTop1000++; continue; }
    const prev = tokens.get(tok.address);
    const liq = Number(p.attributes.reserve_in_usd);
    if (!prev || liq > prev.liq) {
      const ageH = (now - Date.parse(p.attributes.pool_created_at)) / 3_600_000;
      tokens.set(tok.address, {
        symbol: tok.symbol, name: tok.name, liq, ageH, h24: Number(p.attributes.price_change_percentage?.h24 ?? 0),
        vol24: Number(p.attributes.volume_usd?.h24 ?? 0), logo: tok.image_url && !MISSING_LOGO.test(tok.image_url) ? tok.image_url : null,
        flag: flagName(tok.name, tok.symbol), cgId: tok.coingecko_coin_id,
      });
    }
  }
  const list = [...tokens.values()];
  return {
    pools: pools.length, uniqueTokensKept: list.length, droppedLowLiquidity: lowLiq, droppedBaseIsSolOrStable: baseIsMajor, droppedAlreadyInTop1000: inTop1000,
    noLogo: list.filter((t) => !t.logo).length, flagged: list.filter((t) => t.flag).map((t) => `${t.symbol} (${t.flag})`),
    youngerThan24h: list.filter((t) => t.ageH < 24).length, youngerThan7d: list.filter((t) => t.ageH < 168).length,
    olderThan30d: list.filter((t) => t.ageH > 720).length, hasCoingeckoId: list.filter((t) => t.cgId).length,
    h24: { median: med(list.map((t) => t.h24)), shareAbove100: pctOf(list.filter((t) => t.h24 >= 100).length, list.length), shareBelowMinus50: pctOf(list.filter((t) => t.h24 <= -50).length, list.length) },
    liqMedian: med(list.map((t) => t.liq)), sample: list.slice(0, 12).map((t) => `${t.symbol} liq $${Math.round(t.liq / 1000)}k age ${Math.round(t.ageH)}h 24h ${t.h24}%`),
  };
}
function med(xs: number[]) { const s = [...xs].sort((a, b) => a - b); return s.length ? Math.round(s[Math.floor(s.length / 2)] * 10) / 10 : null; }

// --- 4. HOT thresholds on today's snapshot ------------------------------------------------------
const eligible = top.filter((c) => !exclusionReason(c) && r7(c) !== null);
const sorted7 = eligible.map((c) => r7(c)!).sort((a, b) => b - a);
const hot = {
  universe: eligible.length,
  shareAtOrAbove: Object.fromEntries([20, 30, 50].map((t) => [`+${t}%`, pctOf(sorted7.filter((x) => x >= t).length, sorted7.length)])),
  percentileCutoffs: Object.fromEntries([2, 5, 10].map((p) => [`top ${p}%`, Math.round(sorted7[Math.floor((p / 100) * sorted7.length)] * 10) / 10])),
  topMovers: eligible.sort((a, b) => r7(b)! - r7(a)!).slice(0, 10).map((c) => `${c.symbol.toUpperCase()} +${Math.round(r7(c)!)}%`),
};

// --- 5. Logos and themed albums -------------------------------------------------------------------
const noLogo = top.filter((c) => !c.image || MISSING_LOGO.test(c.image)).map((c) => c.symbol);
const flaggedTop = top.map((c) => ({ c, f: flagName(c.name, c.symbol) })).filter((x) => x.f).map((x) => `${x.c.symbol} (${x.f})`);
const albums = {
  aiInTop1000: top.filter((c) => ai.has(c.id) && !exclusionReason(c)).length,
  solMemesInTop1000: top.filter((c) => solMemes.has(c.id) && !exclusionReason(c)).length,
  stocksInTop1000: top.filter((c) => stockIds.has(c.id)).length,
  goldTokens: gold.map((g) => `${g.symbol.toUpperCase()} cap $${Math.round((g.market_cap ?? 0) / 1e6)}M vol $${Math.round((g.total_volume ?? 0) / 1e6)}M 7d ${r7(g)?.toFixed(1)}%`),
};

const report = {
  date, tiers, stocks: {
    rawTokens: stocksAll.size, underlyings: stockGroups.length,
    multiIssuer: stockGroups.filter((g) => g.issuers > 1).length,
    byKind: Object.fromEntries(["common", "preferred", "pre-ipo", "etf"].map((k) => [k, stockGroups.filter((g) => g.kind === k).length])),
    liquidCommonUnderlyings: liquidStocks.length,
    top15: liquidStocks.slice(0, 15).map((g) => `${g.underlying} (${g.issuers} issuers, $${Math.round(g.totalCap / 1e6)}M, pick ${g.pick.symbol})`),
    preIpo: stockGroups.filter((g) => g.kind === "pre-ipo").map((g) => g.underlying),
  },
  longTail: { trending: longTail("trending_pools"), new: longTail("new_pools") }, hot, noLogoTop1000: noLogo, flaggedTop1000: flaggedTop, albums,
};
writeFileSync("docs/phase0/audit.json", JSON.stringify(report, null, 1));
console.log(JSON.stringify(report, null, 1));
