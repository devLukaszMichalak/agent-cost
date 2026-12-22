"""Price stored usage with LiteLLM rates and build the dashboard summary.

Costs are computed at read time, so a price-table update re-prices all history.
"""
import datetime as dt
import json
import os
import re
import time
import urllib.request
from collections import defaultdict

from scanner import DATA_DIR, HOME

LITELLM_URL = "https://raw.githubusercontent.com/BerriAI/litellm/main/model_prices_and_context_window.json"
RATES_CACHE = os.path.join(DATA_DIR, "rates.json")
T3_RATES = os.path.join(HOME, ".t3", "userdata", "usage-model-rates.json")
PROVIDERS = {"claude": "Claude Code", "codex": "Codex", "antigravity": "Antigravity", "cursor": "Cursor / Grok Build"}

_rates = None


def refresh_rates(max_age_s=86400):
    """Download LiteLLM's price table at most once a day; keep the last good copy."""
    try:
        if os.path.exists(RATES_CACHE) and time.time() - os.path.getmtime(RATES_CACHE) < max_age_s:
            return False
        req = urllib.request.Request(LITELLM_URL, headers={"User-Agent": "agent-cost-estimator"})
        with urllib.request.urlopen(req, timeout=20) as r:
            doc = json.loads(r.read())
        with open(RATES_CACHE + ".tmp", "w", encoding="utf8") as fh:
            json.dump(doc, fh)
        os.replace(RATES_CACHE + ".tmp", RATES_CACHE)
        global _rates
        _rates = None
        return True
    except Exception as e:
        print("rates refresh failed:", e)
        return False


def rates():
    global _rates
    if _rates is None:
        merged = {}
        for path, unwrap in ((RATES_CACHE, False), (T3_RATES, True)):  # T3's copy wins when newer models are only there
            try:
                with open(path, encoding="utf8") as fh:
                    doc = json.load(fh)
                merged.update(doc["document"] if unwrap else doc)
            except Exception:
                pass
        _rates = merged
    return _rates


def lookup(model):
    r = rates()
    if not model:
        return None
    bases = [model, re.sub(r"-\d{8}$", "", model), re.sub(r"-(high|medium|low|thinking)$", "", model)]
    for b in bases:
        for cand in (b, "anthropic/" + b, "openai/" + b, "gemini/" + b, "vertex_ai/" + b, "xai/" + b):
            cand = r.get(cand, {}).get("alias_of", cand)
            if cand in r and "input_cost_per_token" in r[cand]:
                return r[cand]
    return None


def price(provider, model, speed, geo, tok):
    """Return per-category cost dict, or None if the model has no price."""
    r = lookup(model)
    if not r:
        return None
    inp, out = r.get("input_cost_per_token", 0), r.get("output_cost_per_token", 0)
    cr = r.get("cache_read_input_token_cost", inp)
    cw5 = r.get("cache_creation_input_token_cost", inp)
    cw1 = r.get("cache_creation_input_token_cost_above_1hr", cw5)
    mult = 1.0
    if speed == "fast":
        if provider == "codex" and "input_cost_per_token_priority" in r:
            inp = r["input_cost_per_token_priority"]
            out = r.get("output_cost_per_token_priority", out)
            cr = r.get("cache_read_input_token_cost_priority", cr)
        else:
            mult *= (r.get("provider_specific_entry") or {}).get("fast", 1)
    if geo:
        mult *= (r.get("provider_specific_entry") or {}).get(geo, 1)
    return {
        "input": tok["input"] * inp * mult,
        "cacheRead": tok["cache_read"] * cr * mult,
        "cacheWrite": (tok["cache_write_5m"] * cw5 + tok["cache_write_1h"] * cw1) * mult,
        "output": tok["output"] * out * mult,
        "savings": tok["cache_read"] * max(0.0, inp - cr) * mult,
    }


FIELDS = ("input", "cache_read", "cache_write_5m", "cache_write_1h", "output")


def model_ranks(db, recent_days=90):
    """Models per provider ordered by cost over the last `recent_days` (then all-time).

    Independent of the period on screen, so a model keeps its shade when switching views,
    while the models in current use get the most distinct shades.
    """
    since = (dt.date.today() - dt.timedelta(days=recent_days - 1)).isoformat()
    q = f"""SELECT provider, model, speed, geo, day >= ?, {', '.join(f'sum({f})' for f in FIELDS)}
            FROM usage GROUP BY 1, 2, 3, 4, 5"""
    recent, total = defaultdict(float), defaultdict(float)
    for row in db.execute(q, (since,)):
        c = price(row[0], row[1], row[2], row[3], dict(zip(FIELDS, row[5:])))
        cost = sum(c[k] for k in ("input", "cacheRead", "cacheWrite", "output")) if c else 0
        total[(row[0], row[1])] += cost
        if row[4]:
            recent[(row[0], row[1])] += cost
    ranks = defaultdict(list)
    for (p, m) in sorted(total, key=lambda k: (-recent[k], -total[k])):
        if m:
            ranks[p].append(m)
    return dict(ranks)


def summary(db, days=None, provider=None, model=None, hourly=None, today=False):
    """Hourly views (24h always, 7 days on request) cover the last days*24 hours by clock hour;
    `today` covers 00:00-24:00 of the current day by hour; daily views cover whole calendar days."""
    now = dt.datetime.now()
    midnight = now.replace(hour=0, minute=0, second=0, microsecond=0)
    hourly = today or (bool(days) and (hourly or days == 1))
    where, args = [], []
    if today:
        where.append("ts >= ?"); args.append(int(midnight.timestamp() * 1000))
    elif hourly:
        where.append("ts >= ?"); args.append(int((time.time() - days * 86400) * 1000))
    elif days:
        where.append("day >= ?"); args.append((now.date() - dt.timedelta(days=days - 1)).isoformat())
    if provider:
        where.append("provider = ?"); args.append(provider)
    if model:
        where.append("model = ?"); args.append(model)
    w = ("WHERE " + " AND ".join(where)) if where else ""

    # Hourly views are bucketed by local clock hour ("2026-12-17T14"), the others by day.
    bucket = "strftime('%Y-%m-%dT%H', ts / 1000, 'unixepoch', 'localtime')" if hourly else "day"
    q = f"""SELECT provider, model, speed, geo, {bucket}, {', '.join(f'sum({f})' for f in FIELDS)}
            FROM usage {w} GROUP BY 1, 2, 3, 4, 5"""
    prov = defaultdict(lambda: {"cost": 0.0, "tokens": 0})
    daily = defaultdict(lambda: defaultdict(float))
    daily_m = defaultdict(lambda: defaultdict(float))
    models = defaultdict(lambda: {"cost": 0.0, "tokens": 0})
    months = defaultdict(lambda: {"cost": 0.0, "tokens": 0, **{p: 0.0 for p in PROVIDERS}})
    cat = defaultdict(float)
    speed_cost = defaultdict(float)
    tot = defaultdict(int)
    unpriced = defaultdict(int)
    for row in db.execute(q, args):
        pv, model, speed, geo, day = row[:5]
        tok = dict(zip(FIELDS, row[5:]))
        n = sum(tok.values())
        for f in FIELDS:
            tot[f] += tok[f]
        prov[pv]["tokens"] += n
        c = price(pv, model, speed, geo, tok)
        if c is None:
            if n:
                unpriced[model or "unknown model"] += n
            continue
        cost = c["input"] + c["cacheRead"] + c["cacheWrite"] + c["output"]
        for k in ("input", "cacheRead", "cacheWrite", "output", "savings"):
            cat[k] += c[k]
        speed_cost[speed or "standard"] += cost
        prov[pv]["cost"] += cost
        daily[day][pv] += cost
        daily_m[day][model] += cost
        models[(pv, model)]["cost"] += cost; models[(pv, model)]["tokens"] += n
        mo = months[day[:7]]
        mo["cost"] += cost; mo["tokens"] += n; mo[pv] = mo.get(pv, 0) + cost

    sess = dict(db.execute(f"SELECT provider, count(DISTINCT session) FROM usage {w} GROUP BY provider", args).fetchall())
    total = sum(p["cost"] for p in prov.values())

    # continuous axis: today's 24 hours, every clock hour the last days*24 hours touch
    # (25 for 24h), or every day
    if today:
        keys = [f"{midnight:%Y-%m-%d}T{h:02d}" for h in range(24)]
    elif hourly:
        hour = now.replace(minute=0, second=0, microsecond=0)
        keys = [(hour - dt.timedelta(hours=h)).strftime("%Y-%m-%dT%H") for h in range(days * 24, -1, -1)]
    else:
        if days:
            start = now.date() - dt.timedelta(days=max(days, 1) - 1)
        else:
            first = db.execute("SELECT min(day) FROM usage").fetchone()[0]
            start = dt.date.fromisoformat(first) if first else now.date()
        keys = [(start + dt.timedelta(days=i)).isoformat() for i in range((now.date() - start).days + 1)]
    series = [{"day": k, **{p: round(daily[k].get(p, 0.0), 4) for p in PROVIDERS},
               "m": {m: round(v, 4) for m, v in daily_m[k].items() if v}} for k in keys]

    meta = db.execute("SELECT count(*), min(day), max(ts) FROM usage").fetchone()
    return {
        "total": total,
        "sessions": sum(sess.values()),
        "providers": [
            {"id": p, "name": PROVIDERS[p], "cost": prov[p]["cost"], "tokens": prov[p]["tokens"],
             "sessions": sess.get(p, 0), "share": prov[p]["cost"] / total if total else 0}
            for p in PROVIDERS if prov[p]["tokens"] or sess.get(p)
        ],
        "daily": series,
        "bucket": "hour" if hourly else "day",
        "totals": {
            "processed": sum(tot.values()), "cacheRead": tot["cache_read"],
            "cacheWrite": tot["cache_write_5m"] + tot["cache_write_1h"],
            "uncached": tot["input"], "output": tot["output"], "savings": cat["savings"],
        },
        "byType": {k: cat[k] for k in ("input", "cacheRead", "cacheWrite", "output")},
        "bySpeed": {"standard": speed_cost["standard"], "fast": speed_cost["fast"]},
        "models": sorted(
            ({"model": m, "provider": p, "cost": v["cost"], "tokens": v["tokens"],
              "share": v["cost"] / total if total else 0} for (p, m), v in models.items()),
            key=lambda x: -x["cost"]),
        "months": sorted(({"month": k, **v} for k, v in months.items()), key=lambda x: x["month"], reverse=True),
        "unpriced": dict(unpriced),
        "ranks": model_ranks(db),
        "meta": {"records": meta[0], "firstDay": meta[1], "dataDir": DATA_DIR,
                 "lastRecord": meta[2], "ratesModels": len(rates())},
    }
