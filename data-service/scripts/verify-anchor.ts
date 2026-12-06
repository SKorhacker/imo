// Independent check that a bet was anchored on Solana, trusting neither our server nor our DB:
//   npx tsx scripts/verify-anchor.ts <betId> [apiBase] [rpcUrl]
// 1. recompute the bet commitment from its public fields  2. walk the Merkle proof to a root
// 3. read the transaction from a Solana RPC and compare with the root in its memo.
import { Connection } from "@solana/web3.js";
import { betCommitment } from "../src/bets/index.js";
import { verifyProof } from "../src/anchor/merkle.js";
import type { BetProof } from "../src/types/contract.js";

const [betId, api = "http://localhost:8787", rpc = "https://api.devnet.solana.com"] = process.argv.slice(2);
if (!betId) throw new Error("usage: verify-anchor.ts <betId> [apiBase] [rpcUrl]");

const proof = (await (await fetch(`${api}/v1/bets/${betId}/proof`)).json()) as BetProof;
if (proof.status !== "anchored") throw new Error(`bet ${betId} is ${proof.status}: wait for the next batch (≤ 30 s)`);
const { bet } = proof;
const { commitment, ...fields } = bet;

const tx = await new Connection(rpc, "confirmed").getTransaction(proof.signature, { commitment: "confirmed", maxSupportedTransactionVersion: 0 });
const memo = tx?.meta?.logMessages?.find((l) => l.startsWith("Program log: Memo"))?.match(/"(.*)"$/)?.[1] ?? null;
const rootOnChain = memo?.split(":").at(-1);

const checks = {
  "commitment recomputed from bet fields": betCommitment(fields) === commitment && bet.betId === betId,
  "Merkle proof leads to the root": verifyProof(commitment, proof.proof, proof.root),
  "root is in the on-chain memo": rootOnChain === proof.root,
  "transaction succeeded on Solana": !!tx && tx.meta?.err === null,
};
console.log(`bet ${betId}: ${bet.direction} ${bet.stake} on ${bet.cardId} at $${bet.frozenPrice.priceUsd} (${new Date(bet.placedAt).toISOString()})`);
console.log(`memo on chain (slot ${tx?.slot}, ${tx?.blockTime ? new Date(tx.blockTime * 1000).toISOString() : "?"}): ${memo}`);
for (const [k, v] of Object.entries(checks)) console.log(`${v ? "✅" : "❌"} ${k}`);
console.log(proof.explorerUrl);
process.exit(Object.values(checks).every(Boolean) ? 0 : 1);

