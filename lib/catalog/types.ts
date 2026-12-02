import type { Rarity } from "../economy";

export type AlbumId = "blue-chips" | "stocks" | "hard-assets" | "ai" | "sol-memes";

export interface Card {
  id: string;
  symbol: string;
  name: string;
  image: string;
  album: AlbumId;
  rarity: Rarity;
  /** Snapshot price in USD; the app ticks it live through PriceService. */
  price: number;
  change24h: number;
  change7d: number;
  rank: number | null;
  hot?: boolean;
  /** Solana pool address for long-tail cards. */
  pool?: string;
}

export interface AlbumDef {
  id: AlbumId;
  name: string;
  blurb: string;
  emoji: string;
}

export const ALBUMS: AlbumDef[] = [
  { id: "hard-assets", name: "Gold & Hard Assets", blurb: "Shiny rocks. Boomer approved.", emoji: "⛏" },
  { id: "blue-chips", name: "Blue Chips", blurb: "The big boys of crypto.", emoji: "◆" },
  { id: "stocks", name: "Tokenized Stocks", blurb: "Wall Street, on-chain.", emoji: "▲" },
  { id: "ai", name: "AI Tokens", blurb: "Robots with bags.", emoji: "◎" },
  { id: "sol-memes", name: "Solana Memes", blurb: "The long tail. Pure chaos.", emoji: "☻" },
];
