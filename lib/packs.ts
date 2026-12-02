// Pure pack-drawing logic. PackService's mock and the Monte Carlo scripts both call drawPack,
// so the published odds, the game and the simulation can never drift apart.
// TODO(onchain): replace `rng` with ORAO VRF randomness; the logic stays the same.

import { PACK_ODDS, DEMO_PACK_ODDS, PITY_LEGENDARY_AFTER, type PackKind, type Rarity, type SlotOdds } from "./economy";

export type Rng = () => number;

/** mulberry32: small, fast, seedable. */
export function seededRng(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function rollSlot(odds: SlotOdds, rng: Rng): Rarity {
  let r = rng();
  for (const [rarity, p] of Object.entries(odds) as [Rarity, number][]) {
    if ((r -= p) < 0) return rarity;
  }
  return Object.keys(odds).at(-1) as Rarity;
}

export interface PackRoll {
  rarities: Rarity[];
  /** True when the pity rule forced the Legendary in the wild slot. */
  pityTriggered: boolean;
  /** Packs without a Legendary after this one (feed back into the next draw). */
  pityCounter: number;
}

export interface DrawOptions {
  kind: PackKind;
  /** Packs opened since the last Legendary, before this one. */
  pityCounter: number;
  demo?: boolean;
  /** Onboarding: the first pack holds at least one Epic. */
  guaranteeEpic?: boolean;
}

export function drawPack(opts: DrawOptions, rng: Rng): PackRoll {
  const table = (opts.demo ? DEMO_PACK_ODDS : PACK_ODDS)[opts.kind];
  const rarities = table.map((slot) => rollSlot(slot, rng));
  let pityTriggered = false;

  if (!rarities.includes("legendary") && opts.pityCounter + 1 >= PITY_LEGENDARY_AFTER) {
    rarities[rarities.length - 1] = "legendary";
    pityTriggered = true;
  }
  if (opts.guaranteeEpic && !rarities.some((r) => r === "epic" || r === "legendary")) {
    rarities[3] = "epic";
  }
  const hasLegendary = rarities.includes("legendary");
  return { rarities, pityTriggered, pityCounter: hasLegendary ? 0 : opts.pityCounter + 1 };
}
