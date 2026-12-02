"use client";
import { motion } from "motion/react";
import { useGame } from "@/lib/store";
import { PACK_ODDS, PREMIUM_PACK_PRICE, BURN_VALUE, RARITIES, type PackKind } from "@/lib/economy";
import { RARITY_META } from "@/lib/catalog";
import { TopBar } from "@/components/TopBar";
import { usePackOpener } from "@/components/AppShell";
import { PackArt } from "@/components/game/PackArt";
import { Button3D, Coin, Gem } from "@/components/ui/primitives";

// $STONK only. There is no screen where real money or SOL buys anything.
export default function Shop() {
  const stonk = useGame((s) => s.stonk);
  const demo = useGame((s) => s.demo);
  const grant = useGame((s) => s.grant);
  const { open } = usePackOpener();
  const short = PREMIUM_PACK_PRICE - stonk;

  return (
    <main className="flex flex-col gap-4 pb-6">
      <TopBar />
      <div className="px-4">
        <h1 className="font-display text-[30px] font-bold leading-none">Shop</h1>
        <p className="mt-1 text-sm font-bold text-fg2">Earned with burns and quests. Never bought with money.</p>
      </div>

      <section className="panel relative mx-4 flex flex-col items-center gap-4 overflow-hidden p-5">
        <div className="absolute -top-24 h-64 w-64 rounded-full opacity-40 blur-2xl" style={{ background: "radial-gradient(closest-side,#a764ff,transparent)" }} />
        <motion.div className="relative" animate={{ y: [0, -8, 0], rotate: [0, 2, -2, 0] }} transition={{ duration: 2.6, repeat: Infinity }}>
          <PackArt kind="premium" w={150} />
        </motion.div>
        <div className="relative text-center">
          <h2 className="font-display text-2xl font-bold">Premium pack</h2>
          <p className="text-sm font-bold text-fg2">An Epic or better in every pack. About a 28% chance of a Legendary.</p>
        </div>
        <Button3D variant="coin" className="relative w-full" disabled={stonk < PREMIUM_PACK_PRICE} onClick={() => open("premium")} sound={null}>
          <Coin size={20} /> {PREMIUM_PACK_PRICE}
        </Button3D>
        {short > 0 && <p className="relative text-sm font-bold text-fg2">You need <span className="text-coin">{short}</span> more. Burn some dupes.</p>}
      </section>

      <section className="panel mx-4 flex flex-col gap-3 p-4" aria-label="Pack odds">
        <h2 className="font-display text-lg font-semibold">Pack odds</h2>
        <Odds kind="free" />
        <Odds kind="premium" />
        <p className="text-xs font-bold text-fg2">Slots 1–3 are always Common. No Legendary in 40 packs? The next one has one, guaranteed. HOT cards (up 30%+ this week) burn for double.</p>
      </section>

      <section className="panel mx-4 flex flex-col gap-2 p-4" aria-label="Burn values">
        <h2 className="font-display text-lg font-semibold">Burn values</h2>
        <div className="grid grid-cols-4 gap-2">
          {RARITIES.map((r) => (
            <div key={r} className="flex flex-col items-center gap-1 rounded-2xl bg-s2 py-2.5">
              <Gem rarity={r} size={18} />
              <span className="text-[11px] font-black uppercase" style={{ color: RARITY_META[r].color }}>{RARITY_META[r].label}</span>
              <span className="font-display tnum flex items-center gap-1 font-bold text-coin"><Coin size={14} />{BURN_VALUE[r]}</span>
            </div>
          ))}
        </div>
      </section>

      {demo && (
        <section className="mx-4 flex flex-col gap-2 rounded-2xl border-2 border-dashed border-s3 p-4">
          <h2 className="text-xs font-black uppercase tracking-widest text-fg2">Demo controls</h2>
          <Button3D variant="ghost" size="sm" onClick={() => grant(2000)}>+2,000 $STONK (demo)</Button3D>
        </section>
      )}
    </main>
  );
}

function Odds({ kind }: { kind: PackKind }) {
  const slots = PACK_ODDS[kind];
  return (
    <div>
      <div className="mb-1 text-xs font-black uppercase tracking-widest text-fg2">{kind === "free" ? "Free pack" : "Premium pack"}</div>
      {[3, 4].map((s) => (
        <div key={s} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-1 text-sm font-bold">
          <span className="w-14 text-fg2">Slot {s + 1}</span>
          {Object.entries(slots[s]).map(([r, p]) => (
            <span key={r} className="tnum flex items-center gap-1"><Gem rarity={r as keyof typeof RARITY_META} size={11} />{Math.round((p as number) * 100)}%</span>
          ))}
        </div>
      ))}
    </div>
  );
}
