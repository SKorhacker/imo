// Merkle tree over bet commitments, so thousands of bets cost one Solana transaction.
// Domain-separated hashes (0x00 leaf, 0x01 node) and an odd node is promoted, never duplicated
// (avoids the CVE-2012-2459 duplicate-leaf ambiguity). Anyone can re-run verifyProof with only the bet row.
import { createHash } from "node:crypto";

const sha = (...parts: Buffer[]) => createHash("sha256").update(Buffer.concat(parts)).digest();
export const leafHash = (hex: string) => sha(Buffer.from([0]), Buffer.from(hex, "hex"));
const nodeHash = (l: Buffer, r: Buffer) => sha(Buffer.from([1]), l, r);

export interface ProofStep {
  /** sibling hash, hex */
  h: string;
  /** "L" = the sibling is on the left */
  s: "L" | "R";
}

export function buildTree(leavesHex: string[]): { root: string; proofs: ProofStep[][] } {
  if (leavesHex.length === 0) throw new Error("empty tree");
  let level: Buffer[] = leavesHex.map(leafHash);
  const proofs: ProofStep[][] = leavesHex.map(() => []);
  let pos = leavesHex.map((_, i) => i); // position of each original leaf in the current level
  while (level.length > 1) {
    const next: Buffer[] = [];
    for (let i = 0; i < level.length; i += 2) next.push(i + 1 < level.length ? nodeHash(level[i]!, level[i + 1]!) : level[i]!);
    for (let k = 0; k < pos.length; k++) {
      const p = pos[k]!;
      const sib = p % 2 === 0 ? p + 1 : p - 1;
      if (sib < level.length) proofs[k]!.push({ h: level[sib]!.toString("hex"), s: p % 2 === 0 ? "R" : "L" });
      pos[k] = p >> 1;
    }
    level = next;
  }
  return { root: level[0]!.toString("hex"), proofs };
}

export function verifyProof(leafHex: string, proof: ProofStep[], rootHex: string): boolean {
  let h = leafHash(leafHex);
  for (const step of proof) {
    const sib = Buffer.from(step.h, "hex");
    h = step.s === "L" ? nodeHash(sib, h) : nodeHash(h, sib);
  }
  return h.toString("hex") === rootHex;
}
