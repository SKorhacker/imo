# Phase 0.4 — Judging rubric (Long Tail, Consumer Apps track)

Researched 2 Dec 2026. Every claim below is sourced; nothing is inferred unless marked "inference".

## Official rules (sourced)

Sources:
- Track listing: https://superteam.fun/earn/listing/long-tail-consumer-apps-with-coingecko-data/
- Hackathon page: https://superteam.fun/earn/hackathon/long-tail/
- Builder Kit: https://faint-thicket-5vqq.here.now/
- Attribution guide: https://brand.coingecko.com/resources/attribution-guide
- API terms: https://www.coingecko.com/en/api_terms
- Licensing FAQ: https://support.coingecko.com/articles/1043089972-what-are-the-differences-between-commercial-and-custom-licenses

**Timeline.** Build window 1–15 Dec 2026; submit on Superteam Earn before 15 Dec, 23:59 UTC. Winners announced 22 Dec 2026. 21 submissions in the Consumer track at time of reading.

**Prizes (Consumer track, $27.31k total value).**
| Place | USDC | API plan (1 yr) |
|---|---|---|
| 1st | $3,000 | Lite ($5,988) |
| 2nd | $2,000 | Lite |
| 3rd | $1,250 | Lite |
| 4th | — | Analyst ($1,548) |
| 5th | — | Analyst |
Places can go unawarded if no project meets the bar. Four tracks in total (Consumer, AI Agents, Analytics/Data/Media, Trading), 20 winners overall.

**What judges look for (no weights are published).**
1. Usefulness: a real problem for a specific user. "Would someone use it next week?"
2. Coingecko data at work: the data drives the product, and it's used well.
3. Execution: works end to end; a judge can run it from the README.
4. Solana integration: meaningful use of Solana (onchain data, wallets, payments, programs, Actions or Blinks).
5. Design and demo: clear UX and a clear 3-minute story.
Track lens: **"could someone new to crypto use it without help?"**

**Eligibility (hard rules).**
- Built during the hackathon (from 1 Dec).
- One project, one track.
- Coingecko API data must be a core part of the product.
- **The project must use Solana**: Solana onchain data, or a user connects a Solana wallet, signs a transaction, pays, or uses a Solana program.
- Never commit API keys. **Leaked keys or fabricated results** remove the entry.

**Deliverables.**
- Live app or demo link.
- Public GitHub repo.
- Demo video ≤ 3 min (YouTube, Loom or X), public by link.
- README with: setup steps, `.env.example` (no real keys), "How Coingecko API is used", "How Solana is used", 2–4 screenshots or GIFs.
- Coingecko data attributed wherever shown.

**Not considered for prizes.** Slides/mock-ups/concept video without a working build; projects that mention Coingecko without meaningful API use; a Builder Kit recipe with a new skin; leaked keys, fabricated results, multi-track entries.

**API access.** Free Analyst key (500k calls, 500 RPM, WebSocket streaming, exclusive endpoints such as onchain megafilter) via the access form, **claim by 12 Dec 23:59 UTC**, valid until 31 Dec. Pro base URL `https://pro-api.coingecko.com/api/v3`, header `x-cg-pro-api-key`. Key may not be shared or published. Claude Code setup: `npx skills add coingecko/skills -g -y`, `claude mcp add --transport http coingecko https://mcp.pro-api.coingecko.com/mcp`, `claude mcp add --transport http coingecko-docs https://docs.coingecko.com/mcp`.

**Attribution.**
- Hackathon wording: "Data by Coingecko API" wherever data appears (Builder Kit).
- Brand guide: market data → "Data provided by Coingecko" / "Powered by Coingecko API", Coingecko logo linked to coingecko.com or coingecko.com/en/api. Onchain (pool) data → "On-chain data provided by GeckoTerminal" / "Powered by GeckoTerminal", GeckoTerminal logo linked. Official logos from the Brand Kit, unmodified; placed close to the data; optional UTM `?utm_source=stonks&utm_medium=referral`.
- API terms: "Powered by Coingecko" legible, ≥ 10 px font.
- Compact UI (small charts, cards): a small linked logo + tooltip + a credit in an About/Credits section is acceptable (licensing FAQ).
- Never imply partnership or endorsement ("official data partner", etc.).
- Coin and token logos returned by the API may be displayed in the product, with attribution.

## Past winners and what scored

No winners list exists for an earlier Coingecko API hackathon that I could find; this is the first Long Tail edition. Closest comparables are Colosseum (Solana Foundation) Consumer tracks:

- **Breakout (Jul 2025), Consumer** — https://blog.colosseum.com/announcing-the-winners-of-the-solana-breakout-hackathon/
  1st Trepa (sentiment prediction mobile app), 2nd Melee Markets (viral speculation/prediction), 3rd TypeX (keyboard app turning input into onchain assets), 4th Glympse (fantasy sports for Web2 attention), 5th Deks (crypto onboarding via gift cards).
- **Cypherpunk (Dec 2025), Consumer** — https://blog.colosseum.com/announcing-the-winners-of-the-solana-cypherpunk-hackathon/
  1st Capitola (prediction-market aggregator), 2nd Superfan (fan-owned record label), 3rd Fora (group-chat trading + prediction markets), 4th Toaster.trade (TikTok-style socialfi trading), 5th Nomu (buy early, earn rewards).

What they share (inference from the descriptions above):
- A **single, one-sentence loop** a non-crypto person gets instantly (predict the crowd, back an artist, gift crypto).
- **Game/speculation mechanics wrapped in a familiar consumer format** (mobile app, keyboard, fantasy sports, TikTok feed, group chat). Fantasy-sports and gamified-speculation entries placed repeatedly.
- **Onboarding for Web2 users** as an explicit theme (Glympse, Deks).
- **Real onchain action** in the core loop, not a bolted-on wallet button.
Caveat: Colosseum judges for startup potential with much larger prizes; Long Tail judges explicitly score Coingecko data use and README runnability, which Colosseum doesn't.

## Implications for STONKS

1. **Blocking: fully mocked Solana does not qualify.** "The project must use Solana" is an eligibility rule, and "Solana integration" is a judged criterion. At least one real, demoable Solana touchpoint must ship by 15 Dec, e.g. a devnet program or Token-2022 NonTransferable $STONK mint with real burns, or verifiable pack randomness, or a Privy/embedded wallet that signs. Keep the rest mocked.
2. **Fabricated results are disqualifying.** The seeded demo league must be visibly labelled as demo in the UI too (not only in code), or replaced by real players from the test cohort.
3. **Lead the pitch with the newcomer lens.** "Learn what BONK, AAPLx and gold are by collecting them" answers "could someone new to crypto use it without help?" and "would they use it next week?" (the binder-moves-overnight hook). Copy must avoid jargon.
4. **Make Coingecko data visibly drive the game**, not decorate it: rarity from rank, HOT from 7d moves, the "Your binder today" movers, tokenized stocks and gold from category endpoints, Solana long tail from onchain pools. The README's "How Coingecko API is used" should map each mechanic to an endpoint.
5. **Claim the free Analyst key before 12 Dec 23:59 UTC.** It unlocks 500 RPM, WebSocket streaming (live card prices without polling) and onchain megafilter. Use pro-api base URL + `x-cg-pro-api-key`, server-side only.
6. **Attribution in two brands:** "Data by Coingecko API" with linked Coingecko logo for market data, and GeckoTerminal attribution for Solana pool cards. On small cards use a linked logo + tooltip plus a Credits section. Never say "partner".
7. **Runnable from the README by a judge**: one-command setup, `.env.example`, a working fallback when no key is present (e.g. a cached catalog snapshot), plus the live URL.
8. **The 3-minute video is scored on its own.** Script it around one story a newcomer follows: open a pack → a card you own pumps → burn the rekt → Solana moment (onchain burn/mint shown on an explorer) → album complete.
