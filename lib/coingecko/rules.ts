// Catalog rules shared by the Phase 0 audit and (later) the server-side catalog builder.
// Pure functions over Coingecko / GeckoTerminal payloads; no network here.
import { RegExpMatcher, englishDataset, englishRecommendedTransformers } from "obscenity";

const profanity = new RegExpMatcher({ ...englishDataset.build(), ...englishRecommendedTransformers });

/** Words that mark scams, rugs or impersonation in long-tail token names. */
const SCAM_WORDS = /\b(airdrop|claim|giveaway|free ?money|presale|rug|scam|honeypot|official|v2 ?migration|2\.0)\b/i;

export function flagName(name: string, symbol: string): string | null {
  const text = `${name} ${symbol}`;
  if (profanity.hasMatch(text)) return "profanity";
  if (SCAM_WORDS.test(text)) return "scam-word";
  if (/https?:|\.com|\.io|t\.me/i.test(text)) return "url-in-name";
  return null;
}

/** Strip issuer branding so the same company from several issuers groups together. */
export function stockUnderlying(name: string): string {
  return name
    .replace(/\s*\((bStocks|Ondo|Backed|Remora|Reality|PreStocks|Dinari)[^)]*\)\s*/gi, " ")
    .replace(/\s*•\s*Robinhood Token/i, "")
    .replace(/\b(xStocks?|bStocks?|Tokenized Stock|Tokenized|Reality)\b/gi, "")
    .replace(/\b(Class [A-C]|Corporation|Corp\.?|Inc\.?|Incorporated|Holdings|Group|Technologies|Technology|Platforms|N\.?V\.?|plc|Ltd\.?|& Co\.?)\b/gi, "")
    .replace(/[^a-z0-9 ]/gi, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase()
    .replace(/^(circle internet|circle)$/, "circle")
    .replace(/^(microstrategy|strategy)$/, "strategy");
}

/** Preferred shares, pre-IPO and fund wrappers are not "the stock" a player recognises. */
export function stockKind(name: string): "common" | "preferred" | "pre-ipo" | "etf" {
  if (/\b(preferred|pp variable|stretch|strife|strike)\b/i.test(name)) return "preferred";
  if (/\b(spacex|anthropic|openai|xai|stripe|databricks)\b/i.test(name)) return "pre-ipo";
  if (/\b(etf|trust|fund|s&p|sp ?500|nasdaq|qqq|spy|index)\b/i.test(name)) return "etf";
  if (/\bsecuritize\b/i.test(name)) return "etf"; // a company token, not a listed share
  return "common";
}

/** A card whose price barely moves is dead weight in a game about moving cards. */
export function isFlat(c: { price_change_percentage_7d_in_currency?: number | null; price_change_percentage_24h?: number | null }) {
  return Math.abs(c.price_change_percentage_7d_in_currency ?? 0) < 1 && Math.abs(c.price_change_percentage_24h ?? 0) < 0.3;
}

export const MISSING_LOGO = /missing|placeholder/i;
