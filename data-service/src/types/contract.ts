// IMO bloc 4 → Kevin (economy, settlement, $STONK) and Adam (cards, bet screen).
// Import these types; never call CoinGecko from the app. All times are UTC epoch ms.
// Every JSON response also carries `attribution: "Data by CoinGecko API"`, and the UI shows it next to prices.
//
//   GET  /v1/prices                     → PricesResponse        (from memory, never triggers a CoinGecko call)
//   GET  /v1/session?at=<ms>            → SessionInfo           (game day, close time, Crypto Day)
//   GET  /v1/volatility                 → VolatilityResponse    (σ for leverage = rarity / σ)
//   POST /v1/bets   PlaceBetRequest     → 201 Bet (new) · 200 Bet (same click repeated) · 4xx/503 BetError
//   GET  /v1/bets?userId=&gameDay=      → Bet[]
//   GET  /v1/close/:gameDay             → CloseResponse         (settlement prices + their Solana anchor)
//   GET  /v1/bets/:betId/proof          → BetProof              (Merkle proof of the bet, anchored on Solana devnet)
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
  gameDay: string; // YYYY-MM-DD (New York date of the close)
  kind: "regular" | "early_close" | "crypto_day";
  reason: string | null;
  opensAt: number;
  closeAt: number;
  closeParis: string; // "22:00" normally, "21:00" during the US/EU DST-gap weeks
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
  gameDay: string;
  direction: "up" | "down";
  stake: number;
  placedAt: number;
  /** Frozen at placement. Invariant: sourceTs ≤ observedAt ≤ placedAt. */
  frozenPrice: { priceUsd: number; sourceTs: number; observedAt: number };
  closeAt: number;
  /** sha256(betId|userId|cardId|gameDay|direction|stake|placedAt|priceUsd|sourceTs|closeAt), can be written on Solana. */
  commitment: string;
}

export type BetErrorCode =
  | "invalid_request" | "invalid_stake" | "unknown_card" | "card_excluded" | "stocks_closed" | "price_stale"
  | "already_bet" | "daily_budget_exceeded" | "market_closed" | "calendar_out_of_range";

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

export interface ClosePrice {
  cardId: string;
  /** fresh: usable for settlement. stale/excluded: Kevin refunds the stake (no fair price at the close). */
  status: CardStatus;
  priceUsd: number | null;
  sourceTs: number | null;
  /** sha256(gameDay|closeAt|cardId|status|priceUsd|sourceTs): the Merkle leaf anchored on Solana. */
  leaf: string;
}

/** A Solana transaction holding a Merkle root in its memo ("imo:v1:bets:<n>:<root>" or "imo:v1:close:<day>:<n>:<root>"). */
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

export interface CloseResponse {
  attribution: "Data by CoinGecko API";
  gameDay: string;
  closeAt: number;
  final: boolean; // false until serverTime ≥ closeAt
  /** null until the day's closing prices are anchored (about 1 min after the close). */
  anchor: SolanaAnchor | null;
  cards: ClosePrice[];
}
