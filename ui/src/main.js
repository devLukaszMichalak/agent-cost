// Agent Cost page. Talks to app.py through window.pywebview.api; charts use ECharts.
import * as echarts from "echarts/core";
import { BarChart, LineChart } from "echarts/charts";
import { GridComponent, TooltipComponent } from "echarts/components";
import { CanvasRenderer } from "echarts/renderers";

echarts.use([BarChart, LineChart, GridComponent, TooltipComponent, CanvasRenderer]);

// Period ids: number of days, "h" suffix for hourly bars (24h is always hourly), or "today"
// (00:00-24:00 by hour).
const PERIODS = [["Today", "today"], ["24h", "1"], ["7d hourly", "7h"], ["7 days", "7"], ["30 days", "30"], ["90 days", "90"], ["1 year", "365"], ["All", "0"]];
const COLORS = { claude: "var(--claude)", codex: "var(--codex)", antigravity: "var(--antigravity)", cursor: "var(--cursor)" };
const NAMES = { claude: "Claude Code", codex: "Codex", antigravity: "Antigravity", cursor: "Cursor / Grok Build" };
const state = {
  period: PERIODS.some(p => p[1] === localStorage.days) ? localStorage.days : "90",
  chartType: localStorage.chartType === "line" ? "line" : "bar",
  provider: null, model: null, mode: "model", data: null,
};

const $ = id => document.getElementById(id);
const usd = v => "$" + (v ?? 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const usdShort = v => v >= 1000 ? "$" + +(v / 1000).toFixed(v >= 10000 ? 0 : 1) + "k" : "$" + +v.toFixed(v >= 10 ? 1 : 2);
const tok = v => v >= 1e9 ? (v / 1e9).toFixed(2) + "B" : v >= 1e6 ? (v / 1e6).toFixed(v >= 1e8 ? 0 : 1) + "M" : v >= 1e3 ? (v / 1e3).toFixed(1) + "K" : String(v);
const pct = v => (v * 100).toFixed(1) + "%";
const fmtDay = (s, opts = { month: "short", day: "numeric" }) => new Date(s + "T12:00:00").toLocaleDateString("en-US", opts);
const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
// ECharts draws on a canvas, which cannot read CSS variables: resolve them first.
const cssVar = name => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
const resolveColor = c => c.startsWith("var(") ? cssVar(c.slice(4, -1)) : c;

// period buttons
$("periods").innerHTML = PERIODS.map(([l, d]) => `<button data-d="${d}" aria-pressed="${d === state.period}">${l}</button>`).join("");
$("periods").onclick = e => {
  const b = e.target.closest("button"); if (!b) return;
  state.period = b.dataset.d; localStorage.days = state.period;
  [...$("periods").children].forEach(x => x.setAttribute("aria-pressed", x === b));
  load();
};
// bar / line toggle
[...$("chartType").children].forEach(b => b.setAttribute("aria-pressed", b.dataset.t === state.chartType));
$("chartType").onclick = e => {
  const b = e.target.closest("button"); if (!b) return;
  state.chartType = b.dataset.t; localStorage.chartType = state.chartType;
  [...$("chartType").children].forEach(x => x.setAttribute("aria-pressed", x === b));
  renderChart();
};
$("breakdownMode").onclick = e => {
  const b = e.target.closest("button"); if (!b) return;
  state.mode = b.dataset.m;
  [...$("breakdownMode").children].forEach(x => x.setAttribute("aria-pressed", x === b));
  renderTable();
};
$("rescan").onclick = () => window.pywebview.api.rescan();
$("clearFilter").onclick = () => { state.provider = null; load(); };

async function load() {
  const t0 = performance.now();
  const today = state.period === "today";
  state.data = await window.pywebview.api.get_summary(today ? 1 : parseInt(state.period), state.provider,
                                                      null, state.period.endsWith("h"), today);
  if (state.model && !state.data.models.some(m => m.model === state.model)) state.model = null;
  const t1 = performance.now();
  render();
  window.pywebview.api.mark(`load period=${state.period}: call ${(t1 - t0).toFixed(0)}ms, render ${(performance.now() - t1).toFixed(0)}ms`);
}

function render() {
  const d = state.data;
  $("total").textContent = usd(d.total);
  $("subline").textContent = `${d.sessions.toLocaleString()} sessions · API-equivalent estimate`;
  $("provs").innerHTML = d.providers.map(p => `
    <div class="prov ${state.provider && state.provider !== p.id ? "dim" : ""}" data-p="${p.id}" title="Click to show only ${esc(p.name)}">
      <span class="dot" style="background:${COLORS[p.id]}"></span>
      <span class="name">${esc(p.name)}<small>${p.sessions} sessions</small></span>
      <span class="cost num">${usd(p.cost)}</span>
      <span class="meta num">${pct(p.share)} of cost · ${tok(p.tokens)} tokens</span>
    </div>`).join("");
  document.querySelectorAll(".prov").forEach(el => el.onclick = () => {
    state.provider = state.provider === el.dataset.p ? null : el.dataset.p; load();
  });
  $("clearFilter").style.display = state.provider ? "inline" : "none";

  renderChart();

  const t = d.totals;
  $("tiles").innerHTML = [
    ["Processed tokens", tok(t.processed)], ["Cache read", tok(t.cacheRead)], ["Cache write", tok(t.cacheWrite)],
    ["Uncached input", tok(t.uncached)], ["Output", tok(t.output)], ["Cache savings", usd(t.savings)],
  ].map(([l, v]) => `<div class="tile"><div class="l">${l}</div><div class="v num">${v}</div></div>`).join("");

  bar("typeBar", "typeKeys", [
    ["Input", d.byType.input, "var(--t-input)"], ["Cache read", d.byType.cacheRead, "var(--t-read)"],
    ["Cache write", d.byType.cacheWrite, "var(--t-write)"], ["Output", d.byType.output, "var(--t-output)"]]);
  bar("speedBar", "speedKeys", [["Standard", d.bySpeed.standard, "var(--t-read)"], ["Fast", d.bySpeed.fast, "var(--t-write)"]]);
  renderTable();

  const un = Object.entries(d.unpriced);
  const first = d.meta.firstDay ? fmtDay(d.meta.firstDay, { year: "numeric", month: "short", day: "numeric" }) : "—";
  $("footer").innerHTML = `${d.meta.records.toLocaleString()} stored model calls since ${first} · data kept in <code>${esc(d.meta.dataDir)}</code>`
    + (un.length ? `<br>Not priced (no rate in the price table): ${un.map(([m, n]) => `${esc(m)} (${tok(n)} tokens)`).join(", ")}` : "");
}

function bar(barId, keyId, parts) {
  const sum = parts.reduce((a, p) => a + p[1], 0) || 1;
  $(barId).innerHTML = parts.filter(p => p[1] > 0).map(p => `<div style="flex:${p[1] / sum};background:${p[2]}" title="${p[0]}: ${usd(p[1])}"></div>`).join("");
  $(keyId).innerHTML = parts.map(p => `<span><i style="background:${p[2]}"></i>${p[0]}<b class="num">${usd(p[1])}</b></span>`).join("");
}

function renderTable() {
  const d = state.data; if (!d) return;
  if (state.mode === "model") {
    $("table").innerHTML = `<tr><th>#</th><th>Model</th><th class="r">Cost</th><th class="r">Share</th><th class="r">Tokens</th></tr>` +
      d.models.map((m, i) => `<tr class="clickable ${m.model === state.model ? "selected" : ""}" data-model="${esc(m.model)}" title="Show only ${esc(m.model)} in the chart"><td class="idx">${i + 1}</td>
        <td><span class="sw" style="background:${modelColor(m.model, m.provider)}"></span>${esc(m.model)}
          <span class="share" style="width:${Math.max(2, m.share * 100)}%;background:${modelColor(m.model, m.provider)}"></span></td>
        <td class="r num">${usd(m.cost)}</td><td class="r num muted">${pct(m.share)}</td><td class="r num muted">${tok(m.tokens)}</td></tr>`).join("");
  } else {
    const cols = d.providers.filter(p => p.tokens).map(p => p.id);
    $("table").innerHTML = `<tr><th>Month</th>${cols.map(p => `<th class="r">${NAMES[p]}</th>`).join("")}<th class="r">Total</th><th class="r">Tokens</th></tr>` +
      d.months.map(m => `<tr><td>${new Date(m.month + "-15").toLocaleDateString("en-US", { month: "long", year: "numeric" })}</td>
        ${cols.map(p => `<td class="r num muted">${usd(m[p])}</td>`).join("")}
        <td class="r num">${usd(m.cost)}</td><td class="r num muted">${tok(m.tokens)}</td></tr>`).join("");
  }
}

function niceMax(v) {
  if (v <= 0) return 1;
  const p = Math.pow(10, Math.floor(Math.log10(v))), n = v / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p;
}

// Each provider's models get their own shade of its hue. The order comes from the server's
// ranking (cost over the last 90 days), so a model keeps its color when the period changes and
// the models in current use get the first, most distinct shades. Lists are ordered so
// neighbours in a stack contrast; past the end of a list, shades repeat.
const SHADES = {
  claude:      ["#e76624", "#fbc49c", "#9c4216", "#f5935a", "#f2b33d", "#c9531a",
                "#ffe3cc", "#d9472b", "#7a3412", "#e8a273"],
  codex:       ["#f2f2f2", "#8c8c8c", "#c9c9c9", "#5e5e5e", "#b8c4d6", "#a89f91",
                "#e3ddd2", "#6f7b8c", "#9fb3a6", "#4a4d52"],
  antigravity: ["#9887ef", "#d2cafa", "#6a55d6", "#b3a6f5", "#c99cf0", "#7f8cf0",
                "#ebe6ff", "#5546a8", "#a77be0", "#8f86b8"],
  cursor:      ["#00a888", "#86e2ce", "#00705a", "#3fc4a6", "#5fcfd6", "#2e8f7a",
                "#c2f2e6", "#0f8c9c", "#7bc49a", "#00595f"],
};
const shadeIndex = (model, provider) => (state.data?.ranks?.[provider] || []).indexOf(model);
function modelColor(model, provider) {
  const list = SHADES[provider] || SHADES.codex;
  const i = shadeIndex(model, provider);
  return i >= 0 ? list[i % list.length] : list[list.length - 1];
}

function chartSeries() {
  const d = state.data;
  if (state.model) {
    const m = d.models.find(x => x.model === state.model);
    return [{ name: state.model, color: modelColor(state.model, m?.provider), val: p => p.m?.[state.model] || 0 }];
  }
  if (state.provider) {  // one provider: its models in their shades
    const rank = m => { const i = shadeIndex(m.model, m.provider); return i < 0 ? Infinity : i; };
    return d.models.filter(m => m.provider === state.provider && m.cost > 0)
      .sort((x, y) => rank(x) - rank(y))
      .map(m => ({ name: m.model, color: modelColor(m.model, m.provider), val: p => p.m?.[m.model] || 0 }));
  }
  return d.providers.map(p => ({ name: p.name, color: COLORS[p.id], val: x => x[p.id] || 0 }));
}

let chart = null;

function renderChart() {
  const host = $("chart");
  const series = chartSeries();
  const sel = state.model && state.data.models.find(x => x.model === state.model);
  $("modelChip").innerHTML = state.model
    ? `<span class="chip"><span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:${series[0].color}"></span>${esc(state.model)} · ${usd(sel ? sel.cost : 0)}<button id="clearModel" title="Show all models (Esc)" aria-label="Show all models">×</button></span>`
    : "";
  if (state.model) $("clearModel").onclick = () => selectModel(null);
  $("legend").innerHTML = series.length > 1
    ? series.map(x => `<span><i style="background:${x.color}"></i>${esc(x.name)}</span>`).join("") : "";

  const hourly = state.data.bucket === "hour";  // keys like "2026-12-17T14"
  // Hours still ahead (the rest of Today) get no value, so lines stop at the current hour.
  const now = new Date(), pad = n => String(n).padStart(2, "0");
  const nowKey = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}T${pad(now.getHours())}`;
  let pts = state.data.daily.map(p => ({ day: p.day, future: hourly && p.day > nowKey, v: series.map(x => x.val(p)) }));
  const weekly = !hourly && pts.length > 120;
  const unit = hourly ? "Hourly" : weekly ? "Weekly" : "Daily";
  $("chartTitle").textContent = `${unit} cost`;
  const fmtHour = k => `${k.slice(11, 13)}:00`;
  const multiDayHourly = hourly && pts.length > 48;
  const tipTitle = p => hourly
    ? `${fmtDay(p.day.slice(0, 10), { weekday: "short", month: "short", day: "numeric" })} · ${fmtHour(p.day)}–${String((+p.day.slice(11, 13) + 1) % 24).padStart(2, "0")}:00`
    : weekly ? `${fmtDay(p.day)} – ${fmtDay(p.end)}`
    : fmtDay(p.day, { weekday: "short", month: "short", day: "numeric", year: "numeric" });
  if (weekly) {  // fold days into weeks so bars stay readable
    const out = [];
    for (let i = 0; i < pts.length; i += 7) {
      const chunk = pts.slice(i, i + 7);
      out.push({ day: chunk[0].day, end: chunk.at(-1).day, v: series.map((_, j) => chunk.reduce((a, c) => a + c.v[j], 0)) });
    }
    pts = out;
  }

  const sum = p => p.v.reduce((a, b) => a + b, 0);
  host.querySelector(".empty")?.remove();
  if (!pts.length || !pts.some(p => sum(p) > 0)) {
    chart?.clear();
    host.insertAdjacentHTML("beforeend", `<div class="empty">No usage in this period</div>`);
    return;
  }
  chart ??= echarts.init($("plot"));

  const isLine = state.chartType === "line";
  const colors = series.map(s => resolveColor(s.color));
  const grid = cssVar("--grid"), text3 = cssVar("--text-3"), bg = cssVar("--bg");
  // bars stack, so the axis must fit the tallest total; lines are drawn separately
  const max = niceMax(Math.max(...pts.map(p => isLine ? Math.max(...p.v) : sum(p))));
  // stacked bars: round only the top segment, and separate segments with a background-colored edge
  const topOf = pts.map(p => p.v.findLastIndex(v => v > 0));
  const gap = pts.length <= 60 ? 1 : 0;

  const xLabel = multiDayHourly
    ? { interval: (i, k) => k.slice(11, 13) === "00", formatter: k => fmtDay(k.slice(0, 10), { weekday: "short", day: "numeric" }).toUpperCase(), align: "left" }
    : hourly
    ? { interval: (i, k) => +k.slice(11, 13) % 3 === 0, formatter: fmtHour }
    : { formatter: k => fmtDay(k).toUpperCase(), hideOverlap: true };

  chart.setOption({
    animationDuration: 300, animationDurationUpdate: 300,
    textStyle: { fontFamily: getComputedStyle(document.body).fontFamily },
    grid: { left: 48, right: 8, top: 8, bottom: 24 },
    xAxis: {
      type: "category", data: pts.map(p => p.day), boundaryGap: true,
      axisLine: { lineStyle: { color: grid } }, axisTick: { show: false },
      axisLabel: { color: text3, fontSize: 11, ...xLabel },
      splitLine: { show: multiDayHourly, interval: (i, k) => k.slice(11, 13) === "00", lineStyle: { color: grid } },
    },
    yAxis: {
      type: "value", min: 0, max, interval: max / 2,
      axisLabel: { color: text3, fontSize: 11, formatter: usdShort, margin: 8 },
      splitLine: { lineStyle: { color: grid, type: [2, 3] } },
    },
    tooltip: {
      trigger: "axis", confine: true,
      axisPointer: isLine ? { type: "line", lineStyle: { color: "#555" } }
                          : { type: "shadow", shadowStyle: { color: "rgba(255,255,255,0.04)" } },
      backgroundColor: "#222", borderColor: "#333", borderWidth: 1, padding: [8, 10],
      textStyle: { color: cssVar("--text"), fontSize: 12.5 },
      extraCssText: "border-radius:8px;box-shadow:0 6px 18px #0008;min-width:150px;",
      formatter: params => {
        const p = pts[params[0].dataIndex];
        if (p.future) return `<div class="tip"><div style="font-weight:600">${tipTitle(p)}</div><div class="row"><span>Not yet</span></div></div>`;
        const rows = series.map((sr, j) => [sr, p.v[j]]).filter(([, v]) => series.length <= 4 || v > 0);
        return `<div class="tip"><div style="margin-bottom:4px;font-weight:600">${tipTitle(p)}</div>` +
          rows.map(([sr, v]) => `<div class="row"><span><i style="background:${sr.color}"></i>${esc(sr.name)}</span><span class="num">${usd(v)}</span></div>`).join("") +
          (series.length > 1 ? `<div class="row total"><span>Total</span><span class="num">${usd(sum(p))}</span></div>` : "") + `</div>`;
      },
    },
    series: series.map((s, j) => isLine ? {
      name: s.name, type: "line", color: colors[j],
      data: pts.map(p => p.future ? null : p.v[j]),
      showSymbol: false, lineStyle: { width: 2 },
      areaStyle: series.length === 1 ? { opacity: 0.12 } : undefined,
      emphasis: { disabled: true },
    } : {
      name: s.name, type: "bar", stack: "cost", color: colors[j], barMaxWidth: 22, barCategoryGap: "20%",
      data: pts.map((p, i) => ({
        value: p.v[j],
        itemStyle: { borderRadius: topOf[i] === j ? [3, 3, 0, 0] : 0, borderColor: bg, borderWidth: gap },
      })),
      emphasis: { disabled: true },
    }),
  }, { notMerge: true });
}

async function updateStatus() {
  const s = await window.pywebview.api.get_status();
  $("rescan").disabled = s.scanning;
  if (s.scanning) $("status").textContent = s.total ? `Scanning logs… ${s.done}/${s.total} files` : "Checking for new logs…";
  else if (s.error) $("status").textContent = "Scan failed: " + s.error;
  else if (s.last) {
    const at = new Date(s.last.at * 1000).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    $("status").textContent = s.last.files
      ? `Updated ${at} · read ${s.last.files} changed log files, ${s.last.records.toLocaleString()} new model calls`
      : `Up to date · checked ${at}`;
  }
}
window.onScanProgress = updateStatus;
window.onScanDone = async () => { await updateStatus(); await load(); };
window.addEventListener("resize", () => chart?.resize());
function selectModel(model) {
  state.model = model;
  render();
}
$("table").addEventListener("click", e => {
  const tr = e.target.closest("tr[data-model]"); if (!tr) return;
  selectModel(state.model === tr.dataset.model ? null : tr.dataset.model);
});
document.addEventListener("keydown", e => { if (e.key === "Escape" && state.model) selectModel(null); });

// A module script runs after parsing, so pywebview may already be ready by then.
async function start() { window.pywebview.api.mark("pywebviewready"); await load(); await updateStatus(); }
if (window.pywebview?.api?.get_summary) start();
else window.addEventListener("pywebviewready", start, { once: true });
