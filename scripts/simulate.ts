// Economy Monte Carlo: 30 days, four kinds of player, real drawPack + economy config.
// Run: npx tsx scripts/simulate.ts [variant]   -> writes docs/phase0/sim/<variant>.json
import { writeFileSync, mkdirSync } from "node:fs";
import * as E from "../lib/economy";
import { drawPack, seededRng, type Rng } from "../lib/packs";

type Rarity = E.Rarity;

// Season catalog shape (cards per album per rarity). Replaced by the audited season in Phase 1.
export interface AlbumDef { id: string; counts: Partial<Record<Rarity, number>> }
const SEASONS: Record<string, AlbumDef[]> = {
  // Draft from the audit: albums follow categories, rarity follows market-cap rank.
  draft: [
    { id: "blue-chips", counts: { legendary: 10, epic: 10 } },
    { id: "stocks", counts: { legendary: 6, epic: 14 } },
    { id: "gold", counts: { legendary: 2, epic: 2, rare: 4 } },
    { id: "ai", counts: { epic: 4, rare: 16 } },
    { id: "sol-memes", counts: { rare: 10, common: 40 } },
  ],
};

interface Variant {
  season: string; craft: boolean; note: string;
  premiumPrice?: number; burn?: Partial<Record<Rarity, number>>; albumReward?: number; questReward?: number;
}
const VARIANTS: Record<string, Variant> = {
  spec: { season: "draft", craft: false, note: "spec numbers, no crafting" },
  craft: { season: "draft", craft: true, note: "spec numbers + craft missing cards with $STONK" },
};
// Ad-hoc sweeps: SIM_VARIANT='{"season":"...","craft":true,...}' npx tsx scripts/simulate.ts name
if (process.env.SIM_VARIANT) VARIANTS[process.argv[2] ?? "adhoc"] = JSON.parse(process.env.SIM_VARIANT);

interface Profile {
  id: string;
  /** Hours of the day when the player opens the app. */
  checks: number[];
  burns: boolean;
  buysPremium: boolean;
  questsPerDay: number;
}
const PROFILES: Profile[] = [
  { id: "grinder", checks: Array.from({ length: 32 }, (_, i) => 8 + i * 0.5), burns: true, buysPremium: true, questsPerDay: 3 },
  { id: "regular", checks: [9, 13, 21], burns: true, buysPremium: true, questsPerDay: 3 },
  { id: "daily", checks: [20], burns: true, buysPremium: true, questsPerDay: 3 },
  { id: "hoarder", checks: [9, 13, 21], burns: false, buysPremium: false, questsPerDay: 2 },
];

const DAYS = 30;
const RUNS = 300;

function buildCatalog(albums: AlbumDef[]) {
  const byRarity: Record<Rarity, number[]> = { common: [], rare: [], epic: [], legendary: [] };
  const cardAlbum: number[] = [];
  const cardRarity: Rarity[] = [];
  albums.forEach((a, ai) => {
    for (const [r, n] of Object.entries(a.counts) as [Rarity, number][]) {
      for (let k = 0; k < n; k++) {
        byRarity[r].push(cardAlbum.length);
        cardAlbum.push(ai);
        cardRarity.push(r);
      }
    }
  });
  return { byRarity, cardAlbum, cardRarity, size: cardAlbum.length };
}

interface RunResult {
  balance: number[]; // end of each day
  albumsDone: number[]; // end of each day
  ownedPct: number[]; // distinct cards owned / catalog
  firstAlbumDay: number | null;
  allAlbumsDay: number | null;
  firstLegendaryHours: number | null;
  firstLegendaryPacks: number | null;
  pityTriggers: number;
  premiumBought: number;
  packsOpened: number;
  crafted: number;
  idleChecks: number; // checks with nothing useful to do (no packs, nothing to buy or craft)
}

function run(profile: Profile, variant: Variant, rng: Rng): RunResult {
  const premiumPrice = variant.premiumPrice ?? E.PREMIUM_PACK_PRICE;
  const burnValue = { ...E.BURN_VALUE, ...variant.burn };
  const albumReward = variant.albumReward ?? E.ALBUM_COMPLETE_REWARD;
  const questReward = variant.questReward ?? E.QUEST_REWARD;
  const cat = buildCatalog(SEASONS[variant.season]);
  const owned = new Array(cat.size).fill(0);
  const albumNeed = SEASONS[variant.season].map((a) => Object.values(a.counts).reduce((s, n) => s + (n ?? 0), 0));
  const albumHave = albumNeed.map(() => 0);
  const albumDone = albumNeed.map(() => false);
  let balance = 0, pity = 0, stock = 1, lastTick = 0;
  const res: RunResult = {
    balance: [], albumsDone: [], ownedPct: [], firstAlbumDay: null, allAlbumsDay: null,
    firstLegendaryHours: null, firstLegendaryPacks: null, pityTriggers: 0, premiumBought: 0,
    packsOpened: 0, crafted: 0, idleChecks: 0,
  };
  const timerH = E.PACK_TIMER_MS / 3_600_000;

  const gain = (card: number, hour: number, day: number) => {
    if (owned[card]++ === 0) {
      const a = cat.cardAlbum[card];
      if (++albumHave[a] === albumNeed[a] && !albumDone[a]) {
        albumDone[a] = true;
        balance += albumReward;
        if (res.firstAlbumDay === null) res.firstAlbumDay = day + hour / 24;
        if (albumDone.every(Boolean) && res.allAlbumsDay === null) res.allAlbumsDay = day + hour / 24;
      }
    } else if (profile.burns) {
      owned[card]--;
      balance += burnValue[cat.cardRarity[card]]; // combo bonus ignored: burns happen in small batches here
    }
  };

  const open = (kind: E.PackKind, t: number, day: number) => {
    const roll = drawPack({ kind, pityCounter: pity, guaranteeEpic: res.packsOpened === 0 }, rng);
    pity = roll.pityCounter;
    res.packsOpened++;
    if (roll.pityTriggered) res.pityTriggers++;
    for (const r of roll.rarities) {
      if (r === "legendary" && res.firstLegendaryHours === null) {
        res.firstLegendaryHours = t;
        res.firstLegendaryPacks = res.packsOpened;
      }
      const pool = cat.byRarity[r];
      gain(pool[Math.floor(rng() * pool.length)], t % 24, day);
    }
  };

  for (let day = 0; day < DAYS; day++) {
    balance += questReward * profile.questsPerDay;
    for (const h of profile.checks) {
      const t = day * 24 + h;
      const ticks = Math.floor((t - lastTick) / timerH);
      stock = Math.min(E.PACK_STOCK_CAP, stock + ticks);
      lastTick += ticks * timerH;
      let useful = stock > 0;
      while (stock > 0) { stock--; open("free", t, day); }
      while (profile.buysPremium && balance >= premiumPrice) {
        balance -= premiumPrice; res.premiumBought++; open("premium", t, day); useful = true;
      }
      if (variant.craft && profile.burns) {
        // Craft the cheapest missing cards of the album closest to completion.
        const order = albumNeed.map((_, i) => i).filter((i) => !albumDone[i]).sort((a, b) => (albumNeed[a] - albumHave[a]) - (albumNeed[b] - albumHave[b]));
        for (const a of order) {
          const missing = owned.map((n, c) => (n === 0 && cat.cardAlbum[c] === a ? c : -1)).filter((c) => c >= 0)
            .sort((x, y) => E.CRAFT_COST[cat.cardRarity[x]] - E.CRAFT_COST[cat.cardRarity[y]]);
          for (const c of missing) {
            if (balance < E.CRAFT_COST[cat.cardRarity[c]]) break;
            balance -= E.CRAFT_COST[cat.cardRarity[c]]; res.crafted++; useful = true; gain(c, h, day);
          }
        }
      }
      if (!useful) res.idleChecks++;
    }
    res.balance.push(balance);
    res.albumsDone.push(albumDone.filter(Boolean).length);
    res.ownedPct.push(owned.filter((n) => n > 0).length / cat.size);
  }
  return res;
}

const pct = (xs: number[], p: number) => { const s = [...xs].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; };
const med = (xs: (number | null)[]) => { const v = xs.filter((x): x is number => x !== null); return v.length ? pct(v, 0.5) : null; };

const variantId = process.argv[2] ?? "spec";
const variant = VARIANTS[variantId];
const out: Record<string, unknown> = { variant: variantId, note: variant.note, days: DAYS, runs: RUNS, season: SEASONS[variant.season] };
console.log(`variant ${variantId}: ${variant.note}`);
for (const p of PROFILES) {
  const runs = Array.from({ length: RUNS }, (_, i) => run(p, variant, seededRng(1000 + i)));
  const series = (k: "balance" | "albumsDone" | "ownedPct") => Array.from({ length: DAYS }, (_, d) => {
    const v = runs.map((r) => r[k][d]);
    return { p10: pct(v, 0.1), p50: pct(v, 0.5), p90: pct(v, 0.9) };
  });
  const summary = {
    packsPerDay: med(runs.map((r) => r.packsOpened / DAYS)),
    premiumPerDay: med(runs.map((r) => r.premiumBought / DAYS)),
    firstLegendaryHours: med(runs.map((r) => r.firstLegendaryHours)),
    firstLegendaryPacks: med(runs.map((r) => r.firstLegendaryPacks)),
    pityTriggers30d: med(runs.map((r) => r.pityTriggers)),
    firstAlbumDay: med(runs.map((r) => r.firstAlbumDay)),
    shareWithAlbumBy30: runs.filter((r) => r.firstAlbumDay !== null).length / RUNS,
    allAlbumsDay: med(runs.map((r) => r.allAlbumsDay)),
    shareAllAlbumsBy30: runs.filter((r) => r.allAlbumsDay !== null).length / RUNS,
    ownedPctDay7: med(runs.map((r) => r.ownedPct[6])),
    ownedPctDay30: med(runs.map((r) => r.ownedPct[29])),
    crafted30d: med(runs.map((r) => r.crafted)),
    idleCheckShare: med(runs.map((r) => r.idleChecks / (DAYS * p.checks.length))),
  };
  out[p.id] = { summary, balance: series("balance"), albumsDone: series("albumsDone"), ownedPct: series("ownedPct") };
  console.log(p.id.padEnd(8), JSON.stringify(summary));
}
mkdirSync("docs/phase0/sim", { recursive: true });
writeFileSync(`docs/phase0/sim/${variantId}.json`, JSON.stringify(out, null, 1));
