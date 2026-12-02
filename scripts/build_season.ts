// Builds the frozen Season 1 catalog (lib/catalog/season.json) from the Phase 0 snapshot plus
// live GeckoTerminal trending pools for the Solana long tail. MVP: prices are a snapshot and the
// app animates them with a mock ticker. TODO(data): rebuild server-side from the keyed API weekly.
// Run: npx tsx scripts/build_season.ts [YYYY-MM-DD]
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { flagName, stockUnderlying, stockKind, MISSING_LOGO } from "../lib/coingecko/rules";
import type { Card, AlbumId } from "../lib/catalog/types";

const date = process.argv[2] ?? "2026-12-02";
const dir = `data/raw/${date}`;
const load = (f: string) => JSON.parse(readFileSync(`${dir}/${f}`, "utf8"));
const top: any[] = load("markets_top1000.json");
const byId = new Map(top.map((c) => [c.id, c]));
const rankRarity = (rank: number): Card["rarity"] => (rank <= 20 ? "legendary" : rank <= 150 ? "epic" : "rare");

const fromCoin = (c: any, album: AlbumId, rarity?: Card["rarity"]): Card => ({
  id: c.id,
  symbol: c.symbol.toUpperCase(),
  name: c.name,
  image: c.image,
  album,
  rarity: rarity ?? rankRarity(c.market_cap_rank ?? 999),
  price: c.current_price,
  change24h: round(c.price_change_percentage_24h ?? 0),
  change7d: round(c.price_change_percentage_7d_in_currency ?? 0),
  rank: c.market_cap_rank ?? null,
});
const round = (x: number) => Math.round(x * 10) / 10;
const pick = (ids: string[], album: AlbumId, rarity?: Card["rarity"]) =>
  ids.map((id) => byId.get(id)).filter(Boolean).map((c) => fromCoin(c, album, rarity));

const cards: Card[] = [];

// Blue chips: majors only (no stablecoins, exchange tokens or RWA credit notes).
cards.push(...pick(["bitcoin", "ethereum", "binancecoin", "ripple", "solana", "hyperliquid", "dogecoin", "zcash", "chainlink", "cardano"], "blue-chips", "legendary"));
cards.push(...pick(["bitcoin-cash", "litecoin", "uniswap", "avalanche-2", "sui", "hedera-hashgraph", "aave", "ethena", "ondo-finance", "polkadot"], "blue-chips", "epic"));

// Tokenized stocks: one card per company (largest issuer wins), common shares only.
const stockFiles = ["cat_tokenized-stock.json", "cat_xstocks-ecosystem.json", "cat_ondo-tokenized-assets.json", "cat_bstocks-ecosystem.json"];
const groups = new Map<string, any[]>();
for (const f of stockFiles) for (const s of load(f)) {
  if (stockKind(s.name) !== "common" || !s.market_cap) continue;
  const k = stockUnderlying(s.name);
  if (k && !groups.get(k)?.some((x) => x.id === s.id)) groups.set(k, [...(groups.get(k) ?? []), s]);
}
const stocks = [...groups.entries()]
  .map(([k, list]) => ({ k, list, cap: list.reduce((a, x) => a + x.market_cap, 0), vol: list.reduce((a, x) => a + (x.total_volume ?? 0), 0) }))
  .filter((g) => g.vol > 100_000)
  .sort((a, b) => b.cap - a.cap)
  .slice(0, 16);
stocks.forEach((g, i) => {
  const best = g.list.sort((a, b) => b.market_cap - a.market_cap)[0];
  const display = g.k.replace(/\b\w/g, (m) => m.toUpperCase());
  const ticker = best.symbol.toUpperCase().replace(/(X|B|ON)$/, "");
  cards.push({ ...fromCoin(best, "stocks", i < 6 ? "legendary" : "epic"), id: `stock-${g.k.replace(/\s+/g, "-")}`, name: display, symbol: ticker });
});

// Gold and hard assets: one card per metal, not per issuer.
cards.push(...pick(["tether-gold"], "hard-assets", "legendary").map((c) => ({ ...c, name: "Gold", symbol: "XAU" })));
cards.push(...pick(["kinesis-silver"], "hard-assets", "epic").map((c) => ({ ...c, name: "Silver", symbol: "XAG" })));
for (const s of load("cat_tokenized-commodities.json")) {
  if (/uranium|emerald/i.test(s.name)) cards.push({ ...fromCoin(s, "hard-assets", "rare"), name: s.name.replace(/^Verified /, "") });
}

// AI tokens.
cards.push(...pick(["near", "bittensor", "render-token", "worldcoin-wld"], "ai", "epic"));
cards.push(...pick(["fetch-ai", "virtual-protocol", "grass", "akash-network", "the-graph", "arkham", "ocean-protocol", "ai-rig-complex", "zerebro", "aixbt"], "ai", "rare"));

// Solana memes: ranked memes keep their rank rarity, the long tail from trending pools is Common.
cards.push(...pick(["pudgy-penguins", "official-trump", "bonk", "dogwifcoin", "fartcoin", "useless-3", "book-of-meme", "moo-deng", "peanut-the-squirrel", "popcat", "cat-in-a-dogs-world", "gigachad-2"], "sol-memes"));

async function longTail(): Promise<Card[]> {
  const seen = new Set(cards.map((c) => c.symbol));
  const out: Card[] = [];
  for (const kind of ["trending_pools", "new_pools"]) {
    for (let page = 1; page <= 3 && out.length < 30; page++) {
      const r = await fetch(`https://api.geckoterminal.com/api/v2/networks/solana/${kind}?page=${page}&include=base_token`);
      if (!r.ok) break;
      const d = await r.json();
      const toks = new Map((d.included ?? []).map((t: any) => [t.id, t.attributes]));
      for (const p of d.data ?? []) {
        const t: any = toks.get(p.relationships.base_token.data.id);
        const a = p.attributes;
        if (!t || Number(a.reserve_in_usd) < 5000) continue;
        if (!t.image_url || MISSING_LOGO.test(t.image_url) || flagName(t.name, t.symbol)) continue;
        const sym = String(t.symbol).toUpperCase();
        if (seen.has(sym) || /xstock|tokenized/i.test(t.name) || ["SOL", "USDC", "USDT", "WSOL"].includes(sym) || (t.coingecko_coin_id && byId.has(t.coingecko_coin_id))) continue;
        seen.add(sym);
        const h24 = round(Number(a.price_change_percentage?.h24 ?? 0));
        out.push({
          id: `sol-${t.address}`, symbol: sym.slice(0, 10), name: String(t.name).slice(0, 28), image: t.image_url, album: "sol-memes",
          rarity: "common", price: Number(a.base_token_price_usd), change24h: h24, change7d: h24, rank: null, pool: a.address,
        });
        if (out.length >= 30) break;
      }
      await new Promise((res) => setTimeout(res, 2500));
    }
  }
  return out;
}

(async () => {
  cards.push(...(await longTail()));
  // HOT: 7 d >= +30% (long tail: 24 h >= +80%, the only change the pools endpoint returns).
  for (const c of cards) c.hot = c.rarity === "common" ? c.change24h >= 80 : c.change7d >= 30;
  mkdirSync("lib/catalog", { recursive: true });
  writeFileSync("lib/catalog/season.json", JSON.stringify({ season: 1, snapshot: date, cards }, null, 1));
  const count = (f: (c: Card) => boolean) => cards.filter(f).length;
  console.log(`season: ${cards.length} cards`);
  for (const a of ["blue-chips", "stocks", "hard-assets", "ai", "sol-memes"]) console.log(a, count((c) => c.album === a), ["legendary", "epic", "rare", "common"].map((r) => `${r[0]}${count((c) => c.album === a && c.rarity === r)}`).join(" "));
  console.log("hot", count((c) => !!c.hot), cards.filter((c) => c.hot).map((c) => c.symbol).join(" "));
})();
