// Anchors bets and closing prices on Solana (devnet) with the Memo program.
// Every ANCHOR_INTERVAL_MS, at most two Memo transactions:
//   new bets                         → Merkle root → "imo:v1:bets:<n>:<root>"
//   bets whose 24 h are over (+30 s) → their close price, fixed and anchored → "imo:v1:settle:<n>:<root>"
// The server pays the fee; players need no SOL. Anyone can check a bet with its proof (GET /v1/bets/:id/proof).
import { createHash } from "node:crypto";
import type { DB } from "../db/index.js";
import type { Clock } from "../clock.js";
import type { PriceCache } from "../cache/index.js";
import { buildTree, type ProofStep } from "./merkle.js";
import type { Bet, BetProof, Settlement } from "../types/contract.js";

export interface MemoSender {
  cluster: string;
  address: string;
  send(memo: string): Promise<{ signature: string; slot: number }>;
}

export const explorerTx = (sig: string, cluster: string) => `https://explorer.solana.com/tx/${sig}?cluster=${cluster}`;

/** Canonical settlement leaf: anyone can rebuild it from GET /v1/bets/:id/settlement. */
export function settlementLeaf(c: { betId: string; commitment: string; closeAt: number; status: string; priceUsd: number | null; sourceTs: number | null }): string {
  return createHash("sha256").update([c.betId, c.commitment, c.closeAt, c.status, c.priceUsd ?? "", c.sourceTs ?? ""].join("|")).digest("hex");
}

export class AnchorService {
  private timer: NodeJS.Timeout | null = null;
  private running: Promise<void> | null = null;
  lastError: string | null = null;
  lastAnchorAt: number | null = null;

  constructor(
    private db: DB,
    private cache: PriceCache,
    private clock: Clock,
    readonly sender: MemoSender,
    private opts: { intervalMs: number; maxBatch: number; closeDelayMs: number } = { intervalMs: 30_000, maxBatch: 20_000, closeDelayMs: 30_000 },
  ) {}

  start() {
    const loop = async () => {
      await this.tick();
      this.timer = setTimeout(loop, this.opts.intervalMs);
      this.timer.unref?.();
    };
    void loop();
  }

  stop() {
    if (this.timer) clearTimeout(this.timer);
  }

  /** Single-flight: never two anchoring transactions in flight. */
  tick(): Promise<void> {
    this.running ??= (async () => {
      try {
        await this.anchorBets();
        await this.anchorSettlements();
        this.lastError = null;
      } catch (e) {
        this.lastError = (e as Error).message.slice(0, 300); // nothing was written: retried next tick
      }
    })().finally(() => (this.running = null));
    return this.running;
  }

  async anchorBets(): Promise<number> {
    const rows = this.db
      .prepare(
        `SELECT b.bet_id, b.commitment FROM bets b LEFT JOIN bet_anchors a ON a.bet_id = b.bet_id
         WHERE a.bet_id IS NULL ORDER BY b.placed_at, b.bet_id LIMIT ?`,
      )
      .all(this.opts.maxBatch) as { bet_id: string; commitment: string }[];
    if (!rows.length) return 0;
    const { root, proofs } = buildTree(rows.map((r) => r.commitment));
    const memo = `imo:v1:bets:${rows.length}:${root}`;
    const { signature, slot } = await this.sender.send(memo);
    const insA = this.db.prepare(`INSERT INTO anchors (signature, kind, root, leaf_count, memo, slot, cluster, created_at) VALUES (?, 'bets', ?, ?, ?, ?, ?, ?)`);
    const insB = this.db.prepare(`INSERT INTO bet_anchors (bet_id, signature, leaf_index, proof) VALUES (?, ?, ?, ?) ON CONFLICT (bet_id) DO NOTHING`);
    this.db.transaction(() => {
      insA.run(signature, root, rows.length, memo, slot, this.sender.cluster, this.clock.now());
      rows.forEach((r, i) => insB.run(r.bet_id, signature, i, JSON.stringify(proofs[i])));
    })();
    this.lastAnchorAt = this.clock.now();
    return rows.length;
  }

  /** Close price of a bet = last journal value observed at or before its closeAt (stale → refund). */
  private closeOf(bet: { betId: string; cardId: string; commitment: string; closeAt: number }) {
    const q = this.cache.closingPrice(bet.cardId, bet.closeAt);
    const c = { betId: bet.betId, commitment: bet.commitment, closeAt: bet.closeAt, status: q.status, priceUsd: q.tick?.priceUsd ?? null, sourceTs: q.tick?.sourceTs ?? null };
    return { ...c, leaf: settlementLeaf(c) };
  }

  /** Fixes and anchors the close price of every bet whose 24 h ended at least closeDelayMs ago. */
  async anchorSettlements(): Promise<number> {
    const due = this.db
      .prepare(
        `SELECT b.bet_id, b.card_id, b.commitment, b.close_at FROM bets b LEFT JOIN settlements s ON s.bet_id = b.bet_id
         WHERE s.bet_id IS NULL AND b.close_at <= ? ORDER BY b.close_at, b.bet_id LIMIT ?`,
      )
      .all(this.clock.now() - this.opts.closeDelayMs, this.opts.maxBatch) as { bet_id: string; card_id: string; commitment: string; close_at: number }[];
    if (!due.length) return 0;
    const closes = due.map((b) => this.closeOf({ betId: b.bet_id, cardId: b.card_id, commitment: b.commitment, closeAt: b.close_at }));
    const { root, proofs } = buildTree(closes.map((c) => c.leaf));
    const memo = `imo:v1:settle:${closes.length}:${root}`;
    const { signature, slot } = await this.sender.send(memo);
    const insA = this.db.prepare(`INSERT INTO anchors (signature, kind, root, leaf_count, memo, slot, cluster, created_at) VALUES (?, 'settle', ?, ?, ?, ?, ?, ?)`);
    const insS = this.db.prepare(
      `INSERT INTO settlements (bet_id, close_at, status, price_usd, source_ts, leaf, signature, leaf_index, proof) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (bet_id) DO NOTHING`,
    );
    this.db.transaction(() => {
      insA.run(signature, root, closes.length, memo, slot, this.sender.cluster, this.clock.now());
      closes.forEach((c, i) => insS.run(c.betId, c.closeAt, c.status, c.priceUsd, c.sourceTs, c.leaf, signature, i, JSON.stringify(proofs[i])));
    })();
    return closes.length;
  }

  settlement(bet: Bet): Settlement {
    if (this.clock.now() < bet.closeAt) return { bet, status: "open", close: null };
    const r = this.db
      .prepare(`SELECT s.status, s.price_usd, s.source_ts, s.leaf, s.leaf_index, s.proof, a.signature, a.root, a.memo, a.slot, a.cluster FROM settlements s JOIN anchors a ON a.signature = s.signature WHERE s.bet_id = ?`)
      .get(bet.betId) as { status: "fresh" | "stale" | "excluded"; price_usd: number | null; source_ts: number | null; leaf: string; leaf_index: number; proof: string; signature: string; root: string; memo: string; slot: number; cluster: string } | undefined;
    if (!r) {
      const c = this.closeOf(bet);
      return { bet, status: "closed", close: { status: c.status, priceUsd: c.priceUsd, sourceTs: c.sourceTs, leaf: c.leaf } };
    }
    return {
      bet, status: "anchored", close: { status: r.status, priceUsd: r.price_usd, sourceTs: r.source_ts, leaf: r.leaf },
      leafIndex: r.leaf_index, proof: JSON.parse(r.proof) as ProofStep[], signature: r.signature, root: r.root, memo: r.memo, slot: r.slot, cluster: r.cluster, explorerUrl: explorerTx(r.signature, r.cluster),
    };
  }

  proof(bet: Bet): BetProof {
    const betId = bet.betId;
    const r = this.db
      .prepare(
        `SELECT b.commitment, a.leaf_index, a.proof, x.root, x.signature, x.slot, x.cluster, x.memo FROM bets b
         LEFT JOIN bet_anchors a ON a.bet_id = b.bet_id LEFT JOIN anchors x ON x.signature = a.signature WHERE b.bet_id = ?`,
      )
      .get(betId) as { commitment: string; leaf_index: number | null; proof: string | null; root: string | null; signature: string | null; slot: number | null; cluster: string | null; memo: string | null };
    if (!r.signature) return { bet, status: "pending" };
    return {
      bet, status: "anchored", leafIndex: r.leaf_index!, proof: JSON.parse(r.proof!) as ProofStep[],
      root: r.root!, memo: r.memo!, signature: r.signature, slot: r.slot!, cluster: r.cluster!, explorerUrl: explorerTx(r.signature, r.cluster!),
    };
  }

  health() {
    const pending = (this.db.prepare(`SELECT COUNT(*) n FROM bets b LEFT JOIN bet_anchors a ON a.bet_id = b.bet_id WHERE a.bet_id IS NULL`).get() as { n: number }).n;
    const anchors = (this.db.prepare(`SELECT COUNT(*) n FROM anchors`).get() as { n: number }).n;
    const pendingSettlements = (this.db.prepare(`SELECT COUNT(*) n FROM bets b LEFT JOIN settlements s ON s.bet_id = b.bet_id WHERE s.bet_id IS NULL AND b.close_at <= ?`).get(this.clock.now()) as { n: number }).n;
    return { cluster: this.sender.cluster, payer: this.sender.address, anchors, pendingBets: pending, pendingSettlements, lastAnchorAt: this.lastAnchorAt, lastError: this.lastError };
  }
}
