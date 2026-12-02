"use client";
import { motion } from "motion/react";
import { useGame, LEAGUES } from "@/lib/store";
import { leaderboardService, mondayUtc } from "@/lib/services";
import { LEAGUE_POINTS, RARITIES } from "@/lib/economy";
import { RARITY_META } from "@/lib/catalog";
import { useSecond } from "@/lib/hooks";
import { TopBar } from "@/components/TopBar";
import { Button3D, Gem } from "@/components/ui/primitives";

const TIER_COLOR = ["#cd7f32", "#c0c8e0", "#ffc83d", "#7ce7ff", "#a764ff"];

export default function League() {
  const { league, demo, endWeekNow } = useGame();
  const now = useSecond();
  // Re-sorted every second so demo players visibly overtake each other as the week progresses.
  const group = leaderboardService.group(league.weekId, { handle: "You", points: league.points }, league.tier);
  const end = mondayUtc(new Date(now)).getTime() + 7 * 86_400_000;
  const left = end - now;
  const d = Math.floor(left / 86_400_000), h = Math.floor((left % 86_400_000) / 3_600_000), m = Math.floor((left % 3_600_000) / 60_000);
  const me = group.findIndex((p) => p.isYou) + 1;
  const color = TIER_COLOR[league.tier];

  return (
    <main className="flex flex-col gap-4 pb-6">
      <TopBar />
      <section className="flex flex-col items-center gap-2 px-4 text-center">
        <div className="flex items-end gap-2">
          {LEAGUES.map((l, i) => (
            <motion.div key={l} className="grid place-items-center" animate={{ scale: i === league.tier ? 1.2 : 0.85, opacity: i <= league.tier ? 1 : 0.35 }}>
              <Shield color={TIER_COLOR[i]} size={i === league.tier ? 58 : 36} locked={i > league.tier} />
            </motion.div>
          ))}
        </div>
        <h1 className="font-display mt-2 text-[30px] font-bold leading-none" style={{ color }}>{LEAGUES[league.tier]} League</h1>
        <p className="tnum text-sm font-extrabold text-fg2">Resets in {d}d {h}h {m}m · Top 5 move up · Bottom 5 drop</p>
      </section>

      <section className="panel mx-4 flex flex-col gap-2 p-4">
        <p className="text-sm font-bold">Score points for <b>new</b> cards. Dupes score nothing.</p>
        <div className="flex flex-wrap gap-3 text-sm font-extrabold">
          {RARITIES.map((r) => <span key={r} className="tnum flex items-center gap-1"><Gem rarity={r} size={13} />{RARITY_META[r].label} {LEAGUE_POINTS[r]}</span>)}
        </div>
      </section>

      <section className="mx-4 flex flex-col gap-1" aria-label="This week's group">
        <div className="mb-1 flex items-center justify-between text-xs font-black uppercase tracking-widest text-fg2">
          <span>Your group · #{me} of 30</span>
          <span className="rounded-full bg-s2 px-2 py-0.5 normal-case tracking-normal">Demo players</span>
        </div>
        {group.map((p, i) => {
          const rank = i + 1;
          const zone = rank <= 5 ? "up" : rank > 25 ? "down" : null;
          return (
            <div key={p.id}>
              {rank === 6 && <ZoneLine label="Promotion zone" color="var(--up)" up />}
              {rank === 26 && <ZoneLine label="Demotion zone" color="var(--rekt)" />}
              <motion.div layout transition={{ type: "spring", stiffness: 500, damping: 40 }}
                className={`flex items-center gap-3 rounded-2xl px-3 py-2 ${p.isYou ? "border-2 border-sky bg-sky/15" : ""}`}>
                <span className="font-display tnum w-6 text-right font-bold" style={{ color: zone === "up" ? "var(--up)" : zone === "down" ? "var(--rekt)" : "var(--fg2)" }}>{rank}</span>
                <span className="grid h-9 w-9 place-items-center rounded-full text-sm font-black" style={{ background: p.isYou ? "var(--sky)" : `hsl(${(p.handle.charCodeAt(0) * 47) % 360} 45% 32%)`, color: p.isYou ? "#04182b" : "#f4f6ff" }}>
                  {p.handle.slice(0, 1).toUpperCase()}
                </span>
                <span className="flex-1 truncate font-extrabold">{p.handle}{p.isYou && " (you)"}</span>
                <span className="tnum font-extrabold text-fg2">{p.points} pts</span>
                <span className="w-4 text-center text-xs" aria-label={zone === "up" ? "promotion zone" : zone === "down" ? "demotion zone" : undefined}>{zone === "up" ? "▲" : zone === "down" ? "▼" : ""}</span>
              </motion.div>
            </div>
          );
        })}
      </section>

      {demo && (
        <div className="mx-4 rounded-2xl border-2 border-dashed border-s3 p-4">
          <Button3D variant="ghost" size="sm" className="w-full" onClick={endWeekNow}>End the week now (demo)</Button3D>
        </div>
      )}
    </main>
  );
}

function ZoneLine({ label, color, up }: { label: string; color: string; up?: boolean }) {
  return (
    <div className="my-1.5 flex items-center gap-2 text-[11px] font-black uppercase tracking-widest" style={{ color }}>
      <span className="h-0.5 flex-1 rounded" style={{ background: color, opacity: 0.5 }} />{up ? "▲" : "▼"} {label}<span className="h-0.5 flex-1 rounded" style={{ background: color, opacity: 0.5 }} />
    </div>
  );
}

function Shield({ color, size, locked }: { color: string; size: number; locked?: boolean }) {
  return (
    <svg viewBox="0 0 40 46" width={size} height={size * 1.15} aria-hidden>
      <path d="M20 2 37 8v14c0 11-7 19-17 22C10 41 3 33 3 22V8Z" fill={locked ? "#26305a" : color} stroke="rgba(0,0,0,.3)" strokeWidth="2" />
      <path d="M20 7 32 11.5v10c0 7.5-4.6 13.5-12 16-7.4-2.5-12-8.5-12-16v-10Z" fill="rgba(255,255,255,.18)" />
      {!locked && <path d="M14 26l6-10 6 10" stroke="#0b1020" strokeWidth="3.2" fill="none" strokeLinecap="round" strokeLinejoin="round" />}
    </svg>
  );
}
