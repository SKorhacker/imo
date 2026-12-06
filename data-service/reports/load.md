# Load test — 2026-12-06T16:03:21.254Z

Server: `src/api/main.ts` on this machine (darwin/arm64, Node v22.23.1), real CoinGecko key, poll every 20 s (2 calls/poll), SQLite WAL.
Each player: GET /v1/prices, 25 % of iterations also POST /v1/bets, think time 0.5–1.5 s. Ramp 10 s, then 60 s at full load (70 s window).

| players (VUs) | requests | req/s | prices p95 ms | prices p99 ms | bet p95 ms | errors | CoinGecko calls |
|---:|---:|---:|---:|---:|---:|---:|---:|
| 10 | 819 | 11 | 2.4 | 4.1 | 2.7 | 0.00 % | **8** |
| 1000 | 81544 | 1142 | 1.8 | 28.8 | 1.5 | 0.00 % | **6** |

**Criterion:** CoinGecko calls during the 70 s window are 8 vs 6 at 10 vs 1000 players → constant ✅ (traffic ×100, calls unchanged; ±2 = one poll straddling the window edge).
Poller over the whole session: 114 calls, by status {"200":114}.

Data by CoinGecko API
