import "server-only";
// Typed client for the bloc 4 data-service (data-service/). The app never calls CoinGecko for prices:
// it reads this service, which polls CoinGecko for everyone. Contract: data-service/src/types/contract.ts.
import type { Bet, BetError, BetProof, PlaceBetRequest, PricesResponse, SessionInfo, Settlement, VolatilityResponse } from "../data-service/src/types/contract";

export type * from "../data-service/src/types/contract";

const BASE = process.env.IMO_DATA_URL ?? "http://localhost:8787";
const WRITE_TOKEN = process.env.IMO_DATA_WRITE_TOKEN;

async function get<T>(path: string): Promise<T> {
  const res = await fetch(`${BASE}${path}`, { cache: "no-store" });
  if (!res.ok) throw new Error(`data-service ${res.status} on ${path}`);
  return res.json() as Promise<T>;
}

export const imoData = {
  prices: () => get<PricesResponse>("/v1/prices"),
  session: (at?: number) => get<SessionInfo>(`/v1/session${at ? `?at=${at}` : ""}`),
  volatility: () => get<VolatilityResponse>("/v1/volatility"),
  bets: (userId: string, gameDay?: string) => get<Bet[]>(`/v1/bets?userId=${encodeURIComponent(userId)}${gameDay ? `&gameDay=${gameDay}` : ""}`),
  /** Close price 24 h after the bet (stale → refund) and its Solana anchor. */
  settlement: (betId: string) => get<Settlement>(`/v1/bets/${betId}/settlement`),
  /** Merkle proof of the bet + Explorer link, once anchored on Solana devnet. */
  proof: (betId: string) => get<BetProof>(`/v1/bets/${betId}/proof`),
  /** 201 new bet · 200 same click repeated (same bet returned) · otherwise a BetError with its code. */
  async placeBet(req: PlaceBetRequest): Promise<{ ok: true; bet: Bet } | { ok: false; error: BetError }> {
    const res = await fetch(`${BASE}/v1/bets`, { method: "POST", headers: { "content-type": "application/json", ...(WRITE_TOKEN ? { authorization: `Bearer ${WRITE_TOKEN}` } : {}) }, body: JSON.stringify(req), cache: "no-store" });
    const body = await res.json();
    return res.ok ? { ok: true, bet: body as Bet } : { ok: false, error: body as BetError };
  },
};
