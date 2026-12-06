// The card catalog is the app's lib/catalog/season.json. Bloc 4 adds the CoinGecko source of each card:
// coin id for /simple/price, or Solana token address for the onchain endpoint.
import { readFileSync, existsSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

export type CardKind = "crypto" | "stock";
export type CardSource = { type: "coin"; coinId: string } | { type: "onchain"; network: "solana"; token: string; pool: string };

export interface CatalogCard {
  id: string;
  symbol: string;
  name: string;
  album: string;
  rarity: "common" | "rare" | "epic" | "legendary";
  kind: CardKind;
  source: CardSource | null;
}

interface SeasonCard { id: string; symbol: string; name: string; album: string; rarity: CatalogCard["rarity"]; pool?: string }

const here = dirname(fileURLToPath(import.meta.url));
/** stock card id -> CoinGecko coin id, written by scripts/capture-fixtures.ts from /coins/markets (matched on logo URL). */
export const STOCK_MAP_PATH = resolve(here, "../fixtures/stock-map.json");

export function loadCatalog(seasonPath: string, stockMapPath = STOCK_MAP_PATH): CatalogCard[] {
  const season = JSON.parse(readFileSync(resolve(seasonPath), "utf8")) as { cards: SeasonCard[] };
  const stockMap: Record<string, string> = existsSync(stockMapPath) ? JSON.parse(readFileSync(stockMapPath, "utf8")).map : {};
  return season.cards.map((c) => toCatalogCard(c, stockMap));
}

export function toCatalogCard(c: SeasonCard, stockMap: Record<string, string>): CatalogCard {
  const kind: CardKind = c.album === "stocks" ? "stock" : "crypto";
  let source: CardSource | null;
  if (c.pool && c.id.startsWith("sol-")) source = { type: "onchain", network: "solana", token: c.id.slice(4), pool: c.pool };
  else if (kind === "stock") source = stockMap[c.id] ? { type: "coin", coinId: stockMap[c.id]! } : null;
  else source = { type: "coin", coinId: c.id };
  return { id: c.id, symbol: c.symbol, name: c.name, album: c.album, rarity: c.rarity, kind, source };
}
