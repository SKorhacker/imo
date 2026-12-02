"use client";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useEffect } from "react";
import confetti from "canvas-confetti";
import { useGame, type Celebration } from "@/lib/store";
import { ALBUMS } from "@/lib/catalog";
import { play, haptic } from "@/lib/sfx";
import { Wick } from "./Mascot";
import { Button3D, Coin } from "@/components/ui/primitives";

function copy(c: Celebration) {
  switch (c.kind) {
    case "levelup": return { eyebrow: "Level up", title: `Level ${c.level}`, body: c.unlock ? `Unlocked: ${c.unlock}` : "Number go up.", color: "var(--coin)", reward: null };
    case "quest": return { eyebrow: "Quest complete", title: "Chest opened!", body: c.label, color: "var(--up)", reward: c.reward };
    case "album": return { eyebrow: "Album complete", title: ALBUMS.find((a) => a.id === c.albumId)?.name ?? "Album", body: "Every card. Diamond hands.", color: "var(--epic)", reward: c.reward };
    case "promotion": return { eyebrow: "League promotion", title: `${c.to} League`, body: `Bye bye, ${c.from}. Up only.`, color: "var(--sky)", reward: null };
    case "streak": return { eyebrow: "Streak milestone", title: `${c.days}-day streak`, body: "You showed up. The chart respects that.", color: "var(--hot)", reward: null };
  }
}

/** Full-screen celebration overlays, played one at a time from the store queue. */
export function Celebrations({ blocked }: { blocked: boolean }) {
  const queue = useGame((s) => s.queue);
  const shift = useGame((s) => s.shiftCelebration);
  const reduce = useReducedMotion();
  const c = !blocked ? queue[0] : undefined;

  useEffect(() => {
    if (!c) return;
    play(c.kind === "quest" ? "chest" : c.kind === "levelup" ? "levelup" : "fanfare");
    haptic("success");
    if (!reduce) {
      const colors = c.kind === "album" ? ["#a764ff", "#ff8ad8", "#ffffff"] : c.kind === "streak" ? ["#ff6b2c", "#ffc83d"] : ["#2be38a", "#ffc83d", "#3fa9ff", "#ffffff"];
      confetti({ particleCount: 120, spread: 100, startVelocity: 45, origin: { y: 0.55 }, colors });
    }
  }, [c, reduce]);

  const t = c ? copy(c) : null;
  return (
    <AnimatePresence>
      {c && t && (
        <motion.div key={JSON.stringify(c)} className="fixed inset-0 z-[60] flex justify-center" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} role="dialog" aria-label={t.eyebrow}>
          <div className="relative flex h-full w-full max-w-[430px] flex-col items-center justify-center gap-5 px-6 text-center" style={{ background: `radial-gradient(90% 60% at 50% 40%, color-mix(in srgb, ${t.color} 35%, #0b1020), #0b1020 75%)` }}>
            {!reduce && <div className="absolute left-1/2 top-[36%] h-[700px] w-[700px] -translate-x-1/2 -translate-y-1/2 opacity-40" style={{ animation: "rays 18s linear infinite", background: `repeating-conic-gradient(from 0deg, ${t.color} 0deg 7deg, transparent 7deg 20deg)`, maskImage: "radial-gradient(closest-side,#000 10%,transparent 70%)", WebkitMaskImage: "radial-gradient(closest-side,#000 10%,transparent 70%)" }} />}
            <motion.div initial={{ scale: 0.3, rotate: -10 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: "spring", stiffness: 350, damping: 16 }}>
              {c.kind === "quest" ? <Chest /> : <Wick emotion="hype" size={120} />}
            </motion.div>
            <motion.div className="relative flex flex-col items-center gap-2" initial={{ y: 20, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ delay: 0.15 }}>
              <div className="text-xs font-black uppercase tracking-[.2em]" style={{ color: t.color }}>{t.eyebrow}</div>
              <h2 className="font-display text-[44px] font-bold leading-none">{t.title}</h2>
              <p className="text-lg font-bold text-fg2">{t.body}</p>
              {t.reward && (
                <motion.div className="font-display mt-2 flex items-center gap-2 rounded-full bg-s2 px-4 py-2 text-2xl font-bold text-coin" initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ delay: 0.35, type: "spring", stiffness: 400, damping: 14 }}>
                  <Coin size={26} />+{t.reward}
                </motion.div>
              )}
            </motion.div>
            <Button3D className="relative mt-4 w-full max-w-[300px]" onClick={shift} autoFocus>Continue</Button3D>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function Chest({ open = true, size = 120 }: { open?: boolean; size?: number }) {
  return (
    <svg viewBox="0 0 120 110" width={size} height={size * 0.92} aria-hidden style={{ overflow: "visible" }}>
      <rect x="14" y="50" width="92" height="52" rx="10" fill="#a6401f" />
      <rect x="14" y="50" width="92" height="46" rx="10" fill="#ff6b2c" />
      <rect x="54" y="50" width="12" height="52" fill="#ffc83d" />
      {open && <ellipse cx="60" cy="50" rx="38" ry="10" fill="#fff6c2" opacity=".9" />}
      <motion.g initial={false} animate={{ rotate: open ? -28 : 0 }} style={{ originX: "14px", originY: "48px" }} transition={{ type: "spring", stiffness: 300, damping: 12 }}>
        <path d="M14 48 Q14 18 60 18 Q106 18 106 48Z" fill="#ff8a4c" />
        <rect x="54" y="18" width="12" height="30" fill="#ffc83d" />
      </motion.g>
      {open && [0, 1, 2, 3, 4].map((i) => <motion.circle key={i} cx={44 + i * 8} cy={44} r="6" fill="#ffc83d" stroke="#c9921a" strokeWidth="2" initial={{ y: 0, opacity: 0 }} animate={{ y: -30 - (i % 3) * 14, opacity: [0, 1, 1] }} transition={{ delay: 0.2 + i * 0.05, type: "spring", stiffness: 260, damping: 12 }} />)}
    </svg>
  );
}
