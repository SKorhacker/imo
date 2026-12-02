"""Phase 0 data audit: fetch raw catalog snapshots from Coingecko (keyless public API) and GeckoTerminal.

The app will use the keyed /api/v3 and /api/v3/onchain endpoints server-side; this script only
snapshots the same data so the audit can run before a key exists. Writes to data/raw/<date>/.
"""
import json, os, sys, time, urllib.request, urllib.error, datetime

CG = "https://api.coingecko.com/api/v3"
GT = "https://api.geckoterminal.com/api/v2"
OUT = os.path.join(os.path.dirname(__file__), "..", "data", "raw", datetime.date.today().isoformat())
os.makedirs(OUT, exist_ok=True)

CATEGORIES = [
    "tokenized-stock", "xstocks-ecosystem", "ondo-tokenized-assets", "bstocks-ecosystem",
    "tokenized-gold", "tokenized-commodities", "stablecoins", "wrapped-tokens",
    "liquid-staking-tokens", "bridged-tokens", "tokenized-btc", "artificial-intelligence",
    "solana-meme-coins",
]


def get(url, tries=6):
    for i in range(tries):
        try:
            req = urllib.request.Request(url, headers={"accept": "application/json", "user-agent": "stonks-audit/0.1"})
            with urllib.request.urlopen(req, timeout=30) as r:
                return json.load(r)
        except urllib.error.HTTPError as e:
            wait = 20 * (i + 1) if e.code == 429 else 5
            print(f"  {e.code} on {url} -> retry in {wait}s", file=sys.stderr)
            time.sleep(wait)
        except Exception as e:  # network blip
            print(f"  {e} -> retry", file=sys.stderr)
            time.sleep(5)
    raise SystemExit(f"failed: {url}")


def save(name, data):
    with open(os.path.join(OUT, name), "w") as f:
        json.dump(data, f)
    print("saved", name, len(data) if isinstance(data, list) else "")


def markets(extra="", max_pages=4):
    rows, page = [], 1
    while True:
        url = f"{CG}/coins/markets?vs_currency=usd&per_page=250&page={page}&price_change_percentage=24h,7d{extra}"
        batch = get(url)
        rows += batch
        time.sleep(8)
        if len(batch) < 250 or page >= max_pages:
            return rows
        page += 1


def done(name):
    return os.path.exists(os.path.join(OUT, name))


# Stock categories are read in full (issuer grouping needs every token); for the others the
# top 1,000 by market cap is enough to tag membership of the overall top 1,000.
if not done("markets_top1000.json"):
    save("markets_top1000.json", markets())
for cat in CATEGORIES:
    if not done(f"cat_{cat}.json"):
        full = cat in ("tokenized-stock", "xstocks-ecosystem", "ondo-tokenized-assets", "bstocks-ecosystem")
        save(f"cat_{cat}.json", markets(f"&category={cat}", max_pages=20 if full else 4))

for kind in ("trending_pools", "new_pools"):
    pools, tokens = [], {}
    for page in range(1, 11):
        d = get(f"{GT}/networks/solana/{kind}?page={page}&include=base_token")
        pools += d.get("data", [])
        for t in d.get("included", []):
            tokens[t["id"]] = t
        time.sleep(2.5)
        if not d.get("data"):
            break
    save(f"sol_{kind}.json", {"pools": pools, "tokens": tokens})
print("done ->", OUT)
