"""Incremental ingest of Claude Code and Codex session logs into a local SQLite store.

Every model call becomes one row in `usage`, keyed so the same call is never counted
twice (Claude: message id + request id; Codex: response id or token-counter snapshot).
Calls are never deleted, so the history outlives the agents' own log cleanup.
`files` remembers how far each log was read, so a rescan only reads what is new.
`sessions` remembers which project each session ran in.
"""
import datetime as dt
import glob
import io
import json
import os
import re
import sqlite3
import threading
import urllib.parse

import zstandard

HOME = os.path.expanduser("~")
DATA_DIR = os.path.join(os.environ.get("LOCALAPPDATA", HOME), "AgentCost")
DB_PATH = os.path.join(DATA_DIR, "usage.db")

SCHEMA = """
CREATE TABLE IF NOT EXISTS usage (
  id TEXT PRIMARY KEY,
  provider TEXT NOT NULL,
  session TEXT,
  ts INTEGER NOT NULL,          -- epoch ms
  day TEXT NOT NULL,            -- local YYYY-MM-DD
  model TEXT,
  speed TEXT,                   -- standard | fast
  geo TEXT,
  input INTEGER DEFAULT 0,      -- uncached input
  cache_read INTEGER DEFAULT 0,
  cache_write_5m INTEGER DEFAULT 0,
  cache_write_1h INTEGER DEFAULT 0,
  output INTEGER DEFAULT 0,     -- includes reasoning
  reasoning INTEGER DEFAULT 0
);
CREATE INDEX IF NOT EXISTS usage_day ON usage(day);
CREATE TABLE IF NOT EXISTS files (
  path TEXT PRIMARY KEY,
  size INTEGER, mtime REAL, offset INTEGER, state TEXT
);
CREATE TABLE IF NOT EXISTS sessions (
  provider TEXT, session TEXT,
  project TEXT,                 -- project folder; '' for chats without one
  PRIMARY KEY (provider, session)
);
"""

UPSERT = """
INSERT INTO usage (id, provider, session, ts, day, model, speed, geo, input, cache_read,
                   cache_write_5m, cache_write_1h, output, reasoning)
VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)
ON CONFLICT(id) DO UPDATE SET
  speed=excluded.speed, model=coalesce(excluded.model, model),
  input=max(input, excluded.input), cache_read=max(cache_read, excluded.cache_read),
  cache_write_5m=max(cache_write_5m, excluded.cache_write_5m),
  cache_write_1h=max(cache_write_1h, excluded.cache_write_1h),
  output=max(output, excluded.output), reasoning=max(reasoning, excluded.reasoning)
"""


def connect():
    os.makedirs(DATA_DIR, exist_ok=True)
    db = sqlite3.connect(DB_PATH, check_same_thread=False)
    db.execute("PRAGMA journal_mode=WAL")
    db.executescript(SCHEMA)
    return db


def _ts(s):
    d = dt.datetime.fromisoformat(s.replace("Z", "+00:00"))
    return int(d.timestamp() * 1000), d.astimezone().strftime("%Y-%m-%d")


# ---------- projects ----------

# Folders the agents' apps create for chats that don't belong to a project.
CHAT_FOLDERS = re.compile(r"\\(\.t3\\scratch|Documents\\Codex|scratch-workspaces|AppData\\Local\\Temp)(\\|$)", re.I)


def project_of(folder):
    """The project a session's folder belongs to: its git repository, or the folder itself."""
    folder = os.path.normpath(folder)
    folder = folder[:1].upper() + folder[1:]  # "c:\\" and "C:\\" are the same drive
    if CHAT_FOLDERS.search(folder) or os.path.normcase(folder) == os.path.normcase(HOME):
        return ""
    at = folder
    while os.path.dirname(at) != at and os.path.normcase(at) != os.path.normcase(HOME):
        git = os.path.join(at, ".git")
        if os.path.isdir(git):
            return at
        if os.path.isfile(git):  # a worktree or submodule; a worktree counts as its main repository
            try:
                with open(git, encoding="utf8") as fh:
                    m = re.match(r"gitdir: (.+?)[\\/]\.git[\\/]worktrees[\\/]", fh.read())
            except OSError:
                m = None
            return os.path.normpath(m[1]) if m else at
        at = os.path.dirname(at)
    return folder


def _uri_folder(uri):
    """file:///c%3A/Users/me/app -> c:\\Users\\me\\app"""
    path = urllib.parse.unquote(uri)
    return os.path.normpath(path[len("file:///"):]) if path.startswith("file:///") else None


# Parsers return usage rows and {(provider, session): folder}.

# ---------- Claude Code ----------

def parse_claude(lines, state, path):
    rows, folders = [], {}
    for line in lines:
        if '"usage"' not in line:
            continue
        try:
            o = json.loads(line)
        except ValueError:
            continue
        m = o.get("message")
        if o.get("type") != "assistant" or not isinstance(m, dict) or not m.get("usage"):
            continue
        model = m.get("model")
        if not model or model == "<synthetic>":
            continue
        u = m["usage"]
        cc = u.get("cache_creation") or {}
        w1h = cc.get("ephemeral_1h_input_tokens", 0) or 0
        w5m = cc.get("ephemeral_5m_input_tokens")
        if w5m is None:
            w5m = max(0, (u.get("cache_creation_input_tokens") or 0) - w1h)
        ts, day = _ts(o["timestamp"])
        key = f"claude:{m.get('id')}:{o.get('requestId')}"
        if o.get("cwd"):
            folders.setdefault(("claude", o.get("sessionId")), o["cwd"])
        rows.append((key, "claude", o.get("sessionId"), ts, day, model,
                     u.get("speed") or "standard", u.get("inference_geo"),
                     u.get("input_tokens") or 0, u.get("cache_read_input_tokens") or 0,
                     w5m or 0, w1h, u.get("output_tokens") or 0,
                     (u.get("output_tokens_details") or {}).get("thinking_tokens") or 0))
    return rows, folders, state


# ---------- Codex ----------

def parse_codex(lines, state, path):
    rows, folders = [], {}
    sid = state.get("sid") or os.path.basename(path).split(".")[0][-36:]
    model, tier = state.get("model"), state.get("tier", "default")
    last_total = state.get("last_total")
    has_rec = state.get("has_rec", False)
    copied = state.get("copied")
    for line in lines:
        try:
            o = json.loads(line)
        except ValueError:
            continue
        t, p = o.get("type"), o.get("payload")
        if not isinstance(p, dict):
            continue
        if t == "session_meta":
            sid = p.get("id") or sid
            if p.get("cwd"):
                folders.setdefault(("codex", sid), p["cwd"])
        elif t == "turn_context":
            model = p.get("model") or model
            tier = p.get("service_tier") or tier
        elif t == "event_msg" and p.get("type") == "thread_settings_applied":
            ts_ = p.get("thread_settings") if isinstance(p.get("thread_settings"), dict) else p
            if "service_tier" in ts_:
                tier = ts_.get("service_tier") or "default"
        elif t == "token_usage_record" and p.get("usage"):
            has_rec = True
            key = f"codex:{p.get('response_id') or (sid + ':' + str(o.get('ordinal')))}"
            rows.append(_codex_row(key, sid, o["timestamp"], p.get("model") or model, tier, p["usage"]))
        elif t == "event_msg" and p.get("type") == "token_count" and p.get("info") and not has_rec:
            info = p["info"]
            tot, last = info.get("total_token_usage"), info.get("last_token_usage")
            if tot != last_total and last:
                key = f"codex:{sid}:tc:{(tot or {}).get('total_tokens')}"
                # A sub-agent's log can open with its parent's counter. It shows as a first counter
                # whose total already holds more than its own call, and the parent's log has that call.
                if last_total is None and tot and tot.get("total_tokens") != last.get("total_tokens"):
                    copied = key
                else:
                    rows.append(_codex_row(key, sid, o["timestamp"], model, tier, last))
            last_total = tot
    # Counters are ignored from the first token_usage_record on, because newer logs write both for
    # each call. Every line is judged by the lines before it, never by later ones, so the result
    # does not depend on how many scans a log is read in.
    return rows, folders, {"sid": sid, "model": model, "tier": tier, "last_total": last_total,
                           "has_rec": has_rec, "copied": copied}


def _codex_row(key, sid, ts_s, model, tier, u):
    ts, day = _ts(ts_s)
    cached = u.get("cached_input_tokens") or 0
    return (key, "codex", sid, ts, day, model,
            "fast" if tier in ("fast", "priority") else "standard", None,
            max(0, (u.get("input_tokens") or 0) - cached), cached,
            u.get("cache_write_input_tokens") or 0, 0,
            u.get("output_tokens") or 0, u.get("reasoning_output_tokens") or 0)


# ---------- Antigravity (SQLite per conversation, protobuf blobs) ----------

def parse_antigravity(path):
    import pbwire
    db = sqlite3.connect(f"file:{path}?mode=ro", uri=True)
    try:
        step_ts, step_usage = {}, []
        for idx, meta in db.execute("SELECT idx, metadata FROM steps"):
            m = pbwire.try_msg(meta) or {}
            t = pbwire.try_msg((m.get(1) or [b""])[0]) or {}
            if t.get(1):
                step_ts[idx] = t[1][0] + t.get(2, [0])[0] / 1e9
            u = pbwire.try_msg(((pbwire.try_msg((m.get(28) or [b""])[0]) or {}).get(2) or [b""])[0])
            if u and u.get(7) and idx in step_ts:
                step_usage.append((idx, u))
        cascade = os.path.basename(path).split(".")[0]
        rows, seen, models = [], set(), []
        n = lambda u, f: (u.get(f) or [0])[0]

        def add(u, rid, session, ts, model):
            seen.add(rid)
            rows.append((f"antigravity:{cascade}:{rid}", "antigravity", session, int(ts * 1000),
                         dt.datetime.fromtimestamp(ts).strftime("%Y-%m-%d"), model, "standard", None,
                         n(u, 2), n(u, 5), 0, 0, n(u, 3), n(u, 9)))

        for (blob,) in db.execute("SELECT data FROM gen_metadata"):
            top = pbwire.try_msg(blob) or {}
            g = pbwire.try_msg((top.get(1) or [b""])[0]) or {}
            u = pbwire.try_msg((g.get(4) or [b""])[0])
            if not u:
                continue
            kv = {}
            for e in g.get(20, []):
                e = pbwire.try_msg(e) or {}
                if e.get(1) and e.get(2):
                    kv[e[1][0].decode("utf8", "replace")] = e[2][0].decode("utf8", "replace")
            model = g[19][0].decode("utf8", "replace") if g.get(19) else None
            step = int(kv.get("last_step_index", "-1"))
            base = step_ts.get(step) or (max(step_ts.values()) if step_ts else None)
            if base is None:
                continue
            dur = pbwire.try_msg((g.get(11) or [b""])[0]) or {}
            rid = u[7][0].decode("utf8", "replace") if u.get(7) else kv.get("request_id")
            add(u, rid, kv.get("cascade_id", cascade), base + (dur.get(1, [0])[0]), model)
            if model:
                models.append((step, n(u, 6), model))
        # A few calls are recorded only on their step, without a model name. Assume the model
        # used closest to that step on the same backend (field 6).
        for idx, u in step_usage:
            rid = u[7][0].decode("utf8", "replace")
            if rid not in seen:
                near = min((x for x in models if x[1] == n(u, 6)), key=lambda x: abs(x[0] - idx), default=None)
                add(u, rid, cascade, step_ts[idx], near and near[2])
        folders = {}
        for (blob,) in db.execute("SELECT data FROM trajectory_metadata_blob"):
            w = pbwire.try_msg(((pbwire.try_msg(blob) or {}).get(1) or [b""])[0]) or {}
            folder = w.get(1) and isinstance(w[1][0], bytes) and _uri_folder(w[1][0].decode("utf8", "replace"))
            if folder:
                folders.update({("antigravity", r[2]): folder for r in rows})
        return rows, folders
    finally:
        db.close()


# ---------- Cursor (IDE state database) ----------

def parse_cursor(path):
    db = sqlite3.connect(f"file:{path}?mode=ro", uri=True)
    try:
        composer_model = {}
        for key, val in db.execute("SELECT key, value FROM cursorDiskKV WHERE key LIKE 'composerData:%'"):
            try:
                o = json.loads(val)
            except (TypeError, ValueError):
                continue
            if isinstance(o, dict):
                composer_model[key.split(":", 1)[1]] = ((o.get("modelConfig") or {}).get("modelName"),
                                                        o.get("createdAt"))
        rows = []
        for key, val in db.execute("SELECT key, value FROM cursorDiskKV WHERE key LIKE 'bubbleId:%'"):
            if not val or b'"inputTokens"' not in (val if isinstance(val, bytes) else val.encode()):
                continue
            try:
                o = json.loads(val)
            except (TypeError, ValueError):
                continue
            tc = (o or {}).get("tokenCount") or {}
            if not (tc.get("inputTokens") or tc.get("outputTokens")):
                continue
            composer = key.split(":")[1]
            c_model, c_created = composer_model.get(composer, (None, None))
            created = o.get("createdAt") or c_created
            if isinstance(created, str):
                ts, day = _ts(created)
            elif isinstance(created, (int, float)):
                ts = int(created); day = dt.datetime.fromtimestamp(ts / 1000).strftime("%Y-%m-%d")
            else:
                continue
            model = (o.get("modelInfo") or {}).get("modelName") or c_model
            if not model or model == "default":
                model = "cursor-auto"
            rows.append((f"cursor:{key}", "cursor", composer, ts, day, model, "standard", None,
                         tc.get("inputTokens") or 0, 0, 0, 0, tc.get("outputTokens") or 0, 0))
        return rows, {}
    finally:
        db.close()


# ---------- Grok Build (Cursor's newer agent; token counts are only in its daemon log) ----------

GROK_ROOT = os.path.join(HOME, ".grok", "agent-host-daemon")
GROK_CALL = re.compile(r'^(\S+Z) .*Setting token details for client token ring.*modelName: "([^"]+)".*'
                       r'inputTokens: (\d+), outputTokens: (\d+), cacheReadTokens: (\d+), cacheWriteTokens: (\d+)')


def parse_grok(path):
    # The log does not name the session, so match each call to the session active at that time.
    sessions, folders = [], {}
    for p in glob.glob(os.path.join(GROK_ROOT, "sessions", "*", "meta.json")):
        try:
            with open(p, encoding="utf8") as fh:
                o = json.load(fh)
            sessions.append((o["createdAtMs"], o["updatedAtMs"], o["sessionId"]))
            if o.get("workspacePaths"):
                folders[("cursor", o["sessionId"])] = o["workspacePaths"][0]
        except (OSError, ValueError, KeyError):
            continue
    rows = []
    with open(path, encoding="utf8", errors="replace") as fh:
        for line in fh:
            m = GROK_CALL.match(line)
            if not m:
                continue
            ts, day = _ts(m[1])
            inp, out, cached, written = map(int, m.groups()[2:])
            session = max((s for s in sessions if s[0] <= ts <= s[1]), default=(0, 0, "grok-build"))[2]
            rows.append((f"grok:{m[1]}:{inp}:{out}", "cursor", session, ts, day, m[2], "standard", None,
                         max(0, inp - cached - written), cached, written, 0, out, 0))
    return rows, folders


PARSER_VERSION = 4  # raise when a parser changes, so logs that were already read are read once more
DB_STATE = json.dumps({"v": PARSER_VERSION})


def _db_sources():
    """Sources read whole: re-read when the file (or a database's WAL) changes; upserts dedupe."""
    # Antigravity itself (IDE and CLI), then the private copy T3 Code runs, which has its own home per account.
    out = [(p, parse_antigravity) for pattern in (
        os.path.join(HOME, ".gemini", "antigravity*", "conversations", "*.db"),
        os.path.join(HOME, ".t3", "userdata", "providers", "antigravity", "*", "antigravity*", "conversations", "*.db"),
    ) for p in glob.glob(pattern)]
    cursor_db = os.path.join(os.environ.get("APPDATA", ""), "Cursor", "User", "globalStorage", "state.vscdb")
    if os.path.exists(cursor_db):
        out.append((cursor_db, parse_cursor))
    grok_log = os.path.join(GROK_ROOT, "daemon.log")
    if os.path.exists(grok_log):
        out.append((grok_log, parse_grok))
    return out


def _db_stat(path):
    size, mtime = 0, 0.0
    for p in (path, path + "-wal"):
        try:
            st = os.stat(p)
            size += st.st_size; mtime = max(mtime, st.st_mtime)
        except OSError:
            pass
    return size, mtime


# ---------- scanning ----------

def sources():
    out = []
    for p in glob.glob(os.path.join(HOME, ".claude", "projects", "**", "*.jsonl"), recursive=True):
        out.append((p, parse_claude))
    for p in glob.glob(os.path.join(HOME, ".codex", "sessions", "**", "rollout-*"), recursive=True) + \
             glob.glob(os.path.join(HOME, ".codex", "archived_sessions", "rollout-*")):
        if p.endswith((".jsonl", ".jsonl.zst")):
            out.append((p, parse_codex))
    return out


def _read(path, offset):
    """Return (lines, new_offset). Plain files resume at offset; .zst files are read whole."""
    if path.endswith(".zst"):
        with open(path, "rb") as fh:
            data = zstandard.ZstdDecompressor().stream_reader(fh).read()
        return io.StringIO(data.decode("utf8", "replace")).readlines(), 0
    with open(path, "rb") as fh:
        fh.seek(offset)
        data = fh.read()
    end = data.rfind(b"\n") + 1  # leave a half-written last line for next time
    return data[:end].decode("utf8", "replace").splitlines(), offset + end


def _save(db, rows, folders):
    db.executemany(UPSERT, rows)
    db.executemany("INSERT OR IGNORE INTO sessions VALUES (?,?,?)",  # the first folder a session used counts
                   [(*key, project_of(folder)) for key, folder in folders.items() if key[1]])


_lock = threading.Lock()


def scan(db, progress=None):
    """Read new log data into the store. Returns counts for the status line."""
    with _lock:
        known = {r[0]: r[1:] for r in db.execute("SELECT path, size, mtime, offset, state FROM files")}
        todo = []
        for path, parser in sources():
            try:
                st = os.stat(path)
            except OSError:
                continue
            prev = known.get(path)
            if prev and json.loads(prev[3] or "{}").get("v") != PARSER_VERSION:
                prev = None
            if prev and prev[0] == st.st_size and prev[1] == st.st_mtime:
                continue
            todo.append((path, parser, st, prev))
        rows_before = db.execute("SELECT count(*) FROM usage").fetchone()[0]
        for i, (path, parser, st, prev) in enumerate(todo):
            if progress:
                progress(i, len(todo))
            offset, state = 0, {}
            if prev and not path.endswith(".zst") and st.st_size >= prev[0] and prev[2]:
                offset, state = prev[2], json.loads(prev[3] or "{}")
            try:
                lines, new_offset = _read(path, offset)
                rows, folders, state = parser(lines, state, path)
            except Exception as e:  # unreadable or locked file: retry next launch
                print("skip", path, e)
                continue
            _save(db, rows, folders)
            if state.get("copied"):  # earlier versions stored it as a call
                db.execute("DELETE FROM usage WHERE id = ?", (state["copied"],))
            db.execute("INSERT OR REPLACE INTO files VALUES (?,?,?,?,?)",
                       (path, st.st_size, st.st_mtime, new_offset, json.dumps({**state, "v": PARSER_VERSION})))
            db.commit()
        for path, parser in _db_sources():
            size, mtime = _db_stat(path)
            prev = known.get(path)
            if prev and prev[0] == size and prev[1] == mtime and prev[3] == DB_STATE:
                continue
            try:
                rows, folders = parser(path)
            except Exception as e:
                print("skip", path, e)
                continue
            _save(db, rows, folders)
            db.execute("INSERT OR REPLACE INTO files VALUES (?,?,?,?,?)", (path, size, mtime, 0, DB_STATE))
            db.commit()
            todo.append(path)
        added = db.execute("SELECT count(*) FROM usage").fetchone()[0] - rows_before
        return {"files": len(todo), "records": added}
