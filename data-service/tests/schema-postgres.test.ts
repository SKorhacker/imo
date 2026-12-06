// The same schema.sql on real PostgreSQL (PGlite = Postgres 16 compiled to WASM), plus guards.pg.sql.
import { describe, it, expect } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const sql = (f: string) => readFileSync(resolve(import.meta.dirname, "../src/db", f), "utf8");
const verify = readFileSync(resolve(import.meta.dirname, "../scripts/verify.sql"), "utf8");

describe("schema.sql is Postgres-compatible", () => {
  it("applies, enforces CHECK/UNIQUE/FK, guards block UPDATE/DELETE, verify.sql runs", async () => {
    const pg = new PGlite();
    await pg.exec(sql("schema.sql"));
    await pg.exec(sql("guards.pg.sql"));
    const v = (await pg.query<{ server_version: string }>("SHOW server_version")).rows[0]!.server_version;
    await pg.exec(`
      INSERT INTO polls VALUES (1000, 1000, 1001, 'ok', 2, 1, NULL);
      INSERT INTO price_ticks VALUES ('bitcoin', 900, 1000, 46712.5, -1.2, 'coin', '', 1000);
      INSERT INTO bets VALUES ('b1', 'u1', 'bitcoin', '2026-12-07', 'up', 10, 1500, 900, 46712.5, 1000, 9000, 'c');`);
    await expect(pg.exec("UPDATE price_ticks SET price_usd = 1")).rejects.toThrow(/append-only|immutable/);
    await expect(pg.exec("DELETE FROM bets")).rejects.toThrow(/immutable|append-only/);
    await expect(pg.exec("INSERT INTO bets VALUES ('b2', 'u1', 'bitcoin', '2026-12-07', 'down', 5, 1600, 900, 46712.5, 1000, 9000, 'c')")).rejects.toThrow(/unique|duplicate/i);
    await expect(pg.exec("INSERT INTO bets VALUES ('b3', 'u2', 'bitcoin', '2026-12-07', 'up', 26, 1600, 900, 46712.5, 1000, 9000, 'c')")).rejects.toThrow(/check/i);
    await expect(pg.exec("INSERT INTO bets VALUES ('b4', 'u3', 'bitcoin', '2026-12-07', 'up', 5, 1600, 777, 46712.5, 1000, 9000, 'c')")).rejects.toThrow(/foreign key/i);
    await expect(pg.exec("INSERT INTO price_ticks VALUES ('eth', 2000, 1000, 1, NULL, 'coin', '', 1000)")).rejects.toThrow(/check/i);
    for (const stmt of verify.split(";").map((s) => s.replace(/--.*$/gm, "").trim()).filter((s) => /^select/i.test(s))) {
      const row = (await pg.query<{ check_name: string; violations: number }>(stmt)).rows[0]!;
      expect(Number(row.violations), row.check_name).toBe(0);
    }
    console.log(`PostgreSQL ${v}: schema + guards + verify.sql OK`);
    await pg.close();
  });
});
