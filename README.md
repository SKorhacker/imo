# STONKS

**Open packs. Burn the rekt. Collect the moon.**

A free-to-play collectible card game where every card is a real market asset: crypto blue chips, tokenized stocks, gold, AI tokens and the Solana long tail. Built for the Superteam × CoinGecko "Long Tail" hackathon (Consumer track).

This is the **interface MVP**. The game loop, animation and feel are complete. Market data comes from a frozen Season 1 snapshot of the CoinGecko API, with prices animated by a mock ticker, and the on-chain layer sits behind service interfaces.

Not financial advice. It's a card game.

## Run it

```bash
npm install
cp .env.example .env.local   # optional: add a CoinGecko key for /api/prices
npm run dev                  # http://localhost:3000
```

- `/?demo=1` turns on demo mode for recording: boosted odds, a 15 s pack timer, wilder price moves, a "+2,000 $STONK" button in the Shop and "End the week now" in the League. `/?demo=0` turns it off.
- Mobile first at 390 px. On desktop the app sits in a phone-width column over an animated backdrop.

## The loop

1. **A free pack every 10 minutes**, stacking up to 15. A ring counts down to the next one.
2. **Pack opening:**
   - **Anticipation:** the pack glows in the colour of the best card inside.
   - **Tear:** a swipe tear follows your finger.
   - **Burst:** the pack bursts into foil and the cards fan out.
   - **Reveal:** tap to flip. Epic and Legendary cards leave the grid for a spotlight: a tease, a 360° spin, rays, fanfare and confetti.
   - **Last card:** the best card is always revealed last.
3. **Your binder moves.** Owned cards follow their asset's price. The home screen leads with *Your binder today*: your biggest mover since you pulled it, and the card you burned that has since mooned ("Rekt.").
4. **The Furnace:**
   - Tap or drag cards into the fire to burn them for **$STONK**.
   - Burning many at once builds a combo from ×1.0 to ×1.5, with rising pitch, screen shake and coins that fly to your balance.
   - HOT cards burn for double.
5. **Spend $STONK** on premium packs (400). There is no screen where money or SOL buys anything.
6. **Around the loop:**
   - a streak, which is at risk after 8 pm;
   - three daily quests with chests;
   - a pity meter that guarantees a Legendary within 40 packs;
   - five albums with silhouettes for missing cards;
   - a weekly league from Bronze to Moon;
   - level-ups that unlock card backs.

## How the CoinGecko API is used

| Endpoint | Why |
|---|---|
| `/coins/categories/list` | Find the real category ids for tokenized stocks, gold, stablecoins, wrapped tokens and liquid-staking tokens, instead of guessing them. |
| `/coins/markets` (top 1,000, 4 × 250) | Card catalog, logos, prices, 24 h and 7 d change, and market-cap rank, which sets rarity: rank 1–20 Legendary, 21–150 Epic, 151–1,000 Rare. |
| `/coins/markets?category=tokenized-stock` (+ `xstocks-ecosystem`, `ondo-tokenized-assets`, `bstocks-ecosystem`) | Tokenized stocks, **grouped by underlying company across issuers** so the album has one NVIDIA card, not four. Preferred shares, pre-IPO tokens and ETFs are excluded. |
| `/coins/markets?category=tokenized-gold` / `tokenized-commodities` | One card per metal (gold, silver, uranium, emeralds), not one per issuer. |
| `/coins/markets?category=stablecoins` / `wrapped-tokens` / `liquid-staking-tokens` | **Excluded from the deck.** A Legendary USDT card never moves, and that's no fun. |
| GeckoTerminal `/networks/solana/trending_pools` and `new_pools` | The Solana long tail as Common cards: liquidity of $5k or more, deduplicated against the top 1,000, logo required, names run through a profanity and scam filter. |
| `/simple/price` (server route `/api/prices`) | Live prices when a key is set. The key stays server-side (`lib/coingecko/client.ts` imports `server-only`). |

- **Season catalog:** `scripts/build_season.ts` freezes the catalog (`lib/catalog/season.json`, 96 cards) so albums have fixed lists while prices keep moving.
- **Data audit:** `scripts/audit.ts` and `scripts/hot_history.py` hold the audit tooling.

## What's mocked, and how Solana plugs in next

Every mock sits behind an interface in `lib/services/index.ts` and is marked `// TODO(onchain)`.

| Interface | MVP mock | Next |
|---|---|---|
| `AuthService` | Local guest | Privy email login with an embedded Solana wallet |
| `PackService` | Seeded PRNG through `lib/packs.ts` | ORAO VRF randomness for verifiable packs; cards minted as compressed NFTs |
| `EconomyService` | Local balance | `$STONK` as a Token-2022 **NonTransferable** mint; a burn is a card burn instruction plus a $STONK mint instruction |
| `LeaderboardService` | 29 seeded demo players, labelled "Demo players" in the UI | Indexed on-chain league points |
| Prices | Deterministic mock ticker around the snapshot (`lib/prices.ts`) | `/api/prices` polling CoinGecko with a key |

> The hackathon requires Solana to be used for real. The MVP mocks it, so at least one live on-chain touchpoint (devnet $STONK mint and burn) is needed before submission.

## Evidence

- `npx tsx scripts/odds-test.ts` runs 100,000 packs per pack type, a chi-square test per slot against the published odds, the pity cap and the onboarding Epic guarantee. All pass.
- `npx tsx scripts/simulate.ts spec` runs a 30-day economy Monte Carlo for four kinds of player. Finding: the spec numbers are generous; a once-a-day player finishes Season 1 in about 19 days. To tune before launch.
- `node scripts/shots.mjs` drives the full flow at 390 px and saves screenshots to `docs/shots/`. It needs a Chromium browser; set `PW_EXE` to its path.
- `docs/phase0/` holds:
  - `rubric.md`: hackathon rules and judging;
  - `teardown.md`: measured reference timings, which set the springs and the per-pack time budget;
  - `design-tooling.md`: the design guideline skills used.

## Stack

Next.js 16 (App Router) · TypeScript · Tailwind 4 · Motion · canvas-confetti · Zustand persisted to IndexedDB · Web Audio sounds synthesised at runtime (original, no sample files) · Fredoka and Nunito via `@fontsource`.

Folders: `app/` routes, `components/game` (pack, card, furnace, celebrations, mascot), `lib/services` (interfaces and mocks), `lib/economy.ts` (every number), `lib/coingecko` (server-only client and catalog rules), `scripts/` (audit, season build, simulation, odds test, screenshots).

Mascot: **Wick**, a bull whose body is a candlestick. Original design, drawn in SVG.
