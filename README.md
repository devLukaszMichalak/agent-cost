# agent-cost

A small Windows desktop app that estimates what your AI coding agents would cost at pay-as-you-go API prices. It reads the session logs the agents already write on your machine.

Supported agents:

| Agent | Log location |
|---|---|
| Claude Code | `~/.claude/projects/**/*.jsonl` |
| Codex | `~/.codex/sessions/**` and `~/.codex/archived_sessions` (`.jsonl` and `.jsonl.zst`) |
| Antigravity | `~/.gemini/antigravity*/conversations/*.db`, and T3 Code's own copy in `~/.t3/userdata/providers/antigravity/` |
| Cursor | `%APPDATA%/Cursor/User/globalStorage/state.vscdb` (it keeps only partial data locally) |
| Grok Build | `~/.grok/agent-host-daemon/daemon.log` (shown together with Cursor, which runs it) |

## What it shows

- Total cost for today, the past 24h, 7 days, 30 days, 90 days, 1 year or all time, split by provider
- A cost chart, as stacked bars or lines: hourly for Today, 24h and "7d hourly", daily otherwise (weekly for long periods); click a model in the breakdown to chart only that model
- Token totals, cache savings, cost by type (input, cache read, cache write, output) and by speed (standard or fast)
- A breakdown by model or by month

## How it works

- On each launch the app checks for new log data. It remembers how far it read each file, so only new files and new lines are read.
- Every model call is saved once, under a unique key, in `%LOCALAPPDATA%\AgentCost\usage.db`. Rows are never deleted, so history survives when an agent cleans up its own logs (Claude Code deletes transcripts after 30 days by default).
- The database stores token counts, not dollars. Costs are calculated on read with [LiteLLM's price table](https://github.com/BerriAI/litellm/blob/main/model_prices_and_context_window.json), downloaded at most once a day. A price update re-prices all history.
- These are API-equivalent estimates. If you use a subscription (Claude Max, ChatGPT Pro, …), you are not billed these amounts.

## Run

Requires Windows 10 or 11 (WebView2), Python 3.10 or newer, and Node.js to build the page.

```sh
pip install -r requirements.txt
npm install
npm run build      # bundles ui/ into dist/, which the window loads
pythonw app.py
```

Run `npm run build` again after changing anything in `ui/`. To edit the page with live reload, run `npm run dev` and start the app with `AGENT_COST_DEV_URL=http://localhost:5173` set.

To add Desktop and Start menu shortcuts that launch without a console window, run `python install.py`. The shortcuts use the app icon and share the window's taskbar ID, so a pinned icon and the running window are one taskbar button.

## Files

| File | Purpose |
|---|---|
| `app.py` | Window (pywebview), background scan, API used by the page |
| `scanner.py` | Incremental log parsing into SQLite |
| `report.py` | Price lookup and summary queries |
| `pbwire.py` | Minimal protobuf decoder for Antigravity data |
| `ui/index.html` | Page layout and styles |
| `ui/src/main.js` | Page logic and charts ([ECharts](https://echarts.apache.org), bar or line) |
| `vite.config.js`, `package.json` | Vite build of `ui/` into `dist/` |
| `install.py` | Creates the Desktop and Start menu shortcuts |
| `assets/agent-cost.ico` | App icon; `assets/make_icon.py` redraws it (needs Pillow) |

Data and logs: `%LOCALAPPDATA%\AgentCost\` (`usage.db`, `rates.json`, `app.log`).
