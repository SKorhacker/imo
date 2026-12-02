"use client";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ALBUMS, CARDS_BY_ALBUM, RARITY_META, type AlbumId } from "@/lib/catalog";
import { useGame } from "@/lib/store";
import { usePackOpener } from "@/components/AppShell";
import { Wick } from "@/components/game/Mascot";
import { CardFace } from "@/components/game/Card";
import { PackArt } from "@/components/game/PackArt";
import { Button3D, ProgressBar } from "@/components/ui/primitives";
import { RARITIES } from "@/lib/economy";
import { feedback } from "@/lib/sfx";

// About 30 s: meet Wick -> pick a favourite -> first pack (Epic guaranteed) -> next-pack promise.
export default function Welcome() {
  const [step, setStep] = useState(0);
  const [fav, setFav] = useState<AlbumId | null>(null);
  const { open, opening } = usePackOpener();
  const wasOpening = useRef(false);
  const finish = useGame((s) => s.finishOnboarding);
  const router = useRouter();

  useEffect(() => {
    if (opening) wasOpening.current = true;
    else if (wasOpening.current && step === 2) setStep(3);
  }, [opening, step]);

  return (
    <main className="relative flex min-h-dvh flex-col px-5 pb-[max(24px,env(safe-area-inset-bottom))] pt-[max(20px,env(safe-area-inset-top))]">
      <div className="flex items-center gap-3">
        <ProgressBar value={step + 1} max={4} height={12} />
      </div>
      <AnimatePresence mode="wait">
        {step === 0 && (
          <Step key="0">
            <div className="flex flex-1 flex-col items-center justify-center gap-6 text-center">
              <motion.div initial={{ scale: 0, rotate: -20 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: "spring", stiffness: 300, damping: 12, delay: 0.1 }}>
                <Wick emotion="hype" size={140} />
              </motion.div>
              <div className="flex flex-col gap-2">
                <h1 className="font-display text-[40px] font-bold leading-none">Yo. I&apos;m Wick.</h1>
                <p className="text-lg font-bold text-fg2">Half candle, half bull. I live in the charts.</p>
              </div>
              <p className="max-w-[300px] text-[15px] font-bold leading-snug">Every card here is a real asset with a live price. Rip packs, burn the rekt, collect the moon.</p>
            </div>
            <Button3D className="w-full" onClick={() => setStep(1)}>Let&apos;s go</Button3D>
          </Step>
        )}
        {step === 1 && (
          <Step key="1">
            <div className="flex flex-col gap-1 pt-6">
              <h1 className="font-display text-[32px] font-bold leading-tight">Pick your vibe</h1>
              <p className="font-bold text-fg2">Your favourite album. You can collect them all anyway.</p>
            </div>
            <div className="mt-5 flex flex-1 flex-col gap-2.5">
              {ALBUMS.map((a, i) => {
                const cards = CARDS_BY_ALBUM(a.id);
                const hero = [...cards].sort((x, y) => RARITIES.indexOf(y.rarity) - RARITIES.indexOf(x.rarity))[0];
                const on = fav === a.id;
                return (
                  <motion.button key={a.id} onClick={() => { setFav(a.id); feedback("pop"); }}
                    className="flex items-center gap-3 rounded-2xl border-2 p-2.5 pr-4 text-left transition-colors"
                    style={{ borderColor: on ? "var(--sky)" : "var(--s2)", background: on ? "rgba(63,169,255,.1)" : "var(--s1)", boxShadow: on ? "0 3px 0 #1f73c2" : "0 3px 0 #0a0f22" }}
                    initial={{ x: -30, opacity: 0 }} animate={{ x: 0, opacity: 1 }} transition={{ delay: i * 0.05, type: "spring", stiffness: 400, damping: 28 }} whileTap={{ scale: 0.97 }} aria-pressed={on}>
                    <CardFace card={hero} w={44} live={false} />
                    <div className="flex-1">
                      <div className="font-display text-lg font-semibold leading-tight">{a.name}</div>
                      <div className="text-sm font-bold text-fg2">{a.blurb} · {cards.length} cards</div>
                    </div>
                    <span className="h-6 w-6 rounded-full border-2" style={{ borderColor: on ? "var(--sky)" : "var(--s3)", background: on ? "var(--sky)" : "transparent", color: RARITY_META.common.color }} aria-hidden />
                  </motion.button>
                );
              })}
            </div>
            <Button3D className="mt-4 w-full" variant="sky" disabled={!fav} onClick={() => setStep(2)}>Continue</Button3D>
          </Step>
        )}
        {step === 2 && (
          <Step key="2">
            <div className="flex flex-1 flex-col items-center justify-center gap-6 text-center">
              <h1 className="font-display text-[32px] font-bold leading-tight">First pack&apos;s on me.</h1>
              <motion.div animate={{ y: [0, -10, 0], rotate: [0, -2, 2, 0] }} transition={{ duration: 2.2, repeat: Infinity }}><PackArt kind="free" w={170} /></motion.div>
              <p className="font-bold text-fg2">There&apos;s an Epic in there. I peeked.</p>
            </div>
            <Button3D className="w-full" onClick={() => open("free", { guaranteeEpic: true })} sound={null}>Rip it open</Button3D>
          </Step>
        )}
        {step === 3 && (
          <Step key="3">
            <motion.div className="mx-auto mt-4 w-full rounded-[22px] border border-white/10 bg-[#1b2242]/95 p-3.5 backdrop-blur" initial={{ y: -120, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ type: "spring", stiffness: 300, damping: 22, delay: 0.2 }} role="status">
              <div className="flex items-center gap-2 text-xs font-bold text-fg2"><span className="grid h-5 w-5 place-items-center rounded-md bg-up text-[10px] font-black text-[#06241a]">S</span>STONKS<span className="ml-auto">in 10 min</span></div>
              <div className="mt-1.5 font-extrabold">Your next pack is ready 📦</div>
              <div className="text-sm font-bold text-fg2">Wick saved it for you. Don&apos;t let him eat it.</div>
            </motion.div>
            <div className="flex flex-1 flex-col items-center justify-center gap-5 text-center">
              <Wick emotion="idle" size={110} />
              <h1 className="font-display text-[30px] font-bold leading-tight">A free pack every 10 min.</h1>
              <p className="max-w-[300px] font-bold text-fg2">Up to 15 stack up. Open one a day to keep your streak alive.</p>
            </div>
            <div className="flex flex-col gap-3">
              <Button3D className="w-full" onClick={() => { finish(fav ?? "blue-chips"); router.replace("/"); }}>Remind me</Button3D>
              <button className="py-2 text-sm font-extrabold text-fg2" onClick={() => { finish(fav ?? "blue-chips"); router.replace("/"); }}>Maybe later</button>
              <p className="text-center text-[11px] font-bold text-fg2">Not financial advice. It&apos;s a card game.</p>
            </div>
          </Step>
        )}
      </AnimatePresence>
    </main>
  );
}

function Step({ children }: { children: React.ReactNode }) {
  return (
    <motion.div className="flex flex-1 flex-col" initial={{ x: 40, opacity: 0 }} animate={{ x: 0, opacity: 1 }} exit={{ x: -40, opacity: 0 }} transition={{ type: "spring", stiffness: 400, damping: 34 }}>
      {children}
    </motion.div>
  );
}
