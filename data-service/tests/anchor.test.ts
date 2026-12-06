import { describe, it, expect } from "vitest";
import fc from "fast-check";
import { buildTree, verifyProof } from "../src/anchor/merkle.js";
import { AnchorService, settlementLeaf, type MemoSender } from "../src/anchor/index.js";
import { betCommitment } from "../src/bets/index.js";
import { buildServer } from "../src/api/server.js";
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

  it("settlement: 24 h after each bet its close price is fixed, anchored, and rebuildable by anyone", async () => {
    const { env, sender, anchor, app, bet } = await world();
    const b = await bet("s", "solana");
    const url = `/v1/bets/${b.betId}/settlement`;
    expect((await app.inject({ method: "GET", url })).json().status).toBe("open");

    // prices keep coming for 24 h; the last value before closeAt is the close price
    env.clock.set(b.closeAt - 15_000);
    env.setHandler(retimed(b.closeAt - 20_000));
    await env.cache.poll();
    const expected = env.cache.quote("solana").tick!;
    env.clock.set(b.closeAt + 5_000);
    expect((await app.inject({ method: "GET", url })).json()).toMatchObject({ status: "closed", close: { status: "fresh", priceUsd: expected.priceUsd } });

    env.clock.set(b.closeAt + 31_000);
    await anchor.tick();
    const settle = sender.memos.filter((m) => m.startsWith("imo:v1:settle:"));
    expect(settle).toHaveLength(1);
    const st = (await app.inject({ method: "GET", url })).json();
    expect(st.status).toBe("anchored");
    expect(st.close.sourceTs).toBeLessThanOrEqual(b.closeAt);
    expect(settlementLeaf({ betId: b.betId, commitment: b.commitment, closeAt: b.closeAt, ...st.close })).toBe(st.close.leaf);
    expect(verifyProof(st.close.leaf, st.proof, settle[0]!.split(":").at(-1)!)).toBe(true);
    await anchor.tick();
    expect(sender.memos.filter((m) => m.startsWith("imo:v1:settle:"))).toHaveLength(1); // settled once
    expect(() => env.db.prepare("UPDATE settlements SET price_usd = 1").run()).toThrow(/append-only/);
  });

  it("settlement with no fresh price at the close is anchored as stale (refund is verifiable too)", async () => {
    const { env, anchor, app, bet } = await world();
    const b = await bet("t", "ethereum");
    env.clock.set(b.closeAt + 31_000); // no poll during the 24 h: last price is 24 h old at closeAt
    await anchor.tick();
    const st = (await app.inject({ method: "GET", url: `/v1/bets/${b.betId}/settlement` })).json();
    expect(st).toMatchObject({ status: "anchored", close: { status: "stale" } });
  });
});
