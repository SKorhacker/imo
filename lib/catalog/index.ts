import season from "./season.json";
import type { Card, AlbumId } from "./types";
import type { Rarity } from "../economy";

export * from "./types";

export const CARDS = season.cards as Card[];
export const SEASON = { id: season.season, snapshot: season.snapshot };
export const CARD_BY_ID = new Map(CARDS.map((c) => [c.id, c]));
export const CARDS_BY_RARITY: Record<Rarity, Card[]> = { common: [], rare: [], epic: [], legendary: [] };
for (const c of CARDS) CARDS_BY_RARITY[c.rarity].push(c);
export const CARDS_BY_ALBUM = (id: AlbumId) => CARDS.filter((c) => c.album === id);

export const RARITY_META: Record<Rarity, { label: string; color: string; shape: string; order: number }> = {
  common: { label: "Common", color: "var(--common)", shape: "circle", order: 0 },
  rare: { label: "Rare", color: "var(--rare)", shape: "diamond", order: 1 },
  epic: { label: "Epic", color: "var(--epic)", shape: "hexagon", order: 2 },
  legendary: { label: "Legendary", color: "var(--legend)", shape: "star", order: 3 },
};
