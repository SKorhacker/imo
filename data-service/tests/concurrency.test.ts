import { describe, it, expect } from "vitest";
import { Worker } from "node:worker_threads";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { makeEnv, retimed, runVerify, SEASON } from "./helpers.js";
import { openDb } from "../src/db/index.js";
import { buildServer } from "../src/api/server.js";

const AT = Date.parse("2026-12-07T15:00:00Z");

async function serverEnv(db = openDb(":memory:")) {
  const env = makeEnv({ db, at: AT, handler: retimed(AT - 5_000) });
  await env.cache.poll();
  return { env, app: buildServer({ db: env.db, cache: env.cache, clock: env.clock, staleAfterMs: 180_000 }) };
}

describe("double click and races (B1, B5)", () => {
  it("50 identical clicks in parallel -> one 201, 49 × 200 with the same bet", async () => {
    const { env, app } = await serverEnv();
    const payload = { userId: "alice", cardId: "solana", direction: "up", stake: 20 };
    const res = await Promise.all(Array.from({ length: 50 }, () => app.inject({ method: "POST", url: "/v1/bets", payload })));
    expect(res.filter((r) => r.statusCode === 201)).toHaveLength(1);
    expect(res.filter((r) => r.statusCode === 200)).toHaveLength(49);
    expect(new Set(res.map((r) => r.json().betId)).size).toBe(1);
    expect(env.db.prepare("SELECT COUNT(*) n FROM bets").get()).toEqual({ n: 1 });
  });

  it("second click with a different direction is a 409, the first bet is unchanged", async () => {
    const { app } = await serverEnv();
    const first = await app.inject({ method: "POST", url: "/v1/bets", payload: { userId: "bob", cardId: "bitcoin", direction: "up", stake: 10 } });
    const second = await app.inject({ method: "POST", url: "/v1/bets", payload: { userId: "bob", cardId: "bitcoin", direction: "down", stake: 10 } });
    expect(first.statusCode).toBe(201);
    expect(second.statusCode).toBe(409);
    expect(second.json().code).toBe("already_bet");
    const list = (await app.inject({ method: "GET", url: "/v1/bets?userId=bob" })).json();
    expect(list).toHaveLength(1);
    expect(list[0].direction).toBe("up");
  });

  it("5 cards × 25 in parallel: the daily budget of 50 lets exactly 2 through", async () => {
    const { app } = await serverEnv();
    const cards = ["bitcoin", "ethereum", "solana", "dogecoin", "bonk"];
    const res = await Promise.all(cards.map((cardId) => app.inject({ method: "POST", url: "/v1/bets", payload: { userId: "carol", cardId, direction: "down", stake: 25 } })));
    expect(res.filter((r) => r.statusCode === 201)).toHaveLength(2);
    expect(res.filter((r) => r.statusCode === 409).every((r) => r.json().code === "daily_budget_exceeded")).toBe(true);
  });

  it("8 OS threads, 8 SQLite connections, same file, released together: still one bet and a budget ≤ 50", async () => {
    const dir = mkdtempSync(join(tmpdir(), "imo-race-"));
    const dbPath = join(dir, "race.db");
    const seed = makeEnv({ db: openDb(dbPath), at: AT, handler: retimed(AT - 5_000) });
    await seed.cache.poll();
    seed.db.close();

    const barrier = new SharedArrayBuffer(8);
    const flag = new Int32Array(barrier);
    const N = 8;
    const requests = [
      { userId: "dave", cardId: "ethereum", direction: "up", stake: 10 },
      { userId: "erin", cardId: "bitcoin", direction: "up", stake: 25 },
      { userId: "erin", cardId: "solana", direction: "up", stake: 25 },
      { userId: "erin", cardId: "dogecoin", direction: "up", stake: 25 },
    ];
    const workers = Array.from({ length: N }, () =>
      new Promise<any[]>((ok, ko) => {
        const w = new Worker(resolve(import.meta.dirname, "bet-worker.ts"), { execArgv: ["--import", "tsx"], workerData: { dbPath, season: SEASON, at: AT, barrier, requests } });
        w.once("message", ok);
        w.once("error", ko);
      }),
    );
    while (Atomics.load(flag, 1) < N) await new Promise((r) => setTimeout(r, 5));
    Atomics.store(flag, 0, 1);
    Atomics.notify(flag, 0);
    const results = (await Promise.all(workers)).flat();

    expect(results.filter((r) => String(r.code).startsWith("exception"))).toEqual([]);
    const db = openDb(dbPath);
    expect(db.prepare("SELECT COUNT(*) n FROM bets WHERE user_id = 'dave'").get()).toEqual({ n: 1 });
    expect(db.prepare("SELECT SUM(stake) s FROM bets WHERE user_id = 'erin'").get()).toEqual({ s: 50 });
    expect(results.filter((r) => r.created)).toHaveLength(3); // dave once, erin twice
    expect(Object.values(runVerify(db)).every((v) => v === 0)).toBe(true);
  }, 30_000);
});
