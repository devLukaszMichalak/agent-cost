"""Price stored usage with LiteLLM rates and build the dashboard summary.

Costs are computed at read time, so a price-table update re-prices all history.
"""
import calendar as cal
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


def _period(days, hourly, today):
    """WHERE conditions for a period: today from 00:00, the last days*24 hours for hourly views,
    otherwise whole calendar days."""
    now = dt.datetime.now()
    if today:
        return ["ts >= ?"], [int(now.replace(hour=0, minute=0, second=0, microsecond=0).timestamp() * 1000)]
    if days and (hourly or days == 1):
        return ["ts >= ?"], [int((time.time() - days * 86400) * 1000)]
    if days:
        return ["day >= ?"], [(now.date() - dt.timedelta(days=days - 1)).isoformat()]
    return [], []


def summary(db, days=None, provider=None, model=None, hourly=None, today=False):
    """Hourly views (24h always, 7 days on request) cover the last days*24 hours by clock hour;
    `today` covers 00:00-24:00 of the current day by hour; daily views cover whole calendar days."""
    now = dt.datetime.now()
    midnight = now.replace(hour=0, minute=0, second=0, microsecond=0)
    where, args = _period(days, hourly, today)
    hourly = today or (bool(days) and (hourly or days == 1))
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


def _costs(db, columns, where=(), args=()):
    """Yield (columns..., cost, cache savings) for priced usage grouped by provider and `columns`."""
    w = ("WHERE " + " AND ".join(where)) if where else ""
    n = len(columns)
    q = f"""SELECT provider, model, speed, geo, {', '.join(columns)}, {', '.join(f'sum({f})' for f in FIELDS)}
            FROM usage {w} GROUP BY provider, model, speed, geo, {', '.join(columns)}"""
    for row in db.execute(q, args):
        c = price(row[0], row[1], row[2], row[3], dict(zip(FIELDS, row[4 + n:])))
        if c:
            yield (row[0], *row[4:4 + n], c["input"] + c["cacheRead"] + c["cacheWrite"] + c["output"], c["savings"])


def _forecast(by_day):
    """This month's likely total: each remaining day is assumed to cost what the same weekday
    averaged over the last four weeks (fewer if the history is shorter)."""
    today = dt.date.today()
    first = dt.date.fromisoformat(min(by_day)) if by_day else today
    weeks = max(1, min(4, -(-(today - first).days // 7)))
    get = lambda d: by_day.get(d.isoformat(), 0.0)
    rest = 0.0
    for n in range(today.day, cal.monthrange(today.year, today.month)[1] + 1):
        d = today.replace(day=n)
        back = (d - today).days // 7 + 1  # weeks back to the last such weekday that is already over
        usual = sum(get(d - dt.timedelta(weeks=back + k)) for k in range(weeks)) / weeks
        rest += max(0.0, usual - get(d))
    months = defaultdict(float)
    for d, c in by_day.items():
        months[d[:7]] += c
    keys, at = [], today.replace(day=1)
    for _ in range(4):
        keys.insert(0, f"{at:%Y-%m}")
        at = (at - dt.timedelta(days=1)).replace(day=1)
    while len(keys) > 1 and not months.get(keys[0]):
        keys.pop(0)
    return {"months": [{"month": k, "cost": months.get(k, 0.0)} for k in keys], "rest": rest}


def _activity(db, where, args):
    """Agent hours, most sessions at once and tokens written, from 5-minute blocks with model calls."""
    w = ("WHERE " + " AND ".join(where)) if where else ""
    blocks = db.execute(f"""SELECT block, count(*) FROM (SELECT DISTINCT provider, session, ts / 300000 AS block
                            FROM usage {w}) GROUP BY block""", args).fetchall()
    most = max(blocks, key=lambda b: b[1], default=None)
    written = db.execute(f"SELECT sum(max(0, output - reasoning)) FROM usage {w}", args).fetchone()[0]
    return {"hours": sum(n for _, n in blocks) / 12, "atOnce": most[1] if most else 0,
            "atOnceTs": most[0] * 300000 if most else None, "written": written or 0}


def insights(db, days=None, hourly=None, today=False):
    """Records, projects, models and working hours for a period, plus a calendar of the last
    53 weeks and a forecast for this month."""
    where, args = _period(days, hourly, today)
    hour = "CAST(strftime('%H', ts / 1000, 'unixepoch', 'localtime') AS INTEGER)"
    by_day, by_session = defaultdict(float), defaultdict(float)
    hours = [[0.0] * 24 for _ in range(7)]  # Monday first
    saved = 0.0
    first_day = {}
    for pv, session, day, h, cost, savings in _costs(db, ["session", "day", hour], where, args):
        by_day[day] += cost
        by_session[(pv, session)] += cost
        first_day[(pv, session)] = min(day, first_day.get((pv, session), day))
        hours[dt.date.fromisoformat(day).weekday()][h] += cost
        saved += savings
    by_day = {d: c for d, c in by_day.items() if c > 0}
    total = sum(by_day.values())

    # A folder inside another known project belongs to that project (its own .git may be gone).
    known = {(r[0], r[1]): r[2] for r in db.execute("SELECT provider, session, project FROM sessions")}
    roots = []
    for p in sorted({p for p in known.values() if p}, key=len):
        if not any(os.path.normcase(p).startswith(os.path.normcase(r) + os.sep) for r in roots):
            roots.append(p)

    def root(p):
        return next((r for r in roots if (os.path.normcase(p) + os.sep).startswith(os.path.normcase(r) + os.sep)), p)

    def label(p):
        return "Unknown folder" if p is None else "Chats without a project" if p == "" else os.path.basename(p) or p

    root_of = {p: root(p) if p else p for p in {None, *known.values()}}
    projects = defaultdict(lambda: {"cost": 0.0, "sessions": [], "providers": defaultdict(float)})
    for key, cost in by_session.items():
        if cost > 0:
            p = projects[root_of[known.get(key)]]
            p["cost"] += cost; p["sessions"].append([key[0], cost, first_day[key]]); p["providers"][key[0]] += cost

    streak = best = 0
    best_end = prev = None
    for d in sorted(map(dt.date.fromisoformat, by_day)):
        streak = streak + 1 if prev and (d - prev).days == 1 else 1
        if streak > best:
            best, best_end = streak, d
        prev = d
    busiest = max(by_day, key=by_day.get, default=None)
    top = max(by_session, key=by_session.get, default=None)

    model_cost, model_days = defaultdict(float), defaultdict(lambda: defaultdict(float))
    for pv, model, day, cost, _ in _costs(db, ["model", "day"], where, args):
        model_cost[(pv, model)] += cost
        model_days[(pv, model)][day] += cost
    w = ("WHERE " + " AND ".join(where)) if where else ""
    models = [{"provider": pv, "model": m, "calls": n, "cost": model_cost[(pv, m)],
               "context": context / n, "output": output / n, "days": model_days[(pv, m)]}
              for pv, m, n, context, output in db.execute(
                  f"""SELECT provider, model, count(*), sum(input + cache_read + cache_write_5m + cache_write_1h),
                             sum(output) FROM usage {w} GROUP BY 1, 2""", args) if model_cost.get((pv, m))]

    today_ = dt.date.today()
    start = today_ - dt.timedelta(days=today_.weekday() + 52 * 7)
    calendar = defaultdict(float)
    for _, day, cost, _ in _costs(db, ["day"], ["day >= ?"], [start.isoformat()]):
        calendar[day] += cost
    return {
        "total": total,
        "savings": saved,
        "activeDays": len(by_day),
        "busiest": {"day": busiest, "cost": by_day[busiest]} if busiest else None,
        "topSession": {"cost": by_session[top], "project": label(root_of[known.get(top)]),
                       "provider": PROVIDERS[top[0]]} if top and total else None,
        "streak": {"days": best, "end": best_end.isoformat()} if best else None,
        "activity": _activity(db, where, args),
        "forecast": _forecast(calendar),
        "models": models,
        "ranks": model_ranks(db),
        "projects": sorted(({"name": label(p), "path": p or "", "cost": v["cost"],
                             "sessions": sorted(v["sessions"], key=lambda s: -s[1]),  # [agent, cost, first day]
                             "providers": dict(v["providers"])} for p, v in projects.items()),
                           key=lambda x: -x["cost"]),
        "hours": hours,
        "calendar": {"start": start.isoformat(), "end": today_.isoformat(), "days": dict(calendar)},
    }
