# Invariants (written before the code)

Each line names the test that enforces it. If a test is missing, the invariant isn't proven.

## Price journal (`price_ticks`)
- **P1** Append-only. Any UPDATE or DELETE fails at the database level. Proof: `tests/invariants.test.ts`, `tests/schema-postgres.test.ts`.
- **P2** `source_ts <= observed_at`. We never store a price that CoinGecko says is newer than our receipt time. Ticks dated in the future are clamped to `observed_at` and flagged `skew`. Proof: property test in `tests/invariants.test.ts`.
- **P3** `price_usd` is finite and > 0. Proof: same file.
- **P4** A single CoinGecko value (same card, same `source_ts`) is stored at most once. Proof: unique index plus `tests/replay.test.ts`.

## Cache
- **C1** Players never trigger a CoinGecko call. The number of calls depends only on elapsed time and the poll interval, never on traffic. Proof: `tests/stale-cache.test.ts` (1,000 reads, 0 calls) and `load/k6.js` (calls identical at 10 and 1,000 VUs).
- **C2** At most one CoinGecko request is in flight at any time (single-flight). Proof: `tests/coingecko-errors.test.ts`.
- **C3** When CoinGecko fails, the cache keeps serving the last known prices and marks them stale. A restart reloads them from the journal. Proof: `tests/coingecko-errors.test.ts`, `tests/stale-cache.test.ts`.
- **C4** A card missing from the CoinGecko response is `excluded`. It is never priced at 0 and never gets a made-up price. Proof: `tests/replay.test.ts`.
- **C5** A suspect jump (|ln(p/prev)| > 0.4) is accepted only once two consecutive polls confirm it. Proof: `tests/replay.test.ts`.

## Bets
- **B1** At most one bet per (user, card, pack day). The pack day is the Paris date. Proof: unique index plus 50 parallel requests in `tests/concurrency.test.ts`.
- **B2** The frozen price is an existing journal row, observed at or before the bet: `tick.observed_at <= bet.placed_at` and `tick.source_ts <= bet.placed_at`. Proof: `scripts/verify.sql` and a property test.
- **B3** The frozen fields (price, tick, direction, stake, placed_at) are immutable. Proof: trigger plus `tests/invariants.test.ts`.
- **B4** No bet is accepted on a stale price (age > STALE_AFTER_MS), on a card excluded that day, or on a stock during a Crypto Day. Every bet closes exactly `placedAt + 24 h`. Proof: `tests/stale-cache.test.ts`, `tests/calendar.test.ts`.
- **B5** For a user on a given pack day, the sum of stakes is ≤ 50 and each stake is in [1, 25], even with parallel clicks on several cards. The budget resets at Paris midnight. Proof: `tests/concurrency.test.ts`, `tests/calendar.test.ts`.

## Nervosity
- **V1** σ is the sample standard deviation (n−1) of the daily log returns over the last 30 days. Each return is normalised by √Δdays when there is a gap. Proof: `tests/volatility.test.ts`, checked against a hand-computed example.
- **V2** σ ∈ [SIGMA_MIN, SIGMA_MAX], always. Proof: property test.
- **V3** With fewer than 20 usable returns (15 for a stock), we use the album median, or SIGMA_MAX if there is none. The more conservative value means lower leverage. Proof: `tests/volatility.test.ts`.
- **V4** For a stock, only closes that follow an NYSE session count. Flat weekends of tokenized stocks would otherwise understate σ. Proof: same file.

## Calendar
- **K1** A bet closes 24 real hours after it is placed (86,400,000 ms, also across a DST switch). Its close price is the last journal value observed ≤ closeAt. Proof: `tests/calendar.test.ts`, `tests/replay.test.ts` (2,020 closes checked against the recording).
- **K2** A pack day (Paris date) that is a weekend or an NYSE holiday is a Crypto Day: stocks can't be bet. The NYSE close (16:00 New York, 13:00 on early closes, through tzdata) is still used to pick stock closes for nervosity. Proof: same file.
- **K3** A date outside the versioned calendar throws (fail-closed). We never guess a holiday. Proof: same file.
- **K4** For every instant t, `packDayAt(t)` is unique and `startsAt ≤ t < endsAt` (Paris midnights, 23 h/25 h on DST days). Proof: property test.
- **K5** No settlement uses a price dated or received after the bet's closeAt. Proof: `scripts/verify.sql`.

## Solana anchoring (added 06/12)
- **S1** Every bet ends up in exactly one Merkle batch whose root is in a confirmed Memo transaction. Until then, `/v1/bets/:id/proof` answers `pending`. Proof: `tests/anchor.test.ts`.
- **S2** A bet can be verified from public data only: commitment recomputed from its fields → Merkle proof → root read from the transaction on Solana. Proof: `scripts/verify-anchor.ts` (independent), `tests/anchor.test.ts`.
- **S3** An RPC failure writes nothing and loses no bet: the same bets go out in the next batch. anchors and bet_anchors are append-only. Proof: same test.
- **S4** Once its 24 h are over (+30 s), each bet's close price is fixed exactly once (`settlements`, append-only) and anchored (`imo:v1:settle:<n>:<root>`), rebuildable from `GET /v1/bets/:id/settlement`. Stale closes are anchored too, so refunds are verifiable. Proof: `tests/anchor.test.ts`.
