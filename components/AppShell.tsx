"use client";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { AnimatePresence, motion, MotionConfig } from "motion/react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useGame, type OpenResult } from "@/lib/store";
import { unlockAudio, isMuted, setMuted, feedback } from "@/lib/sfx";
import { setVolatilityBoost } from "@/lib/prices";
import type { PackKind } from "@/lib/economy";
import { PackOpening } from "./game/PackOpening";
import { Celebrations } from "./game/Celebrations";
import { Wick } from "./game/Mascot";

interface PackCtx { open(kind: PackKind, opts?: { guaranteeEpic?: boolean }): Promise<boolean>; opening: boolean }
const PackContext = createContext<PackCtx>({ open: async () => false, opening: false });
export const usePackOpener = () => useContext(PackContext);

const TABS = [
  { href: "/", label: "Packs", icon: "M5 7h14v12H5z M8 4h8v3H8z" },
  { href: "/album", label: "Album", icon: "M4 5h7v14H4z M13 5h7v14h-7z" },
  { href: "/furnace", label: "Furnace", icon: "M12 3c2 5 7 6 7 12a7 7 0 0 1-14 0c0-3 2-5 3-6 0 2 1 3 2 3 0-4 0-6 2-9Z" },
  { href: "/league", label: "League", icon: "M6 4h12v5a6 6 0 0 1-12 0z M9 20h6 M12 15v5" },
  { href: "/shop", label: "Shop", icon: "M4 9h16l-1 11H5z M8 9V7a4 4 0 0 1 8 0v2" },
];

export function AppShell({ children }: { children: ReactNode }) {
  const hydrated = useGame((s) => s.hydrated);
  const onboarded = useGame((s) => s.onboarded);
  const pathname = usePathname();
  const router = useRouter();
  const [opening, setOpening] = useState<OpenResult | null>(null);
  const [kind, setKind] = useState<PackKind>("free");
  const [openId, setOpenId] = useState(0);
  const [mounted, setMounted] = useState(false);
  const pending = useRef(false);

  useEffect(() => {
    setMounted(true);
    try {
      const q = new URLSearchParams(location.search);
      if (q.get("demo") === "1") sessionStorage.setItem("stonks:demo", "1");
      if (q.get("demo") === "0") sessionStorage.removeItem("stonks:demo");
      const demo = sessionStorage.getItem("stonks:demo") === "1";
      useGame.getState().setDemo(demo);
      setVolatilityBoost(demo ? 3 : 1);
    } catch {}
    const unlock = () => unlockAudio();
    window.addEventListener("pointerdown", unlock, { once: true });
    return () => window.removeEventListener("pointerdown", unlock);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    const g = useGame.getState();
    g.ensureDay(); g.tick();
    const i = setInterval(() => useGame.getState().tick(), 1000);
    return () => clearInterval(i);
  }, [hydrated]);

  useEffect(() => {
    if (hydrated && !onboarded && pathname !== "/welcome") router.replace("/welcome");
  }, [hydrated, onboarded, pathname, router]);

  const open = useCallback(async (k: PackKind, opts?: { guaranteeEpic?: boolean }) => {
    if (pending.current) return false;
    pending.current = true;
    const res = await useGame.getState().openPack(k, opts);
    pending.current = false;
    if (!res) { feedback("error"); return false; }
    setKind(k);
    setOpenId((n) => n + 1);
    setOpening(res);
    return true;
  }, []);

  const ready = mounted && hydrated;
  const showTabs = ready && onboarded && pathname !== "/welcome";

  return (
    <MotionConfig reducedMotion="user">
      <PackContext.Provider value={{ open, opening: !!opening }}>
        <Backdrop />
        <div className="relative mx-auto flex min-h-dvh w-full max-w-[430px] flex-col bg-bg sm:my-0 sm:shadow-[0_0_0_1px_#1c2546,0_30px_80px_rgba(0,0,0,.6)]">
          {ready ? children : <Splash />}
          {showTabs && <TabBar pathname={pathname} />}
        </div>
        <AnimatePresence>
          {opening && (
            <PackOpening key={openId} result={opening} onClose={() => setOpening(null)}
              onOpenNext={pathname === "/welcome" ? undefined : async () => { setOpening(null); await new Promise((r) => setTimeout(r, 120)); open(kind); }} />
          )}
        </AnimatePresence>
        <Celebrations blocked={!!opening || pathname === "/welcome"} />
      </PackContext.Provider>
    </MotionConfig>
  );
}

function Splash() {
  return (
    <div className="grid min-h-dvh place-items-center">
      <motion.div initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }} className="flex flex-col items-center gap-3">
        <Wick emotion="idle" size={90} />
        <div className="font-display text-2xl font-bold tracking-wide">STONKS</div>
      </motion.div>
    </div>
  );
}

function TabBar({ pathname }: { pathname: string }) {
  return (
    <nav className="sticky bottom-0 z-30 mt-auto border-t-2 border-s2 bg-bg/95 px-2 pb-[max(8px,env(safe-area-inset-bottom))] pt-1.5 backdrop-blur" aria-label="Main">
      <ul className="flex justify-between">
        {TABS.map((t) => {
          const active = t.href === "/" ? pathname === "/" : pathname.startsWith(t.href);
          return (
            <li key={t.href} className="flex-1">
              <Link href={t.href} onPointerDown={() => feedback("tap")} className="relative flex flex-col items-center gap-0.5 rounded-2xl py-1.5" aria-current={active ? "page" : undefined}>
                {active && <motion.span layoutId="tab" className="absolute inset-x-2 inset-y-0 rounded-2xl border-2 border-sky/60 bg-sky/10" transition={{ type: "spring", stiffness: 500, damping: 36 }} />}
                <svg width="26" height="26" viewBox="0 0 24 24" aria-hidden className="relative" fill={active ? "var(--sky)" : "none"} fillOpacity={active ? 0.25 : 0} stroke={active ? "var(--sky)" : "var(--fg2)"} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round"><path d={t.icon} /></svg>
                <span className={`relative text-[11px] font-extrabold ${active ? "text-sky" : "text-fg2"}`}>{t.label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** Desktop backdrop: slow drifting glows behind the phone column. */
function Backdrop() {
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 -z-0 hidden overflow-hidden sm:block">
      <div className="absolute -left-[10%] top-[10%] h-[50vw] w-[50vw] rounded-full opacity-25 blur-3xl" style={{ background: "radial-gradient(closest-side,#2be38a,transparent)", animation: "drift 18s ease-in-out infinite" }} />
      <div className="absolute -right-[10%] bottom-[5%] h-[45vw] w-[45vw] rounded-full opacity-20 blur-3xl" style={{ background: "radial-gradient(closest-side,#a764ff,transparent)", animation: "drift 22s ease-in-out infinite reverse" }} />
      <div className="absolute left-[40%] top-[60%] h-[30vw] w-[30vw] rounded-full opacity-15 blur-3xl" style={{ background: "radial-gradient(closest-side,#ffc83d,transparent)", animation: "drift 26s ease-in-out infinite" }} />
    </div>
  );
}

export function MuteToggle() {
  const [m, setM] = useState(false);
  useEffect(() => setM(isMuted()), []);
  return (
    <button aria-label={m ? "Unmute sound" : "Mute sound"} aria-pressed={m} onClick={() => { setMuted(!m); setM(!m); feedback("tap"); }} className="grid h-9 w-9 place-items-center rounded-xl bg-s2 text-fg2">
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M4 9h4l5-4v14l-5-4H4z" />{m ? <path d="M17 9l5 6m0-6-5 6" /> : <path d="M17 8a5 5 0 0 1 0 8m2.5-11a9 9 0 0 1 0 14" />}
      </svg>
    </button>
  );
}
