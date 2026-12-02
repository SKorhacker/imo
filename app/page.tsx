"use client";
import { motion, useReducedMotion } from "motion/react";
import { useMemo, useState } from "react";
import { useGame, type Quest } from "@/lib/store";
import { CARDS, CARD_BY_ID } from "@/lib/catalog";
import { PACK_STOCK_CAP, PACK_TIMER_MS, DEMO_PACK_TIMER_MS, PITY_LEGENDARY_AFTER, QUEST_REWARD } from "@/lib/economy";
import { priceAt, change24h, formatPct, formatPrice } from "@/lib/prices";
import { useNow, useSecond } from "@/lib/hooks";
import { TopBar, streakAtRisk } from "@/components/TopBar";
import { usePackOpener } from "@/components/AppShell";
import { PackArt } from "@/components/game/PackArt";
import { WickSays, type Emotion } from "@/components/game/Mascot";
import { CardFace } from "@/components/game/Card";
import { Chest } from "@/components/game/Celebrations";
import { CardSheet } from "@/components/game/CardSheet";
import { Button3D, ChangeBadge, Coin, CoingeckoCredit, Gem, ProgressBar } from "@/components/ui/primitives";

export default function Home() {
  const g = useGame();
  const { open } = usePackOpener();
  const now = useSecond();
  const live = useNow();
  const reduce = useReducedMotion();
  const [sheet, setSheet] = useState<string | null>(null);

  const timer = g.demo ? DEMO_PACK_TIMER_MS : PACK_TIMER_MS;
  const full = g.stock >= PACK_STOCK_CAP;
  const left = full ? 0 : Math.max(0, timer - (now - g.lastTick));
  const ringPct = full ? 1 : 1 - left / timer;
  const mm = Math.floor(left / 60000), ss = Math.floor((left % 60000) / 1000);

  // "Your binder today": biggest mover since pull, and the burn you regret most.
  const binder = useMemo(() => {
    const owned = Object.entries(g.collection).map(([id, o]) => {
      const c = CARD_BY_ID.get(id)!;
      return { c, o, since: (priceAt(c, live) / o.priceAtPull - 1) * 100 };
    });
    const top = owned.sort((a, b) => Math.abs(b.since) - Math.abs(a.since))[0];
    const regret = g.burned
      .map((b) => ({ b, c: CARD_BY_ID.get(b.cardId)!, since: (priceAt(CARD_BY_ID.get(b.cardId)!, live) / b.price - 1) * 100 }))
      .filter((x) => x.since > 8 && !g.collection[x.b.cardId])
      .sort((a, b) => b.since - a.since)[0];
    const avg = owned.length ? owned.reduce((s, x) => s + change24h(x.c, live), 0) / owned.length : 0;
    return { top, regret, avg };
  }, [g.collection, g.burned, live]);

  const atRisk = streakAtRisk(g.streak.lastDay, g.streak.count);
  const mood: [Emotion, string] =
    atRisk ? ["worried", "Your streak dies at midnight. Open one pack. Just one."]
    : g.stock === 0 ? ["asleep", `Out of packs. Next one in ${mm}:${String(ss).padStart(2, "0")}.`]
    : binder.top && binder.top.since > 15 ? ["hype", `Your $${binder.top.c.symbol} is up ${formatPct(binder.top.since)}. Number go up.`]
    : binder.avg < -3 ? ["sad", "Your bag is red today. Diamond hands."]
    : full ? ["shocked", "15 packs waiting. Stock is full!"]
    : ["idle", g.stock > 1 ? `${g.stock} packs ready. Let's rip.` : "A pack is ready. Let's rip."];

  const movers = useMemo(() => [...CARDS].sort((a, b) => Math.abs(b.change24h) - Math.abs(a.change24h)).slice(0, 14), []);

  return (
    <main className="flex flex-col gap-4 pb-6">
      <TopBar />
      {/* live movers strip */}
      <div className="relative overflow-hidden border-y-2 border-s2 bg-s1 py-1.5" aria-label="Today's biggest movers">
        <div className="flex w-max gap-5 pl-4" style={{ animation: reduce ? undefined : "marquee 40s linear infinite" }}>
          {[...movers, ...movers].map((c, i) => (
            <button key={i} onClick={() => setSheet(c.id)} className="flex items-center gap-1.5 whitespace-nowrap text-xs font-extrabold">
              <Gem rarity={c.rarity} size={10} />${c.symbol}<ChangeBadge pct={change24h(c, live)} />
            </button>
          ))}
        </div>
      </div>

      <section className="flex flex-col items-center px-4">
        <div className="relative grid place-items-center" style={{ width: 290, height: 290 }}>
          <PackRing pct={ringPct} ready={g.stock > 0} />
          <motion.button aria-label={g.stock > 0 ? `Open a pack, ${g.stock} available` : "No packs available"} className="relative"
            onClick={() => open("free")} disabled={g.stock <= 0}
            animate={g.stock > 0 && !reduce ? { y: [0, -8, 0], rotate: [0, -1.5, 1.5, 0] } : { y: 0 }}
            transition={{ duration: 2.4, repeat: Infinity, ease: "easeInOut" }} whileTap={{ scale: 0.94 }}>
            <div style={{ filter: g.stock > 0 ? "none" : "grayscale(.8) brightness(.6)" }}><PackArt kind="free" w={140} /></div>
          </motion.button>
          <div className="font-display tnum absolute bottom-0 rounded-full bg-s2 px-3 py-1 text-sm font-bold" style={{ boxShadow: "0 2px 0 #0a0f22" }}>
            {g.stock}/{PACK_STOCK_CAP} · {full ? "Full" : `${mm}:${String(ss).padStart(2, "0")}`}
          </div>
        </div>
        <Button3D className="mt-5 w-full" onClick={() => open("free")} disabled={g.stock <= 0} sound={null}>
          {g.stock > 0 ? `Open pack` : `Next pack ${mm}:${String(ss).padStart(2, "0")}`}
        </Button3D>
      </section>

      <div className="px-4"><WickSays emotion={mood[0]} text={mood[1]} size={64} /></div>

      {(binder.top || binder.regret) && (
        <section className="panel mx-4 flex flex-col gap-3 p-4">
          <h2 className="font-display text-lg font-semibold">Your binder today</h2>
          {binder.top && (
            <button className="flex items-center gap-3 text-left" onClick={() => setSheet(binder.top!.c.id)}>
              <CardFace card={binder.top.c} w={62} live={false} />
              <div className="flex-1">
                <div className="font-extrabold">${binder.top.c.symbol} since you pulled it</div>
                <div className="font-display tnum text-2xl font-bold" style={{ color: binder.top.since >= 0 ? "var(--up)" : "var(--rekt)" }}>{binder.top.since >= 0 ? "▲" : "▼"} {formatPct(binder.top.since)}</div>
                <div className="text-xs font-bold text-fg2">{formatPrice(binder.top.o.priceAtPull)} → {formatPrice(priceAt(binder.top.c, live))}</div>
              </div>
            </button>
          )}
          {binder.regret && (
            <div className="flex items-center gap-3 rounded-2xl bg-rekt/10 p-3">
              <span className="text-2xl" aria-hidden>💀</span>
              <p className="text-sm font-bold">You burned <b>${binder.regret.c.symbol}</b> at {formatPrice(binder.regret.b.price)}. It&apos;s up <span className="text-up">{formatPct(binder.regret.since)}</span> since. Rekt.</p>
            </div>
          )}
        </section>
      )}

      <section className="panel mx-4 flex flex-col gap-2.5 p-4" aria-label="Pity meter">
        <div className="flex items-center justify-between">
          <h2 className="font-display flex items-center gap-2 text-lg font-semibold"><Gem rarity="legendary" size={18} />Legendary meter</h2>
          <span className="tnum text-sm font-extrabold text-fg2">{g.pity}/{PITY_LEGENDARY_AFTER}</span>
        </div>
        <ProgressBar value={g.pity} max={PITY_LEGENDARY_AFTER} color={g.pity / PITY_LEGENDARY_AFTER > 0.75 ? "var(--legend)" : "linear-gradient(90deg,#a764ff,#ffb800)"} glow={g.pity / PITY_LEGENDARY_AFTER > 0.75} />
        <p className="text-xs font-bold text-fg2">{PITY_LEGENDARY_AFTER - g.pity <= 1 ? "Next pack: Legendary guaranteed." : `Legendary guaranteed within ${PITY_LEGENDARY_AFTER - g.pity} packs.`}</p>
      </section>

      <Quests />

      <footer className="flex flex-col items-center gap-1 px-4 pt-2 text-center">
        <CoingeckoCredit />
        <p className="text-[11px] font-bold text-fg2">Not financial advice. It&apos;s a card game.{g.demo && " · Demo mode"}</p>
      </footer>
      <CardSheet cardId={sheet} onClose={() => setSheet(null)} />
    </main>
  );
}

function PackRing({ pct, ready }: { pct: number; ready: boolean }) {
  const size = 290, r = 132, c = 2 * Math.PI * r;
  return (
    <>
      {ready && <div className="absolute inset-3 rounded-full border-4 border-up/50" style={{ animation: "pulse-ring 1.8s ease-in-out infinite" }} />}
      <svg width={size} height={size} className="absolute inset-0 -rotate-90" aria-hidden>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--s2)" strokeWidth="14" />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--up)" strokeWidth="14" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - pct)} style={{ transition: "stroke-dashoffset 1s linear", filter: "drop-shadow(0 0 6px rgba(43,227,138,.5))" }} />
      </svg>
    </>
  );
}

function Quests() {
  const items = useGame((s) => s.quests.items);
  const claim = useGame((s) => s.claimQuest);
  const done = items.filter((q) => q.claimed).length;
  return (
    <section className="panel mx-4 flex flex-col gap-3 p-4" aria-label="Daily quests">
      <div className="flex items-center justify-between">
        <h2 className="font-display text-lg font-semibold">Daily quests</h2>
        <span className="tnum text-sm font-extrabold text-fg2">{done}/3</span>
      </div>
      {items.map((q) => <QuestRow key={q.id} q={q} onClaim={() => claim(q.id)} />)}
    </section>
  );
}

function QuestRow({ q, onClaim }: { q: Quest; onClaim: () => void }) {
  const ready = q.progress >= q.target && !q.claimed;
  return (
    <div className="flex items-center gap-3">
      <div className="flex flex-1 flex-col gap-1.5">
        <div className="flex justify-between text-sm font-extrabold"><span className={q.claimed ? "text-fg2 line-through" : ""}>{q.label}</span><span className="tnum text-fg2">{q.progress}/{q.target}</span></div>
        <ProgressBar value={q.progress} max={q.target} color={q.claimed ? "var(--s3)" : "var(--coin)"} height={12} />
      </div>
      <motion.button aria-label={ready ? `Claim ${QUEST_REWARD} STONK` : q.claimed ? "Claimed" : "Locked chest"} disabled={!ready} onClick={onClaim}
        className="relative grid h-12 w-12 place-items-center rounded-2xl" style={{ background: ready ? "rgba(255,200,61,.15)" : "transparent" }}
        animate={ready ? { rotate: [0, -8, 8, -6, 0], scale: [1, 1.1, 1] } : {}} transition={{ duration: 0.7, repeat: Infinity, repeatDelay: 0.8 }}>
        <div style={{ filter: q.claimed ? "grayscale(1) opacity(.4)" : ready ? "none" : "grayscale(.6) opacity(.7)" }}><Chest open={q.claimed} size={38} /></div>
        {ready && <span className="absolute -bottom-1 flex items-center gap-0.5 rounded-full bg-coin px-1 text-[10px] font-black text-[#2a1c00]"><Coin size={10} />{QUEST_REWARD}</span>}
      </motion.button>
    </div>
  );
}
