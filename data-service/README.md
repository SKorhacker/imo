# IMO · data-service (bloc 4: foundations + data)

The game server's price cache, frozen-price bets that close 24 h later, nervosity of every card, Crypto Day calendar, and Solana anchoring.
Players read this service, never CoinGecko. **Data by CoinGecko API.**

```bash
npm install
cp .env.example .env          # COINGECKO_API_KEY=… (Analyst/Pro key: COINGECKO_PLAN=pro)
npm run capture               # once: records real CoinGecko responses + 30 days of history into fixtures/
npm test                      # 75 tests: invariants, 429/500/timeout, stale cache, double click, DST, holidays, replay, Postgres, Solana anchoring
npm start                     # API on :8787 (polls CoinGecko every 20 s)
```

Proofs: `npm run compare` (cache vs live API), `npm run load` (k6, 10 then 1,000 players), `npm run verify` (verify.sql on the database), `npx tsx scripts/e2e-devnet.ts` (full loop on Solana devnet with 1-minute bets). Outputs are in `reports/` — see `solana-e2e.md` and `solana-live-bet.txt` for real devnet transactions.
Contract for Kevin and Adam: [`src/types/contract.ts`](src/types/contract.ts). Invariants: [`INVARIANTS.md`](INVARIANTS.md). Assumptions and verified facts: [`ASSUMPTIONS.md`](ASSUMPTIONS.md).

## How it works

- **Cache.** One poll every 20 s (CoinGecko's CDN caches 20 s; polling faster re-reads the same answer): a single `/simple/price` call for the 66 listed cards (ids ≤ 500 per call) plus one `/onchain/.../token_price` call for the 30 Solana meme pools. Single-flight. On a 429 it waits for `Retry-After`, or backs off 60 s → 5 min. Every distinct value goes into `price_ticks`, an **append-only** journal. Restarting while CoinGecko is down serves the last known prices. A jump of more than e^0.4 is kept only after a newer CoinGecko value confirms it.
- **Freshness.** A card's age = now − CoinGecko's `last_updated_at`. Beyond 60 s the card is `stale` (CoinGecko itself updates about every 30 s, measured): its price is still shown, greyed out, and bets on it are suspended. A card that has never been priced is `excluded`.
- **Frozen price.** `POST /v1/bets` runs one IMMEDIATE transaction: one bet per (user, card, day), stake 1–25, ≤ 50 per day. The bet points to the journal row and copies it. Triggers make it immutable. A repeated identical click returns `200` with the same bet. `scripts/verify.sql` proves that no bet has a price newer than its timestamp.
- **Solana (devnet).** Every 30 s, the bets not yet anchored form a Merkle tree, and its root goes into one Memo-program transaction (`imo:v1:bets:<n>:<root>`) paid by the server (players have no SOL). 30 s after a bet's 24 h are over, its close price is fixed and anchored the same way (`imo:v1:settle:<n>:<root>`). `GET /v1/bets/:id/proof` and `/v1/bets/:id/settlement` return the proof and the Explorer link. `npx tsx scripts/verify-anchor.ts <betId> <api>` checks everything **without trusting our server**: commitment recomputed from the bet → proof → root read on Solana. Unlike a bet stored only in our database, nobody can change it after the fact, including us.
- **Close.** A bet closes **24 h after it is placed** (`BET_DURATION_MS`; a few minutes on a demo server). Its close price is the last journal value ≤ closeAt; a stale close means a refund. One bet per card and a budget of 50 per **pack day** = Paris date (reset at midnight, 23 h/25 h days handled). A weekend or an NYSE holiday (versioned calendar 2026–2028, fail-closed) is a Crypto Day: no stocks.

## CoinGecko API budget (key: 500 req/min, 500,000 calls/month)

| Use | Formula | Per day | Per 30 days |
|---|---|---:|---:|
| Price poll | 2 calls × 86,400 s / 20 s | 8,640 | 259,200 |
| Nervosity (weekly) | 96 cards × 1 call / 7 days | ~14 | ~415 |
| Fixture capture (once) | measured: 116 calls | – | 116 |
| **Total** | | **~8,655** | **~259,700 (52 % of quota)** |

The cost doesn't depend on the number of players: measured at 10 and at 1,000 players (`reports/load.md`). Peak rate: 6 calls/min, i.e. 1.2 % of the 500 req/min. Until the key expires (31/12): 25 days × 8,655 ≈ 216k calls. With no key, set `POLL_INTERVAL_MS` from the formula above.

## Nervosity (σ, used for leverage = rarity / σ)

```
r_i = ln(P_i / P_{i−1}) / √Δ_i      daily closes at 00:00 UTC, Δ_i = days between two closes (√2 across a data hole)
σ   = √( Σ (r_i − r̄)² / (n − 1) )   over 30 days, n ≥ 20 (stocks: n ≥ 15, NYSE sessions only), clamped to [0.5 %, 20 %]
```

Hand-worked example: closes 100 → 110 → 99 → 100 give r = (+0.0953, −0.1054, +0.0101), r̄ = 0, Σr² = 0.02029, σ = √(0.02029 / 2) = **10.07 %**.

Real values on 06/12/2026 (`fixtures/history`, `tests/volatility.test.ts`):

| Card | n returns | σ per day | Status |
|---|---:|---:|---|
| BTC (`bitcoin`) | 30 | 3.77 % | ok |
| NVDA (`nvidia-bstocks`) | 20 (NYSE sessions) | 7.67 % | ok (volatile month: −10.6 % on 4 Dec, same on xStocks and Ondo) |
| WARREN (Solana pool, 4 days of history) | 4 | 10.22 % | fallback: median of the sol-memes album |

Out of 96 cards: 72 `ok`, 7 `clamped_max`, 17 `fallback_album`.

## Layout

```
src/coingecko  client (simple/price, onchain token_price, market_chart, ohlcv), error classification, call counter
src/cache      poller + in-memory cache + journal + freshness + close price
src/bets       atomic frozen-price bet, commitment for Solana
src/anchor     Merkle tree + Memo-program anchoring of bets and their close prices (devnet)
src/volatility σ over 30 days, data holes, NYSE sessions, clamps, fallbacks, weekly job
src/calendar   versioned nyse.json, Paris pack day, Crypto Days, NYSE session (stock nervosity)
src/api        Fastify, /v1/*; main.ts = boot
src/db         schema.sql (SQLite + Postgres), dialect guards
src/design     tokens.css (colours + pixel font)
scripts        capture-fixtures, compare-live, load-run, verify.sql, verify-anchor
Dockerfile, docker-compose.yml  deploy (secrets in ./secrets, never committed)
load/k6.js     load test, criterion = CoinGecko calls constant
```
