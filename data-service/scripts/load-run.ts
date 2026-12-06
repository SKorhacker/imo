// External proof #2: same 60 s load at 10 and at 1,000 players on a real server polling real CoinGecko.
//   npm run load   → reports/load.md + reports/k6-<vus>.json
import { spawn, execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync, readFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const PORT = 8799;
const BASE = `http://127.0.0.1:${PORT}`;
const root = resolve(import.meta.dirname, "..");
const reports = resolve(root, "reports");
mkdirSync(reports, { recursive: true });
const dbPath = join(mkdtempSync(join(tmpdir(), "imo-load-")), "load.db");

const server = spawn("npx", ["tsx", "src/api/main.ts"], { cwd: root, env: { ...process.env, PORT: String(PORT), DB_PATH: dbPath }, stdio: ["ignore", "inherit", "inherit"] });
const get = async (p: string) => (await fetch(BASE + p)).json() as Promise<any>;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

try {
  for (let i = 0; ; i++) {
    try {
      const v = await get("/v1/volatility");
      if (v.cards.length >= 90) break; // boot-time nervosity job finished (≈100 history calls, once a week)
    } catch {}
    if (i > 120) throw new Error("server did not become ready");
    await wait(1000);
  }
  const runs: { vus: number; calls: number; summary: any }[] = [];
  for (const vus of [10, 1000]) {
    const before = (await get("/v1/health")).cg.calls;
    const out = join(reports, `k6-${vus}.json`);
    try {
      execFileSync("k6", ["run", "-q", "-e", `BASE=${BASE}`, "-e", `VUS=${vus}`, "-e", "DURATION=60s", "--summary-export", out, "load/k6.js"], { cwd: root, stdio: "inherit" });
    } catch {
      console.error(`k6 thresholds failed at ${vus} VUs (see ${out})`);
    }
    runs.push({ vus, calls: (await get("/v1/health")).cg.calls - before, summary: JSON.parse(readFileSync(out, "utf8")) });
  }
  const health = await get("/v1/health");
  const m = (s: any, k: string) => s.metrics[k] ?? {};
  const row = (r: (typeof runs)[number]) => {
    const p = m(r.summary, "http_req_duration{route:prices}");
    const b = m(r.summary, "http_req_duration{route:bet}");
    const reqs = m(r.summary, "http_reqs");
    return `| ${r.vus} | ${reqs.count} | ${reqs.rate?.toFixed(0)} | ${p["p(95)"]?.toFixed(1)} | ${p["p(99)"]?.toFixed(1)} | ${b["p(95)"]?.toFixed(1)} | ${(m(r.summary, "http_req_failed").value * 100).toFixed(2)} % | **${r.calls}** |`;
  };
  const md = [
    `# Load test — ${new Date().toISOString()}`,
    ``,
    `Server: \`src/api/main.ts\` on this machine (${process.platform}/${process.arch}, Node ${process.version}), real CoinGecko key, poll every 20 s (2 calls/poll), SQLite WAL.`,
    `Each player: GET /v1/prices, 25 % of iterations also POST /v1/bets, think time 0.5–1.5 s. Ramp 10 s, then 60 s at full load (70 s window).`,
    ``,
    `| players (VUs) | requests | req/s | prices p95 ms | prices p99 ms | bet p95 ms | errors | CoinGecko calls |`,
    `|---:|---:|---:|---:|---:|---:|---:|---:|`,
    ...runs.map(row),
    ``,
    `**Criterion:** CoinGecko calls during the 70 s window are ${runs.map((r) => r.calls).join(" vs ")} at ${runs.map((r) => r.vus).join(" vs ")} players → ${runs[0]!.calls === runs[1]!.calls || Math.abs(runs[0]!.calls - runs[1]!.calls) <= 2 ? "constant ✅ (traffic ×100, calls unchanged; ±2 = one poll straddling the window edge)" : "NOT constant ❌"}.`,
    `Poller over the whole session: ${health.cg.calls} calls, by status ${JSON.stringify(health.cg.byStatus)}.`,
    ``,
    `Data by CoinGecko API`,
  ].join("\n");
  writeFileSync(join(reports, "load.md"), md + "\n");
  console.log(md);
  const verifyOut = execFileSync("sqlite3", ["-header", "-column", dbPath], { input: readFileSync(resolve(root, "scripts/verify.sql")) }).toString();
  const bets = execFileSync("sqlite3", [dbPath, "SELECT COUNT(*) || ' bets, ' || COUNT(DISTINCT user_id) || ' players' FROM bets"]).toString().trim();
  writeFileSync(join(reports, "verify-load-db.txt"), `verify.sql on the load-test database (${bets})\n\n${verifyOut}`);
  console.log(verifyOut);
  writeFileSync(join(reports, "load-db-path.txt"), dbPath + "\n");
} finally {
  server.kill("SIGTERM");
}
