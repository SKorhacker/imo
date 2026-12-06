// Anchors bets and closing prices on Solana (devnet) with the Memo program.
// Every ANCHOR_INTERVAL_MS: unanchored bets → Merkle root → one Memo tx "imo:v1:bets:<n>:<root>".
// After each close: all closing prices of the day → one Memo tx "imo:v1:close:<day>:<n>:<root>".
// The server pays the fee; players need no SOL. Anyone can check a bet with its proof (GET /v1/bets/:id/proof).
import { createHash } from "node:crypto";
import type { DB } from "../db/index.js";
import type { Clock } from "../clock.js";
import type { PriceCache } from "../cache/index.js";
import { buildTree, type ProofStep } from "./merkle.js";
import type { Bet, BetProof } from "../types/contract.js";
import { session, addDays, localDate, CalendarOutOfRangeError } from "../calendar/index.js";

export interface MemoSender {
  cluster: string;
  address: string;
  send(memo: string): Promise<{ signature: string; slot: number }>;
}

export const explorerTx = (sig: string, cluster: string) => `https://explorer.solana.com/tx/${sig}?cluster=${cluster}`;

/** Canonical closing-price leaf: anyone can rebuild it from GET /v1/close/:day. */
export function closeLeaf(day: string, closeAt: number, c: { cardId: string; status: string; priceUsd: number | null; sourceTs: number | null }): string {
  return createHash("sha256").update([day, closeAt, c.cardId, c.status, c.priceUsd ?? "", c.sourceTs ?? ""].join("|")).digest("hex");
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
    private opts: { intervalMs: number; maxBatch: number; closeDelayMs: number } = { intervalMs: 30_000, maxBatch: 20_000, closeDelayMs: 60_000 },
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
        await this.anchorCloses();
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
    const insA = this.db.prepare(`INSERT INTO anchors (signature, kind, game_day, root, leaf_count, memo, slot, cluster, created_at) VALUES (?, 'bets', NULL, ?, ?, ?, ?, ?, ?)`);
    const insB = this.db.prepare(`INSERT INTO bet_anchors (bet_id, signature, leaf_index, proof) VALUES (?, ?, ?, ?) ON CONFLICT (bet_id) DO NOTHING`);
    this.db.transaction(() => {
      insA.run(signature, root, rows.length, memo, slot, this.sender.cluster, this.clock.now());
      rows.forEach((r, i) => insB.run(r.bet_id, signature, i, JSON.stringify(proofs[i])));
    })();
    this.lastAnchorAt = this.clock.now();
    return rows.length;
  }

  /** Close leaves of a day, in catalog order. */
  closeLeaves(day: string) {
    const s = session(day);
    return this.cache.cards.map((c) => {
      const q = this.cache.closingPrice(c.id, s.closeAt);
      const card = { cardId: c.id, status: q.status, priceUsd: q.tick?.priceUsd ?? null, sourceTs: q.tick?.sourceTs ?? null };
      return { ...card, leaf: closeLeaf(day, s.closeAt, card) };
    });
  }

  /** Anchors the last 7 closed days that have price data and no close anchor yet. */
  async anchorCloses(): Promise<number> {
    let done = 0;
    const today = localDate(this.clock.now());
    for (let k = 7; k >= 0; k--) {
      const day = addDays(today, -k);
      let s;
      try {
        s = session(day);
      } catch (e) {
        if (e instanceof CalendarOutOfRangeError) continue;
        throw e;
      }
      if (this.clock.now() < s.closeAt + this.opts.closeDelayMs) continue;
      if (this.db.prepare(`SELECT 1 FROM anchors WHERE kind = 'close' AND game_day = ?`).get(day)) continue;
      // The service was live that day. A stale close is anchored too: the refund it triggers is then verifiable.
      const hasData = this.db.prepare(`SELECT 1 FROM price_ticks WHERE observed_at <= ? AND observed_at > ? LIMIT 1`).get(s.closeAt, s.closeAt - 86_400_000);
      if (!hasData) continue;
      const leaves = this.closeLeaves(day);
      const { root } = buildTree(leaves.map((l) => l.leaf));
      const memo = `imo:v1:close:${day}:${leaves.length}:${root}`;
      const { signature, slot } = await this.sender.send(memo);
      this.db
        .prepare(`INSERT INTO anchors (signature, kind, game_day, root, leaf_count, memo, slot, cluster, created_at) VALUES (?, 'close', ?, ?, ?, ?, ?, ?, ?)`)
        .run(signature, day, root, leaves.length, memo, slot, this.sender.cluster, this.clock.now());
      done++;
    }
    return done;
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

  closeAnchor(day: string) {
    const r = this.db.prepare(`SELECT signature, root, memo, slot, cluster FROM anchors WHERE kind = 'close' AND game_day = ?`).get(day) as
      | { signature: string; root: string; memo: string; slot: number; cluster: string }
      | undefined;
    return r ? { ...r, explorerUrl: explorerTx(r.signature, r.cluster) } : null;
  }

  health() {
    const pending = (this.db.prepare(`SELECT COUNT(*) n FROM bets b LEFT JOIN bet_anchors a ON a.bet_id = b.bet_id WHERE a.bet_id IS NULL`).get() as { n: number }).n;
    const anchors = (this.db.prepare(`SELECT COUNT(*) n FROM anchors`).get() as { n: number }).n;
    return { cluster: this.sender.cluster, payer: this.sender.address, anchors, pendingBets: pending, lastAnchorAt: this.lastAnchorAt, lastError: this.lastError };
  }
}
