"use client";
import { AnimatePresence, motion, useAnimationControls, useReducedMotion } from "motion/react";
import { useEffect, useMemo, useRef, useState } from "react";
import { CARD_BY_ID, type Card } from "@/lib/catalog";
import { useGame } from "@/lib/store";
import { economyService } from "@/lib/services";
import { COMBO_FULL_AT, COMBO_MAX, RARITIES } from "@/lib/economy";
import { change24h } from "@/lib/prices";
import { TopBar } from "@/components/TopBar";
import { CardFace } from "@/components/game/Card";
import { Wick } from "@/components/game/Mascot";
import { Button3D, Coin, Odometer, ProgressBar } from "@/components/ui/primitives";
import { play, haptic, feedback } from "@/lib/sfx";

type Filter = "all" | "dupes" | "commons" | "rekt";
interface Flyer { key: string; card: Card; from: DOMRect; delay: number }
interface CoinFx { key: number; from: { x: number; y: number }; to: { x: number; y: number }; delay: number; dx: number; dy: number }

export default function Furnace() {
  const collection = useGame((s) => s.collection);
  const burn = useGame((s) => s.burn);
  const reduce = useReducedMotion();
  const [filter, setFilter] = useState<Filter>("all");
  const [sel, setSel] = useState<Record<string, number>>({});
  const [flyers, setFlyers] = useState<Flyer[]>([]);
  const [coins, setCoins] = useState<CoinFx[]>([]);
  const [payout, setPayout] = useState<{ total: number; mult: number } | null>(null);
  const [burning, setBurning] = useState(false);
  const tiles = useRef(new Map<string, HTMLElement>());
  const pit = useRef<HTMLDivElement>(null);
  const shake = useAnimationControls();

  useEffect(() => { try { if (new URLSearchParams(location.search).get("f") === "dupes") setFilter("dupes"); } catch {} }, []);

  const owned = useMemo(() => Object.entries(collection)
    .map(([id, o]) => ({ card: CARD_BY_ID.get(id)!, o }))
    .filter(({ card }) => card)
    .sort((a, b) => RARITIES.indexOf(a.card.rarity) - RARITIES.indexOf(b.card.rarity) || b.o.count - a.o.count), [collection]);
  const shown = owned.filter(({ card, o }) =>
    filter === "all" ? true : filter === "dupes" ? o.count > 1 : filter === "commons" ? card.rarity === "common" : change24h(card) < 0);

  const lines = Object.entries(sel).filter(([, n]) => n > 0).map(([cardId, copies]) => {
    const o = collection[cardId];
    return { cardId, copies, hotCopies: o ? Math.max(0, copies - (o.count - o.hot)) : 0 };
  });
  const quote = economyService.burnQuote(lines);
  const heat = Math.min(1, quote.cards / COMBO_FULL_AT);

  const toggle = (id: string) => {
    const o = collection[id];
    const n = sel[id] ?? 0;
    const next = n >= o.count ? 0 : n + 1;
    setSel({ ...sel, [id]: next });
    play(next ? "combo" : "tap", Math.min(14, quote.cards + 1));
    haptic("light");
  };
  const selectDupes = () => {
    const s: Record<string, number> = {};
    for (const { card, o } of owned) if (o.count > 1) s[card.id] = o.count - 1;
    setSel(s); feedback("pop");
  };

  async function doBurn(burnLines = lines) {
    if (burning || !burnLines.length) return;
    setBurning(true);
    const q = economyService.burnQuote(burnLines);
    const pitRect = pit.current!.getBoundingClientRect();
    // 1. cards fly into the fire, one combo step each
    const fl: Flyer[] = [];
    burnLines.forEach((l) => {
      const el = tiles.current.get(l.cardId);
      const r = el?.getBoundingClientRect();
      for (let k = 0; k < Math.min(l.copies, 3); k++) if (r) fl.push({ key: `${l.cardId}-${k}-${Date.now()}`, card: CARD_BY_ID.get(l.cardId)!, from: r, delay: fl.length * (reduce ? 0 : 0.07) });
    });
    setFlyers(fl);
    fl.forEach((f, i) => setTimeout(() => { play("combo", i); haptic("light"); }, f.delay * 1000 + 250));
    await new Promise((r) => setTimeout(r, reduce ? 50 : fl.length * 70 + 450));
    // 2. whoomp, shake scaled to the payout, coins to the balance
    play("burn"); haptic(q.total >= 150 ? "heavy" : "medium");
    if (!reduce) {
      const amp = Math.min(14, 3 + q.total / 40);
      shake.start({ x: [0, -amp, amp, -amp * 0.6, amp * 0.6, 0], y: [0, amp * 0.4, -amp * 0.4, 0], transition: { duration: 0.45 } });
    }
    setPayout({ total: q.total, mult: q.multiplier });
    const bal = document.getElementById("stonk-balance")?.getBoundingClientRect();
    const from = { x: pitRect.left + pitRect.width / 2, y: pitRect.top + pitRect.height / 2 };
    const to = bal ? { x: bal.left + 16, y: bal.top + bal.height / 2 } : { x: 60, y: 30 };
    const n = Math.min(14, 4 + Math.floor(q.total / 40));
    setCoins(Array.from({ length: reduce ? 0 : n }, (_, i) => ({ key: Date.now() + i, from, to, delay: i * 0.05, dx: (Math.random() - 0.5) * 140, dy: -60 - Math.random() * 60 })));
    setFlyers([]);
    for (let i = 0; i < Math.min(n, 8); i++) setTimeout(() => play("coin"), 450 + i * 60);
    setTimeout(async () => {
      await burn(burnLines);
      setSel({});
      setBurning(false);
    }, reduce ? 0 : 600);
    setTimeout(() => { setCoins([]); setPayout(null); }, 1700);
  }

  const onDrop = (cardId: string, point: { x: number; y: number }) => {
    const r = pit.current?.getBoundingClientRect();
    if (!r) return;
    const pad = 30;
    if (point.x > r.left - pad && point.x < r.right + pad && point.y > r.top - pad && point.y < r.bottom + pad) {
      const copies = sel[cardId] || 1;
      const o = collection[cardId];
      doBurn([{ cardId, copies, hotCopies: Math.max(0, copies - (o.count - o.hot)) }]);
    }
  };

  return (
    <main className="flex flex-col pb-4">
      <TopBar />
      <motion.div animate={shake} className="flex flex-col gap-3 px-4">
        <div className="flex items-center justify-between pt-1">
          <h1 className="font-display text-[30px] font-bold leading-none">The Furnace</h1>
          <Wick emotion={quote.cards >= 10 ? "hype" : quote.cards ? "shocked" : owned.length ? "idle" : "sad"} size={46} />
        </div>

        <div ref={pit} className="panel relative h-[150px] overflow-hidden" aria-label="Fire. Drag cards here to burn them.">
          <Fire heat={burning ? 1 : 0.2 + heat * 0.8} />
          <AnimatePresence>
            {payout && (
              <motion.div className="font-display absolute inset-x-0 top-5 z-20 flex flex-col items-center" initial={{ scale: 0.3, opacity: 0, y: 20 }} animate={{ scale: 1, opacity: 1, y: 0 }} exit={{ opacity: 0, y: -30 }} transition={{ type: "spring", stiffness: 400, damping: 14 }}>
                <span className="flex items-center gap-2 rounded-2xl bg-bg/80 px-4 py-1 text-[40px] font-bold leading-none text-coin backdrop-blur-sm"><Coin size={34} />+<Odometer value={payout.total} duration={0.6} /></span>
                {payout.mult > 1 && <span className="mt-1 rounded-full bg-bg/80 px-3 text-base font-bold text-hot">×{payout.mult.toFixed(2)} combo!</span>}
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        <div className="flex items-center gap-3 rounded-2xl bg-s1 px-4 py-2.5">
          <div className="font-display flex shrink-0 items-baseline gap-1.5 font-bold uppercase tracking-wider text-coin">
            <span className="text-xs">Combo</span><motion.span key={quote.multiplier} initial={{ scale: 1.5 }} animate={{ scale: 1 }} className="tnum inline-block text-2xl">×{quote.multiplier.toFixed(2)}</motion.span>
          </div>
          <div className="flex flex-1 flex-col gap-1">
            <ProgressBar value={quote.cards} max={COMBO_FULL_AT} color="linear-gradient(90deg,#ffc83d,#ff6b2c)" height={10} glow={heat > 0.6} />
            <div className="text-[11px] font-extrabold text-fg2">{quote.cards ? `${quote.cards} card${quote.cards > 1 ? "s" : ""} · max ×${COMBO_MAX} at ${COMBO_FULL_AT}` : "Tap cards or drag them into the fire"}</div>
          </div>
        </div>

        <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4" role="tablist" aria-label="Filter">
          {(["all", "dupes", "commons", "rekt"] as Filter[]).map((f) => (
            <button key={f} role="tab" aria-selected={filter === f} onClick={() => { setFilter(f); feedback("tap"); }}
              className="shrink-0 rounded-full border-2 px-3 py-1.5 text-sm font-extrabold capitalize"
              style={{ borderColor: filter === f ? "var(--sky)" : "var(--s2)", background: filter === f ? "rgba(63,169,255,.12)" : "var(--s1)" }}>
              {f === "rekt" ? "Rekt today ▼" : f}
            </button>
          ))}
          <button onClick={selectDupes} className="ml-auto shrink-0 rounded-full bg-s2 px-3 py-1.5 text-sm font-extrabold text-coin">Select all dupes</button>
        </div>

        {shown.length === 0 ? (
          <div className="flex flex-col items-center gap-2 py-10 text-center">
            <Wick emotion="asleep" size={70} />
            <p className="font-bold text-fg2">{owned.length ? "Nothing here. Try another filter." : "No cards yet. Rip a pack first."}</p>
          </div>
        ) : (
          <div className="grid grid-cols-4 gap-2 pb-28">
            {shown.map(({ card, o }) => {
              const n = sel[card.id] ?? 0;
              return (
                <motion.div key={card.id} ref={(el) => { if (el) tiles.current.set(card.id, el); }} className="relative mx-auto touch-none"
                  drag={!burning} dragSnapToOrigin dragElastic={0.9} whileDrag={{ scale: 1.15, zIndex: 50, rotate: -4 }}
                  onDragStart={() => feedback("tap")} onDragEnd={(_, info) => onDrop(card.id, info.point)}
                  onTap={() => toggle(card.id)} animate={{ scale: n ? 0.94 : 1, y: n ? -3 : 0 }} role="button" aria-pressed={n > 0} tabIndex={0}
                  aria-label={`${card.name}, ${o.count} owned, ${n} selected`} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggle(card.id); } }}>
                  <div style={{ filter: n ? "none" : undefined, outline: n ? "3px solid var(--hot)" : "none", outlineOffset: 2, borderRadius: 8 }}>
                    <CardFace card={card} w={80} hot={o.hot > 0} live={false} />
                  </div>
                  <span className="tnum absolute -right-1 -top-1 rounded-full bg-s3 px-1.5 text-[11px] font-black">×{o.count}</span>
                  {n > 0 && <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} className="tnum absolute -left-1 -top-1 grid h-6 min-w-6 place-items-center rounded-full bg-hot px-1 text-xs font-black text-white" style={{ boxShadow: "0 2px 0 #a6401f" }}>{n}</motion.span>}
                </motion.div>
              );
            })}
          </div>
        )}
      </motion.div>

      <div className="sticky bottom-[76px] z-20 mt-auto px-4">
        <Button3D variant="rekt" className="w-full" disabled={!quote.cards || burning} onClick={() => doBurn()} sound={null}>
          {quote.cards ? <>Burn {quote.cards} → <Coin size={18} /> {quote.total}</> : "Select cards to burn"}
        </Button3D>
      </div>

      {/* cards flying into the fire */}
      <div className="pointer-events-none fixed inset-0 z-40">
        {flyers.map((f) => {
          const p = pit.current!.getBoundingClientRect();
          return (
            <motion.div key={f.key} className="absolute" style={{ left: f.from.left, top: f.from.top }}
              initial={{ x: 0, y: 0, rotate: 0, scale: 1, opacity: 1 }}
              animate={{ x: p.left + p.width / 2 - f.from.left - f.from.width / 2, y: p.top + p.height * 0.55 - f.from.top - f.from.height / 2, rotate: 200, scale: 0.25, opacity: [1, 1, 0], filter: ["brightness(1)", "brightness(2) sepia(1) hue-rotate(-20deg)"] }}
              transition={{ duration: 0.45, delay: f.delay, ease: [0.5, 0, 0.75, 0] }}>
              <CardFace card={f.card} w={80} live={false} />
            </motion.div>
          );
        })}
        {coins.map((c) => (
          <motion.div key={c.key} className="absolute" style={{ left: c.from.x - 11, top: c.from.y - 11 }}
            initial={{ x: 0, y: 0, scale: 0.4, opacity: 0 }}
            animate={{ x: [0, c.dx, c.to.x - c.from.x], y: [0, c.dy, c.to.y - c.from.y], scale: [0.4, 1.2, 0.7], opacity: [0, 1, 1] }}
            transition={{ duration: 0.85, delay: c.delay, ease: "easeInOut", times: [0, 0.35, 1] }}>
            <Coin size={22} />
          </motion.div>
        ))}
      </div>
    </main>
  );
}

/** Layered flame tongues; heat 0..1 scales height and speed. Transform/opacity only. */
function Fire({ heat }: { heat: number }) {
  const tongues = [
    { x: 18, s: 0.7, c: "#ff4d2e", d: 0.9 }, { x: 34, s: 1, c: "#ff6b2c", d: 0.7 }, { x: 50, s: 1.25, c: "#ff6b2c", d: 0.8 },
    { x: 66, s: 1, c: "#ff6b2c", d: 0.65 }, { x: 82, s: 0.7, c: "#ff4d2e", d: 0.95 },
    { x: 30, s: 0.7, c: "#ffc83d", d: 0.6 }, { x: 50, s: 0.85, c: "#ffc83d", d: 0.55 }, { x: 70, s: 0.7, c: "#ffc83d", d: 0.6 },
    { x: 50, s: 0.45, c: "#fff3b0", d: 0.5 },
  ];
  return (
    <div className="absolute inset-0" aria-hidden>
      <div className="absolute inset-x-0 bottom-0 h-2/3 transition-opacity duration-500" style={{ background: "radial-gradient(60% 80% at 50% 100%, rgba(255,107,44,.55), transparent)", opacity: 0.4 + heat * 0.6 }} />
      {tongues.map((t, i) => (
        <div key={i} className="absolute bottom-[-10px] transition-transform duration-500" style={{ left: `${t.x}%`, width: 70, marginLeft: -35, transform: `scale(${0.4 + heat * 0.7})`, transformOrigin: "50% 100%" }}>
          <svg viewBox="0 0 40 70" width={70 * t.s} height={120 * t.s} style={{ display: "block", margin: "0 auto", animation: `hotflame ${t.d / (0.7 + heat * 0.6)}s ease-in-out ${i * 0.09}s infinite`, transformOrigin: "50% 100%" }}>
            <path d="M20 2c4 14 18 22 18 42a18 18 0 0 1-36 0c0-10 6-15 9-19 .6 6 3 9 6 10C16 26 16 13 20 2Z" fill={t.c} />
          </svg>
        </div>
      ))}
      {/* embers */}
      {Array.from({ length: 10 }).map((_, i) => (
        <motion.span key={i} className="absolute bottom-6 h-1.5 w-1.5 rounded-full bg-coin" style={{ left: `${15 + ((i * 37) % 70)}%` }}
          animate={{ y: [-0, -130 - (i % 4) * 20], x: [0, (i % 2 ? 1 : -1) * 18], opacity: [0, 1, 0] }} transition={{ duration: 1.6 + (i % 3) * 0.4, repeat: Infinity, delay: i * 0.23, ease: "easeOut" }} />
      ))}
    </div>
  );
}
