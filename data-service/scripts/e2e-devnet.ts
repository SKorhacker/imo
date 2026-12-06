// External proof #3: the full loop on real Solana devnet, with 1-minute bets.
//   npx tsx scripts/e2e-devnet.ts      → reports/solana-e2e.md
// Starts a local server (real CoinGecko, real devnet, BET_DURATION_MS=60000), places 5 bets, waits for
// the bets anchor and the settlement anchor, then checks both memos straight from a Solana RPC.
import { spawn } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { Connection } from "@solana/web3.js";
import { betCommitment } from "../src/bets/index.js";
import { verifyProof } from "../src/anchor/merkle.js";
import { settlementLeaf } from "../src/anchor/index.js";
import type { Bet, BetProof, Settlement } from "../src/types/contract.js";

const PORT = 8798, B = `http://127.0.0.1:${PORT}`, TOKEN = "e2e-" + Date.now();
const RPC = process.env.SOLANA_RPC_URL ?? "https://api.devnet.solana.com";
const root = resolve(import.meta.dirname, "..");
const db = join(mkdtempSync(join(tmpdir(), "imo-e2e-")), "e2e.db");
const server = spawn("npx", ["tsx", "src/api/main.ts"], { cwd: root, env: { ...process.env, PORT: String(PORT), DB_PATH: db, BET_DURATION_MS: "60000", API_WRITE_TOKEN: TOKEN }, stdio: ["ignore", "inherit", "inherit"] });
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const get = async <T>(p: string) => (await (await fetch(B + p)).json()) as T;
const conn = new Connection(RPC, "confirmed");
// One read per transaction (bets share a batch tx): the public devnet RPC rate-limits getTransaction.
const memoCache = new Map<string, Promise<{ memo: string | null; ok: boolean; slot: number | undefined }>>();
const memoOf = (sig: string) => {
  if (!memoCache.has(sig))
    memoCache.set(sig, wait(1500).then(async () => {
      const tx = await conn.getTransaction(sig, { commitment: "confirmed", maxSupportedTransactionVersion: 0 });
      return { memo: tx?.meta?.logMessages?.find((l) => l.startsWith("Program log: Memo"))?.match(/"(.*)"$/)?.[1] ?? null, ok: tx?.meta?.err === null, slot: tx?.slot };
    }));
  return memoCache.get(sig)!;
};

try {
  for (let i = 0; ; i++) {
    try {
      const p = await get<{ cards: { bettable: boolean; cardId: string }[] }>("/v1/prices");
      if (p.cards.filter((c) => c.bettable).length > 20) break;
    } catch {}
    if (i > 60) throw new Error("server not ready");
    await wait(1000);
  }
  const prices = await get<{ cards: { bettable: boolean; cardId: string }[] }>("/v1/prices");
  const cards = prices.cards.filter((c) => c.bettable).slice(0, 5).map((c) => c.cardId);
  const bets: Bet[] = [];
  for (const [i, cardId] of cards.entries()) {
    const r = await fetch(`${B}/v1/bets`, { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${TOKEN}` }, body: JSON.stringify({ userId: "e2e-judge", cardId, direction: i % 2 ? "down" : "up", stake: 10 }) });
    bets.push((await r.json()) as Bet);
  }
  console.log(`placed ${bets.length} bets, closing at ${new Date(bets[0]!.closeAt).toISOString()}`);

  let proofs: BetProof[] = [];
  for (let i = 0; i < 40; i++) {
    proofs = await Promise.all(bets.map((b) => get<BetProof>(`/v1/bets/${b.betId}/proof`)));
    if (proofs.every((p) => p.status === "anchored")) break;
    await wait(3000);
  }
  let settles: Settlement[] = [];
  for (let i = 0; i < 60; i++) {
    settles = await Promise.all(bets.map((b) => get<Settlement>(`/v1/bets/${b.betId}/settlement`)));
    if (settles.every((s) => s.status === "anchored")) break;
    await wait(3000);
  }

  const rows: string[] = [];
  let allOk = true;
  for (const [i, b] of bets.entries()) {
    const p = proofs[i]!, s = settles[i]!;
    if (p.status !== "anchored" || s.status !== "anchored") throw new Error(`bet ${b.betId} not anchored: ${p.status} / ${s.status}`);
    const { commitment, ...fields } = p.bet;
    const betMemo = await memoOf(p.signature);
    const setMemo = await memoOf(s.signature);
    const checks = [
      betCommitment(fields) === commitment,
      verifyProof(commitment, p.proof, p.root) && betMemo.memo?.endsWith(p.root) && betMemo.ok,
      settlementLeaf({ betId: b.betId, commitment, closeAt: b.closeAt, ...s.close }) === s.close.leaf,
      verifyProof(s.close.leaf, s.proof, s.root) && setMemo.memo?.endsWith(s.root) && setMemo.ok,
      s.close.sourceTs !== null && s.close.sourceTs <= b.closeAt,
    ];
    allOk &&= checks.every(Boolean);
    const move = s.close.priceUsd ? ((s.close.priceUsd / b.frozenPrice.priceUsd - 1) * 100).toFixed(3) + " %" : "–";
    rows.push(`| ${b.cardId} | ${b.direction} | ${b.frozenPrice.priceUsd} | ${s.close.priceUsd} (${s.close.status}) | ${move} | ${checks.every(Boolean) ? "✅" : "❌"} | [bet](${p.explorerUrl}) · [close](${s.explorerUrl}) |`);
  }
  const first = proofs[0] as Extract<BetProof, { status: "anchored" }>, firstS = settles[0] as Extract<Settlement, { status: "anchored" }>;
  const md = [
    `# Solana devnet: full loop — ${new Date().toISOString()}`,
    ``,
    `Local server, real CoinGecko prices, real Solana **devnet**, bets closing after **1 minute** (prod: 24 h). Payer \`${(await get<{ solana: { payer: string } }>("/v1/health")).solana.payer}\`.`,
    ``,
    `- Bets anchor: memo \`${first.memo}\` (slot ${first.slot}) → ${first.explorerUrl}`,
    `- Settlement anchor: memo \`${firstS.memo}\` (slot ${firstS.slot}) → ${firstS.explorerUrl}`,
    `- Each line checked **from the Solana RPC**: commitment recomputed from the bet → Merkle proof → root in the bet memo; close leaf recomputed → proof → root in the settlement memo; close price dated ≤ closeAt.`,
    ``,
    `| card | bet | frozen price | close price | move | checks | Solana |`,
    `|---|---|---:|---:|---:|:---:|---|`,
    ...rows,
    ``,
    allOk ? `**All checks pass.**` : `**Some checks FAILED.**`,
    ``,
    `Data by CoinGecko API`,
  ].join("\n");
  writeFileSync(join(root, "reports/solana-e2e.md"), md + "\n");
  console.log(md);
  process.exitCode = allOk ? 0 : 1;
} finally {
  server.kill("SIGTERM");
}
