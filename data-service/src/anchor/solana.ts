// Real sender: one Memo-program transaction on Solana, signed and paid by the server key.
import { Connection, Keypair, PublicKey, Transaction, TransactionInstruction, sendAndConfirmTransaction } from "@solana/web3.js";
import { readFileSync } from "node:fs";
import type { MemoSender } from "./index.js";

/** SPL Memo program v2. */
export const MEMO_PROGRAM_ID = new PublicKey("MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr");

export function loadKeypair(pathOrJson: string): Keypair {
  const raw = pathOrJson.trim().startsWith("[") ? pathOrJson : readFileSync(pathOrJson, "utf8");
  return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(raw) as number[]));
}

export function clusterOf(rpcUrl: string) {
  return /devnet/.test(rpcUrl) ? "devnet" : /testnet/.test(rpcUrl) ? "testnet" : /mainnet/.test(rpcUrl) ? "mainnet-beta" : "custom";
}

export class SolanaMemoSender implements MemoSender {
  readonly cluster: string;
  readonly address: string;
  private conn: Connection;

  constructor(rpcUrl: string, private payer: Keypair) {
    this.conn = new Connection(rpcUrl, "confirmed");
    this.cluster = clusterOf(rpcUrl);
    this.address = payer.publicKey.toBase58();
  }

  async send(memo: string) {
    const ix = new TransactionInstruction({ programId: MEMO_PROGRAM_ID, keys: [{ pubkey: this.payer.publicKey, isSigner: true, isWritable: false }], data: Buffer.from(memo, "utf8") });
    const signature = await sendAndConfirmTransaction(this.conn, new Transaction().add(ix), [this.payer], { commitment: "confirmed" });
    // The tx is confirmed: from here nothing may throw, or the batch would be re-sent (public devnet RPCs 429 often).
    const slot = await this.conn.getSignatureStatus(signature).then((r) => r.value?.slot ?? 0, () => 0);
    return { signature, slot };
  }

  /** Reads a transaction back and returns its memo text (from the Memo program log line). */
  async readMemo(signature: string): Promise<string | null> {
    const tx = await this.conn.getTransaction(signature, { commitment: "confirmed", maxSupportedTransactionVersion: 0 });
    const line = tx?.meta?.logMessages?.find((l) => l.startsWith("Program log: Memo"));
    const m = line?.match(/Memo \(len \d+\): "(.*)"$/);
    return m ? m[1]! : null;
  }

  balanceLamports() {
    return this.conn.getBalance(this.payer.publicKey);
  }
}
