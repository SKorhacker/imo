"use client";
import { AnimatePresence, motion } from "motion/react";
import { useState } from "react";
import Link from "next/link";
import { ALBUMS, CARDS_BY_ALBUM, RARITY_META, type AlbumId } from "@/lib/catalog";
import { useGame, claimableAlbums } from "@/lib/store";
import { RARITIES, ALBUM_COMPLETE_REWARD, type Rarity } from "@/lib/economy";
import { TopBar } from "@/components/TopBar";
import { CardFace, CardSilhouette } from "@/components/game/Card";
import { CardSheet } from "@/components/game/CardSheet";
import { Button3D, Gem, Ring, Coin, CoingeckoCredit } from "@/components/ui/primitives";
import { feedback } from "@/lib/sfx";

export default function AlbumPage() {
  const [album, setAlbum] = useState<AlbumId | null>(null);
  return (
    <main className="flex flex-col pb-6">
      <TopBar />
      <AnimatePresence mode="wait" initial={false}>
        {album ? <Binder key={album} id={album} onBack={() => setAlbum(null)} /> : <Grid key="grid" onOpen={(a) => { feedback("pop"); setAlbum(a); }} />}
      </AnimatePresence>
    </main>
  );
}

function Grid({ onOpen }: { onOpen: (a: AlbumId) => void }) {
  const collection = useGame((s) => s.collection);
  const claimed = useGame((s) => s.albumsClaimed);
  const dupes = Object.values(collection).reduce((n, o) => n + o.count - 1, 0);
  const owned = Object.keys(collection).length;
  const total = ALBUMS.reduce((n, a) => n + CARDS_BY_ALBUM(a.id).length, 0);
  return (
    <motion.div className="flex flex-col gap-4 px-4" initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }}>
      <div className="flex items-end justify-between pt-2">
        <div>
          <h1 className="font-display text-[30px] font-bold leading-none">Season 1</h1>
          <p className="mt-1 text-sm font-bold text-fg2"><span className="tnum">{owned}/{total}</span> cards collected</p>
        </div>
        {dupes > 0 && <Link href="/furnace?f=dupes" onPointerDown={() => feedback("tap")} className="btn3d rekt sm">Burn {dupes} dupes</Link>}
      </div>
      <div className="grid grid-cols-2 gap-3">
        {ALBUMS.map((a, i) => {
          const cards = CARDS_BY_ALBUM(a.id);
          const have = cards.filter((c) => collection[c.id]).length;
          const complete = have === cards.length;
          const best = [...cards].sort((x, y) => RARITIES.indexOf(y.rarity) - RARITIES.indexOf(x.rarity))[0];
          return (
            <motion.button key={a.id} onClick={() => onOpen(a.id)} className="panel relative flex flex-col items-center gap-2 overflow-hidden p-4 text-center"
              initial={{ y: 16, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ delay: i * 0.04, type: "spring", stiffness: 400, damping: 30 }} whileTap={{ scale: 0.96, y: 3 }}>
              {complete && <span className="absolute right-2 top-2 rounded-full bg-up px-2 py-0.5 text-[10px] font-black text-[#06241a]">{claimed.includes(a.id) ? "DONE" : "CLAIM!"}</span>}
              <Ring value={have / cards.length} size={88} stroke={7} color={complete ? "var(--up)" : "var(--sky)"}>
                <div className="overflow-hidden rounded-full" style={{ filter: have ? "none" : "grayscale(1) brightness(.5)" }}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={best.image} alt="" width={52} height={52} className="h-[52px] w-[52px] rounded-full bg-white object-cover" referrerPolicy="no-referrer" />
                </div>
              </Ring>
              <div className="font-display text-[17px] font-semibold leading-tight">{a.name}</div>
              <div className="tnum text-sm font-extrabold text-fg2">{have}/{cards.length}</div>
            </motion.button>
          );
        })}
      </div>
      <div className="flex justify-center pt-2"><CoingeckoCredit /></div>
    </motion.div>
  );
}

function Binder({ id, onBack }: { id: AlbumId; onBack: () => void }) {
  const a = ALBUMS.find((x) => x.id === id)!;
  const collection = useGame((s) => s.collection);
  const claimed = useGame((s) => s.albumsClaimed);
  const claim = useGame((s) => s.claimAlbum);
  const [filter, setFilter] = useState<Rarity | "all">("all");
  const [sheet, setSheet] = useState<string | null>(null);
  const cards = CARDS_BY_ALBUM(id).sort((x, y) => RARITIES.indexOf(y.rarity) - RARITIES.indexOf(x.rarity));
  const shown = cards.filter((c) => filter === "all" || c.rarity === filter);
  const have = cards.filter((c) => collection[c.id]).length;
  const canClaim = claimableAlbums(collection, claimed).includes(id);

  return (
    <motion.div className="flex flex-col gap-4 px-4" initial={{ opacity: 0, x: 30 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 30 }}>
      <div className="flex items-center gap-3 pt-2">
        <button onClick={onBack} aria-label="Back to albums" className="grid h-10 w-10 place-items-center rounded-xl bg-s2 text-xl font-black">‹</button>
        <div className="flex-1">
          <h1 className="font-display text-2xl font-bold leading-none">{a.name}</h1>
          <p className="text-sm font-bold text-fg2">{a.blurb}</p>
        </div>
        <span className="font-display tnum text-xl font-bold text-sky">{have}/{cards.length}</span>
      </div>
      {canClaim && (
        <motion.div initial={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}>
          <Button3D variant="coin" className="w-full" onClick={() => claim(id)} sound="chest">Claim album reward · <Coin size={18} />{ALBUM_COMPLETE_REWARD}</Button3D>
        </motion.div>
      )}
      <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4" role="tablist" aria-label="Filter by rarity">
        {(["all", ...[...RARITIES].reverse()] as const).map((r) => (
          <button key={r} role="tab" aria-selected={filter === r} onClick={() => { setFilter(r); feedback("tap"); }}
            className="flex shrink-0 items-center gap-1.5 rounded-full border-2 px-3 py-1.5 text-sm font-extrabold"
            style={{ borderColor: filter === r ? "var(--sky)" : "var(--s2)", background: filter === r ? "rgba(63,169,255,.12)" : "var(--s1)" }}>
            {r !== "all" && <Gem rarity={r} size={12} />}{r === "all" ? "All" : RARITY_META[r].label}
          </button>
        ))}
      </div>
      <div className="grid grid-cols-3 gap-x-2 gap-y-3">
        {shown.map((c, i) => {
          const o = collection[c.id];
          return (
            <motion.button key={c.id} onClick={() => { feedback("tap"); setSheet(c.id); }} className="relative mx-auto" aria-label={o ? `${c.name}, ${o.count} owned` : `Missing ${RARITY_META[c.rarity].label} card`}
              initial={{ scale: 0.85, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ delay: Math.min(i, 15) * 0.02 }} whileTap={{ scale: 0.95 }}>
              {o ? <CardFace card={c} w={108} hot={o.hot > 0} live={false} /> : <CardSilhouette card={c} w={108} />}
              {o && o.count > 1 && <span className="tnum absolute -right-1 -top-1 rounded-full bg-sky px-1.5 py-0.5 text-[11px] font-black text-[#04182b]" style={{ boxShadow: "0 2px 0 #1f73c2" }}>×{o.count}</span>}
            </motion.button>
          );
        })}
      </div>
      <CardSheet cardId={sheet} onClose={() => setSheet(null)} />
    </motion.div>
  );
}
