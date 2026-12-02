// Original sounds, synthesised at runtime with Web Audio (no files, no licences to track).
// Silent until the first user tap; mute is saved per device.
type Sfx =
  | "tap" | "pop" | "chime" | "sweep" | "fanfare" | "rip" | "coin" | "burn" | "combo"
  | "levelup" | "whoosh" | "flip" | "chest" | "tease" | "error";

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let muted = false;
try { muted = localStorage.getItem("stonks:muted") === "1"; } catch {}

export function unlockAudio() {
  if (ctx || typeof window === "undefined") return;
  try {
    ctx = new AudioContext();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.5;
    master.connect(ctx.destination);
  } catch { ctx = null; }
}

export const isMuted = () => muted;
export function setMuted(m: boolean) {
  muted = m;
  try { localStorage.setItem("stonks:muted", m ? "1" : "0"); } catch {}
  if (master) master.gain.value = m ? 0 : 0.5;
}

function tone(freq: number, start: number, dur: number, type: OscillatorType = "sine", vol = 0.3, slideTo?: number) {
  if (!ctx || !master) return;
  const t = ctx.currentTime + start;
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(vol, t + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(master);
  o.start(t);
  o.stop(t + dur + 0.05);
}

function noise(start: number, dur: number, freq: number, q: number, vol = 0.3, sweepTo?: number) {
  if (!ctx || !master) return;
  const t = ctx.currentTime + start;
  const buf = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * dur), ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
  src.buffer = buf;
  f.type = "bandpass"; f.Q.value = q;
  f.frequency.setValueAtTime(freq, t);
  if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, t + dur);
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(f).connect(g).connect(master);
  src.start(t);
}

const C5 = 523.25, E5 = 659.25, G5 = 783.99, C6 = 1046.5;

export function play(s: Sfx, step = 0) {
  if (!ctx || muted) return;
  if (ctx.state === "suspended") ctx.resume();
  switch (s) {
    case "tap": tone(820, 0, 0.05, "triangle", 0.18); break;
    case "pop": tone(420, 0, 0.09, "sine", 0.35, 720); break;
    case "flip": noise(0, 0.08, 2600, 1.2, 0.18); tone(300, 0, 0.06, "triangle", 0.12, 520); break;
    case "chime": tone(E5 * 1.5, 0, 0.35, "sine", 0.22); tone(G5 * 1.5, 0.08, 0.45, "sine", 0.2); break;
    case "sweep": noise(0, 0.45, 600, 4, 0.25, 6000); tone(330, 0, 0.5, "sawtooth", 0.06, 990); tone(G5, 0.3, 0.4, "triangle", 0.18); break;
    case "fanfare":
      [C5, E5, G5, C6].forEach((f, i) => tone(f, i * 0.11, 0.5, "square", 0.09));
      [C5, E5, G5, C6].forEach((f, i) => tone(f, i * 0.11, 0.6, "triangle", 0.2));
      tone(C6, 0.48, 1.1, "triangle", 0.22); tone(G5, 0.48, 1.1, "triangle", 0.16); tone(E5, 0.48, 1.1, "sine", 0.16);
      break;
    case "tease": tone(110, 0, 0.8, "sine", 0.25, 220); noise(0, 0.8, 300, 2, 0.08, 1400); break;
    case "rip": noise(0, 0.07, 3200 + Math.random() * 1500, 2.5, 0.22); break;
    case "coin": tone(988, 0, 0.06, "square", 0.08); tone(1319, 0.06, 0.16, "square", 0.08); break;
    case "burn": noise(0, 0.6, 400, 0.8, 0.35, 120); tone(90, 0, 0.5, "sine", 0.25, 50); break;
    case "combo": tone(440 * Math.pow(2, Math.min(step, 14) / 12), 0, 0.12, "triangle", 0.2); break;
    case "levelup": [C5, E5, G5, C6, E5 * 2].forEach((f, i) => tone(f, i * 0.08, 0.35, "triangle", 0.22)); break;
    case "whoosh": noise(0, 0.3, 500, 1, 0.22, 3000); break;
    case "chest": tone(200, 0, 0.12, "square", 0.08, 140); [G5, C6, E5 * 2].forEach((f, i) => tone(f, 0.15 + i * 0.07, 0.4, "sine", 0.2)); break;
    case "error": tone(180, 0, 0.18, "square", 0.08, 120); break;
  }
}

/** Light / medium / heavy haptic where the platform supports it. */
export function haptic(kind: "light" | "medium" | "heavy" | "success" = "light") {
  try {
    const p = { light: 8, medium: 18, heavy: [30, 40, 60], success: [12, 60, 12] }[kind];
    navigator.vibrate?.(p as number | number[]);
  } catch {}
}

/** Tap feedback in one call: sound + haptic. */
export function feedback(s: Sfx = "tap", h: Parameters<typeof haptic>[0] = "light") {
  play(s);
  haptic(h);
}
