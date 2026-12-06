import { describe, it, expect } from "vitest";
import { makeEnv, json, retimed, SIMPLE, RECORDED_AT } from "./helpers.js";
import { BetService } from "../src/bets/index.js";
import { buildServer } from "../src/api/server.js";
import { openDb } from "../src/db/index.js";

describe("freshness rule (C3, B4)", () => {
  it("REAL CASE: SanDisk xStock was 7.5 h old on CoinGecko when recorded -> stale, bet refused", async () => {
    const age = RECORDED_AT / 1000 - SIMPLE.body["sandisk-corporation-xstock"]!.last_updated_at;
    expect(age).toBeGreaterThan(3600);
    const env = makeEnv(); // clock = the real recording instant
    await env.cache.poll();
    const q = env.cache.quote("stock-sandisk");
    expect(q.status).toBe("stale");
    expect(q.reason).toBe("price_too_old");
    expect(env.cache.quote("bitcoin").status).toBe("fresh");
  });

  it("prices go stale after STALE_AFTER_MS while CoinGecko is down; bets are suspended, reads continue", async () => {
    const env = makeEnv({ at: Date.parse("2026-12-07T15:00:00Z"), handler: retimed(Date.parse("2026-12-07T14:59:55Z")) });
    await env.cache.poll();
    const bets = new BetService(env.db, env.cache, env.clock);
    expect(bets.place({ userId: "a", cardId: "ethereum", direction: "up", stake: 5 }).ok).toBe(true);

    env.setHandler(() => json({ error: "down" }, 503));
    env.clock.advance(170_000);
    await env.cache.poll();
    expect(env.cache.quote("ethereum").status).toBe("fresh"); // 175 s < 180 s
    env.clock.advance(10_000);
    const q = env.cache.quote("ethereum");
    expect(q.status).toBe("stale");
    expect(q.tick!.priceUsd).toBeGreaterThan(0); // last known price still shown
    const r = bets.place({ userId: "b", cardId: "ethereum", direction: "up", stake: 5 });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatchObject({ code: "price_stale", httpStatus: 503 });
  });

  it("restart while CoinGecko is down: the journal serves the last known prices", async () => {
    const db = openDb(":memory:");
    const first = makeEnv({ db });
    await first.cache.poll();
    const btc = first.cache.quote("bitcoin").tick!;
    const second = makeEnv({ db, handler: () => json({ error: "down" }, 500) });
    expect(second.cache.quote("bitcoin").tick).toEqual(btc);
    expect(second.cg.stats.calls).toBe(0);
  });

  it("C1: 1,000 reads of /v1/prices trigger zero CoinGecko calls", async () => {
    const env = makeEnv();
    await env.cache.poll();
    const calls = env.cg.stats.calls;
    const app = buildServer({ db: env.db, cache: env.cache, clock: env.clock, staleAfterMs: 180_000 });
    for (let i = 0; i < 1000; i++) {
      const res = await app.inject({ method: "GET", url: "/v1/prices" });
      expect(res.statusCode).toBe(200);
    }
    expect(env.cg.stats.calls).toBe(calls);
    const body = (await app.inject({ method: "GET", url: "/v1/prices" })).json();
    expect(body.attribution).toBe("Data by CoinGecko API");
    expect(body.cards).toHaveLength(96);
  });
});

describe("public deploy", () => {
  it("with API_WRITE_TOKEN, bets need the bearer token; reads stay public", async () => {
    const at = Date.parse("2026-12-08T15:00:00Z");
    const env = makeEnv({ at, handler: retimed(at - 5_000) });
    await env.cache.poll();
    const app = buildServer({ db: env.db, cache: env.cache, clock: env.clock, staleAfterMs: 60_000, writeToken: "s3cret" });
    const payload = { userId: "x", cardId: "bitcoin", direction: "up", stake: 5 };
    expect((await app.inject({ method: "POST", url: "/v1/bets", payload })).statusCode).toBe(401);
    expect((await app.inject({ method: "POST", url: "/v1/bets", payload, headers: { authorization: "Bearer nope" } })).statusCode).toBe(401);
    expect((await app.inject({ method: "POST", url: "/v1/bets", payload, headers: { authorization: "Bearer s3cret" } })).statusCode).toBe(201);
    expect((await app.inject({ method: "GET", url: "/v1/prices" })).statusCode).toBe(200);
  });
});
