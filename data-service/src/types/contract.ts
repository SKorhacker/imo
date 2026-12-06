// IMO bloc 4 → Kevin (economy, settlement, $STONK) and Adam (cards, bet screen).
// Import these types; never call CoinGecko from the app. All times are UTC epoch ms.
// Every JSON response also carries `attribution: "Data by CoinGecko API"`, and the UI shows it next to prices.
//
//   GET  /v1/prices                     → PricesResponse        (from memory, never triggers a CoinGecko call)
//   GET  /v1/session?at=<ms>            → SessionInfo           (pack day, Crypto Day, bet duration)
//   GET  /v1/volatility                 → VolatilityResponse    (σ for leverage = rarity / σ)
//   POST /v1/bets   PlaceBetRequest     → 201 Bet (new) · 200 Bet (same click repeated) · 4xx/503 BetError
//   GET  /v1/bets?userId=&gameDay=      → Bet[]
//   GET  /v1/bets/:betId/proof          → BetProof              (Merkle proof of the bet, anchored on Solana devnet)
//   GET  /v1/bets/:betId/settlement     → Settlement            (close price 24 h after the bet + its Solana anchor)
//   GET  /v1/health                     → poller state + CoinGecko call counters

export type CardStatus = "fresh" | "stale" | "excluded";

export interface CardPrice {
  cardId: string;
  symbol: string;
  kind: "crypto" | "stock";
  status: CardStatus;
  /** no_coingecko_listing | never_priced | price_too_old | stocks_closed (Crypto Day) | null */
  reason: string | null;
  /** Last known price; null only when status = excluded. Shown even when stale (greyed out). */
  priceUsd: number | null;
  change24h: number | null;
  /** CoinGecko last_updated_at (ms). The age shown in the UI is now − sourceTs. */
  sourceTs: number | null;
  ageMs: number | null;
  /** status = fresh AND the card can be bet on today (stocks are off on Crypto Days). */
  bettable: boolean;
}

export interface SessionInfo {
  /** YYYY-MM-DD, Paris date: one pack, one bet per card and a budget of 50 per pack day. */
  packDay: string;
  /** crypto_day = weekend or NYSE holiday: stock cards can't be bet. */
  kind: "stock_day" | "crypto_day";
  reason: string | null;
  /** Paris midnights (UTC ms). */
  startsAt: number;
  endsAt: number;
  /** A bet closes placedAt + betDurationMs (24 h; minutes on a demo server). */
  betDurationMs: number;
  calendarVersion: string;
}

export interface PricesResponse {
  attribution: "Data by CoinGecko API";
  serverTime: number;
  session: SessionInfo;
  staleAfterMs: number;
  cards: CardPrice[];
}

export interface PlaceBetRequest {
  userId: string;
  cardId: string;
  direction: "up" | "down";
  /** Integer in [1, 25]; a user's total for one game day is ≤ 50. */
  stake: number;
}

export interface Bet {
  betId: string;
  userId: string;
  cardId: string;
  /** Paris pack day of the bet. */
  gameDay: string;
  direction: "up" | "down";
  stake: number;
  placedAt: number;
  /** Frozen at placement. Invariant: sourceTs ≤ observedAt ≤ placedAt. */
  frozenPrice: { priceUsd: number; sourceTs: number; observedAt: number };
  /** placedAt + 24 h. */
  closeAt: number;
  /** sha256(betId|userId|cardId|gameDay|direction|stake|placedAt|priceUsd|sourceTs|closeAt), can be written on Solana. */
  commitment: string;
}

export type BetErrorCode =
  | "invalid_request" | "invalid_stake" | "unknown_card" | "card_excluded" | "stocks_closed" | "price_stale"
  | "already_bet" | "daily_budget_exceeded" | "calendar_out_of_range" | "unauthorized";

export interface BetError {
  code: BetErrorCode;
  message: string;
  httpStatus: number;
}

export interface VolatilityEntry {
  cardId: string;
  /** Daily σ of log returns, 30 days, clamped to [0.005, 0.20]. */
  sigma: number;
  nReturns: number;
  status: "ok" | "clamped_min" | "clamped_max" | "fallback_album" | "fallback_max";
  asOfDay: string;
}

export interface VolatilityResponse {
  attribution: "Data by CoinGecko API";
  cards: VolatilityEntry[];
}

/** A Solana transaction holding a Merkle root in its memo ("imo:v1:bets:<n>:<root>" or "imo:v1:settle:<n>:<root>"). */
export interface SolanaAnchor {
  signature: string;
  root: string;
  memo: string;
  slot: number;
  cluster: string; // "devnet"
  explorerUrl: string;
}

/** pending = placed, waiting for the next anchoring batch (≤ 30 s). */
export type BetProof =
  | { bet: Bet; status: "pending" }
  | ({ bet: Bet; status: "anchored"; leafIndex: number; proof: { h: string; s: "L" | "R" }[] } & SolanaAnchor);

export interface ClosePrice {
  /** fresh: use it to settle. stale/excluded: no fair price at closeAt → refund the stake. */
  status: CardStatus;
  /** Last journal price observed at or before closeAt. */
  priceUsd: number | null;
  sourceTs: number | null;
  /** sha256(betId|commitment|closeAt|status|priceUsd|sourceTs): the Merkle leaf anchored on Solana. */
  leaf: string;
}

/**
 * open: the 24 h are not over. closed: close price known, anchoring within ~30 s (final unless the server
 * restarts before anchoring, in which case it is recomputed identically from the journal). anchored: on Solana.
 */
export type Settlement =
  | { bet: Bet; status: "open"; close: null }
  | { bet: Bet; status: "closed"; close: ClosePrice }
  | ({ bet: Bet; status: "anchored"; close: ClosePrice; leafIndex: number; proof: { h: string; s: "L" | "R" }[] } & SolanaAnchor);
