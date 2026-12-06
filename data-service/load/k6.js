// Load test: N players hammer the API; pass criterion = CoinGecko calls do NOT grow with traffic.
//   k6 run -e BASE=http://localhost:8787 -e VUS=1000 -e DURATION=60s load/k6.js
// (or `npm run load`, which runs 10 VUs then 1,000 VUs on a fresh server and writes reports/load.md)
import http from "k6/http";
import { check, sleep } from "k6";
import { Counter } from "k6/metrics";

const BASE = __ENV.BASE || "http://localhost:8787";
const VUS = Number(__ENV.VUS || 1000);
const DURATION = __ENV.DURATION || "60s";
const POLL_S = Number(__ENV.POLL_S || 20);
const CALLS_PER_POLL = Number(__ENV.CALLS_PER_POLL || 2);

const cgCalls = new Counter("coingecko_calls_during_test");
const durationS = Number(DURATION.replace("s", "")) + 10;
// a poll may straddle each edge of the window: +1 poll of slack
const maxCalls = (Math.ceil(durationS / POLL_S) + 1) * CALLS_PER_POLL;

export const options = {
  // players arrive over 10 s (a real launch is not 1,000 TCP handshakes in the same millisecond), then stay for DURATION
  scenarios: { players: { executor: "ramping-vus", startVUs: 0, stages: [{ duration: "10s", target: VUS }, { duration: DURATION, target: VUS }] } },
  thresholds: {
    http_req_failed: ["rate<0.01"],
    "http_req_duration{route:prices}": ["p(95)<250"],
    "http_req_duration{route:bet}": ["p(95)<250"],
    coingecko_calls_during_test: [`count<=${maxCalls}`],
  },
  summaryTrendStats: ["avg", "med", "p(95)", "p(99)", "max"],
};

export function setup() {
  const h = http.get(`${BASE}/v1/health`).json();
  const prices = http.get(`${BASE}/v1/prices`).json();
  const bettable = prices.cards.filter((c) => c.bettable).map((c) => c.cardId);
  if (!bettable.length) throw new Error("no bettable card: is the poller running?");
  return { callsBefore: h.cg.calls, bettable };
}

export default function (data) {
  const r = http.get(`${BASE}/v1/prices`, { tags: { route: "prices" } });
  check(r, { "prices 200": (x) => x.status === 200, "attribution shown": (x) => x.status === 200 && x.json("attribution") === "Data by CoinGecko API" });
  if (Math.random() < 0.25) {
    const cardId = data.bettable[Math.floor(Math.random() * data.bettable.length)];
    const b = http.post(`${BASE}/v1/bets`, JSON.stringify({ userId: `vu${__VU}`, cardId, direction: Math.random() < 0.5 ? "up" : "down", stake: 10 }), {
      headers: { "content-type": "application/json" },
      tags: { route: "bet" },
      // 409 (already bet / budget) and 503 (stale card) are correct business answers, not failures
      responseCallback: http.expectedStatuses(200, 201, 409, 503),
    });
    check(b, { "bet answered": (x) => [200, 201, 409, 503].includes(x.status) });
  }
  sleep(0.5 + Math.random());
}

export function teardown(data) {
  const h = http.get(`${BASE}/v1/health`).json();
  cgCalls.add(h.cg.calls - data.callsBefore);
  console.log(`CoinGecko calls during the test: ${h.cg.calls - data.callsBefore} (max allowed ${maxCalls}, independent of VUs)`);
}
