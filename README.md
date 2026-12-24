<p align="center">
  <img src="assets/agent-cost.png" width="96" alt="">
</p>
<h1 align="center">Agent Cost</h1>
<p align="center">
  A small Windows desktop app that shows what your AI coding agents would cost at API prices.
</p>

![Agent Cost showing 90 days of usage: total cost, cost per agent, a daily chart, token totals and a breakdown by model](docs/overview.png)

Agent Cost reads the session logs that Claude Code, Codex, Antigravity, Cursor and Grok Build already write on your computer, counts the tokens, and prices them. There is nothing to configure and no account to connect.

The amounts are **estimates at pay-as-you-go API prices**. If you use a subscription such as Claude Max or ChatGPT Pro, this is not what you are billed.

*The screenshots use made-up sample data.*

## Features

- **Eight time ranges:** Today, 24h, 7 days (daily or hourly), 30 days, 90 days, 1 year and all time.
- **Cost, tokens or calls:** choose what the chart shows, as stacked bars or as lines. Hover for exact amounts.
- **Filters:** click an agent to see only its models, or click a model to chart it alone. Press `Esc` to clear the model.
- **Token details:** cache reads and writes, uncached input, output, and how much caching saved you. The cost of the models' hidden thinking is shown separately.
- **Breakdown by model, month or session.** The session list shows each session's project, models, active time and cost, and can be sorted by any of its numbers.
- **Insights:** a forecast for this month, cost by project, cost per 100 calls for each model, a calendar of the past year, the hours you work, and records such as your busiest day.
- **13 interactive 3D views** with a shared Cost, Tokens, Calls and Reasoning switch. Explore projects, models, individual sessions and a replay of your activity.
- **History that lasts:** usage stays saved after an agent deletes its old logs. Claude Code does that after 30 days by default.
- **Quick updates:** each launch reads only what is new. **Rescan** does the same while the app is open.

### One agent, split by model

![Claude Code selected, with each day's cost split by model](docs/models.png)

### The last 7 days, hour by hour

![Hourly cost over the last 7 days as one line per agent](docs/hourly.png)

### All time, by month

![All-time view with weekly bars and a table of cost per agent for each month](docs/months.png)

### Sessions

![Session list sorted by start time, with project, models, active time, calls, tokens and cost](docs/sessions.png)

Active time counts every five minutes in which a session made a call, because a session can stay open for days. Hover a session for its folder, last call and full list of models.

### Insights

![Insights tab with records, a monthly forecast, cost by project, cost per 100 calls, a calendar of daily cost, and cost by weekday and hour](docs/insights.png)

A project is the Git repository a session ran in, or its folder if there is no repository. Older Cursor sessions have no folder, so they can't be matched to a project.

The forecast assumes that each remaining day of the month costs what that weekday averaged over the past four weeks. Agent hours count every five minutes in which a session made a call. Words written are estimated from output tokens, without the models' thinking.

### 3D

![Project galaxy: each project is a blue sphere with its sessions around it, colored by agent](docs/3d-galaxy.png)

![Model timeline: one row per model with its cost per week, newest model in front](docs/3d-models.png)

![Model map: models placed by context per call, output per call and cost per 100 calls](docs/3d-map.png)

![Year skyline: one tower per day, taller for more expensive days](docs/3d-year.png)

![Work week: one tower per weekday and hour](docs/3d-week.png)

Choose a view from the menu or use the arrows. Drag to turn, scroll to zoom, and hover for details. The app remembers the view and metric. **Reasoning** counts recorded reasoning tokens, which are already part of output. **Calls** includes unpriced calls. The skyline always uses the past year. Other views follow the selected period.

| View | What to look for |
| --- | --- |
| Thinking vs Writing | Compare the top 12 models by size. Color and percentages split output into reasoning and written tokens. |
| Project x Model Network | Follow the thickest connections or hover a node for its breakdown. Beyond ten projects or models, the smaller ones share an Other node. |
| Token Mountains | Compare the ridges of the top ten models by day or week. |
| Session DNA | Pick a session and follow its calls in order. Hover for time, context, reasoning, written tokens and estimated cost. Session numbers are local to the period. |
| Parallel Agents | Overlapping sessions use separate lanes. Each bar covers consecutive five-minute blocks with activity. Short periods make individual runs easier to see. |
| Cache Solar System | Planet size ranks the top 12 models. Colored arcs show cached input (reads and writes), fresh input, written tokens and reasoning. |
| Model Evolution | Follow the changing thickness of the top ten models' bands over time. |
| Activity Replay | Press Play, drag the time slider or change speed. At 1x, the first through last calls play in one minute. Use Calls to include every event. |

The model timeline shows the top 12 by the selected metric. On the model map the metric changes sphere size, while axes stay fixed to context, output and cost per 100 calls. Models with fewer than 20 calls are omitted. Unpriced models appear at the base in non-cost modes.

## Install

You need:

- Windows 10 or 11 with the [WebView2 runtime](https://developer.microsoft.com/microsoft-edge/webview2/) (included in Windows 11)
- [uv](https://docs.astral.sh/uv/getting-started/installation/), which installs Python and the Python packages
- [Node.js](https://nodejs.org) 20.19+ or 22.12+, only to build the page

```sh
git clone https://github.com/devLukaszMichalak/agent-cost.git
cd agent-cost
uv sync --no-dev
npm install
npm run build
uv run --no-dev python install.py
```

`install.py` adds **Agent Cost** shortcuts to the Desktop and the Start menu. They point to this folder, so run it again if you move the folder. To start the app without a shortcut, run `uv run --no-dev pythonw app.py`.

Without uv, use Python 3.11 or newer: run `pip install .` instead of `uv sync --no-dev`, and leave out `uv run --no-dev` in the other commands.

To update, run `git pull`, then `uv sync --no-dev`, `npm install` and `npm run build`, and restart the app.

## Supported agents

| Agent | Where the usage comes from | Coverage |
|---|---|---|
| Claude Code | `~/.claude/projects/` | Full |
| Codex | `~/.codex/sessions/` and `~/.codex/archived_sessions/` | Full, including fast mode prices |
| Antigravity | `~/.gemini/antigravity*/conversations/`, and T3 Code's copy in `~/.t3/userdata/providers/antigravity/` | Full |
| Grok Build | `~/.grok/agent-host-daemon/daemon.log` | Main model calls only; small background calls are not logged |
| Cursor | `%APPDATA%/Cursor/User/globalStorage/state.vscdb` | Partial; Cursor stores few token counts locally, often without the model |

Cursor and Grok Build are shown as one entry, because the Cursor app runs Grok Build. Claude Code and Codex sessions started from T3 Code are included too.

"Full" means every call found in the logs. Usage from other computers, or from logs deleted before the first launch, can't be recovered.

## How it works

1. **Scan.** The app looks for new log data and remembers how far it has read, so later scans are short. After an update it may read all logs once more, which can take several seconds.
2. **Store.** Each model call is saved once, under a unique key, in a local SQLite database. It holds token counts and project folders, not your conversations or dollar amounts.
3. **Price.** Costs are worked out when you open a view, using [LiteLLM's price table](https://github.com/BerriAI/litellm/blob/main/model_prices_and_context_window.json). When a price changes, your whole history is priced again at the new rate.

Models without a listed price are left out of all costs and named at the bottom of the Overview with their token counts. The Tokens and Calls charts do include them.

Thinking is billed at the output price. Cursor and Grok Build don't record it separately, so theirs counts as written output.

## Privacy

Your usage data stays on your computer. The app's only download is the public price table, at most once a day. It never sends logs, token counts, costs or project names anywhere.

Everything is kept in `%LOCALAPPDATA%\AgentCost\`:

| File | Contents |
|---|---|
| `usage.db` | Your usage history. Back this up to keep it; deleting it loses anything the agents have already removed from their logs. |
| `rates.json` | The latest price table |
| `app.log` | Start-up times and errors |
| `webview\` | Window settings, such as the last time range you picked |

## Troubleshooting

- **"The page is not built yet":** run `npm install` and `npm run build` in the app folder, then reopen the app.
- **An agent is missing or too low:** press **Rescan**, then check the coverage table above.
- **The 3D tab says 3D graphics are not available:** it needs WebGL, so update your graphics driver. The other tabs work without it.
- **The window doesn't open:** look at the end of `%LOCALAPPDATA%\AgentCost\app.log`. If nothing was logged, run `uv run --no-dev python app.py` in a terminal, which shows errors such as a missing package.

## Development

The window is [pywebview](https://pywebview.flowrl.com) (Edge WebView2) and the logic is Python. The page is TypeScript with [Solid](https://www.solidjs.com) and [Tailwind CSS](https://tailwindcss.com). [ECharts](https://echarts.apache.org) and [three.js](https://threejs.org) draw the charts, and [Vite](https://vite.dev) bundles it all.

For live reload while you edit the page, run `npm run dev`, then start the app from a second PowerShell window:

```powershell
$env:AGENT_COST_DEV_URL = "http://localhost:5173"
uv run python app.py
```

### Checks

Run these before you commit:

| | Page | Python |
|---|---|---|
| Format | `npm run format` ([oxfmt](https://oxc.rs/docs/guide/usage/formatter)) | `uv run ruff format` |
| Lint | `npm run lint` ([oxlint](https://oxc.rs/docs/guide/usage/linter)) | `uv run ruff check` |
| Types | `npm run typecheck` | `uv run mypy` |
| Structure | part of `npm run lint` | `uv run lint-imports` |
| Tests | `npm test` ([Vitest](https://vitest.dev)) | `uv run pytest` |

`npm run check` runs every check for the page. The structure rules keep lower layers independent of higher ones: for example, `lib/` can't use a tab, tabs can't use each other, and a log reader can't use the reports.

### Where things are

| Path | Purpose |
|---|---|
| `src/agent_cost/window.py`, `api.py` | The window, and the functions the page can call |
| `src/agent_cost/scan.py`, `store.py` | Finds new log data and keeps it in SQLite |
| `src/agent_cost/sources/` | One reader per agent |
| `src/agent_cost/pricing.py`, `reports/` | Price lookup, and the numbers for each tab |
| `ui/src/App.tsx`, `Header.tsx` | The page's frame: tabs, periods and scan status |
| `ui/src/features/` | One folder per tab: `overview`, `insights` and `space` (3D, loaded when first opened) |
| `ui/src/components/`, `lib/`, `api/` | Shared parts, formats and colors, and calls into Python |
| `ui/src/styles.css` | Colors and fonts for Tailwind |
| `tests/`, `ui/src/**/*.test.ts(x)` | Tests |
| `scripts/` | Redraw the icon, and retake the screenshots above with sample data: `uv run python scripts/make_screenshots.py` (needs Edge and a built page) |
| `app.py`, `install.py` | Start the app, and create the shortcuts |

The data the page receives is described twice, in `src/agent_cost/reports/types.py` and `ui/src/api/types.ts`. Change both together.

## Credits

Inspired by the usage dashboard in [T3 Code](https://github.com/pingdotgg/t3code). Agent Cost is a separate project and is not affiliated with it.

## License

[MIT](LICENSE)
