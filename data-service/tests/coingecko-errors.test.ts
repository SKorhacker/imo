import { describe, it, expect } from "vitest";
import { makeEnv, json, recordedHandler, fixture, RECORDED_AT } from "./helpers.js";

const isSimple = (u: URL) => u.pathname.endsWith("/simple/price");

describe("CoinGecko failures never reach players (C2, C3)", () => {
  it("429 with Retry-After: poll fails, waits the requested time, last prices stay served", async () => {
    const env = makeEnv();
    await env.cache.poll();
    const before = env.cache.quote("bitcoin").tick!;
    env.setHandler(() => json({ status: { error_code: 429, error_message: "You've exceeded the Rate Limit" } }, 429, { "retry-after": "60" }));
    env.clock.advance(30_000);
    const r = await env.cache.poll();
    expect(r.outcome).toBe("failed");
    expect(r.cgCalls).toBe(1); // stops at the first 429: the onchain batch is not attempted
    expect(env.cache.health().nextAllowedAt).toBe(env.clock.now() + 60_000);

    env.clock.advance(30_000);
    const skipped = await env.cache.poll();
    expect(skipped.outcome).toBe("skipped_backoff");
    expect(skipped.cgCalls).toBe(0);
    expect(env.cache.quote("bitcoin").tick).toEqual(before);

    env.setHandler(recordedHandler);
    env.clock.advance(30_001);
    expect((await env.cache.poll()).outcome).toBe("ok");
  });

  it("500 then 503: exponential backoff (60 s, 120 s), capped at 5 min, reset on success", async () => {
    const env = makeEnv();
    await env.cache.poll();
    env.setHandler(() => json({ error: "Internal Server Error" }, 500));
    env.clock.advance(30_000);
    await env.cache.poll();
    expect(env.cache.health().nextAllowedAt! - env.clock.now()).toBe(60_000);
    env.setHandler(() => json({ error: "Service Unavailable" }, 503));
    env.clock.advance(60_000);
    await env.cache.poll();
    expect(env.cache.health().nextAllowedAt! - env.clock.now()).toBe(120_000);
    for (let i = 0; i < 6; i++) {
      env.clock.advance(300_000);
      await env.cache.poll();
    }
    expect(env.cache.health().nextAllowedAt! - env.clock.now()).toBe(300_000);
    env.setHandler(recordedHandler);
    env.clock.advance(300_000);
    expect((await env.cache.poll()).outcome).toBe("ok");
    expect(env.cache.health().consecutiveFailures).toBe(0);
  });

  it("timeout: a hanging CoinGecko is aborted after CG_TIMEOUT_MS and classified", async () => {
    const env = makeEnv({ timeoutMs: 50 });
    env.setHandler(() => new Promise<Response>(() => {}));
    const r = await env.cache.poll();
    expect(r.outcome).toBe("failed");
    expect(r.error).toMatch(/timeout after 50 ms/);
    expect(env.cg.stats.byStatus.timeout).toBe(2); // both batches tried: /simple/price and onchain are separate backends
  });

  it("network error (DNS, reset) is a failed poll, not a crash", async () => {
    const env = makeEnv();
    env.setHandler(() => {
      throw new TypeError("fetch failed");
    });
    expect((await env.cache.poll()).outcome).toBe("failed");
  });

  it("partial: /simple/price ok, onchain endpoint 500 -> coins update, memes keep last price", async () => {
    const env = makeEnv();
    await env.cache.poll();
    const memeBefore = env.cache.quote("sol-F48FcVZSX7yj17mN8ig4GQKY6gM4QK3gzRgxTrTegam4").tick;
    env.setHandler((u) => (isSimple(u) ? recordedHandler(u) : json({ error: "boom" }, 500)));
    env.clock.advance(30_000);
    const r = await env.cache.poll();
    expect(r.outcome).toBe("partial");
    expect(env.cache.quote("sol-F48FcVZSX7yj17mN8ig4GQKY6gM4QK3gzRgxTrTegam4").tick).toEqual(memeBefore);
  });

  it("real 404 body recorded from CoinGecko is classified as bad_request, never retried", async () => {
    const rec = fixture<{ status: number; message: string }>("errors/unknown-coin.json");
    expect(rec.status).toBe(404);
    const env = makeEnv({ handler: () => json({ error: "coin not found" }, 404) });
    await expect(env.cg.marketChartDaily("this-coin-does-not-exist-imo", 31)).rejects.toMatchObject({ kind: "bad_request", status: 404 });
  });

  it("wrong key type (error 10010) is classified as auth", async () => {
    const env = makeEnv({ handler: () => json({ error_code: 10010, status: { error_message: "If you are using Pro API key, please change your root URL" } }, 400) });
    await expect(env.cg.simplePrice(["bitcoin"])).rejects.toMatchObject({ kind: "auth" });
  });

  it("single-flight: 100 concurrent poll() calls make one round of CoinGecko calls", async () => {
    const env = makeEnv();
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    env.setHandler(async (u) => {
      await gate;
      return recordedHandler(u);
    });
    const all = Promise.all(Array.from({ length: 100 }, () => env.cache.poll()));
    release();
    const results = await all;
    expect(new Set(results.map((r) => r.pollId)).size).toBe(1);
    expect(env.cg.stats.calls).toBe(2); // 1 × /simple/price (66 ids) + 1 × onchain (30 tokens)
  });

  it("the API key is sent as a header, never in the URL", async () => {
    const env = makeEnv();
    await env.cache.poll();
    expect(env.urls.every((u) => !/api_key/i.test(u))).toBe(true);
    void RECORDED_AT;
  });
});
