import { describe, it, expect } from "vitest";
import fc from "fast-check";
import { session, packDayAt, localDate, zonedToUtc, CalendarOutOfRangeError } from "../src/calendar/index.js";
import { BetService } from "../src/bets/index.js";
import { makeEnv, retimed } from "./helpers.js";

const iso = (t: number) => new Date(t).toISOString();

describe("NYSE session close = 16:00 New York in UTC (used to pick stock closes for nervosity)", () => {
  it.each([
    // day,          UTC close,                  Paris  — why
    ["2026-12-07", "2026-12-07T21:00:00.000Z", "22:00"], // winter, both on standard time
    ["2026-07-06", "2026-07-06T20:00:00.000Z", "22:00"], // summer, both on DST
    ["2026-03-09", "2026-03-09T20:00:00.000Z", "21:00"], // US switched 8 Mar, EU not until 29 Mar
    ["2026-03-27", "2026-03-27T20:00:00.000Z", "21:00"], // last day of the spring gap
    ["2026-03-30", "2026-03-30T20:00:00.000Z", "22:00"], // EU caught up
    ["2026-10-26", "2026-10-26T20:00:00.000Z", "21:00"], // EU back to winter 25 Oct, US still on DST
    ["2026-10-30", "2026-10-30T20:00:00.000Z", "21:00"],
    ["2026-11-02", "2026-11-02T21:00:00.000Z", "22:00"], // US back 1 Nov
    ["2027-03-15", "2027-03-15T20:00:00.000Z", "21:00"], // 2027: US 14 Mar, EU 28 Mar
    ["2028-10-30", "2028-10-30T20:00:00.000Z", "21:00"], // 2028: EU 29 Oct, US 5 Nov
  ])("%s closes at %s (Paris %s)", (day, utc, paris) => {
    const s = session(day);
    expect(iso(s.closeAt)).toBe(utc);
    expect(s.closeParis).toBe(paris);
    expect(s.closeNewYork).toBe("16:00");
  });

  it("DST switch Sundays are Crypto Days that still close at 16:00 NY", () => {
    expect(iso(session("2026-03-08").closeAt)).toBe("2026-03-08T20:00:00.000Z"); // after 02:00 EST→EDT
    expect(iso(session("2026-11-01").closeAt)).toBe("2026-11-01T21:00:00.000Z"); // after 02:00 EDT→EST
    expect(session("2026-03-08").kind).toBe("crypto_day");
  });

  it("zonedToUtc round-trips every day of 2026-2028", () => {
    for (let t = Date.UTC(2026, 0, 1); t < Date.UTC(2029, 0, 1); t += 86_400_000) {
      const day = iso(t).slice(0, 10);
      const close = zonedToUtc(day, "16:00");
      const ny = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).format(close);
      expect(ny).toBe(`${day}, 16:00`);
    }
  });
});

describe("NYSE holidays, early closes, Crypto Days (K2)", () => {
  it.each([
    ["2026-11-26", "Thanksgiving Day"],
    ["2026-12-25", "Christmas Day"],
    ["2026-07-03", "Independence Day (observed)"],
    ["2027-03-26", "Good Friday"],
    ["2027-06-18", "Juneteenth National Independence Day (observed)"],
    ["2027-12-24", "Christmas Day (observed)"],
  ])("%s is a Crypto Day (%s)", (day, name) => {
    const s = session(day);
    expect(s.kind).toBe("crypto_day");
    expect(s.reason).toContain(name);
    expect(s.closeNewYork).toBe("16:00");
  });

  it("weekends are Crypto Days, 1 Jan 2028 (Saturday) is not an extra holiday", () => {
    // session() is the NYSE view; packDayAt() derives the Crypto Day from it
    expect(session("2026-12-12").reason).toBe("weekend");
    expect(session("2028-01-01").reason).toBe("weekend");
    expect(session("2027-12-31").kind).toBe("regular");
  });

  it.each([
    ["2026-11-27", "2026-11-27T18:00:00.000Z"],
    ["2026-12-24", "2026-12-24T18:00:00.000Z"],
    ["2028-07-03", "2028-07-03T17:00:00.000Z"], // 13:00 EDT
  ])("early close %s at 13:00 NY = %s", (day, utc) => {
    const s = session(day);
    expect(s.kind).toBe("early_close");
    expect(iso(s.closeAt)).toBe(utc);
  });

  it("a stock bet on Thanksgiving is refused, a crypto bet is accepted", async () => {
    const at = Date.parse("2026-11-26T15:00:00Z");
    const env = makeEnv({ at, handler: retimed(at - 10_000) });
    await env.cache.poll();
    const bets = new BetService(env.db, env.cache, env.clock);
    const stock = bets.place({ userId: "u1", cardId: "stock-nvidia", direction: "up", stake: 10 });
    expect(stock.ok).toBe(false);
    if (!stock.ok) expect(stock.error.code).toBe("stocks_closed");
    const crypto = bets.place({ userId: "u1", cardId: "bitcoin", direction: "up", stake: 10 });
    expect(crypto.ok).toBe(true);
    if (crypto.ok) expect(crypto.bet.gameDay).toBe("2026-11-26");
  });
});

describe("pack day = Paris date, bet closes 24 h later (K1, K4)", () => {
  it.each([
    ["2026-12-07T22:59:59Z", "2026-12-07"], // 23:59:59 Paris (UTC+1)
    ["2026-12-07T23:00:00Z", "2026-12-08"], // midnight Paris
    ["2026-07-06T21:59:59Z", "2026-07-06"], // 23:59:59 Paris (UTC+2)
    ["2026-07-06T22:00:00Z", "2026-07-07"],
  ])("%s is pack day %s", (t, day) => {
    expect(packDayAt(Date.parse(t)).day).toBe(day);
  });

  it("Paris DST switch days last 23 h and 25 h", () => {
    const spring = packDayAt(Date.parse("2026-03-29T12:00:00Z"));
    const autumn = packDayAt(Date.parse("2026-10-25T12:00:00Z"));
    expect((spring.endsAt - spring.startsAt) / 3_600_000).toBe(23);
    expect((autumn.endsAt - autumn.startsAt) / 3_600_000).toBe(25);
  });

  it("weekends and NYSE holidays are Crypto Days; an early close is a stock day", () => {
    expect(packDayAt(Date.parse("2026-12-12T10:00:00Z")).kind).toBe("crypto_day");
    expect(packDayAt(Date.parse("2026-11-26T10:00:00Z")).reason).toContain("Thanksgiving");
    expect(packDayAt(Date.parse("2026-11-27T10:00:00Z")).kind).toBe("stock_day");
    // Friday 23:30 Paris is still Friday (stocks on); 00:30 Paris is Saturday (stocks off)
    expect(packDayAt(Date.parse("2026-12-11T22:30:00Z")).kind).toBe("stock_day");
    expect(packDayAt(Date.parse("2026-12-11T23:30:00Z")).kind).toBe("crypto_day");
  });

  it("a bet closes exactly 24 real hours later, even across the Paris DST switch", async () => {
    const at = Date.parse("2026-03-28T12:00:00Z");
    const env = makeEnv({ at, handler: retimed(at - 5_000) });
    await env.cache.poll();
    const r = new BetService(env.db, env.cache, env.clock).place({ userId: "u", cardId: "bitcoin", direction: "down", stake: 5 });
    expect(r.ok && r.bet.closeAt - r.bet.placedAt).toBe(86_400_000);
    expect(r.ok && r.bet.gameDay).toBe("2026-03-28");
  });

  it("the daily budget resets at Paris midnight, not at UTC midnight", async () => {
    const at = Date.parse("2026-12-08T22:59:00Z"); // 23:59 Paris
    const env = makeEnv({ at, handler: retimed(at - 5_000) });
    await env.cache.poll();
    const bets = new BetService(env.db, env.cache, env.clock);
    expect(bets.place({ userId: "u", cardId: "bitcoin", direction: "up", stake: 25 }).ok).toBe(true);
    expect(bets.place({ userId: "u", cardId: "ethereum", direction: "up", stake: 25 }).ok).toBe(true);
    const over = bets.place({ userId: "u", cardId: "solana", direction: "up", stake: 1 });
    expect(!over.ok && over.error.code).toBe("daily_budget_exceeded");
    env.clock.set("2026-12-08T23:00:10Z"); // 00:00:10 Paris, new pack day
    await env.cache.poll();
    const next = bets.place({ userId: "u", cardId: "bitcoin", direction: "down", stake: 25 });
    expect(next.ok && next.bet.gameDay).toBe("2026-12-09");
  });

  it("K4: for every instant t, startsAt <= t < endsAt and day = Paris date", () => {
    fc.assert(
      fc.property(fc.integer({ min: Date.UTC(2026, 0, 2), max: Date.UTC(2028, 11, 30) }), (t) => {
        const p = packDayAt(t);
        return p.startsAt <= t && t < p.endsAt && p.day === localDate(t, "Europe/Paris");
      }),
      { numRuns: 5000 },
    );
  });
});

describe("fail-closed outside the versioned calendar (K3)", () => {
  it("2029 and 2025 throw instead of guessing", () => {
    expect(() => session("2029-01-02")).toThrow(CalendarOutOfRangeError);
    expect(() => session("2025-12-31")).toThrow(CalendarOutOfRangeError);
    expect(() => packDayAt(Date.parse("2029-06-01T12:00:00Z"))).toThrow(CalendarOutOfRangeError);
  });
});
