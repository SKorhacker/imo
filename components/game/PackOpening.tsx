"use client";
// The hero moment. Beats and timings follow docs/phase0/teardown.md:
// anticipation 0.6 s -> swipe tear -> burst + fan (spring 300/30) -> tap to flip (0.45 s),
// Epic+ get a 0.4 s tease then a 0.7 s 360° spin; Legendary dims, waits 0.8 s, rays, fanfare.
import { animate, AnimatePresence, motion, useMotionValue, useReducedMotion } from "motion/react";
import { useEffect, useMemo, useRef, useState } from "react";
import confetti from "canvas-confetti";
import { useRouter } from "next/navigation";
import { CARD_BY_ID, RARITY_META, type Card } from "@/lib/catalog";
import { useGame, type OpenResult } from "@/lib/store";
import { RARITIES, xpForLevel, type Rarity } from "@/lib/economy";
import { play, haptic } from "@/lib/sfx";
import { PackBody, PackStrip } from "./PackArt";
import { FlipCard, CardFace, Tilt } from "./Card";
import { Wick } from "./Mascot";
import { Button3D, Gem, ProgressBar } from "@/components/ui/primitives";

const W_PACK = 210;
const W_CARD = 104;
const rank = (r: Rarity) => RARITIES.indexOf(r);

type Stage = "anticipate" | "tear" | "burst" | "reveal" | "summary";

export function PackOpening({ result, onClose, onOpenNext }: { result: OpenResult; onClose: () => void; onOpenNext?: () => void }) {
  const reduce = useReducedMotion();
  const router = useRouter();
  const { cardBack, packsOpened, stock, stonk, level, xp, quests } = useGame();
  // Best card last; within equal rarity keep the pack order.
  const pulls = useMemo(() => result.pulls.map((p, i) => ({ ...p, i })).sort((a, b) => rank(a.rarity) - rank(b.rarity) || a.i - b.i), [result]);
  const best = pulls[pulls.length - 1].rarity;
  const [stage, setStage] = useState<Stage>("anticipate");
  const [revealed, setRevealed] = useState<boolean[]>(() => pulls.map(() => false));
  const [spot, setSpot] = useState<number | null>(null);
  const rotations = [useMotionValue(0), useMotionValue(0), useMotionValue(0), useMotionValue(0), useMotionValue(0)];
  const busy = useRef(false);
  const fastPath = packsOpened > 3;

  useEffect(() => {
    play("whoosh");
    const t = setTimeout(() => setStage("tear"), reduce ? 50 : 600);
    return () => clearTimeout(t);
  }, [reduce]);

  const burst = () => {
    setStage("burst");
    play("pop"); haptic("medium");
    if (!reduce) confetti({ particleCount: 40, spread: 90, startVelocity: 28, origin: { y: 0.42 }, colors: ["#2be38a", "#ffffff", "#9cf7cb", "#ffc83d"], scalar: 0.8, ticks: 90 });
    setTimeout(() => setStage("reveal"), reduce ? 50 : 520);
  };

  const flip = async (idx: number) => {
    if (busy.current || revealed[idx] || stage !== "reveal") return;
    const p = pulls[idx];
    const others = revealed.filter((r, i) => !r && i !== idx).length;
    if (idx === pulls.length - 1 && others > 0) { play("error"); haptic("light"); return; } // best card waits
    busy.current = true;
    const r = rank(p.rarity);
    if (r >= 2) {
      // Spotlight: Epic and Legendary leave the grid for their own moment.
      setSpot(idx);
      setRevealed((v) => v.map((x, i) => (i === idx ? true : x)));
      rotations[idx].set(180);
      return; // Spotlight takes over and clears busy when closed
    }
    play("flip"); haptic("light");
    await animate(rotations[idx], 180, { duration: reduce ? 0 : 0.45, ease: [0.3, 1.4, 0.5, 1] });
    if (r === 1) play("chime"); else play("pop");
    if (p.hot) { play("whoosh"); haptic("medium"); }
    setRevealed((v) => v.map((x, i) => (i === idx ? true : x)));
    busy.current = false;
  };

  const nextIdx = revealed.findIndex((r) => !r);
  const revealNext = () => nextIdx >= 0 && flip(nextIdx);
  const revealAllSafe = async () => {
    for (let i = 0; i < pulls.length; i++) {
      if (revealed[i] || rank(pulls[i].rarity) >= 2) continue;
      play("flip");
      animate(rotations[i], 180, { duration: reduce ? 0 : 0.4, ease: [0.3, 1.4, 0.5, 1] });
      setRevealed((v) => v.map((x, k) => (k === i ? true : x)));
      await new Promise((r) => setTimeout(r, reduce ? 0 : 90));
    }
  };

  useEffect(() => {
    if (stage === "reveal" && spot === null && revealed.every(Boolean)) {
      const t = setTimeout(() => setStage("summary"), reduce ? 0 : 650);
      return () => clearTimeout(t);
    }
  }, [revealed, stage, spot, reduce]);

  // Card positions: 3 on top, 2 below, the best card bottom-right.
  const pos = (i: number) => {
    const row = i < 3 ? 0 : 1, col = i < 3 ? i : i - 3;
    const x = row === 0 ? (col - 1) * (W_CARD + 12) : (col - 0.5) * (W_CARD + 12);
    return { x, y: row === 0 ? -86 : 86 };
  };

  return (
    <motion.div className="fixed inset-0 z-40 flex justify-center" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
      <div className="relative h-full w-full max-w-[430px] overflow-hidden" style={{ background: "radial-gradient(120% 80% at 50% 40%, #1a2350 0%, #0b1020 70%)" }}>
        <button onClick={onClose} aria-label="Close" className="absolute right-4 top-[max(16px,env(safe-area-inset-top))] z-30 grid h-10 w-10 place-items-center rounded-full bg-s2 text-xl font-black text-fg2">×</button>

        {/* best-rarity glow: a subtle tease, never a spoiler */}
        <AnimatePresence>
          {(stage === "anticipate" || stage === "tear") && (
            <motion.div key="glow" className="absolute left-1/2 top-[44%] h-[420px] w-[420px] -translate-x-1/2 -translate-y-1/2 rounded-full"
              style={{ background: `radial-gradient(closest-side, ${RARITY_META[best].color}, transparent)` }}
              initial={{ opacity: 0, scale: 0.6 }} animate={{ opacity: best === "legendary" ? 0.55 : best === "epic" ? 0.45 : 0.3, scale: [1, 1.08, 1] }}
              transition={{ opacity: { duration: 0.6 }, scale: { duration: 1.6, repeat: Infinity } }} exit={{ opacity: 0, scale: 1.4 }} />
          )}
        </AnimatePresence>

        {(stage === "anticipate" || stage === "tear" || stage === "burst") && (
          <TearablePack kind={result.kind} stage={stage} onTorn={burst} reduce={!!reduce} />
        )}

        {(stage === "reveal" || stage === "burst") && (
          <div className="absolute left-1/2 top-[44%]" onClick={(e) => { if (e.target === e.currentTarget) revealNext(); }}>
            {pulls.map((p, i) => {
              const card = CARD_BY_ID.get(p.cardId)!;
              const { x, y } = pos(i);
              const isLast = i === pulls.length - 1;
              const lastSuspense = isLast && rank(p.rarity) >= 2 && !revealed[i];
              return (
                <motion.div key={i} className="absolute" style={{ left: -W_CARD / 2, top: -W_CARD * 0.7 }}
                  initial={{ x: 0, y: 0, scale: 0.4, rotate: (i - 2) * 6, opacity: 0 }}
                  animate={stage === "reveal" ? { x, y, scale: 1, rotate: 0, opacity: spot === i ? 0 : 1 } : {}}
                  transition={{ type: "spring", stiffness: 300, damping: 30, delay: reduce ? 0 : i * 0.06 }}>
                  <motion.button aria-label={revealed[i] ? `${card.name}, ${p.rarity}` : `Reveal card ${i + 1}`} className="relative block rounded-xl"
                    onClick={() => flip(i)}
                    animate={lastSuspense && nextIdx === i && !reduce ? { rotate: [0, -2, 2, -2, 0], scale: [1, 1.03, 1] } : {}}
                    transition={{ duration: 0.6, repeat: Infinity, repeatDelay: 0.5 }}>
                    <FlipCard card={card} w={W_CARD} rotation={rotations[i]} hot={p.hot && revealed[i]} back={cardBack}
                      glow={lastSuspense && nextIdx === i ? RARITY_META[p.rarity].color : undefined} />
                    {revealed[i] && p.rarity === "rare" && !reduce && <Shimmer color="var(--rare)" />}
                    {p.isNew && revealed[i] && <span className="absolute -left-1.5 -top-1.5 rounded-full bg-up px-1.5 py-0.5 text-[10px] font-black text-[#06241a]" style={{ boxShadow: "0 2px 0 #17a865" }}>NEW</span>}
                  </motion.button>
                </motion.div>
              );
            })}
          </div>
        )}

        {stage === "reveal" && spot === null && (
          <div className="absolute inset-x-0 bottom-[max(28px,env(safe-area-inset-bottom))] flex flex-col items-center gap-3 px-4">
            <p className="font-display text-center text-lg font-semibold text-fg2">
              {nextIdx === pulls.length - 1 ? (rank(best) >= 2 ? "Something's glowing…" : "Last one!") : "Tap to reveal"}
            </p>
            {fastPath && pulls.some((p, i) => !revealed[i] && rank(p.rarity) < 2 && i !== pulls.length - 1) && (
              <Button3D variant="ghost" size="sm" onClick={revealAllSafe}>Reveal all</Button3D>
            )}
          </div>
        )}

        <AnimatePresence>
          {spot !== null && (
            <Spotlight key="spot" card={CARD_BY_ID.get(pulls[spot].cardId)!} rarity={pulls[spot].rarity} hot={pulls[spot].hot} isNew={pulls[spot].isNew} back={cardBack} reduce={!!reduce}
              onDone={() => { setSpot(null); busy.current = false; }} />
          )}
        </AnimatePresence>

        {stage === "summary" && (
          <Summary pulls={pulls} result={result} level={level} xp={xp} quests={quests.items} stock={stock} stonk={stonk}
            onNext={onOpenNext} onBurn={() => { onClose(); router.push("/furnace"); }} onClose={onClose} />
        )}
      </div>
    </motion.div>
  );
}

function Shimmer({ color }: { color: string }) {
  return (
    <motion.div className="pointer-events-none absolute -inset-2 rounded-2xl" style={{ boxShadow: `0 0 0 3px ${color}, 0 0 24px ${color}` }}
      initial={{ opacity: 0.9, scale: 0.95 }} animate={{ opacity: 0, scale: 1.18 }} transition={{ duration: 0.7, ease: "easeOut" }} />
  );
}

/** Pack with a tear that follows the finger along the top strip. Tap also works. */
function TearablePack({ kind, stage, onTorn, reduce }: { kind: OpenResult["kind"]; stage: Stage; onTorn: () => void; reduce: boolean }) {
  const progress = useMotionValue(0);
  const [p, setP] = useState(0);
  const start = useRef<{ x: number; t: number } | null>(null);
  const lastTick = useRef(0);
  const done = useRef(false);

  useEffect(() => progress.on("change", setP), [progress]);

  const complete = async () => {
    if (done.current) return;
    done.current = true;
    play("rip"); haptic("medium");
    await animate(progress, 1, { duration: reduce ? 0 : 0.18 });
    onTorn();
  };

  const onDown = (e: React.PointerEvent) => {
    if (stage !== "tear") return;
    (e.target as Element).setPointerCapture?.(e.pointerId);
    start.current = { x: e.clientX, t: performance.now() };
  };
  const onMove = (e: React.PointerEvent) => {
    if (!start.current || done.current) return;
    const v = Math.min(1, Math.abs(e.clientX - start.current.x) / (W_PACK * 0.85));
    progress.set(v);
    if (v - lastTick.current > 0.09) { lastTick.current = v; play("rip"); haptic("light"); }
    if (v >= 0.92) complete();
  };
  const onUp = async (e: React.PointerEvent) => {
    if (!start.current || done.current) return;
    const moved = Math.abs(e.clientX - start.current.x);
    start.current = null;
    if (moved < 8 || progress.get() > 0.5) {
      // Tap or a decent swipe: finish the tear for them.
      play("rip");
      await animate(progress, 0.6, { duration: reduce ? 0 : 0.14 });
      complete();
    } else {
      lastTick.current = 0;
      animate(progress, 0, { type: "spring", stiffness: 400, damping: 30 });
    }
  };

  const torn = stage === "burst";
  return (
    <motion.div className="absolute left-1/2 top-[44%] touch-none select-none" style={{ marginLeft: -W_PACK / 2, marginTop: -W_PACK * 0.71 }}
      initial={{ y: 80, scale: 0.85, opacity: 0 }}
      animate={torn ? { scale: 1.25, opacity: 0, y: 0 } : { y: [0, -10, 0], scale: 1, opacity: 1, rotate: stage === "anticipate" && !reduce ? [0, -3, 3, -2, 0] : 0 }}
      transition={torn ? { duration: 0.35, ease: "easeIn" } : { y: { duration: 2, repeat: Infinity, ease: "easeInOut" }, rotate: { duration: 0.6 }, scale: { type: "spring", stiffness: 300, damping: 22 }, opacity: { duration: 0.25 } }}
      onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}>
      <Tilt max={8} className="rounded-xl">
        <div className="relative">
          {/* strip lifts and rotates away from the left edge as the tear advances */}
          <motion.div style={{ originX: 0, originY: 1, rotate: p * -28, y: p * -18, x: p * 24, opacity: 1 - Math.max(0, p - 0.85) * 6 }}>
            <PackStrip kind={kind} w={W_PACK} />
          </motion.div>
          {/* glowing tear line */}
          <div className="absolute left-0 h-[3px]" style={{ top: W_PACK * 1.42 * 0.16 - 2, width: W_PACK * p, background: "linear-gradient(90deg,#fff,#fff6c2)", boxShadow: "0 0 12px 3px rgba(255,255,220,.9)" }} />
          <PackBody kind={kind} w={W_PACK} />
        </div>
      </Tilt>
      {stage === "tear" && p < 0.05 && (
        <motion.div className="pointer-events-none absolute -top-12 left-0 right-0 flex flex-col items-center" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
          <span className="font-display text-base font-semibold text-fg">Swipe to tear</span>
          <motion.svg width="120" height="24" viewBox="0 0 120 24" aria-hidden animate={reduce ? {} : { x: [-30, 30] }} transition={{ duration: 1.1, repeat: Infinity, ease: "easeInOut", repeatType: "reverse" }}>
            <path d="M10 12h90m-10-8 10 8-10 8" stroke="var(--coin)" strokeWidth="4" fill="none" strokeLinecap="round" strokeLinejoin="round" />
          </motion.svg>
        </motion.div>
      )}
      {torn && !reduce && <FoilBurst />}
    </motion.div>
  );
}

function FoilBurst() {
  const bits = useMemo(() => Array.from({ length: 28 }, (_, i) => ({ a: (i / 28) * Math.PI * 2 + Math.random() * 0.3, d: 120 + Math.random() * 160, r: Math.random() * 720 - 360, c: ["#2be38a", "#ffffff", "#9cf7cb", "#ffc83d", "#3fa9ff"][i % 5], s: 6 + Math.random() * 8 })), []);
  return (
    <div className="pointer-events-none absolute left-1/2 top-1/2">
      {bits.map((b, i) => (
        <motion.div key={i} className="absolute rounded-[2px]" style={{ width: b.s, height: b.s * 0.6, background: b.c }}
          initial={{ x: 0, y: 0, opacity: 1, rotate: 0 }} animate={{ x: Math.cos(b.a) * b.d, y: Math.sin(b.a) * b.d, opacity: 0, rotate: b.r }} transition={{ duration: 0.7, ease: [0.2, 0.8, 0.3, 1] }} />
      ))}
    </div>
  );
}

/** Epic / Legendary moment. */
function Spotlight({ card, rarity, hot, isNew, back, reduce, onDone }: { card: Card; rarity: Rarity; hot: boolean; isNew: boolean; back: number; reduce: boolean; onDone: () => void }) {
  const rot = useMotionValue(0);
  const [phase, setPhase] = useState<"wait" | "tease" | "spin" | "shown">("wait");
  const legendary = rarity === "legendary";
  const color = RARITY_META[rarity].color;

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const wait = (ms: number) => new Promise((r) => setTimeout(r, reduce ? 0 : ms));
      if (legendary) { await wait(800); }
      if (cancelled) return;
      setPhase("tease"); play("tease"); haptic("light");
      await wait(400);
      if (cancelled) return;
      setPhase("spin"); play("whoosh");
      await animate(rot, 540, { duration: reduce ? 0 : 0.7, ease: [0.22, 1, 0.36, 1] });
      if (cancelled) return;
      setPhase("shown");
      if (legendary) {
        play("fanfare"); haptic("heavy");
        if (!reduce) {
          const end = Date.now() + 900;
          const colors = ["#ffb800", "#fff3b0", "#ffffff", "#ff9d00"];
          (function frame() {
            confetti({ particleCount: 6, angle: 60, spread: 60, origin: { x: 0, y: 0.6 }, colors });
            confetti({ particleCount: 6, angle: 120, spread: 60, origin: { x: 1, y: 0.6 }, colors });
            if (Date.now() < end) requestAnimationFrame(frame);
          })();
        }
      } else { play("sweep"); haptic("medium"); }
      if (hot) play("whoosh");
    })();
    return () => { cancelled = true; };
  }, [legendary, reduce, rot, hot]);

  return (
    <motion.div className="absolute inset-0 z-20 grid place-items-center" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => phase === "shown" && onDone()}>
      <motion.div className="absolute inset-0 bg-black" initial={{ opacity: 0 }} animate={{ opacity: legendary ? 0.85 : 0.65 }} />
      {(phase === "spin" || phase === "shown") && legendary && !reduce && (
        <div className="absolute left-1/2 top-1/2 h-[900px] w-[900px] -translate-x-1/2 -translate-y-1/2" style={{ animation: "rays 14s linear infinite" }}>
          <div className="h-full w-full" style={{ background: `repeating-conic-gradient(from 0deg, ${color}55 0deg 8deg, transparent 8deg 22deg)`, maskImage: "radial-gradient(closest-side, #000 20%, transparent 70%)", WebkitMaskImage: "radial-gradient(closest-side, #000 20%, transparent 70%)" }} />
        </div>
      )}
      {phase === "shown" && !reduce && (
        <motion.div className="absolute left-1/2 top-1/2 h-[340px] w-[340px] -translate-x-1/2 -translate-y-1/2 rounded-full" style={{ background: `radial-gradient(closest-side, ${color}, transparent)` }} initial={{ opacity: 0.9, scale: 0.4 }} animate={{ opacity: 0.35, scale: 1.2 }} transition={{ duration: 0.6 }} />
      )}
      <motion.div className="relative flex flex-col items-center gap-5"
        animate={phase === "tease" && !reduce ? { x: [0, -5, 5, -4, 4, 0], scale: [1, 1.04, 1] } : phase === "shown" && !reduce ? { scale: [1.12, 1] } : {}}
        transition={{ duration: phase === "tease" ? 0.4 : 0.35 }}>
        {phase === "shown" ? (
          <Tilt holo className="rounded-[18px]"><CardFace card={card} w={230} hot={hot} isNew={isNew} /></Tilt>
        ) : (
          <FlipCard card={card} w={230} rotation={rot} back={back} glow={phase === "tease" ? color : undefined} hot={hot} isNew={isNew} />
        )}
        <AnimatePresence>
          {phase === "shown" && (
            <motion.div className="flex flex-col items-center gap-2" initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.15 }}>
              <div className="font-display flex items-center gap-2 text-3xl font-bold" style={{ color }}><Gem rarity={rarity} size={24} />{RARITY_META[rarity].label}!</div>
              {legendary && <div className="absolute -right-24 -top-10"><Wick emotion="hype" size={70} /></div>}
              <div className="text-sm font-bold text-fg2">Tap to continue</div>
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>
    </motion.div>
  );
}

function Summary({ pulls, result, level, xp, quests, stock, stonk, onNext, onBurn, onClose }: {
  pulls: (OpenResult["pulls"][number] & { i: number })[]; result: OpenResult; level: number; xp: number; quests: ReturnType<typeof useGame.getState>["quests"]["items"];
  stock: number; stonk: number; onNext?: () => void; onBurn: () => void; onClose: () => void;
}) {
  const reduce = useReducedMotion();
  const fromXp = Math.max(0, xp - result.xp);
  const xpShown = useMotionValue(result.leveledUp ? 0 : fromXp);
  const [x, setX] = useState(xpShown.get());
  useEffect(() => { const u = xpShown.on("change", setX); const c = animate(xpShown, xp, { duration: reduce ? 0 : 0.9, delay: 0.4, ease: [0.16, 1, 0.3, 1] }); return () => { u(); c.stop(); }; }, [xp, xpShown, reduce]);
  const canNext = result.kind === "free" ? stock > 0 : stonk >= 400;
  const newCount = pulls.filter((p) => p.isNew).length;

  return (
    <motion.div className="absolute inset-0 z-10 flex flex-col px-4 pb-[max(24px,env(safe-area-inset-bottom))] pt-[max(64px,env(safe-area-inset-top))]" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
      <div className="flex items-start justify-between gap-4">
        <motion.h2 className="font-display text-[34px] font-bold leading-none" initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: "spring", stiffness: 350, damping: 24 }}>
          {rank(pulls[4].rarity) >= 3 ? "Number go up." : newCount >= 3 ? "Fresh bags!" : newCount === 0 ? "All dupes. Rekt." : "Nice pull."}
        </motion.h2>
        <Wick emotion={rank(pulls[4].rarity) >= 2 || newCount >= 3 ? "hype" : newCount === 0 ? "sad" : "idle"} size={64} />
      </div>
      <div className="mt-5 flex flex-wrap justify-center gap-x-3 gap-y-4">
        {pulls.map((p, i) => (
          <motion.div key={i} className="relative" initial={{ y: 20, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ delay: 0.05 * i, type: "spring", stiffness: 350, damping: 24 }}>
            <CardFace card={CARD_BY_ID.get(p.cardId)!} w={98} hot={p.hot} live={false} />
            {p.isNew && <span className="absolute -top-2 left-1/2 -translate-x-1/2 rounded-full bg-up px-1.5 text-[9px] font-black text-[#06241a]">NEW</span>}
          </motion.div>
        ))}
      </div>
      <div className="panel mt-6 flex flex-col gap-3 p-4">
        <div className="flex items-center justify-between">
          <span className="font-display text-lg font-semibold">+{result.xp} XP</span>
          <span className="text-sm font-bold text-fg2">Level {level}</span>
        </div>
        <ProgressBar value={x} max={xpForLevel(level)} color="var(--coin)" glow />
        {result.pityTriggered && <div className="text-sm font-bold text-legend">Pity meter paid out: guaranteed Legendary.</div>}
        <div className="mt-1 flex flex-col gap-2">
          {quests.map((q) => (
            <div key={q.id} className="flex items-center gap-3 text-sm font-bold">
              <span className={`grid h-6 w-6 place-items-center rounded-full text-xs ${q.progress >= q.target ? "bg-up text-[#06241a]" : "bg-s3 text-fg2"}`} aria-hidden>{q.progress >= q.target ? "✓" : ""}</span>
              <span className="flex-1">{q.label}</span>
              <span className="tnum text-fg2">{q.progress}/{q.target}</span>
            </div>
          ))}
        </div>
      </div>
      <div className="mt-auto flex gap-3 pt-6">
        {onNext && <Button3D variant="rekt" className="flex-1 whitespace-nowrap px-3 text-[15px]" onClick={onBurn}>Burn the rekt</Button3D>}
        {onNext && canNext ? (
          <Button3D className="flex-1 whitespace-nowrap px-3 text-[15px]" onClick={onNext}>{result.kind === "free" ? `Open next (${stock})` : "Again · 400"}</Button3D>
        ) : (
          <Button3D variant="ghost" className="flex-1 whitespace-nowrap px-3 text-[15px]" onClick={onClose}>Done</Button3D>
        )}
      </div>
    </motion.div>
  );
}

