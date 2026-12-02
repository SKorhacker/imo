"use client";
// Wick: a bull whose body is a candlestick. Its colour is the mood of your bag.
import { motion, AnimatePresence, useReducedMotion, type TargetAndTransition } from "motion/react";
import type { ReactNode } from "react";

export type Emotion = "idle" | "hype" | "shocked" | "sad" | "worried" | "asleep";

const BODY: Record<Emotion, [string, string, string]> = {
  idle: ["#2be38a", "#17a865", "#9cf7cb"],
  hype: ["#ffc83d", "#c9921a", "#ffe8a3"],
  shocked: ["#2be38a", "#17a865", "#9cf7cb"],
  sad: ["#ff4d5e", "#c2293a", "#ffb0b8"],
  worried: ["#7fd9ae", "#4f9e79", "#cdf3e0"],
  asleep: ["#3d8f6a", "#2a654b", "#8fbfa8"],
};

export function Wick({ emotion = "idle", size = 96, className = "" }: { emotion?: Emotion; size?: number; className?: string }) {
  const reduce = useReducedMotion();
  const [body, edge, snout] = BODY[emotion];
  const loop = (k: TargetAndTransition, d: number) => (reduce ? {} : { animate: k, transition: { duration: d, repeat: Infinity, ease: "easeInOut" as const } });

  const bodyAnim =
    emotion === "hype" ? loop({ y: [0, -14, 0], rotate: [0, -4, 4, 0] }, 0.55)
    : emotion === "shocked" ? loop({ y: [0, -6, 0], scaleY: [1, 1.08, 1] }, 0.35)
    : emotion === "worried" ? loop({ x: [0, -2, 2, -2, 0] }, 0.5)
    : emotion === "sad" ? loop({ y: [0, 2, 0], rotate: [0, -1.5, 0] }, 2.6)
    : emotion === "asleep" ? loop({ scaleY: [1, 0.97, 1] }, 3.2)
    : loop({ scaleY: [1, 1.025, 1] }, 2.2);

  const eyes: Record<Emotion, ReactNode> = {
    idle: (
      <motion.g {...(reduce ? {} : { animate: { scaleY: [1, 1, 0.1, 1] }, transition: { duration: 4, times: [0, 0.92, 0.96, 1], repeat: Infinity } })} style={{ transformOrigin: "60px 54px" }}>
        <circle cx="49" cy="54" r="9" fill="#f4f6ff" /><circle cx="71" cy="54" r="9" fill="#f4f6ff" />
        <circle cx="51" cy="56" r="4.5" fill="#0b1020" /><circle cx="73" cy="56" r="4.5" fill="#0b1020" />
        <circle cx="52.5" cy="54" r="1.4" fill="#fff" /><circle cx="74.5" cy="54" r="1.4" fill="#fff" />
      </motion.g>
    ),
    hype: (
      <g>
        <path d="M49 46l2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.3-4.1 5.9-.9Z" fill="#fff" stroke="#0b1020" strokeWidth="1.5" />
        <path d="M71 46l2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.3-4.1 5.9-.9Z" fill="#fff" stroke="#0b1020" strokeWidth="1.5" />
      </g>
    ),
    shocked: (
      <g>
        <circle cx="49" cy="52" r="11" fill="#f4f6ff" /><circle cx="71" cy="52" r="11" fill="#f4f6ff" />
        <circle cx="49" cy="52" r="3.2" fill="#0b1020" /><circle cx="71" cy="52" r="3.2" fill="#0b1020" />
      </g>
    ),
    sad: (
      <g>
        <path d="M40 46 L56 51 M80 46 L64 51" stroke="#0b1020" strokeWidth="3.5" strokeLinecap="round" />
        <circle cx="49" cy="60" r="8" fill="#f4f6ff" /><circle cx="71" cy="60" r="8" fill="#f4f6ff" />
        <circle cx="49" cy="63" r="4" fill="#0b1020" /><circle cx="71" cy="63" r="4" fill="#0b1020" />
        <motion.path d="M42 70 q-3 7 0 10 q3 -3 0 -10Z" fill="#3fa9ff" {...(reduce ? {} : { animate: { y: [0, 14], opacity: [1, 0] }, transition: { duration: 1.6, repeat: Infinity } })} />
      </g>
    ),
    worried: (
      <g>
        <path d="M41 44 L55 48 M79 44 L65 48" stroke="#0b1020" strokeWidth="3" strokeLinecap="round" transform="rotate(-8 48 46)" />
        <circle cx="49" cy="56" r="8.5" fill="#f4f6ff" /><circle cx="71" cy="56" r="8.5" fill="#f4f6ff" />
        <circle cx="47" cy="57" r="4" fill="#0b1020" /><circle cx="69" cy="57" r="4" fill="#0b1020" />
        <path d="M83 40 q-4 8 0 11 q4 -3 0 -11Z" fill="#3fa9ff" />
      </g>
    ),
    asleep: <path d="M41 56 q7 6 14 0 M65 56 q7 6 14 0" fill="none" stroke="#0b1020" strokeWidth="3.5" strokeLinecap="round" />,
  };

  const mouth: Record<Emotion, ReactNode> = {
    idle: null,
    hype: <path d="M50 90 q10 12 20 0Z" fill="#0b1020" />,
    shocked: <ellipse cx="60" cy="93" rx="5" ry="6" fill="#0b1020" />,
    sad: <path d="M53 96 q7 -5 14 0" fill="none" stroke="#0b1020" strokeWidth="3" strokeLinecap="round" />,
    worried: <path d="M52 94 q4 -3 8 0 q4 3 8 0" fill="none" stroke="#0b1020" strokeWidth="2.6" strokeLinecap="round" />,
    asleep: <circle cx="60" cy="94" r="2.6" fill="#0b1020" />,
  };

  const hornL = emotion === "sad" || emotion === "asleep" ? "M42 36 Q30 30 20 42" : emotion === "hype" ? "M42 32 Q32 6 14 10" : "M42 34 Q34 12 18 16";
  const hornR = emotion === "sad" || emotion === "asleep" ? "M78 36 Q90 30 100 42" : emotion === "hype" ? "M78 32 Q88 6 106 10" : "M78 34 Q86 12 102 16";

  return (
    <div className={`relative ${className}`} style={{ width: size, height: size * 1.17 }} role="img" aria-label={`Wick the candle bull, ${emotion}`}>
      <motion.svg viewBox="0 0 120 140" width={size} height={size * 1.17} style={{ originY: 1, overflow: "visible" }} {...bodyAnim}>
        <ellipse cx="60" cy="136" rx="26" ry="4" fill="#000" opacity=".3" />
        <path d={hornL} fill="none" stroke="#f4f6ff" strokeWidth="6" strokeLinecap="round" />
        <path d={hornR} fill="none" stroke="#f4f6ff" strokeWidth="6" strokeLinecap="round" />
        <line x1="60" y1="112" x2="60" y2="131" stroke="#f4f6ff" strokeWidth="6" strokeLinecap="round" />
        <rect x="32" y="26" width="56" height="90" rx="12" fill={edge} />
        <rect x="32" y="26" width="56" height="84" rx="12" fill={body} />
        <rect x="38" y="31" width="7" height="34" rx="3.5" fill="#fff" opacity=".28" />
        {eyes[emotion]}
        <ellipse cx="60" cy="80" rx="17" ry="11" fill={snout} />
        <ellipse cx="54" cy="80" rx="2.6" ry="3.6" fill="#0b1020" /><ellipse cx="66" cy="80" rx="2.6" ry="3.6" fill="#0b1020" />
        {mouth[emotion]}
      </motion.svg>
      <AnimatePresence>
        {emotion === "asleep" && !reduce && (
          <motion.div className="font-display pointer-events-none absolute -right-1 top-0 font-bold text-fg2" initial={{ opacity: 0 }} animate={{ opacity: [0, 1, 0], y: [0, -16], x: [0, 6] }} transition={{ duration: 2.4, repeat: Infinity }} exit={{ opacity: 0 }}>z<span className="text-xs">z</span></motion.div>
        )}
        {emotion === "hype" && !reduce && (
          <motion.div className="pointer-events-none absolute inset-0" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            {[[-6, 10], [size - 10, 4], [size * 0.5, -10]].map(([x, y], i) => (
              <motion.svg key={i} viewBox="0 0 20 20" width="16" height="16" className="absolute" style={{ left: x, top: y }} animate={{ scale: [0.4, 1.2, 0.4], rotate: [0, 90] }} transition={{ duration: 0.9, repeat: Infinity, delay: i * 0.25 }}>
                <path d="M10 0l2.5 7.5L20 10l-7.5 2.5L10 20l-2.5-7.5L0 10l7.5-2.5Z" fill="var(--coin)" />
              </motion.svg>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/** Wick with a speech bubble. */
export function WickSays({ emotion, text, size = 72 }: { emotion: Emotion; text: string; size?: number }) {
  return (
    <div className="flex items-end gap-2">
      <Wick emotion={emotion} size={size} />
      <AnimatePresence mode="popLayout">
        <motion.div key={text} initial={{ opacity: 0, scale: 0.8, y: 6 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.9 }} transition={{ type: "spring", stiffness: 500, damping: 26 }}
          className="font-display relative mb-6 max-w-[220px] rounded-2xl rounded-bl-sm bg-s2 px-3.5 py-2.5 text-[15px] font-semibold leading-snug" style={{ boxShadow: "0 3px 0 #0a0f22" }}>
          {text}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
