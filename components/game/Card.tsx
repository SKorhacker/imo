"use client";
import { motion, useMotionValue, useSpring, useTransform, useReducedMotion, type MotionValue } from "motion/react";
import { useEffect, useRef, type ReactNode } from "react";
import type { Card } from "@/lib/catalog";
import { RARITY_META } from "@/lib/catalog";
import { Gem, ChangeBadge } from "@/components/ui/primitives";
import { formatPrice } from "@/lib/prices";
import { useLivePrice } from "@/lib/hooks";

const FRAME: Record<Card["rarity"], string> = {
  common: "linear-gradient(145deg,#e6ebf7 0%,#8f98b6 45%,#d4daea 60%,#7d86a6 100%)",
  rare: "linear-gradient(145deg,#9fd6ff 0%,#2b86d9 40%,#7cc4ff 62%,#1b5fa8 100%)",
  epic: "linear-gradient(145deg,#e0c7ff 0%,#8a46ef 35%,#ff8ad8 55%,#6f3bd6 75%,#b98bff 100%)",
  legendary: "linear-gradient(145deg,#fff3b0 0%,#ffb800 30%,#fff 48%,#ff9d00 62%,#ffe27a 80%,#c98500 100%)",
};
const HOLO = "linear-gradient(115deg,transparent 20%,rgba(255,0,170,.35) 30%,rgba(0,220,255,.35) 40%,rgba(120,255,120,.3) 50%,rgba(255,230,0,.35) 60%,rgba(255,0,170,.3) 70%,transparent 80%)";

// --- Gyro: one shared listener, enabled after an explicit tap (iOS needs permission) -------------
const gyro = { x: 0, y: 0, on: false };
export async function enableGyro() {
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const D = (window as any).DeviceOrientationEvent;
    if (D?.requestPermission) { const r = await D.requestPermission(); if (r !== "granted") return false; }
    if (gyro.on) return true;
    gyro.on = true;
    window.addEventListener("deviceorientation", (e) => {
      gyro.x = Math.max(-1, Math.min(1, ((e.beta ?? 45) - 45) / 25));
      gyro.y = Math.max(-1, Math.min(1, (e.gamma ?? 0) / 25));
    });
    return true;
  } catch { return false; }
}

/** Pointer + gyro tilt with a specular highlight and an optional holo layer. */
export function Tilt({ children, max = 14, holo = false, className = "", style }: { children: ReactNode; max?: number; holo?: boolean; className?: string; style?: React.CSSProperties }) {
  const ref = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();
  const px = useMotionValue(0), py = useMotionValue(0); // -1..1
  const sx = useSpring(px, { stiffness: 220, damping: 18 }), sy = useSpring(py, { stiffness: 220, damping: 18 });
  const rotY = useTransform(sx, (v) => (reduce ? 0 : v * max));
  const rotX = useTransform(sy, (v) => (reduce ? 0 : -v * max));
  const glareX = useTransform(sx, (v) => `${v * 45}%`), glareY = useTransform(sy, (v) => `${v * 45}%`);
  const holoX = useTransform(sx, (v) => `${-25 + v * 25}%`), holoY = useTransform(sy, (v) => `${-25 + v * 20}%`);
  const hover = useRef(false);

  useEffect(() => {
    if (reduce) return;
    const t0 = performance.now();
    let raf = 0;
    const loop = (t: number) => {
      if (gyro.on && !hover.current) { px.set(gyro.y); py.set(gyro.x); }
      else if (!hover.current) {
        // idle breathing so holo is alive even without input
        const k = (t - t0) / 1000;
        px.set(Math.sin(k * 0.9) * 0.18); py.set(Math.cos(k * 0.7) * 0.12);
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [px, py, reduce]);

  return (
    <motion.div
      ref={ref}
      className={`relative ${className}`}
      style={{ ...style, rotateX: rotX, rotateY: rotY, transformPerspective: 700, transformStyle: "preserve-3d" }}
      onPointerMove={(e) => {
        const r = ref.current!.getBoundingClientRect();
        hover.current = true;
        px.set(((e.clientX - r.left) / r.width) * 2 - 1);
        py.set(((e.clientY - r.top) / r.height) * 2 - 1);
      }}
      onPointerLeave={() => { hover.current = false; }}
    >
      {children}
      {holo && (
        <div className="pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit]" style={{ mixBlendMode: "color-dodge", opacity: 0.55 }}>
          <motion.div className="absolute -inset-1/2" style={{ background: HOLO, x: holoX, y: holoY }} />
        </div>
      )}
      <div className="pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit]">
        <motion.div className="absolute left-1/4 top-1/4 h-1/2 w-1/2 rounded-full" style={{ x: glareX, y: glareY, scale: 2.4, background: "radial-gradient(closest-side,rgba(255,255,255,.38),transparent)", mixBlendMode: "overlay" }} />
      </div>
    </motion.div>
  );
}

function Flames({ w }: { w: number }) {
  // Flame tongues along the bottom and sides; transform/opacity animation only.
  const tongues = Array.from({ length: 9 });
  return (
    <div aria-hidden className="pointer-events-none absolute -inset-[4%] overflow-visible">
      {tongues.map((_, i) => (
        <svg key={i} viewBox="0 0 20 32" className="absolute" style={{
          width: w * 0.16, height: w * 0.26, left: `${(i / (tongues.length - 1)) * 92}%`, bottom: -w * 0.05,
          animation: `hotflame ${0.6 + (i % 3) * 0.18}s ease-in-out ${i * 0.07}s infinite`, transformOrigin: "50% 100%",
        }}>
          <path d="M10 1c2 7 9 10 9 19a9 9 0 0 1-18 0c0-5 3-7 4.5-9 .3 3 1.6 4.4 3 5C8 11 8 6 10 1Z" fill="#ff6b2c" />
          <path d="M10 13c1 3 5 5 5 9a5 5 0 0 1-10 0c0-2.5 1.5-3.5 2.5-4.5.2 1.5.9 2.2 1.6 2.4C9 17 9 15.5 10 13Z" fill="#ffc83d" />
        </svg>
      ))}
    </div>
  );
}

export function HotChip({ small = false }: { small?: boolean }) {
  return (
    <span className={`inline-flex items-center gap-0.5 rounded-full font-black uppercase tracking-wide text-white ${small ? "px-1.5 py-[1px] text-[9px]" : "px-2 py-0.5 text-[11px]"}`} style={{ background: "linear-gradient(90deg,#ff3d2e,#ff8a2c)" }}>
      <svg width={small ? 9 : 11} height={small ? 9 : 11} viewBox="0 0 20 20" aria-hidden><path d="M10 1c1 4 5 5.5 5 10.5A5 5 0 0 1 5 11.5c0-2.4 1.3-3.7 2.3-4.7.2 1.7 1 2.6 1.9 2.9C9 6.8 9 3.5 10 1Z" fill="#fff" /></svg>
      Hot
    </span>
  );
}

/** Card front. Width drives every size so the same card works from 64 px thumbs to the hero. */
export function CardFace({ card, w, hot = false, live = true, isNew = false }: { card: Card; w: number; hot?: boolean; live?: boolean; isNew?: boolean }) {
  const { price, change } = useLivePrice(card, live);
  const meta = RARITY_META[card.rarity];
  const u = w / 100;
  return (
    <div className="relative select-none" style={{ width: w, height: w * 1.4 }}>
      {hot && <Flames w={w} />}
      <div className="absolute inset-0 rounded-[9%/6.4%] p-[4.5%]" style={{ background: FRAME[card.rarity], boxShadow: `0 ${3 * u}px 0 rgba(0,0,0,.35), 0 0 ${card.rarity === "legendary" ? 22 * u : card.rarity === "epic" ? 14 * u : 0}px ${meta.color}` }}>
        <div className="relative flex h-full flex-col overflow-hidden rounded-[7%/5%]" style={{ background: "radial-gradient(120% 70% at 50% 30%, #24305e 0%, #111733 70%)" }}>
          {/* candle-grid texture */}
          <svg aria-hidden className="absolute inset-0 h-full w-full opacity-[.10]" preserveAspectRatio="none" viewBox="0 0 100 140">
            {Array.from({ length: 9 }).map((_, i) => {
              const hgt = 10 + ((i * 37) % 30), y = 70 - ((i * 23) % 40);
              return <g key={i} fill={i % 3 === 1 ? "var(--rekt)" : "var(--up)"}><rect x={6 + i * 10.5} y={y} width="5" height={hgt} rx="1" /><rect x={8.2 + i * 10.5} y={y - 6} width=".8" height={hgt + 12} /></g>;
            })}
          </svg>
          <div className="relative flex items-center justify-between px-[7%] pt-[6%]">
            <span className="flex items-center gap-[3%] font-black uppercase" style={{ fontSize: Math.max(7, 7.5 * u), color: meta.color, letterSpacing: ".08em" }}>
              <Gem rarity={card.rarity} size={Math.max(9, 11 * u)} />{w >= 90 && meta.label}
            </span>
            {hot ? <HotChip small={w < 140} /> : isNew ? <span className="rounded-full bg-up px-1.5 font-black text-[#06241a]" style={{ fontSize: Math.max(7, 8 * u) }}>NEW</span> : null}
          </div>
          <div className="relative mx-auto mt-[7%] grid place-items-center rounded-full" style={{ width: 52 * u, height: 52 * u, background: `radial-gradient(circle, ${meta.color}55, transparent 70%)` }}>
            <div className="grid place-items-center overflow-hidden rounded-full bg-white" style={{ width: 40 * u, height: 40 * u, boxShadow: `0 0 0 ${2.2 * u}px ${meta.color}, 0 ${2 * u}px ${6 * u}px rgba(0,0,0,.5)` }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={card.image} alt="" width={40 * u} height={40 * u} loading="lazy" draggable={false} className="h-full w-full object-cover" referrerPolicy="no-referrer" />
            </div>
          </div>
          <div className="relative mt-[5%] px-[7%] text-center">
            <div className="font-display truncate font-bold leading-none" style={{ fontSize: 13 * u }}>{card.name}</div>
            <div className="mt-[2%] font-extrabold text-fg2" style={{ fontSize: 8.5 * u, letterSpacing: ".1em" }}>${card.symbol}</div>
          </div>
          <div className="relative mt-auto flex items-center justify-between gap-1 px-[7%] pb-[7%]">
            {w >= 90 ? <span className="tnum font-display truncate font-semibold" style={{ fontSize: 9.5 * u }}>{formatPrice(price)}</span> : <span />}
            <ChangeBadge pct={change} size={w >= 160 ? "md" : "sm"} />
          </div>
        </div>
      </div>
    </div>
  );
}

const BACKS = [
  ["#1c2546", "#2a3570"], ["#103a2b", "#1d6b4b"], ["#0f3b3a", "#21a37f"], ["#3b1510", "#a6401f"], ["#3b2a05", "#b78a14"], ["#140f33", "#5b3fd6"],
];
export function CardBack({ w, back = 0, glow }: { w: number; back?: number; glow?: string }) {
  const [a, b] = BACKS[back % BACKS.length];
  const u = w / 100;
  return (
    <div className="relative grid place-items-center overflow-hidden rounded-[9%/6.4%]" style={{ width: w, height: w * 1.4, background: `linear-gradient(150deg, ${b}, ${a})`, boxShadow: `0 ${3 * u}px 0 rgba(0,0,0,.35)${glow ? `, 0 0 ${16 * u}px ${glow}` : ""}`, border: `${2.5 * u}px solid rgba(255,255,255,.14)` }}>
      <svg aria-hidden viewBox="0 0 100 140" className="absolute inset-0 h-full w-full opacity-25">
        <defs><pattern id={`p${back}`} width="14" height="14" patternUnits="userSpaceOnUse" patternTransform="rotate(20)"><rect x="5" y="2" width="4" height="9" rx="1" fill="#fff" /><rect x="6.6" y="0" width=".8" height="14" fill="#fff" /></pattern></defs>
        <rect width="100" height="140" fill={`url(#p${back})`} />
      </svg>
      <div className="relative grid place-items-center rounded-full" style={{ width: 44 * u, height: 44 * u, background: "rgba(11,16,32,.55)", boxShadow: "inset 0 0 0 2px rgba(255,255,255,.2)" }}>
        <svg viewBox="0 0 40 40" width={30 * u} height={30 * u} aria-hidden>
          <path d="M13 11 Q10 3 4 5 M27 11 Q30 3 36 5" stroke="#f4f6ff" strokeWidth="3" fill="none" strokeLinecap="round" />
          <rect x="12" y="9" width="16" height="24" rx="4" fill="var(--up)" />
          <line x1="20" y1="33" x2="20" y2="38" stroke="#f4f6ff" strokeWidth="3" strokeLinecap="round" />
        </svg>
      </div>
      <div className="font-display absolute bottom-[8%] font-bold tracking-[.2em] text-white/70" style={{ fontSize: 9 * u }}>STONKS</div>
    </div>
  );
}

/** Two-sided card. `rotation` is controlled by the parent (0 = back, 180 = front, 540 = front after a spin). */
export function FlipCard({ card, w, rotation, hot, back, glow, isNew, onClick }: { card: Card; w: number; rotation: MotionValue<number>; hot?: boolean; back?: number; glow?: string; isNew?: boolean; onClick?: () => void }) {
  return (
    <motion.div style={{ width: w, height: w * 1.4, rotateY: rotation, transformStyle: "preserve-3d", transformPerspective: 900 }} className="relative" onClick={onClick}>
      <div className="absolute inset-0" style={{ backfaceVisibility: "hidden", WebkitBackfaceVisibility: "hidden" }}>
        <CardBack w={w} back={back} glow={glow} />
      </div>
      <div className="absolute inset-0" style={{ backfaceVisibility: "hidden", WebkitBackfaceVisibility: "hidden", transform: "rotateY(180deg)" }}>
        <CardFace card={card} w={w} hot={hot} isNew={isNew} />
      </div>
    </motion.div>
  );
}

/** Silhouette for a card you don't own yet. */
export function CardSilhouette({ card, w }: { card: Card; w: number }) {
  const u = w / 100;
  return (
    <div className="relative grid place-items-center rounded-[9%/6.4%]" style={{ width: w, height: w * 1.4, background: "var(--s1)", border: `${2 * u}px dashed var(--s3)` }}>
      <div className="grid place-items-center overflow-hidden rounded-full" style={{ width: 40 * u, height: 40 * u, background: "var(--s3)" }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={card.image} alt="" className="h-full w-full object-cover" style={{ filter: "brightness(0) invert(.18)" }} loading="lazy" referrerPolicy="no-referrer" />
      </div>
      <div className="absolute bottom-[8%] flex items-center gap-1 font-black text-fg2/70" style={{ fontSize: 8 * u }}><Gem rarity={card.rarity} size={9 * u} />???</div>
    </div>
  );
}
