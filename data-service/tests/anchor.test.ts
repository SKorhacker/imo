import { describe, it, expect } from "vitest";
import fc from "fast-check";
import { buildTree, verifyProof } from "../src/anchor/merkle.js";
import { AnchorService, closeLeaf, type MemoSender } from "../src/anchor/index.js";
import { betCommitment } from "../src/bets/index.js";
import { buildServer } from "../src/api/server.js";
import { session } from "../src/calendar/index.js";
import { makeEnv, retimed } from "./helpers.js";
import { createHash } from "node:crypto";

const hex = (s: string) => createHash("sha256").update(s).digest("hex");

class FakeSender implements MemoSender {
  cluster = "devnet";
  address = "FakePayer111";
  memos: string[] = [];
  fail = false;
  async send(memo: string) {
    if (this.fail) throw new Error("devnet RPC 503");
    this.memos.push(memo);
    return { signature: `sig${this.memos.length}`, slot: 1000 + this.memos.length };
  }
}

describe("Merkle tree", () => {
  it("every proof verifies; any tampering fails (300 random trees)", () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 300 }), fc.nat(), (n, salt) => {
        const leaves = Array.from({ length: n }, (_, i) => hex(`${salt}:${i}`));
        const { root, proofs } = buildTree(leaves);
        leaves.forEach((l, i) => {
          if (!verifyProof(l, proofs[i]!, root)) throw new Error(`leaf ${i}/${n} does not verify`);
        });
        const i = salt % n;
        if (verifyProof(hex("forged"), proofs[i]!, root)) throw new Error("forged leaf verified");
        if (n > 1 && verifyProof(leaves[i]!, proofs[(i + 1) % n]!, root) && leaves[i] !== leaves[(i + 1) % n]) throw new Error("wrong proof verified");
      }),
      { numRuns: 300 },
    );
  });

  it("a 1-leaf tree is its leaf hash; a leaf can't pass as an inner node (domain separation)", () => {
    const a = hex("a"), b = hex("b");
    const { root } = buildTree([a, b]);
    expect(verifyProof(a, [], buildTree([a]).root)).toBe(true);
    expect(buildTree([root]).root).not.toBe(root);
  });
});

async function world() {
  const at = Date.parse("2026-12-08T15:00:00Z");
  const env = makeEnv({ at, handler: retimed(at - 5_000) });
  await env.cache.poll();
  const sender = new FakeSender();
  const anchor = new AnchorService(env.db, env.cache, env.clock, sender);
  const app = buildServer({ db: env.db, cache: env.cache, clock: env.clock, staleAfterMs: 180_000, anchor });
  const bet = async (userId: string, cardId: string) => (await app.inject({ method: "POST", url: "/v1/bets", payload: { userId, cardId, direction: "up", stake: 10 } })).json();
  return { env, sender, anchor, app, bet };
}

describe("anchoring bets on Solana (Memo, devnet)", () => {
  it("a judge can verify a bet from its public fields alone: commitment → proof → root in the memo", async () => {
    const { sender, anchor, app, bet } = await world();
    const placed = [];
    for (let u = 0; u < 7; u++) placed.push(await bet(`u${u}`, ["bitcoin", "ethereum", "solana"][u % 3]!));
    expect((await app.inject({ method: "GET", url: `/v1/bets/${placed[0].betId}/proof` })).json().status).toBe("pending");

    await anchor.tick();
    expect(sender.memos).toHaveLength(1);
    const [, , , n, rootInMemo] = sender.memos[0]!.split(":");
    expect(Number(n)).toBe(7);
    for (const b of placed) {
      const p = (await app.inject({ method: "GET", url: `/v1/bets/${b.betId}/proof` })).json();
      const { commitment, ...rest } = p.bet;
      expect(p.bet).toEqual(b);
      expect(betCommitment(rest)).toBe(commitment); // recomputed from the bet's own fields
      expect(verifyProof(commitment, p.proof, rootInMemo!)).toBe(true);
      expect(p.explorerUrl).toBe(`https://explorer.solana.com/tx/${p.signature}?cluster=devnet`);
    }
  });

  it("batches: nothing new → no transaction; new bets → only they go in the next batch", async () => {
    const { sender, anchor, bet } = await world();
    await bet("a", "bitcoin");
    await anchor.tick();
    await anchor.tick();
    expect(sender.memos).toHaveLength(1);
    await bet("b", "bitcoin");
    await bet("c", "bitcoin");
    await anchor.tick();
    expect(sender.memos).toHaveLength(2);
    expect(sender.memos[1]).toMatch(/^imo:v1:bets:2:[0-9a-f]{64}$/);
  });

  it("RPC down: nothing is written, the same bets go out on the next tick, none is lost", async () => {
    const { env, sender, anchor, bet } = await world();
    await bet("a", "ethereum");
    sender.fail = true;
    await anchor.tick();
    expect(anchor.health()).toMatchObject({ pendingBets: 1, lastError: "devnet RPC 503", anchors: 0 });
    sender.fail = false;
    await anchor.tick();
    expect(anchor.health()).toMatchObject({ pendingBets: 0, lastError: null, anchors: 1 });
    expect(() => env.db.prepare("DELETE FROM bet_anchors").run()).toThrow(/append-only/);
  });

  it("closing prices: one anchor per day, ≥ 1 min after the close, rebuildable from GET /v1/close", async () => {
    const { env, sender, anchor, app } = await world();
    const s = session("2026-12-08");
    await anchor.tick();
    expect(sender.memos.filter((m) => m.includes(":close:"))).toHaveLength(0); // not closed yet
    env.clock.set(s.closeAt + 61_000);
    await anchor.tick();
    await anchor.tick();
    const closes = sender.memos.filter((m) => m.startsWith("imo:v1:close:2026-12-08:"));
    expect(closes).toHaveLength(1);
    const body = (await app.inject({ method: "GET", url: "/v1/close/2026-12-08" })).json();
    for (const c of body.cards) expect(closeLeaf(body.gameDay, body.closeAt, c)).toBe(c.leaf);
    expect(buildTree(body.cards.map((c: { leaf: string }) => c.leaf)).root).toBe(closes[0]!.split(":").at(-1));
    expect(body.anchor.memo).toBe(closes[0]);
  });
});
