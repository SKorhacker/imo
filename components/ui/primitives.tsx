"use client";
import { animate, motion, useMotionValue, useTransform, useReducedMotion, AnimatePresence } from "motion/react";
import { useEffect, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from "react";
import type { Rarity } from "@/lib/economy";
import { RARITY_META } from "@/lib/catalog";
import { feedback } from "@/lib/sfx";

/** Duolingo-style 3D button: press feedback (sound + haptic) fires on pointer down, within a frame. */
export function Button3D({ variant = "up", size, className = "", onPointerDown, sound = "tap", children, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "up" | "rekt" | "coin" | "sky" | "ghost"; size?: "sm"; sound?: Parameters<typeof feedback>[0] | null; children: ReactNode }) {
  return (
    <button
      {...rest}
      className={`btn3d ${variant === "up" ? "" : variant} ${size ?? ""} ${className}`}
      onPointerDown={(e) => { if (!rest.disabled && sound) feedback(sound); onPointerDown?.(e); }}
    >
      {children}
    </button>
  );
}

/** Rarity gem: a distinct shape per rarity so colour is never the only signal. */
export function Gem({ rarity, size = 14 }: { rarity: Rarity; size?: number }) {
  const c = RARITY_META[rarity].color;
  const paths: Record<Rarity, ReactNode> = {
    common: <circle cx="10" cy="10" r="6.5" />,
    rare: <path d="M10 2.5 17.5 10 10 17.5 2.5 10Z" />,
    epic: <path d="M10 1.8 17 5.9v8.2L10 18.2 3 14.1V5.9Z" />,
    legendary: <path d="M10 1.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L10 14.9l-5.2 2.7 1-5.8L1.5 7.7l5.9-.9Z" />,
  };
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" aria-label={RARITY_META[rarity].label} role="img" style={{ color: c, flexShrink: 0 }}>
      <g fill="currentColor" stroke="rgba(0,0,0,.35)" strokeWidth="1.2">{paths[rarity]}</g>
      <path d="M7 6.5 9 5" stroke="#fff" strokeOpacity=".7" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

export function Coin({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden style={{ flexShrink: 0 }}>
      <circle cx="12" cy="13" r="10" fill="var(--coin-d)" />
      <circle cx="12" cy="11.5" r="10" fill="var(--coin)" />
      <circle cx="12" cy="11.5" r="7" fill="none" stroke="#e5a92a" strokeWidth="1.6" />
      <path d="M9 14.5 12 8l3 6.5" fill="none" stroke="#7a5200" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** Rolling number: never jumps. */
export function Odometer({ value, format = (n: number) => Math.round(n).toLocaleString("en-US"), className = "", duration = 0.8 }: { value: number; format?: (n: number) => string; className?: string; duration?: number }) {
  const mv = useMotionValue(value);
  const text = useTransform(mv, format);
  const reduce = useReducedMotion();
  useEffect(() => {
    const ctl = animate(mv, value, { duration: reduce ? 0 : duration, ease: [0.16, 1, 0.3, 1] });
    return ctl.stop;
  }, [value, mv, duration, reduce]);
  return <motion.span className={`tnum ${className}`}>{text}</motion.span>;
}

/** Live price with a 600 ms green/red flash and arrow on every change. */
export function TickingPrice({ value, format, className = "" }: { value: number; format: (n: number) => string; className?: string }) {
  const prev = useRef(value);
  const [flash, setFlash] = useState<"up" | "down" | null>(null);
  useEffect(() => {
    if (value === prev.current) return;
    setFlash(value > prev.current ? "up" : "down");
    prev.current = value;
    const t = setTimeout(() => setFlash(null), 600);
    return () => clearTimeout(t);
  }, [value]);
  return (
    <span className={`tnum inline-flex items-center gap-1 rounded-lg px-1.5 transition-colors duration-300 ${className}`}
      style={{ background: flash === "up" ? "rgba(43,227,138,.18)" : flash === "down" ? "rgba(255,77,94,.18)" : "transparent", color: flash === "up" ? "var(--up)" : flash === "down" ? "var(--rekt)" : undefined }}>
      {format(value)}
      <span aria-hidden className="w-3 text-xs">{flash === "up" ? "▲" : flash === "down" ? "▼" : ""}</span>
    </span>
  );
}

export function ChangeBadge({ pct, size = "sm" }: { pct: number; size?: "sm" | "md" }) {
  const up = pct >= 0;
  return (
    <span className={`tnum inline-flex items-center gap-0.5 rounded-full font-extrabold ${size === "sm" ? "px-1.5 py-0.5 text-[10px]" : "px-2.5 py-1 text-sm"}`}
      style={{ background: up ? "rgba(43,227,138,.16)" : "rgba(255,77,94,.16)", color: up ? "var(--up)" : "var(--rekt)" }}
      aria-label={`${up ? "up" : "down"} ${Math.abs(pct).toFixed(1)} percent`}>
      <span aria-hidden>{up ? "▲" : "▼"}</span>
      {Math.abs(pct).toFixed(Math.abs(pct) >= 100 ? 0 : 1)}%
    </span>
  );
}

export function ProgressBar({ value, max, color = "var(--up)", height = 14, glow = false }: { value: number; max: number; color?: string; height?: number; glow?: boolean }) {
  const pct = Math.max(0, Math.min(1, value / max));
  return (
    <div className="relative w-full overflow-hidden rounded-full" style={{ height, background: "var(--s3)" }} role="progressbar" aria-valuenow={value} aria-valuemax={max}>
      <motion.div className="absolute inset-y-0 left-0 w-full origin-left rounded-full" style={{ background: color, boxShadow: glow ? `0 0 14px ${color}` : undefined }}
        initial={false} animate={{ scaleX: pct }} transition={{ type: "spring", stiffness: 350, damping: 24 }} />
      <motion.div className="absolute left-1.5 right-1.5 top-[3px] h-[3px] origin-left rounded-full bg-white/35" initial={false} animate={{ scaleX: pct }} transition={{ type: "spring", stiffness: 350, damping: 24 }} />
    </div>
  );
}

export function Ring({ value, size = 44, stroke = 5, color = "var(--up)", track = "var(--s3)", children }: { value: number; size?: number; stroke?: number; color?: string; track?: string; children?: ReactNode }) {
  const r = (size - stroke) / 2, c = 2 * Math.PI * r;
  return (
    <div className="relative grid place-items-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="absolute inset-0 -rotate-90" aria-hidden>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={track} strokeWidth={stroke} />
        <motion.circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round" strokeDasharray={c}
          initial={false} animate={{ strokeDashoffset: c * (1 - Math.max(0, Math.min(1, value))) }} transition={{ type: "spring", stiffness: 120, damping: 22 }} />
      </svg>
      <div className="relative">{children}</div>
    </div>
  );
}

/** Bottom sheet with drag-to-dismiss. */
export function Sheet({ open, onClose, children, label }: { open: boolean; onClose: () => void; children: ReactNode; label: string }) {
  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex justify-center" role="dialog" aria-modal aria-label={label}>
          <motion.button aria-label="Close" className="absolute inset-0 bg-black/60" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} />
          <motion.div
            className="absolute bottom-0 w-full max-w-[430px] rounded-t-[28px] bg-s1 pb-[max(20px,env(safe-area-inset-bottom))]"
            style={{ boxShadow: "0 -10px 40px rgba(0,0,0,.5)", maxHeight: "92dvh" }}
            initial={{ y: "100%" }} animate={{ y: 0 }} exit={{ y: "100%" }} transition={{ type: "spring", stiffness: 420, damping: 40 }}
            drag="y" dragConstraints={{ top: 0, bottom: 0 }} dragElastic={{ top: 0, bottom: 0.6 }}
            onDragEnd={(_, i) => { if (i.offset.y > 120 || i.velocity.y > 600) onClose(); }}
          >
            <div className="mx-auto mt-2.5 h-1.5 w-12 rounded-full bg-s3" />
            <div className="no-scrollbar overflow-y-auto" style={{ maxHeight: "calc(92dvh - 20px)" }}>{children}</div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

export function CoingeckoCredit({ className = "" }: { className?: string }) {
  return (
    <a href="https://www.coingecko.com/en/api" target="_blank" rel="noreferrer" className={`inline-flex items-center gap-1.5 text-[11px] font-bold text-fg2 hover:text-fg ${className}`}>
      {/* TODO(brand): swap in the official CoinGecko logo from their brand kit before submission. */}
      Data by <span className="text-fg underline decoration-fg2/40 underline-offset-2">CoinGecko API</span>
    </a>
  );
}
