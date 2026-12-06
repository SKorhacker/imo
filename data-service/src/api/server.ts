// HTTP API. Every route reads memory or SQLite only. No route can reach CoinGecko.
import Fastify from "fastify";
import type { DB } from "../db/index.js";
import type { Clock } from "../clock.js";
import type { PriceCache } from "../cache/index.js";
import { BetService } from "../bets/index.js";
import type { AnchorService } from "../anchor/index.js";
import { settlementLeaf } from "../anchor/index.js";
import { latestVolatility } from "../volatility/index.js";
import { packDayAt, CalendarOutOfRangeError, type PackDay } from "../calendar/index.js";
import { ATTRIBUTION } from "../config.js";
import type { BetProof, CardPrice, PlaceBetRequest, PricesResponse, SessionInfo, Settlement, VolatilityResponse } from "../types/contract.js";

export function sessionInfo(s: PackDay, betDurationMs: number): SessionInfo {
  return { packDay: s.day, kind: s.kind, reason: s.reason, startsAt: s.startsAt, endsAt: s.endsAt, betDurationMs, calendarVersion: s.calendarVersion };
}

export function buildServer(deps: { db: DB; cache: PriceCache; clock: Clock; staleAfterMs: number; logger?: boolean; anchor?: AnchorService; writeToken?: string; betDurationMs?: number }) {
  const { db, cache, clock, anchor } = deps;
  const betDurationMs = deps.betDurationMs ?? 86_400_000;
  const bets = new BetService(db, cache, clock, betDurationMs);
  const app = Fastify({ logger: deps.logger ?? false });

  app.addHook("onSend", async (_req, reply) => {
    reply.header("x-data-attribution", ATTRIBUTION);
  });
  app.setErrorHandler((err, _req, reply) => {
    if (err instanceof CalendarOutOfRangeError) return reply.code(503).send({ code: "calendar_out_of_range", message: err.message });
    const e = err as { statusCode?: number; message?: string };
    return reply.code(e.statusCode ?? 500).send({ code: "internal", message: e.message ?? String(err) });
  });

  app.get("/v1/prices", async (): Promise<PricesResponse> => {
    const s = packDayAt(clock.now());
    const kindOf = new Map(cache.cards.map((c) => [c.id, c]));
    const cards: CardPrice[] = cache.snapshot().map((q) => {
      const c = kindOf.get(q.cardId)!;
      const stockOff = c.kind === "stock" && s.kind === "crypto_day";
      return {
        cardId: q.cardId, symbol: c.symbol, kind: c.kind, status: q.status,
        reason: q.reason ?? (stockOff ? "stocks_closed" : null),
        priceUsd: q.tick?.priceUsd ?? null, change24h: q.tick?.change24h ?? null, sourceTs: q.tick?.sourceTs ?? null, ageMs: q.ageMs,
        bettable: q.status === "fresh" && !stockOff,
      };
    });
    return { attribution: ATTRIBUTION, serverTime: clock.now(), session: sessionInfo(s, betDurationMs), staleAfterMs: deps.staleAfterMs, cards };
  });

  app.get<{ Querystring: { at?: string } }>("/v1/session", async (req) => sessionInfo(packDayAt(req.query.at ? Number(req.query.at) : clock.now()), betDurationMs));

  app.get("/v1/volatility", async (): Promise<VolatilityResponse> => ({
    attribution: ATTRIBUTION,
    cards: latestVolatility(db).map((v) => ({ cardId: v.card_id, sigma: v.sigma, nReturns: v.n_returns, status: v.status, asOfDay: v.as_of_day })),
  }));

  app.post<{ Body: PlaceBetRequest }>("/v1/bets", async (req, reply) => {
    // Public deploy: only the game server (which knows the token) may write. Reads stay open.
    if (deps.writeToken && req.headers.authorization !== `Bearer ${deps.writeToken}`) return reply.code(401).send({ code: "unauthorized", message: "missing or wrong bearer token", httpStatus: 401 });
    const r = bets.place(req.body ?? ({} as PlaceBetRequest));
    if (!r.ok) return reply.code(r.error.httpStatus).send(r.error);
    return reply.code(r.created ? 201 : 200).send(r.bet);
  });

  app.get<{ Querystring: { userId: string; gameDay?: string } }>("/v1/bets", async (req, reply) => {
    if (!req.query.userId) return reply.code(400).send({ code: "invalid_request", message: "userId required" });
    return bets.list(req.query.userId, req.query.gameDay);
  });

  app.get<{ Params: { betId: string } }>("/v1/bets/:betId/proof", async (req, reply): Promise<BetProof | void> => {
    if (!anchor) return reply.code(503).send({ code: "anchoring_disabled", message: "SOLANA_ANCHOR_KEYPAIR not configured" });
    const bet = bets.get(req.params.betId);
    if (!bet) return reply.code(404).send({ code: "unknown_bet", message: "no such bet" });
    return anchor.proof(bet);
  });

  app.get<{ Params: { betId: string } }>("/v1/bets/:betId/settlement", async (req, reply): Promise<Settlement | void> => {
    const bet = bets.get(req.params.betId);
    if (!bet) return reply.code(404).send({ code: "unknown_bet", message: "no such bet" });
    if (anchor) return anchor.settlement(bet);
    if (clock.now() < bet.closeAt) return { bet, status: "open", close: null };
    const q = cache.closingPrice(bet.cardId, bet.closeAt);
    const c = { betId: bet.betId, commitment: bet.commitment, closeAt: bet.closeAt, status: q.status, priceUsd: q.tick?.priceUsd ?? null, sourceTs: q.tick?.sourceTs ?? null };
    return { bet, status: "closed", close: { status: c.status, priceUsd: c.priceUsd, sourceTs: c.sourceTs, leaf: settlementLeaf(c) } };
  });

  app.get("/v1/health", async () => ({ attribution: ATTRIBUTION, serverTime: clock.now(), ...cache.health(), solana: anchor?.health() ?? null }));

  return app;
}
