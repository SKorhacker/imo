import "server-only";
// Server-only Coingecko client. The key never reaches the browser.
// Demo keys use api.coingecko.com + x-cg-demo-api-key; paid keys use pro-api + x-cg-pro-api-key.

const KEY = process.env.COINGECKO_API_KEY;
const PRO = process.env.COINGECKO_PLAN === "pro";
const BASE = PRO ? "https://pro-api.coingecko.com/api/v3" : "https://api.coingecko.com/api/v3";

export const hasKey = () => !!KEY;

export async function cg<T>(path: string, revalidate = 60): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    headers: KEY ? { [PRO ? "x-cg-pro-api-key" : "x-cg-demo-api-key"]: KEY, accept: "application/json" } : { accept: "application/json" },
    next: { revalidate },
  });
  if (!res.ok) throw new Error(`Coingecko ${res.status} on ${path}`);
  return res.json() as Promise<T>;
}

/** Live prices for catalog coin ids: /simple/price with 24 h change. */
export function simplePrices(ids: string[]) {
  return cg<Record<string, { usd: number; usd_24h_change: number }>>(`/simple/price?ids=${ids.join(",")}&vs_currencies=usd&include_24hr_change=true`, 30);
}
