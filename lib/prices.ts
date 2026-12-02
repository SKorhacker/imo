// Mock live prices. Each card drifts around its snapshot price along a smooth, deterministic path
// (same time -> same price on every screen), so "your card pumped since you pulled it" works
// across sessions. TODO(data): replace with the server route polling Coingecko /simple/price.
import type { Card } from "./catalog/types";
import type { Rarity } from "./economy";

const VOL: Record<Rarity, number> = { legendary: 0.035, epic: 0.06, rare: 0.09, common: 0.22 };
const EPOCH = Date.UTC(2026, 11, 2);

function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0) / 4294967296;
}

/** Log-price offset at time t: a few incommensurable sines (hours to days) plus a fast jitter. */
function wiggle(id: string, t: number, boost: number) {
  const h = hash(id), hrs = (t - EPOCH) / 3_600_000;
  const slow = Math.sin(hrs / 31 + h * 40) * 0.9 + Math.sin(hrs / 7.3 + h * 17) * 0.6 + Math.sin(hrs / 1.7 + h * 9) * 0.35;
  const fast = Math.sin(t / 2300 + h * 99) * 0.05 + Math.sin(t / 900 + h * 7) * 0.03;
  return (slow + fast) * boost;
}

let volBoost = 1;
export const setVolatilityBoost = (b: number) => (volBoost = b);

export function priceAt(card: Card, t = Date.now()) {
  return card.price * Math.exp(VOL[card.rarity] * wiggle(card.id, t, volBoost) - VOL[card.rarity] * wiggle(card.id, EPOCH, volBoost));
}

export function change24h(card: Card, t = Date.now()) {
  const drift = (priceAt(card, t) / priceAt(card, t - 86_400_000) - 1) * 100;
  return card.change24h * 0.6 + drift;
}

/** 7 days of hourly points for the card sheet chart. */
export function series7d(card: Card, t = Date.now()) {
  return Array.from({ length: 169 }, (_, i) => priceAt(card, t - (168 - i) * 3_600_000));
}

export function formatPrice(p: number) {
  if (p >= 1000) return `$${p.toLocaleString("en-US", { maximumFractionDigits: 0 })}`;
  if (p >= 1) return `$${p.toFixed(2)}`;
  if (p >= 0.01) return `$${p.toFixed(4)}`;
  const digits = Math.max(2, -Math.floor(Math.log10(p)) + 2);
  return `$${p.toFixed(Math.min(digits, 10))}`;
}

export const formatPct = (x: number) => `${x >= 0 ? "+" : "−"}${Math.abs(x).toFixed(Math.abs(x) >= 100 ? 0 : 1)}%`;
