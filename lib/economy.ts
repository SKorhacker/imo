// Every tunable number in STONKS lives here. The simulation (scripts/simulate.ts) and the
// odds test (scripts/odds-test.ts) import this file, so the curves always match the game.

export type Rarity = "common" | "rare" | "epic" | "legendary";
export const RARITIES: Rarity[] = ["common", "rare", "epic", "legendary"];

export const BURN_VALUE: Record<Rarity, number> = { common: 5, rare: 20, epic: 100, legendary: 400 };
export const CRAFT_COST: Record<Rarity, number> = { common: 40, rare: 100, epic: 400, legendary: 1600 }; // later
export const HOT_BURN_MULTIPLIER = 2;

export type PackKind = "free" | "premium";
export type SlotOdds = Partial<Record<Rarity, number>>;

/** Five slots per pack. Slot weights must sum to 1. */
export const PACK_ODDS: Record<PackKind, SlotOdds[]> = {
  free: [
    { common: 1 },
    { common: 1 },
    { common: 1 },
    { rare: 0.8, epic: 0.17, legendary: 0.03 },
    { common: 0.6, rare: 0.28, epic: 0.1, legendary: 0.02 },
  ],
  premium: [
    { common: 1 },
    { common: 1 },
    { common: 1 },
    { epic: 0.85, legendary: 0.15 },
    { rare: 0.5, epic: 0.35, legendary: 0.15 },
  ],
};

/** ?demo=1: boosted odds for the video recording. */
export const DEMO_PACK_ODDS: Record<PackKind, SlotOdds[]> = {
  free: [
    { common: 1 },
    { common: 1 },
    { rare: 1 },
    { epic: 0.6, legendary: 0.4 },
    { rare: 0.3, epic: 0.4, legendary: 0.3 },
  ],
  premium: [
    { common: 1 },
    { rare: 1 },
    { epic: 1 },
    { epic: 0.5, legendary: 0.5 },
    { epic: 0.4, legendary: 0.6 },
  ],
};

export const PREMIUM_PACK_PRICE = 400;
export const STREAK_FREEZE_PRICE = 600;

export const PACK_TIMER_MS = 10 * 60 * 1000;
export const DEMO_PACK_TIMER_MS = 15 * 1000;
export const PACK_STOCK_CAP = 15;

/** Guaranteed Legendary in the wild slot on the Nth pack without one (counts free + premium). */
export const PITY_LEGENDARY_AFTER = 40;

/** Burning n cards at once: multiplier grows linearly from 1.0 at 1 card to MAX at COMBO_FULL_AT cards. */
export const COMBO_MAX = 1.5;
export const COMBO_FULL_AT = 20;
export function comboMultiplier(n: number): number {
  if (n <= 1) return 1;
  const t = Math.min(1, (n - 1) / (COMBO_FULL_AT - 1));
  return Math.round((1 + t * (COMBO_MAX - 1)) * 100) / 100;
}

export const XP = { openPack: 10, newCard: 5, burnCard: 1, questDone: 30, newLegendary: 50 };
/** XP needed to go from level L to L+1. */
export const xpForLevel = (level: number) => 100 + 40 * (level - 1);

/** Weekly league score per NEW card pulled (duplicates score nothing). */
export const LEAGUE_POINTS: Record<Rarity, number> = { common: 1, rare: 3, epic: 10, legendary: 40 };

export const ALBUM_COMPLETE_REWARD = 800;
export const QUEST_REWARD = 60;
