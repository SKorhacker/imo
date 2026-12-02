"""How often would a card be HOT? One year of daily prices for a stratified sample of the
top 1,000 (stables/wrapped/LST excluded), then for every week: share of coins at or above
+20/30/50% over 7 days, and the 7 d return that marks the top 2/5/10%.
Shows whether a fixed threshold stays rare in both hot and cold weeks.
Run after audit_fetch.py: python3 scripts/hot_history.py [YYYY-MM-DD]
"""
import json, os, sys, time, random, datetime, urllib.request, urllib.error

day = sys.argv[1] if len(sys.argv) > 1 else datetime.date.today().isoformat()
RAW = os.path.join(os.path.dirname(__file__), "..", "data", "raw", day)
CG = "https://api.coingecko.com/api/v3"


def load(name):
    p = os.path.join(RAW, name)
    return json.load(open(p)) if os.path.exists(p) else []


def get(url):
    for i in range(6):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={"user-agent": "stonks-audit/0.1"}), timeout=30) as r:
                return json.load(r)
        except urllib.error.HTTPError as e:
            time.sleep(25 * (i + 1) if e.code == 429 else 5)
    return None


top = load("markets_top1000.json")
skip = {c["id"] for f in ("cat_stablecoins.json", "cat_wrapped-tokens.json", "cat_bridged-tokens.json", "cat_liquid-staking-tokens.json", "cat_tokenized-btc.json") for c in load(f)}
pool = [c for c in top if c["id"] not in skip]
random.seed(7)
# Stratified: 15 Legendary-band, 20 Epic-band, 25 Rare-band coins.
bands = [(1, 20, 15), (21, 150, 20), (151, 1000, 25)]
sample = []
for lo, hi, n in bands:
    cands = [c for c in pool if lo <= (c["market_cap_rank"] or 9999) <= hi]
    sample += random.sample(cands, min(n, len(cands)))

cache = os.path.join(RAW, "hot_history_prices.json")
prices = json.load(open(cache)) if os.path.exists(cache) else {}
for c in sample:
    if c["id"] in prices:
        continue
    d = get(f"{CG}/coins/{c['id']}/market_chart?vs_currency=usd&days=365&interval=daily")
    if d and d.get("prices"):
        prices[c["id"]] = [p[1] for p in d["prices"]]
        json.dump(prices, open(cache, "w"))
    print("got", c["id"], flush=True)
    time.sleep(7)

weeks = []
n_days = min(len(v) for v in prices.values() if len(v) > 300)
series = {k: v[-n_days:] for k, v in prices.items() if len(v) >= n_days}
for end in range(7, n_days, 7):
    rets = sorted(((v[end] / v[end - 7] - 1) * 100 for v in series.values() if v[end - 7] > 0), reverse=True)
    weeks.append({
        "week_end_days_ago": n_days - 1 - end,
        **{f"share>=+{t}%": round(100 * sum(r >= t for r in rets) / len(rets), 1) for t in (20, 30, 50)},
        **{f"top{p}%_cutoff": round(rets[max(0, int(p / 100 * len(rets)) - 1)], 1) for p in (2, 5, 10)},
        "median": round(rets[len(rets) // 2], 1),
    })


def summarise(key):
    v = sorted(w[key] for w in weeks)
    return {"min": v[0], "p25": v[len(v) // 4], "median": v[len(v) // 2], "p75": v[3 * len(v) // 4], "max": v[-1]}


out = {"coins": len(series), "weeks": len(weeks), "summary": {k: summarise(k) for k in weeks[0] if k != "week_end_days_ago"}, "weekly": weeks}
os.makedirs("docs/phase0", exist_ok=True)
json.dump(out, open("docs/phase0/hot_history.json", "w"), indent=1)
print(json.dumps(out["summary"], indent=1))
