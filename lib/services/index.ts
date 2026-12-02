// Service interfaces + local mocks. The UI only talks to these interfaces, so the on-chain
// versions plug in without touching components.
import { CARDS_BY_RARITY, CARD_BY_ID, CARDS, type Card } from "../catalog";
import { drawPack, seededRng, type Rng } from "../packs";
import { BURN_VALUE, HOT_BURN_MULTIPLIER, comboMultiplier, type PackKind, type Rarity } from "../economy";
import { priceAt } from "../prices";

const latency = (ms = 220) => new Promise((r) => setTimeout(r, ms + Math.random() * 120));

export interface User { id: string; handle: string; wallet: string | null }
export interface Pull { cardId: string; rarity: Rarity; hot: boolean; price: number }
export interface BurnLine { cardId: string; copies: number; hotCopies: number }
export interface LeaguePlayer { id: string; handle: string; points: number; isYou?: boolean; demo: boolean }

export interface AuthService { currentUser(): Promise<User> }
export interface PackService {
  open(opts: { kind: PackKind; pityCounter: number; demo: boolean; guaranteeEpic?: boolean }): Promise<{ pulls: Pull[]; pityCounter: number; pityTriggered: boolean }>;
}
export interface EconomyService { burnQuote(lines: BurnLine[]): { base: number; multiplier: number; total: number; cards: number }; burn(lines: BurnLine[]): Promise<number> }
export interface LeaderboardService { group(weekId: string, you: { handle: string; points: number }, tierIndex: number): LeaguePlayer[] }

// TODO(onchain): Privy email login -> embedded Solana wallet.
export const authService: AuthService = {
  async currentUser() {
    await latency(80);
    return { id: "local", handle: "you", wallet: null };
  },
};

const rng: Rng = seededRng(Date.now() & 0xffffffff);

// TODO(onchain): ORAO VRF request + fulfilment; card mint as compressed NFT.
export const packService: PackService = {
  async open({ kind, pityCounter, demo, guaranteeEpic }) {
    await latency(demo ? 60 : 180);
    const roll = drawPack({ kind, pityCounter, demo, guaranteeEpic }, rng);
    const now = Date.now();
    const pulls = roll.rarities.map((r) => {
      const pool = CARDS_BY_RARITY[r];
      // Demo: lean toward hot cards so HOT shows up on camera.
      const hotPool = pool.filter((c) => c.hot);
      const card: Card = demo && hotPool.length && rng() < 0.2 ? hotPool[Math.floor(rng() * hotPool.length)] : pool[Math.floor(rng() * pool.length)];
      return { cardId: card.id, rarity: r, hot: !!card.hot, price: priceAt(card, now) };
    });
    return { pulls, pityCounter: roll.pityCounter, pityTriggered: roll.pityTriggered };
  },
};

// TODO(onchain): Token-2022 NonTransferable $STONK mint; burn = card burn ix + $STONK mint ix.
export const economyService: EconomyService = {
  burnQuote(lines) {
    let base = 0, cards = 0;
    for (const l of lines) {
      const c = CARD_BY_ID.get(l.cardId);
      if (!c) continue;
      cards += l.copies;
      base += BURN_VALUE[c.rarity] * (l.copies - l.hotCopies) + BURN_VALUE[c.rarity] * HOT_BURN_MULTIPLIER * l.hotCopies;
    }
    const multiplier = comboMultiplier(cards);
    return { base, multiplier, total: Math.round(base * multiplier), cards };
  },
  async burn(lines) {
    await latency(120);
    return this.burnQuote(lines).total;
  },
};

// Demo data: seeded fake players so the league screen has a group. Labelled "demo" in the UI.
const NAMES = ["moonboi", "wenlambo", "satsstacker", "rektangle", "pumpkinspice", "bagholdr", "candlewick", "dipbuyer", "gmgm", "ngmi_not", "hodlbear", "ser_ape", "liquidated", "greenday", "fomo_fred", "chartwizard", "rugproof", "degen_dan", "touchgrass", "laser_eyes", "bullrun", "jpeg_jules", "notfinadv", "alpha_al", "stonksmith", "exitliq", "ponzi_pam", "gasless", "shillbert", "wagmi_wes"];

export const leaderboardService: LeaderboardService = {
  group(weekId, you, tierIndex) {
    const r = seededRng([...weekId].reduce((a, c) => a * 31 + c.charCodeAt(0), 7) + tierIndex);
    const weekStart = mondayUtc(new Date()).getTime();
    const progress = Math.min(1, (Date.now() - weekStart) / (7 * 86_400_000));
    const players: LeaguePlayer[] = NAMES.slice(0, 29).map((h, i) => {
      const skill = 20 + r() * 220 * (1 + tierIndex * 0.35);
      const pace = 0.6 + r() * 0.8;
      return { id: `demo-${i}`, handle: h, points: Math.round(skill * Math.min(1, progress * pace)), demo: true };
    });
    players.push({ id: "you", handle: you.handle, points: you.points, isYou: true, demo: false });
    return players.sort((a, b) => b.points - a.points);
  },
};

export function mondayUtc(d: Date) {
  const day = (d.getUTCDay() + 6) % 7;
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - day));
}
export const weekIdOf = (d: Date) => mondayUtc(d).toISOString().slice(0, 10);
export const ALL_CARD_COUNT = CARDS.length;
