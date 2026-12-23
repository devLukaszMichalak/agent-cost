// The Insights tab: records, forecast, projects, models, activity calendar and working hours.
import { $, COLORS, NAMES, WEEKDAYS, esc, fmtDay, heatKeys, heatLevel, hideTip, hourName, limits, plural, showTip, tok, usd, usdShort } from "./format.js";

const TOP_PROJECTS = 10, TOP_MODELS = 10;
const LEFT = 34;  // room for the weekday names
let allProjects = false;

// `tips` maps an element's data-tip key to the title and rows it shows.
function addTips(host, tips) {
  host.onmousemove = e => {
    const el = e.target.closest("[data-tip]");
    el ? showTip(e, ...tips[el.dataset.tip]) : hideTip();
  };
  host.onmouseleave = hideTip;
}
const heat = (v, cuts) => `var(--heat-${heatLevel(v, cuts)})`;

// ---------- sections ----------

function records(d) {
  const none = ["—", ""];
  const a = d.activity;
  const words = Math.round(a.written * 0.75), novels = words / 90000;  // about 0.75 words per token, 90,000 words per novel
  const tiles = [
    ["Busiest day", ...(d.busiest ? [usd(d.busiest.cost), fmtDay(d.busiest.day, { weekday: "short", month: "short", day: "numeric" })] : none)],
    ["Most expensive session", ...(d.topSession ? [usd(d.topSession.cost), `${d.topSession.project} · ${d.topSession.provider}`] : none)],
    ["Longest streak", ...(d.streak ? [plural(d.streak.days, "day"), `until ${fmtDay(d.streak.end)}`] : none)],
    ["Average active day", ...(d.activeDays ? [usd(d.total / d.activeDays), plural(d.activeDays, "active day")] : none)],
    ["Saved by caching", ...(d.total ? [usd(d.savings), `${(d.savings / d.total).toFixed(1)}× the total cost`] : none)],
    ["Agents at once", ...(a.atOnce ? [plural(a.atOnce, "session"), new Date(a.atOnceTs).toLocaleString("en-US", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })] : none)],
    ["Agent hours", ...(a.hours ? [a.hours < 10 ? a.hours.toFixed(1) : Math.round(a.hours).toLocaleString("en-US"), "sessions side by side add up"] : none)],
    ["Words written", ...(words ? [tok(words), novels >= 1 ? `about ${plural(Math.round(novels), "novel")}, code included` : "code included"] : none)],
  ];
  $("records").innerHTML = tiles.map(([l, v, s]) =>
    `<div class="tile"><div class="l">${l}</div><div class="v num">${v}</div><div class="d" title="${esc(s)}">${esc(s)}</div></div>`).join("");
}

function forecast({ months, rest }) {
  const now = months.at(-1), total = now.cost + rest, max = Math.max(total, ...months.map(m => m.cost)) || 1;
  const name = (m, opts) => fmtDay(m + "-15", opts), day = new Date().getDate();
  $("forecastTitle").textContent = `${name(now.month, { month: "long" })} forecast: ${usd(total)}`;
  $("forecastNote").textContent = `${usd(now.cost)} so far. Assumes the remaining days cost the same as those weekdays did over the past four weeks.`;
  $("forecast").innerHTML = months.map((m, i) => {
    const last = m === now, sum = last ? total : m.cost;
    return `<div class="proj" data-tip="${i}"><span class="n">${name(m.month, { month: "long", year: "numeric" })}</span>
      <span class="b"><i style="width:${m.cost / max * 100}%;background:var(--heat-3)"></i>${last && rest > 0 ? `<i class="rest" style="width:${rest / max * 100}%;background:var(--heat-3)"></i>` : ""}</span>
      <span class="c num">${usd(sum)}</span></div>`;
  }).join("");
  addTips($("forecast"), months.map(m => [name(m.month, { month: "long", year: "numeric" }), m === now
    ? [[`Until ${name(now.month, { month: "short" })} ${day}`, usd(m.cost)], ["Expected after that", usd(rest)], ["Forecast", usd(total)]] : [["Cost", usd(m.cost)]]]));
}

function per100(d) {
  const host = $("per100"), rate = m => m.cost / m.calls * 100;
  // a handful of calls says little about a model
  const rows = d.models.filter(m => m.calls >= 20).sort((x, y) => y.cost - x.cost).slice(0, TOP_MODELS).sort((x, y) => rate(y) - rate(x));
  const max = rows.length ? rate(rows[0]) : 1;
  host.innerHTML = rows.map((m, i) => `<div class="proj" data-tip="${i}"><span class="n">${esc(m.model)}</span>
      <span class="b"><i style="width:${rate(m) / max * 100}%;background:${COLORS[m.provider]}"></i></span>
      <span class="c num">${usd(rate(m))}</span></div>`).join("") || `<p class="note" style="margin:0">No model has 20 calls in this period</p>`;
  addTips(host, rows.map(m => [m.model, [["Cost per 100 calls", usd(rate(m)), COLORS[m.provider]], ["Calls", m.calls.toLocaleString("en-US")],
    ["Average context", `${tok(Math.round(m.context))} tokens`], ["Total cost", usd(m.cost)]]]));
  $("per100Keys").innerHTML = Object.keys(NAMES).filter(id => rows.some(m => m.provider === id))
    .map(id => `<span><i style="background:${COLORS[id]}"></i>${NAMES[id]}</span>`).join("");
}

function projects(d) {
  const host = $("projects"), rows = allProjects ? d.projects : d.projects.slice(0, TOP_PROJECTS);
  if (!rows.length) {
    host.innerHTML = `<p class="note" style="margin:0">No usage in this period</p>`;
    $("projectKeys").innerHTML = "";
    return;
  }
  const max = rows[0].cost, order = Object.keys(NAMES);
  const parts = p => order.filter(id => p.providers[id] > 0).map(id => [id, p.providers[id]]);
  host.innerHTML = rows.map((p, i) => `<div class="proj" data-tip="${i}">
      <span class="n">${esc(p.name)}</span>
      <span class="b">${parts(p).map(([id, c]) => `<i style="width:${c / max * 100}%;background:${COLORS[id]}"></i>`).join("")}</span>
      <span class="c num">${usd(p.cost)}</span></div>`).join("")
    + (d.projects.length > TOP_PROJECTS ? `<button class="link">${allProjects ? "Show fewer" : `Show all ${d.projects.length} projects`}</button>` : "");
  const more = host.querySelector("button");
  if (more) more.onclick = () => { allProjects = !allProjects; projects(d); };
  addTips(host, rows.map(p => [p.path || p.name, [
    ...parts(p).map(([id, c]) => [NAMES[id], usd(c), COLORS[id]]),
    ["Share of cost", (p.cost / d.total * 100).toFixed(1) + "%"], ["Sessions", p.sessions.length.toLocaleString("en-US")]]]));
  $("projectKeys").innerHTML = order.filter(id => rows.some(p => p.providers[id] > 0))
    .map(id => `<span><i style="background:${COLORS[id]}"></i>${NAMES[id]}</span>`).join("");
}

const cell = (x, y, w, h, fill, tip) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="3" fill="${fill}" data-tip="${tip}"/>`;
const svg = (w, h, label, body) => `<svg class="heat" width="${w}" height="${h}" role="img" aria-label="${esc(label)}">${body}</svg>`;

function calendar({ start, end, days }) {
  const host = $("calendar"), cuts = limits(Object.values(days)), tips = {};
  const size = Math.floor((host.clientWidth - LEFT) / 53), at = new Date(start + "T12:00:00");
  const iso = t => `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}-${String(t.getDate()).padStart(2, "0")}`;
  let body = "", month = null, labelled = -9;
  for (let i = 0; iso(at) <= end; i++, at.setDate(at.getDate() + 1)) {
    const week = Math.floor(i / 7), row = i % 7, key = iso(at), v = days[key] || 0;
    if (row === 0 && at.getMonth() !== month) {  // name a month at its first full week
      if (month !== null && week - labelled > 2) { body += `<text x="${LEFT + week * size}" y="10">${fmtDay(key, { month: "short" })}</text>`; labelled = week; }
      month = at.getMonth();
    }
    tips[key] = [fmtDay(key, { weekday: "short", month: "short", day: "numeric", year: "numeric" }), [["Cost", usd(v)]]];
    body += cell(LEFT + week * size, 18 + row * size, size - 2, size - 2, heat(v, cuts), key);
  }
  for (const row of [0, 2, 4]) body += `<text x="0" y="${18 + row * size + size / 2 + 3}">${WEEKDAYS[row].slice(0, 3)}</text>`;
  host.innerHTML = svg(LEFT + 53 * size, 18 + 7 * size, "Cost per day over the past year", body);
  addTips(host, tips);
  $("calendarKeys").innerHTML = heatKeys(cuts);
}

function hours(d) {
  const host = $("hours"), cuts = limits(d.hours.flat()), tips = {};
  const w = Math.floor((host.clientWidth - LEFT) / 24), h = 24;
  let body = "", top = [0, 0, 0];
  for (let x = 0; x < 24; x += 3) body += `<text x="${LEFT + x * w}" y="10">${hourName(x)}</text>`;
  d.hours.forEach((row, i) => {
    body += `<text x="0" y="${18 + i * h + 15}">${WEEKDAYS[i].slice(0, 3)}</text>`;
    row.forEach((v, x) => {
      if (v > top[0]) top = [v, i, x];
      tips[`${i}-${x}`] = [`${WEEKDAYS[i]} · ${hourName(x)}–${hourName(x + 1)}`, [["Cost", usd(v)], ["Share of cost", (d.total ? v / d.total * 100 : 0).toFixed(1) + "%"]]];
      body += cell(LEFT + x * w, 18 + i * h, w - 2, h - 2, heat(v, cuts), `${i}-${x}`);
    });
  });
  host.innerHTML = svg(LEFT + 24 * w, 18 + 7 * h, "Cost by weekday and hour", body);
  addTips(host, tips);
  $("hoursNote").textContent = "Cost by weekday and hour." + (top[0] ? ` Most expensive: ${WEEKDAYS[top[1]]}, ${hourName(top[2])}–${hourName(top[2] + 1)}.` : "");
  $("hoursKeys").innerHTML = heatKeys(cuts);
}

export function renderInsights(d) {
  records(d);
  forecast(d.forecast);
  projects(d);
  per100(d);
  calendar(d.calendar);
  hours(d);
}
