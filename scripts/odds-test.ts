// Odds check: 100,000 openings through drawPack, chi-square per slot against the published odds,
// then pity and onboarding guarantees. Exit code 1 on any failure. Run: npx tsx scripts/odds-test.ts
import { PACK_ODDS, DEMO_PACK_ODDS, PITY_LEGENDARY_AFTER, RARITIES, type PackKind, type Rarity } from "../lib/economy";
import { drawPack, seededRng } from "../lib/packs";

const N = 100_000;
// Chi-square critical values at alpha = 0.001 by degrees of freedom.
const CRIT: Record<number, number> = { 1: 10.83, 2: 13.82, 3: 16.27 };
let failures = 0;

function chiSquare(kind: PackKind, demo: boolean) {
  const table = (demo ? DEMO_PACK_ODDS : PACK_ODDS)[kind];
  const rng = seededRng(demo ? 7 : 42);
  const counts = table.map(() => Object.fromEntries(RARITIES.map((r) => [r, 0])) as Record<Rarity, number>);
  for (let i = 0; i < N; i++) {
    // pityCounter 0 so pity never interferes with the raw slot odds
    drawPack({ kind, pityCounter: 0, demo }, rng).rarities.forEach((r, s) => counts[s][r]++);
  }
  table.forEach((odds, s) => {
    const cats = Object.entries(odds) as [Rarity, number][];
    if (cats.length === 1) {
      const ok = counts[s][cats[0][0]] === N;
      if (!ok) failures++;
      console.log(`${demo ? "demo " : ""}${kind} slot ${s + 1}: fixed ${cats[0][0]} ${ok ? "PASS" : "FAIL"}`);
      return;
    }
    let chi = 0;
    for (const [r, p] of cats) chi += (counts[s][r] - N * p) ** 2 / (N * p);
    const stray = RARITIES.filter((r) => !(r in odds) && counts[s][r] > 0);
    const ok = chi < CRIT[cats.length - 1] && stray.length === 0;
    if (!ok) failures++;
    const obs = cats.map(([r, p]) => `${r} ${((counts[s][r] / N) * 100).toFixed(2)}% (exp ${(p * 100).toFixed(1)}%)`).join(", ");
    console.log(`${demo ? "demo " : ""}${kind} slot ${s + 1}: chi2=${chi.toFixed(2)} df=${cats.length - 1} ${ok ? "PASS" : "FAIL"}  ${obs}`);
  });
}

for (const demo of [false, true]) for (const kind of ["free", "premium"] as PackKind[]) chiSquare(kind, demo);

// Pity: with real draws chained, the drought between Legendaries never exceeds the cap.
{
  const rng = seededRng(99);
  let pity = 0, maxDrought = 0, triggers = 0;
  for (let i = 0; i < N; i++) {
    const roll = drawPack({ kind: "free", pityCounter: pity }, rng);
    if (roll.pityTriggered) triggers++;
    pity = roll.pityCounter;
    maxDrought = Math.max(maxDrought, pity);
  }
  const ok = maxDrought < PITY_LEGENDARY_AFTER;
  if (!ok) failures++;
  console.log(`pity: longest drought ${maxDrought} packs (< ${PITY_LEGENDARY_AFTER}) ${ok ? "PASS" : "FAIL"}, triggered on ${((triggers / N) * 100).toFixed(2)}% of packs`);
}

// Onboarding: first pack always holds an Epic or better.
{
  const rng = seededRng(5);
  let bad = 0;
  for (let i = 0; i < N; i++) {
    const r = drawPack({ kind: "free", pityCounter: 0, guaranteeEpic: true }, rng).rarities;
    if (!r.some((x) => x === "epic" || x === "legendary")) bad++;
  }
  if (bad) failures++;
  console.log(`onboarding Epic guarantee: ${bad} misses ${bad ? "FAIL" : "PASS"}`);
}

console.log(failures ? `\n${failures} FAILED` : "\nALL PASS");
process.exit(failures ? 1 : 0);
