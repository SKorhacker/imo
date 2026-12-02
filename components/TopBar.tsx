"use client";
import { motion } from "motion/react";
import { useGame, today } from "@/lib/store";
import { xpForLevel } from "@/lib/economy";
import { Odometer, Coin, Ring } from "./ui/primitives";
import { MuteToggle } from "./AppShell";
import { useSecond } from "@/lib/hooks";

export function streakAtRisk(lastDay: string | null, count: number, now = new Date()) {
  return count > 0 && lastDay !== today(now) && now.getHours() >= 20;
}

export function Flame({ count, atRisk, size = 30 }: { count: number; atRisk: boolean; size?: number }) {
  const grow = 1 + Math.min(count, 30) / 60;
  const lit = count > 0;
  return (
    <span className="relative inline-grid place-items-center" style={{ width: size, height: size }}>
      <svg viewBox="0 0 24 24" width={size * grow} height={size * grow} aria-hidden
        style={{ animation: atRisk ? "flicker .35s infinite" : lit ? "flame 1.6s ease-in-out infinite" : undefined, transformOrigin: "50% 90%", filter: lit ? "drop-shadow(0 0 6px rgba(255,107,44,.6))" : "grayscale(1) opacity(.5)" }}>
        <path d="M12 2c1.5 5 7 6.5 7 13a7 7 0 0 1-14 0c0-3.4 2-5.4 3.3-6.6.3 2.4 1.4 3.6 2.7 4.1C11 9.5 10.5 5.5 12 2Z" fill="#ff6b2c" />
        <path d="M12 12c1 2.6 4 3.8 4 7a4 4 0 0 1-8 0c0-1.8 1-2.8 1.8-3.5.2 1.2.8 1.9 1.6 2.1C11.3 15.7 11 14 12 12Z" fill="#ffc83d" />
      </svg>
    </span>
  );
}

export function TopBar() {
  const { stonk, level, xp, streak } = useGame();
  useSecond();
  const atRisk = streakAtRisk(streak.lastDay, streak.count);
  return (
    <header className="sticky top-0 z-30 flex items-center gap-2 bg-bg/90 px-4 pb-2 pt-[max(12px,env(safe-area-inset-top))] backdrop-blur">
      <div className={`flex items-center gap-1 rounded-xl px-2 py-1 ${atRisk ? "bg-hot/15" : ""}`} aria-label={`${streak.count} day streak${atRisk ? ", at risk" : ""}`}>
        <Flame count={streak.count} atRisk={atRisk} size={26} />
        <span className="font-display tnum text-lg font-bold" style={{ color: streak.count ? "var(--hot)" : "var(--fg2)" }}>{streak.count}</span>
      </div>
      <motion.div id="stonk-balance" className="flex items-center gap-1.5 rounded-xl px-2 py-1" aria-label={`${stonk} STONK`}>
        <Coin size={22} />
        <Odometer value={stonk} className="font-display text-lg font-bold text-coin" />
      </motion.div>
      <div className="ml-auto flex items-center gap-2">
        <div className="flex items-center gap-1.5" aria-label={`Level ${level}, ${xp} of ${xpForLevel(level)} XP`}>
          <Ring value={xp / xpForLevel(level)} size={36} stroke={4} color="var(--coin)">
            <span className="font-display text-sm font-bold">{level}</span>
          </Ring>
        </div>
        <MuteToggle />
      </div>
    </header>
  );
}
