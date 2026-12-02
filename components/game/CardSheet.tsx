"use client";
import { useMemo, useState } from "react";
import { motion } from "motion/react";
import { CARD_BY_ID, RARITY_META, ALBUMS } from "@/lib/catalog";
import { BURN_VALUE, HOT_BURN_MULTIPLIER } from "@/lib/economy";
import { useGame } from "@/lib/store";
import { useNow } from "@/lib/hooks";
import { priceAt, change24h, series7d, formatPrice, formatPct } from "@/lib/prices";
import { Sheet, TickingPrice, ChangeBadge, CoingeckoCredit, Button3D, Gem, Coin } from "@/components/ui/primitives";
import { Tilt, CardFace, CardSilhouette, enableGyro } from "./Card";
import { play, haptic } from "@/lib/sfx";

export function CardSheet({ cardId, onClose }: { cardId: string | null; onClose: () => void }) {
  return (
    <Sheet open={!!cardId} onClose={onClose} label="Card details">
      {cardId && <Body id={cardId} onClose={onClose} />}
    </Sheet>
  );
}

function Body({ id, onClose }: { id: string; onClose: () => void }) {
  const card = CARD_BY_ID.get(id)!;
  const owned = useGame((s) => s.collection[id]);
  const burn = useGame((s) => s.burn);
  const t = useNow();
  const price = priceAt(card, t);
  const ch = change24h(card, t);
  const pts = useMemo(() => series7d(card, t), [card, Math.floor(t / 60000)]); // eslint-disable-line react-hooks/exhaustive-deps
  const [burning, setBurning] = useState(false);
  const meta = RARITY_META[card.rarity];
  const hotCopy = owned && owned.hot > 0 && owned.count === owned.hot;
  const value = BURN_VALUE[card.rarity] * (hotCopy ? HOT_BURN_MULTIPLIER : 1);

  return (
    <div className="flex flex-col items-center gap-4 px-5 pb-4 pt-3">
      <button className="text-[11px] font-bold text-fg2" onClick={() => enableGyro()}>Tilt with your phone</button>
      <motion.div initial={{ scale: 0.8, rotate: -4 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: "spring", stiffness: 300, damping: 18 }}>
        {owned ? (
          <Tilt holo={card.rarity === "epic" || card.rarity === "legendary"} className="rounded-[18px]">
            <CardFace card={card} w={200} hot={owned.hot > 0} />
          </Tilt>
        ) : <CardSilhouette card={card} w={200} />}
      </motion.div>
      <div className="flex w-full items-end justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-xs font-black uppercase tracking-wider" style={{ color: meta.color }}><Gem rarity={card.rarity} size={13} />{meta.label} · {ALBUMS.find((a) => a.id === card.album)?.name}</div>
          <h2 className="font-display truncate text-[28px] font-bold leading-tight">{card.name}</h2>
          <div className="text-sm font-extrabold text-fg2">${card.symbol}{card.rank ? ` · Rank #${card.rank}` : " · Solana long tail"}</div>
        </div>
        <div className="flex flex-col items-end gap-1">
          <TickingPrice value={price} format={formatPrice} className="font-display text-2xl font-bold" />
          <ChangeBadge pct={ch} size="md" />
        </div>
      </div>
      <Chart pts={pts} />
      <div className="flex w-full items-center justify-between text-[11px] font-bold text-fg2"><span>7 days</span><CoingeckoCredit /></div>
      {owned ? (
        <div className="grid w-full grid-cols-2 gap-2">
          <Stat label="Copies" value={`${owned.count}${owned.hot ? ` (${owned.hot} HOT)` : ""}`} />
          <Stat label="Since you pulled it" value={formatPct((price / owned.priceAtPull - 1) * 100)} color={price >= owned.priceAtPull ? "var(--up)" : "var(--rekt)"} />
        </div>
      ) : (
        <p className="w-full rounded-2xl bg-s2 p-3 text-center text-sm font-bold text-fg2">Not in your binder yet. Keep ripping.</p>
      )}
      {owned && (
        <Button3D variant="rekt" className="w-full" disabled={burning} sound={null}
          onClick={async () => { setBurning(true); play("burn"); haptic("medium"); await burn([{ cardId: id, copies: 1, hotCopies: 0 }]); play("coin"); setBurning(false); if (owned.count <= 1) onClose(); }}>
          Burn 1 for <Coin size={18} /> {value}
        </Button3D>
      )}
      <p className="text-[11px] font-bold text-fg2">Not financial advice. It&apos;s a card game.</p>
    </div>
  );
}

function Stat({ label, value, color }: { label: string; value: string; color?: string }) {
  return (
    <div className="rounded-2xl bg-s2 p-3">
      <div className="text-[11px] font-black uppercase tracking-wider text-fg2">{label}</div>
      <div className="font-display tnum text-lg font-bold" style={{ color }}>{value}</div>
    </div>
  );
}

function Chart({ pts }: { pts: number[] }) {
  const w = 340, h = 120, pad = 6;
  const min = Math.min(...pts), max = Math.max(...pts);
  const x = (i: number) => pad + (i / (pts.length - 1)) * (w - pad * 2);
  const y = (v: number) => pad + (1 - (v - min) / (max - min || 1)) * (h - pad * 2);
  const d = pts.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join("");
  const up = pts[pts.length - 1] >= pts[0];
  const col = up ? "var(--up)" : "var(--rekt)";
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="w-full" role="img" aria-label={`7 day price chart, ${up ? "up" : "down"} ${formatPct((pts[pts.length - 1] / pts[0] - 1) * 100)}`}>
      <defs><linearGradient id="cg" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor={up ? "#2be38a" : "#ff4d5e"} stopOpacity=".35" /><stop offset="1" stopColor={up ? "#2be38a" : "#ff4d5e"} stopOpacity="0" /></linearGradient></defs>
      {[0.25, 0.5, 0.75].map((f) => <line key={f} x1={pad} x2={w - pad} y1={h * f} y2={h * f} stroke="var(--s3)" strokeDasharray="3 5" />)}
      <path d={`${d}L${x(pts.length - 1)},${h}L${x(0)},${h}Z`} fill="url(#cg)" />
      <motion.path d={d} fill="none" stroke={col} strokeWidth="2.5" strokeLinejoin="round" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.8, ease: "easeOut" }} />
      <circle cx={x(pts.length - 1)} cy={y(pts[pts.length - 1])} r="4.5" fill={col} stroke="var(--s1)" strokeWidth="2" />
    </svg>
  );
}
