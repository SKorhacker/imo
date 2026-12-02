"use client";
// Game state, persisted to IndexedDB (falls back to memory if storage is blocked).
// TODO(onchain): collection, balance and burns move on-chain; this store becomes a cache.
import { create } from "zustand";
import { persist, createJSONStorage, type StateStorage } from "zustand/middleware";
import { get as idbGet, set as idbSet, del as idbDel } from "idb-keyval";
import * as E from "./economy";
import { CARD_BY_ID, CARDS_BY_ALBUM, ALBUMS, type AlbumId } from "./catalog";
import { packService, economyService, leaderboardService, weekIdOf, type Pull, type BurnLine } from "./services";
import { priceAt } from "./prices";

const memory = new Map<string, string>();
const storage: StateStorage = {
  getItem: async (k) => { try { return (await idbGet(k)) ?? null; } catch { return memory.get(k) ?? null; } },
  setItem: async (k, v) => { try { await idbSet(k, v); } catch { memory.set(k, v); } },
  removeItem: async (k) => { try { await idbDel(k); } catch { memory.delete(k); } },
};

export interface Owned { count: number; hot: number; firstAt: number; priceAtPull: number }
export interface Burned { cardId: string; price: number; at: number }
export type QuestKind = "open" | "burnCommons" | "pullHot" | "pullEpic" | "combo";
export interface Quest { id: string; kind: QuestKind; label: string; target: number; progress: number; claimed: boolean }
export const LEAGUES = ["Bronze", "Silver", "Gold", "Diamond", "Moon"] as const;
export const CARD_BACKS = ["Navy", "Candle", "Mint", "Ember", "Gold Foil", "Moon"] as const;

export type Celebration =
  | { kind: "levelup"; level: number; unlock?: string }
  | { kind: "quest"; label: string; reward: number }
  | { kind: "album"; albumId: AlbumId; reward: number }
  | { kind: "promotion"; from: string; to: string }
  | { kind: "streak"; days: number };

export interface OpenResult { pulls: (Pull & { isNew: boolean })[]; xp: number; pityTriggered: boolean; kind: E.PackKind; leveledUp: boolean }

interface State {
  hydrated: boolean;
  onboarded: boolean;
  favorite: AlbumId | null;
  demo: boolean;
  stonk: number;
  xp: number;
  level: number;
  stock: number;
  lastTick: number;
  pity: number;
  packsOpened: number;
  totalBurned: number;
  collection: Record<string, Owned>;
  burned: Burned[];
  streak: { count: number; lastDay: string | null; best: number };
  quests: { day: string; items: Quest[] };
  league: { weekId: string; points: number; tier: number };
  albumsClaimed: AlbumId[];
  cardBack: number;
  queue: Celebration[];

  setDemo(d: boolean): void;
  tick(now?: number): void;
  ensureDay(): void;
  openPack(kind: E.PackKind, opts?: { guaranteeEpic?: boolean }): Promise<OpenResult | null>;
  burn(lines: BurnLine[]): Promise<number>;
  claimQuest(id: string): void;
  claimAlbum(id: AlbumId): void;
  finishOnboarding(fav: AlbumId): void;
  endWeekNow(): void;
  shiftCelebration(): void;
  grant(stonk: number): void;
  reset(): void;
}

export const today = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const yesterday = () => today(new Date(Date.now() - 86_400_000));

const QUEST_POOL: Omit<Quest, "id" | "progress" | "claimed">[] = [
  { kind: "open", label: "Open 3 packs", target: 3 },
  { kind: "open", label: "Open 6 packs", target: 6 },
  { kind: "burnCommons", label: "Burn 10 commons", target: 10 },
  { kind: "pullHot", label: "Pull a HOT card", target: 1 },
  { kind: "pullEpic", label: "Pull an Epic or better", target: 1 },
  { kind: "combo", label: "Burn 8 cards in one go", target: 8 },
];
function questsFor(day: string): Quest[] {
  let h = [...day].reduce((a, c) => (a * 33 + c.charCodeAt(0)) >>> 0, 5381);
  const pool = [...QUEST_POOL];
  const pickIdx = () => { h = (h * 1103515245 + 12345) >>> 0; return h % pool.length; };
  const first = pool.splice(0, 1)[0]; // always one "open packs" quest
  const out = [first];
  pool.splice(0, 1); // drop the second open quest
  while (out.length < 3) out.push(pool.splice(pickIdx(), 1)[0]);
  return out.map((q, i) => ({ ...q, id: `${day}-${i}`, progress: 0, claimed: false }));
}

const initial = () => ({
  onboarded: false, favorite: null, demo: false, stonk: 0, xp: 0, level: 1, stock: 3, lastTick: Date.now(),
  pity: 0, packsOpened: 0, totalBurned: 0, collection: {}, burned: [],
  streak: { count: 0, lastDay: null, best: 0 }, quests: { day: today(), items: questsFor(today()) },
  league: { weekId: weekIdOf(new Date()), points: 0, tier: 0 }, albumsClaimed: [], cardBack: 0, queue: [],
});

export const useGame = create<State>()(
  persist(
    (set, get) => {
      const addXp = (amount: number) => {
        let { xp, level, cardBack } = get();
        const q: Celebration[] = [];
        xp += amount;
        while (xp >= E.xpForLevel(level)) {
          xp -= E.xpForLevel(level);
          level++;
          const unlockIdx = Math.min(CARD_BACKS.length - 1, level - 1);
          const unlock = level - 1 < CARD_BACKS.length ? `${CARD_BACKS[unlockIdx]} card back` : undefined;
          if (unlock) cardBack = unlockIdx;
          q.push({ kind: "levelup", level, unlock });
        }
        set((s) => ({ xp, level, cardBack, queue: [...s.queue, ...q] }));
        return q.length > 0;
      };
      const progress = (kind: QuestKind, by: number, mode: "add" | "max" = "add") =>
        set((s) => ({
          quests: { ...s.quests, items: s.quests.items.map((q) => (q.kind !== kind || q.claimed ? q : { ...q, progress: Math.min(q.target, mode === "add" ? q.progress + by : Math.max(q.progress, by)) })) },
        }));
      const timer = () => (get().demo ? E.DEMO_PACK_TIMER_MS : E.PACK_TIMER_MS);

      return {
        ...initial(),
        hydrated: false,

        setDemo(d) { set({ demo: d }); },

        tick(now = Date.now()) {
          const { stock, lastTick } = get();
          if (stock >= E.PACK_STOCK_CAP) { if (now - lastTick > timer()) set({ lastTick: now }); return; }
          const n = Math.floor((now - lastTick) / timer());
          if (n > 0) set({ stock: Math.min(E.PACK_STOCK_CAP, stock + n), lastTick: stock + n >= E.PACK_STOCK_CAP ? now : lastTick + n * timer() });
        },

        ensureDay() {
          const s = get();
          const d = today();
          if (s.quests.day !== d) set({ quests: { day: d, items: questsFor(d) } });
          const wk = weekIdOf(new Date());
          if (s.league.weekId !== wk) get().endWeekNow();
          if (s.streak.lastDay && s.streak.lastDay !== d && s.streak.lastDay !== yesterday()) set({ streak: { ...s.streak, count: 0 } });
        },

        async openPack(kind, opts) {
          const s = get();
          if (kind === "free" && s.stock <= 0) return null;
          if (kind === "premium" && s.stonk < E.PREMIUM_PACK_PRICE) return null;
          if (kind === "free") set({ stock: s.stock - 1, lastTick: s.stock >= E.PACK_STOCK_CAP ? Date.now() : s.lastTick });
          else set({ stonk: s.stonk - E.PREMIUM_PACK_PRICE });

          const res = await packService.open({ kind, pityCounter: s.pity, demo: s.demo, guaranteeEpic: opts?.guaranteeEpic });
          const collection = { ...get().collection };
          let xp = E.XP.openPack, leaguePts = 0;
          const pulls = res.pulls.map((p) => {
            const prev = collection[p.cardId];
            const isNew = !prev;
            collection[p.cardId] = prev
              ? { ...prev, count: prev.count + 1, hot: prev.hot + (p.hot ? 1 : 0) }
              : { count: 1, hot: p.hot ? 1 : 0, firstAt: Date.now(), priceAtPull: p.price };
            if (isNew) { xp += E.XP.newCard + (p.rarity === "legendary" ? E.XP.newLegendary : 0); leaguePts += E.LEAGUE_POINTS[p.rarity]; }
            return { ...p, isNew };
          });

          // Streak: first pack of the day keeps it alive.
          const st = get().streak, d = today();
          let streak = st;
          const q: Celebration[] = [];
          if (st.lastDay !== d) {
            const count = st.lastDay === yesterday() ? st.count + 1 : 1;
            streak = { count, lastDay: d, best: Math.max(st.best, count) };
            if ([3, 7, 14, 30, 50, 100].includes(count)) q.push({ kind: "streak", days: count });
          }
          set((s2) => ({
            collection, pity: res.pityCounter, packsOpened: s2.packsOpened + 1, streak,
            league: { ...s2.league, points: s2.league.points + leaguePts }, queue: [...s2.queue, ...q],
          }));
          progress("open", 1);
          if (pulls.some((p) => p.hot)) progress("pullHot", 1);
          if (pulls.some((p) => p.rarity === "epic" || p.rarity === "legendary")) progress("pullEpic", 1);
          const leveledUp = addXp(xp);
          return { pulls, xp, pityTriggered: res.pityTriggered, kind, leveledUp };
        },

        async burn(lines) {
          const collection = { ...get().collection };
          const clean = lines
            .map((l) => {
              const o = collection[l.cardId];
              if (!o) return null;
              const copies = Math.min(l.copies, o.count);
              // Plain copies burn first; HOT copies only when nothing else is left.
              const hotCopies = Math.max(0, copies - (o.count - o.hot));
              return { cardId: l.cardId, copies, hotCopies };
            })
            .filter((l): l is BurnLine => !!l && l.copies > 0);
          const total = await economyService.burn(clean);
          let commons = 0, cards = 0;
          const burned = [...get().burned];
          for (const l of clean) {
            const o = collection[l.cardId];
            const card = CARD_BY_ID.get(l.cardId)!;
            if (card.rarity === "common") commons += l.copies;
            cards += l.copies;
            const left = o.count - l.copies;
            if (left <= 0) delete collection[l.cardId];
            else collection[l.cardId] = { ...o, count: left, hot: o.hot - l.hotCopies };
            burned.unshift({ cardId: l.cardId, price: priceAt(card), at: Date.now() });
          }
          set((s) => ({ collection, stonk: s.stonk + total, totalBurned: s.totalBurned + cards, burned: burned.slice(0, 60) }));
          progress("burnCommons", commons);
          progress("combo", cards, "max");
          addXp(cards * E.XP.burnCard);
          return total;
        },

        claimQuest(id) {
          const q = get().quests.items.find((x) => x.id === id);
          if (!q || q.claimed || q.progress < q.target) return;
          set((s) => ({
            stonk: s.stonk + E.QUEST_REWARD,
            quests: { ...s.quests, items: s.quests.items.map((x) => (x.id === id ? { ...x, claimed: true } : x)) },
            queue: [...s.queue, { kind: "quest", label: q.label, reward: E.QUEST_REWARD }],
          }));
          addXp(E.XP.questDone);
        },

        claimAlbum(id) {
          const s = get();
          if (s.albumsClaimed.includes(id)) return;
          if (!CARDS_BY_ALBUM(id).every((c) => s.collection[c.id])) return;
          set({ stonk: s.stonk + E.ALBUM_COMPLETE_REWARD, albumsClaimed: [...s.albumsClaimed, id], queue: [...s.queue, { kind: "album", albumId: id, reward: E.ALBUM_COMPLETE_REWARD }] });
          addXp(100);
        },

        finishOnboarding(fav) { set({ onboarded: true, favorite: fav }); },

        endWeekNow() {
          const s = get();
          const group = leaderboardService.group(s.league.weekId, { handle: "you", points: s.league.points }, s.league.tier);
          const rank = group.findIndex((p) => p.isYou) + 1;
          let tier = s.league.tier;
          const q: Celebration[] = [];
          if (rank <= 5 && tier < LEAGUES.length - 1) { q.push({ kind: "promotion", from: LEAGUES[tier], to: LEAGUES[tier + 1] }); tier++; }
          else if (rank > 25 && tier > 0) tier--;
          set({ league: { weekId: weekIdOf(new Date(Date.now() + (s.demo ? 0 : 0))), points: 0, tier }, queue: [...s.queue, ...q] });
        },

        shiftCelebration() { set((s) => ({ queue: s.queue.slice(1) })); },
        grant(stonk) { set((s) => ({ stonk: s.stonk + stonk })); },
        reset() { set({ ...initial(), hydrated: true }); },
      };
    },
    {
      name: "stonks-game-v1",
      storage: createJSONStorage(() => storage),
      partialize: ({ hydrated: _h, queue: _q, ...rest }) => rest,
      onRehydrateStorage: () => (state) => { state && (state.hydrated = true); useGame.setState({ hydrated: true }); },
    },
  ),
);

/** Albums that are complete but not yet claimed. */
export const claimableAlbums = (collection: Record<string, Owned>, claimed: AlbumId[]) =>
  ALBUMS.filter((a) => !claimed.includes(a.id) && CARDS_BY_ALBUM(a.id).every((c) => collection[c.id])).map((a) => a.id);
