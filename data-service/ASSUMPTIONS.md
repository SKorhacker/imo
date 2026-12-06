# ASSUMPTIONS — bloc 4 (Pierre)

Each line is either **verified** (official docs or a real API call, with the date) or **assumed** (a choice I made, which can be changed).

## Product decisions to confirm with the team

| # | Assumption | Why | Who decides |
|---|---|---|---|
| A1 | **The bet closes 24 h after it is placed** (Kevin's v2 doc, confirmed by Pierre on 06/12; this replaces the fixed 16:00 NY close). `BET_DURATION_MS` sets it: 24 h in prod, a few minutes on a demo server (that's the "close now" for the video). | One rule in one place (`src/bets`). | Decided 06/12 |
| A2 | **Pack day = Paris date** (reset at Paris midnight): one bet per card and a budget of 50 per pack day. A Crypto Day = a pack day that is a weekend or an NYSE holiday (by its date). | The players are French; the plan says "one pack per day" without giving an hour. If the pack resets at another hour, change `PACK_TZ` / `packDayAt`. | Adam (pack timer) |
| A3 | A stock bet placed on a Friday closes on Saturday at the tokenized price at that moment (CoinGecko keeps pricing xStocks/bStocks/Ondo 24/7). Off-hours prices are thinner. If it's a problem, the option is to refuse stock bets whose 24 h end on a Crypto Day. | Not refusing Friday bets keeps the game simple. | Kevin |
| A4 | Budget of 50 per day, stake from 1 to 25, one bet per (user, card, day), enforced **in the bet transaction**. | Budget numbers from plan v2. Enforcing them elsewhere would let parallel clicks across cards go over 50. | Decided 06/12 (Pierre). Numbers in `src/config.ts` |
| A5 | Close price of a bet = last journal value observed ≤ `closeAt`. If it is older than STALE_AFTER_MS, the close is `stale` and **the stake is refunded**. Fixed and anchored on Solana 30 s after closeAt (`settlements` table). | No fair price, no result. | Decided 06/12, Kevin applies it |
| A6 | `POLL_INTERVAL_MS = 20 s`, `STALE_AFTER_MS = 60 s` (bets suspended beyond that, for every card). | Measured on 06/12: CoinGecko updates prices every ~30 s (age p90 = 30 s) and its CDN caches 20 s (`s-maxage=20`). Polling faster than 20 s buys nothing; 60 s = 30 s CoinGecko + 20 s poll + margin. A single failed poll suspends bets for a few seconds: that's intentional (no bet on an old price). A per-rarity threshold isn't possible here: the bet API doesn't know the rarity of the pulled card. | Pierre (decided 06/12) |
| A7 | σ clamped to [0.5 %, 20 %] per day. At least 20 returns (15 for a stock), otherwise the album median (≥ 3 peers), otherwise 20 %. | A σ that is too low makes the leverage explode. Without history, being conservative means low leverage. | Kevin (leverage) |
| A8 | Bets **and each bet's close price** are anchored on **Solana devnet** with the Memo program, as a Merkle root every 30 s (1 tx per batch, not 1 per bet: devnet RPC limits). Payer = server key, separate from Kevin's $STONK. | Kevin's "to validate" item: "record each bet on Solana with the frozen price". Fairness becomes checkable by anyone. Doesn't touch $STONK/Privy (bloc 2). | Done 06/12 (Pierre) |
| A9 | The 32 Solana meme cards (GeckoTerminal pools) count as "on CoinGecko". They are priced through the CoinGecko onchain endpoint, with the same key and the same poll. | They are in season.json. The rule "absent from CoinGecko = excluded" applies to them too. | Decided 06/12 |
| A10 | Stock cards are linked to their CoinGecko id by **logo URL** (the catalog lost the id). 16/16 matched on 06/12, written to `fixtures/stock-map.json`. | Deterministic and verifiable. | — |
| A11 | Lime `#c6ff3d`, red `#ff3d5a`, violet `#9b5cff`, gold `#ffc21a`, black `#050505`. Silkscreen font until `imo-pixel.woff2` arrives (stonks-da-growth.zip is missing from the repo). | The plan names the colours, not the hex values. The v2 lime replaces the v1 app's green (`--up #2be38a`). | Kept (06/12); Adam swaps in the house font |
| A13 | The Next app reads this service through `lib/imo-data.ts` (typed client, URL in `IMO_DATA_URL`). Screen wiring = Adam. Demo hosting: Pierre's VPS (continuous poller + SQLite, not suited to Vercel serverless). | One single source of prices. | Decided 06/12; VPS deploy not done yet |
| A14 | A public deploy sets `API_WRITE_TOKEN`: only the Next server (which knows it) can POST bets. There is no real player auth until Privy (Kevin): the userId is declared by the app server. | Otherwise anyone could bet in someone else's name and spend the anchoring SOL. | Done 06/12 |
| A12 | NYSE calendar for 2026–2028 only. Outside that range everything fails (fail-closed). An exceptional closure (national mourning) requires a new version of `nyse.json`. | Better to refuse a bet than guess a holiday. | — |

## Risk I am flagging (not fixed, by design)

**Latency arbitrage (reduced, not removed).** The frozen price lags the market by CoinGecko's own cadence (~30 s) plus at most one poll (20 s). Worst case just before the next poll (`reports/compare-live.md`): with a 30 s poll **p95 16 bp, max 34 bp**; with the 20 s poll **p95 12 bp, max 18 bp**. At ×133 (Legendary), 12 bp is still about 16 % of the stake. Applied on 06/12: poll 30 → 20 s and bets refused beyond 60 s. The rest comes from CoinGecko itself and can't be reduced by polling. The only full fix is still open:
- **"Next tick fill"**: freeze the first price received **after** the click. That removes the edge, but contradicts the "price ≤ timestamp" rule checked by `verify.sql`, so it's a team decision.

## CoinGecko — verified in the docs (docs.coingecko.com, read 06/12/2026)

- `/simple/price`: `ids`, `vs_currencies`, `include_24hr_change`, `include_last_updated_at`, `precision`. **Max 515 ids per request** (I use ≤ 500). `last_updated_at` = "Last updated timestamp in UNIX seconds".
- `/coins/{id}/market_chart`: `vs_currency`, `days`, `interval` (`daily`|`hourly`; `5m`/`1m` Enterprise), `precision`. Daily = **00:00 UTC**. "Values may be revised for up to 2 days". "The last completed UTC day is available after 00:35 UTC". Paid plans have full history (Basic is limited to 2 years).
- Errors: 400, 401, 403, 408, 429, 500, 503, 1020, plus codes 10002, 10005, 10010, 10011, 10014. "Failed requests (4xx, 5xx) do **not** consume credits, but still count toward your per-minute rate limit."
- Auth: `https://pro-api.coingecko.com/api/v3/` + header `x-cg-pro-api-key`; demo `https://api.coingecko.com/api/v3` + `x-cg-demo-api-key`. The key goes in the header, never in the URL (enforced by a test).
- Attribution: "Data provided by CoinGecko" / "Powered by CoinGecko API", visible and close to the data, no partnership claim. The hackathon requires the exact wording "Data by CoinGecko API", which is in every response (`attribution` field and `x-data-attribution` header).

## CoinGecko — verified by real calls (key provided on 06/12/2026)

- `/key`: **500 req/min, 500,000 calls/month** (`plan: "Other"`, hackathon key). Response header `cache-control: s-maxage=20`, so the CDN cache is 20 s.
- `market_chart?interval=daily` **adds a final "now" point** (e.g. 15:34 UTC after the 00:00 points). That point is dropped from σ.
- `/onchain/simple/networks/solana/token_price/{addrs}` returns prices **as strings** and **no timestamp**: `source_ts = observed_at` for these cards.
- `/onchain/networks/solana/pools/{pool}/ohlcv/day` returns `[ts, o, h, l, c, v]`, newest first. 17 meme pools have < 20 days of history and fall back to the album median.
- Real error bodies: 404 `{"error":"coin not found"}`, 400 `Invalid value for days parameter`.
- **Real stale case:** `sandisk-corporation-xstock`'s `last_updated_at` was 7.5 h old at the time of the call. It is correctly `stale`, with bets refused (test `stale-cache.test.ts`).
- NVDA token σ = 7.67 %/day. That looks high but is real: bStocks, xStocks and Ondo all show the same moves (e.g. −10.6 % on 04/12).

## CoinGecko — assumed (not documented)

- **Retry-After** on 429: not documented. I use it if present, otherwise exponential backoff (60 s → 5 min).
- **Max addresses for the onchain endpoint**: not documented. I use 30 per call.
- **Update frequency**: the doc fields are empty. Observed age about 10 s on the majors.
- The "wrong root URL" error (10010) could not be recorded as a fixture: the demo root answered from the CDN cache. The test uses the body observed by curl on 06/12.
- Demo plan monthly cap: not verified (the doc gives 100 calls/min only). Not needed with the current key.

## NYSE — verified

https://www.nyse.com/markets/hours-calendars, read 06/12/2026: holidays and early closes for 2026, 2027 and 2028, copied into `src/calendar/nyse.json` (version `nyse-2026-2028.v1`). Time zone conversion uses the IANA tzdata bundled with Node 22 (full ICU).
