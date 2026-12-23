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
- **Bars or lines:** stacked bars show the total, lines compare agents. Hover for exact amounts.
- **Filters:** click an agent to see only its models, or click a model to chart it alone. Press `Esc` to clear the model.
- **Token details:** cache reads and writes, uncached input, output, and how much caching saved you.
- **Breakdown by model or by month.**
- **History that lasts:** usage stays saved after an agent deletes its old logs. Claude Code does that after 30 days by default.
- **Quick updates:** each launch reads only what is new. **Rescan** does the same while the app is open.

### One agent, split by model

![Claude Code selected, with each day's cost split by model](docs/models.png)

### The last 7 days, hour by hour

![Hourly cost over the last 7 days as one line per agent](docs/hourly.png)

### All time, by month

![All-time view with weekly bars and a table of cost per agent for each month](docs/months.png)

## Install

You need:

- Windows 10 or 11 with the [WebView2 runtime](https://developer.microsoft.com/microsoft-edge/webview2/) (included in Windows 11)
- [Python](https://www.python.org/downloads/) 3.10 or newer
- [Node.js](https://nodejs.org) 20.19+ or 22.12+, only to build the page

```sh
git clone https://github.com/devLukaszMichalak/agent-cost.git
cd agent-cost
pip install -r requirements.txt
npm install
npm run build
python install.py
```

`install.py` adds **Agent Cost** shortcuts to the Desktop and the Start menu. They point to this folder, so run it again if you move the folder. To start the app without a shortcut, run `pythonw app.py`.

To update, run `git pull`, then `pip install -r requirements.txt`, `npm install` and `npm run build`, and restart the app.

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

1. **Scan.** The app looks for new log data and remembers how far it has read, so later scans are short.
2. **Store.** Each model call is saved once, under a unique key, in a local SQLite database. It holds token counts, not dollars.
3. **Price.** Costs are worked out when you open a view, using [LiteLLM's price table](https://github.com/BerriAI/litellm/blob/main/model_prices_and_context_window.json). When a price changes, your whole history is priced again at the new rate.

Models without a listed price are left out of the total and named at the bottom of the window with their token counts.

## Privacy

Your usage data stays on your computer. The app's only download is the public price table, at most once a day. It never sends logs, token counts or costs anywhere.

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
- **The window doesn't open:** look at the end of `%LOCALAPPDATA%\AgentCost\app.log`. If nothing was logged, run `python app.py` in a terminal, which shows errors such as a missing package.

## Development

The window is [pywebview](https://pywebview.flowrl.com) (Edge WebView2) and the logic is Python. The page is plain JavaScript with [ECharts](https://echarts.apache.org), bundled by [Vite](https://vite.dev).

For live reload while you edit the page, run `npm run dev`, then start the app from a second PowerShell window:

```powershell
$env:AGENT_COST_DEV_URL = "http://localhost:5173"
python app.py
```

| File | Purpose |
|---|---|
| `app.py` | The window, background scan, and the API the page calls |
| `scanner.py` | Reads each agent's logs into SQLite |
| `pbwire.py` | Small protobuf decoder for Antigravity's data |
| `report.py` | Price lookup and summaries |
| `ui/index.html`, `ui/src/main.js` | Page layout, styles, logic and charts |
| `vite.config.js`, `package.json` | Build of `ui/` into `dist/` |
| `install.py` | Creates the shortcuts |
| `assets/make_icon.py` | Redraws the app icon (needs Pillow) |
| `docs/make_screenshots.py` | Retakes the screenshots above with sample data (needs Edge and a built page) |

## Credits

Inspired by the usage dashboard in [T3 Code](https://github.com/pingdotgg/t3code). Agent Cost is a separate project and is not affiliated with it.

## License

[MIT](LICENSE)
