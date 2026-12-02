"use client";
import type { PackKind } from "@/lib/economy";

const SKIN: Record<PackKind, { foil: string; band: string; label: string }> = {
  free: { foil: "linear-gradient(160deg,#2be38a 0%,#139e5f 38%,#7ff2c0 52%,#0f7a4b 70%,#25c97a 100%)", band: "#0b1020", label: "Free pack" },
  premium: { foil: "linear-gradient(160deg,#ffd76a 0%,#c98a00 30%,#fff2c2 46%,#a764ff 62%,#6a32d8 80%,#ffc83d 100%)", band: "#160b2e", label: "Premium" },
};

/** The pack body without its top strip (the strip is rendered separately so it can tear off). */
export function PackBody({ kind, w }: { kind: PackKind; w: number }) {
  const s = SKIN[kind], u = w / 100, h = w * 1.42;
  return (
    <div className="relative overflow-hidden" style={{ width: w, height: h * 0.84, borderRadius: `0 0 ${8 * u}px ${8 * u}px`, background: s.foil, boxShadow: `0 ${4 * u}px 0 rgba(0,0,0,.35)` }}>
      {/* crimp at the bottom */}
      <div className="absolute inset-x-0 bottom-0" style={{ height: 6 * u, background: "repeating-linear-gradient(90deg,rgba(0,0,0,.25) 0 3px,rgba(255,255,255,.15) 3px 6px)" }} />
      {/* foil sheen */}
      <div className="absolute -inset-1/2 animate-[drift_6s_ease-in-out_infinite]" style={{ background: "linear-gradient(115deg,transparent 40%,rgba(255,255,255,.55) 48%,transparent 56%)" }} />
      <div className="absolute inset-x-0 flex flex-col items-center" style={{ top: 10 * u }}>
        <div className="grid place-items-center rounded-full" style={{ width: 56 * u, height: 56 * u, background: s.band, boxShadow: "inset 0 0 0 3px rgba(255,255,255,.25)" }}>
          <svg viewBox="0 0 40 44" width={36 * u} height={40 * u} aria-hidden>
            <path d="M13 12 Q10 3 3 5 M27 12 Q30 3 37 5" stroke="#f4f6ff" strokeWidth="3" fill="none" strokeLinecap="round" />
            <rect x="11" y="9" width="18" height="27" rx="4.5" fill={kind === "premium" ? "#ffc83d" : "#2be38a"} />
            <circle cx="16.5" cy="18" r="2.6" fill="#fff" /><circle cx="23.5" cy="18" r="2.6" fill="#fff" />
            <circle cx="17" cy="18.6" r="1.3" fill="#0b1020" /><circle cx="24" cy="18.6" r="1.3" fill="#0b1020" />
            <ellipse cx="20" cy="27" rx="5.5" ry="3.6" fill="rgba(255,255,255,.6)" />
            <line x1="20" y1="36" x2="20" y2="42" stroke="#f4f6ff" strokeWidth="3" strokeLinecap="round" />
          </svg>
        </div>
        <div className="font-display mt-[6%] font-bold leading-none tracking-wide text-white" style={{ fontSize: 22 * u, textShadow: `0 ${2 * u}px 0 rgba(0,0,0,.35)` }}>STONKS</div>
        <div className="mt-[3%] rounded-full font-black uppercase tracking-[.18em]" style={{ fontSize: 7 * u, padding: `${2 * u}px ${7 * u}px`, background: s.band, color: kind === "premium" ? "var(--coin)" : "var(--up)" }}>{s.label} · 5 cards</div>
      </div>
    </div>
  );
}

export function PackStrip({ kind, w }: { kind: PackKind; w: number }) {
  const s = SKIN[kind], u = w / 100, h = w * 1.42;
  return (
    <div className="relative overflow-hidden" style={{ width: w, height: h * 0.16, borderRadius: `${8 * u}px ${8 * u}px 0 0`, background: s.foil }}>
      <div className="absolute inset-x-0 top-0" style={{ height: 6 * u, background: "repeating-linear-gradient(90deg,rgba(0,0,0,.25) 0 3px,rgba(255,255,255,.15) 3px 6px)" }} />
      <div className="absolute inset-x-[6%] bottom-[18%] border-b-2 border-dashed border-white/50" />
    </div>
  );
}

/** Whole pack, for the hub and the shop. */
export function PackArt({ kind, w }: { kind: PackKind; w: number }) {
  return (
    <div className="flex flex-col" style={{ width: w }}>
      <PackStrip kind={kind} w={w} />
      <PackBody kind={kind} w={w} />
    </div>
  );
}
