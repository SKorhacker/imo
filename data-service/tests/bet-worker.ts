// Worker thread for tests/concurrency.test.ts: its own SQLite connection on the shared file,
// released at the same instant as the other workers through a shared barrier.
import { parentPort, workerData } from "node:worker_threads";
import { openDb } from "../src/db/index.js";
import { FakeClock } from "../src/clock.js";
import { loadCatalog } from "../src/catalog.js";
import { CoinGeckoClient } from "../src/coingecko/client.js";
import { PriceCache } from "../src/cache/index.js";
import { BetService } from "../src/bets/index.js";
import type { PlaceBetRequest } from "../src/types/contract.js";

const { dbPath, season, at, barrier, requests } = workerData as { dbPath: string; season: string; at: number; barrier: SharedArrayBuffer; requests: PlaceBetRequest[] };
const db = openDb(dbPath);
const clock = new FakeClock(at);
const cg = new CoinGeckoClient({ baseUrl: "http://unused", apiKey: "", plan: "pro", timeoutMs: 1, fetch: () => Promise.reject(new Error("no network in workers")) });
const cache = new PriceCache(db, loadCatalog(season), cg, clock, { pollIntervalMs: 30_000, staleAfterMs: 180_000 });
const bets = new BetService(db, cache, clock);

const flag = new Int32Array(barrier);
Atomics.add(flag, 1, 1);
Atomics.wait(flag, 0, 0); // everyone starts together
const results = requests.map((r) => {
  try {
    const out = bets.place(r);
    return out.ok ? { ok: true, created: out.created, betId: out.bet.betId } : { ok: false, code: out.error.code };
  } catch (e) {
    return { ok: false, code: `exception: ${(e as Error).message}` };
  }
});
db.close();
parentPort!.postMessage(results);
