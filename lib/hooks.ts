"use client";
import { useEffect, useState } from "react";
import type { Card } from "./catalog";
import { priceAt, change24h } from "./prices";

/** Shared 2.5 s clock so every live number on screen ticks together. */
const listeners = new Set<(t: number) => void>();
let timer: ReturnType<typeof setInterval> | null = null;
function subscribe(fn: (t: number) => void) {
  listeners.add(fn);
  if (!timer) timer = setInterval(() => { const t = Date.now(); listeners.forEach((l) => l(t)); }, 2500);
  return () => { listeners.delete(fn); if (!listeners.size && timer) { clearInterval(timer); timer = null; } };
}

export function useNow(live = true) {
  const [t, setT] = useState(() => Date.now());
  useEffect(() => (live ? subscribe(setT) : undefined), [live]);
  return t;
}

export function useLivePrice(card: Card, live = true) {
  const t = useNow(live);
  return { price: priceAt(card, t), change: change24h(card, t) };
}

/** 1 s clock for countdowns. */
export function useSecond() {
  const [t, setT] = useState(() => Date.now());
  useEffect(() => { const i = setInterval(() => setT(Date.now()), 1000); return () => clearInterval(i); }, []);
  return t;
}
