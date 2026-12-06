// Thin CoinGecko client. One method per endpoint we use, nothing else.
// It never retries: retry/backoff policy lives in the poller, so the call count is easy to reason about.
// Endpoints and params verified against docs.coingecko.com (see ASSUMPTIONS.md, "Vérifié dans la doc").

export type FetchLike = (url: string, init: { headers: Record<string, string>; signal: AbortSignal }) => Promise<Response>;

export type CgErrorKind = "rate_limited" | "server" | "timeout" | "network" | "auth" | "bad_request";

export class CoinGeckoError extends Error {
  constructor(
    readonly kind: CgErrorKind,
    readonly status: number | null,
    message: string,
    /** Seconds, from a Retry-After header if CoinGecko sends one (not documented, so optional). */
    readonly retryAfterS: number | null = null,
  ) {
    super(message);
  }
}

export interface CgStats {
  calls: number;
  ok: number;
  byStatus: Record<string, number>;
}

/** Doc: "Maximum of 515 IDs per request". We stay under it. */
export const SIMPLE_PRICE_MAX_IDS = 500;
/** Not documented for the onchain endpoint; 30 is the GeckoTerminal multi-token limit we assume (ASSUMPTIONS.md). */
export const ONCHAIN_MAX_ADDRESSES = 30;

export interface SimplePriceRow {
  usd?: number | null;
  usd_24h_change?: number | null;
  last_updated_at?: number;
}

export class CoinGeckoClient {
  readonly stats: CgStats = { calls: 0, ok: 0, byStatus: {} };

  constructor(
    private opts: { baseUrl: string; apiKey: string; plan: "pro" | "demo"; timeoutMs: number; fetch?: FetchLike },
  ) {}

  private async get<T>(path: string): Promise<T> {
    const headers: Record<string, string> = { accept: "application/json" };
    if (this.opts.apiKey) headers[this.opts.plan === "pro" ? "x-cg-pro-api-key" : "x-cg-demo-api-key"] = this.opts.apiKey;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), this.opts.timeoutMs);
    const fetchFn = this.opts.fetch ?? (fetch as unknown as FetchLike);
    this.stats.calls++;
    let res: Response;
    try {
      res = await fetchFn(`${this.opts.baseUrl}${path}`, { headers, signal: ctrl.signal });
    } catch (e) {
      const aborted = ctrl.signal.aborted;
      this.bump(aborted ? "timeout" : "network");
      throw new CoinGeckoError(aborted ? "timeout" : "network", null, aborted ? `timeout after ${this.opts.timeoutMs} ms on ${path}` : `network error on ${path}: ${(e as Error).message}`);
    } finally {
      clearTimeout(timer);
    }
    this.bump(String(res.status));
    if (res.ok) {
      this.stats.ok++;
      return (await res.json()) as T;
    }
    const body = await res.text().catch(() => "");
    const retryAfter = Number(res.headers.get("retry-after"));
    const msg = `CoinGecko ${res.status} on ${path.split("?")[0]}: ${body.slice(0, 200)}`;
    if (res.status === 429) throw new CoinGeckoError("rate_limited", 429, msg, Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter : null);
    if (res.status >= 500) throw new CoinGeckoError("server", res.status, msg);
    if (res.status === 408) throw new CoinGeckoError("timeout", 408, msg);
    if (res.status === 401 || res.status === 403 || /1001[01]|10002/.test(body)) throw new CoinGeckoError("auth", res.status, msg);
    throw new CoinGeckoError("bad_request", res.status, msg);
  }

  private bump(k: string) {
    this.stats.byStatus[k] = (this.stats.byStatus[k] ?? 0) + 1;
  }

  /** GET /simple/price — ids, vs_currencies, include_24hr_change, include_last_updated_at, precision. */
  simplePrice(ids: string[]) {
    return this.get<Record<string, SimplePriceRow>>(
      `/simple/price?ids=${ids.map(encodeURIComponent).join(",")}&vs_currencies=usd&include_24hr_change=true&include_last_updated_at=true&precision=full`,
    );
  }

  /** GET /onchain/simple/networks/{network}/token_price/{addresses} — prices are decimal strings, no timestamp. */
  async onchainTokenPrice(network: string, addresses: string[]): Promise<Record<string, number>> {
    const j = await this.get<{ data?: { attributes?: { token_prices?: Record<string, string | null> } } }>(
      `/onchain/simple/networks/${network}/token_price/${addresses.join(",")}`,
    );
    const out: Record<string, number> = {};
    for (const [addr, v] of Object.entries(j.data?.attributes?.token_prices ?? {})) {
      const n = v === null ? NaN : Number(v);
      if (Number.isFinite(n)) out[addr] = n;
    }
    return out;
  }

  /** GET /coins/{id}/market_chart?interval=daily — points at 00:00 UTC, plus a last point at "now". */
  marketChartDaily(id: string, days: number) {
    return this.get<{ prices: [number, number][] }>(`/coins/${encodeURIComponent(id)}/market_chart?vs_currency=usd&days=${days}&interval=daily&precision=full`);
  }

  /** GET /coins/{id}/market_chart with days=1 — auto 5-minutely; used to record replay days. */
  marketChart1d(id: string) {
    return this.get<{ prices: [number, number][] }>(`/coins/${encodeURIComponent(id)}/market_chart?vs_currency=usd&days=1&precision=full`);
  }

  /** GET /onchain/networks/{network}/pools/{pool}/ohlcv/day — [ts_s, o, h, l, c, v], newest first. */
  async poolOhlcvDay(network: string, pool: string, limit: number) {
    const j = await this.get<{ data?: { attributes?: { ohlcv_list?: number[][] } } }>(`/onchain/networks/${network}/pools/${pool}/ohlcv/day?limit=${limit}`);
    return j.data?.attributes?.ohlcv_list ?? [];
  }

  /** GET /coins/markets?category= — used once, to map stock cards to coin ids. */
  coinsMarkets(category: string, perPage = 250) {
    return this.get<{ id: string; image: string; symbol: string; name: string }[]>(`/coins/markets?vs_currency=usd&category=${category}&per_page=${perPage}`);
  }
}

export function chunk<T>(xs: T[], n: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < xs.length; i += n) out.push(xs.slice(i, i + n));
  return out;
}
