// Names, colors and formatting shared by the tabs.
export const COLORS = { claude: "var(--claude)", codex: "var(--codex)", antigravity: "var(--antigravity)", cursor: "var(--cursor)" };
export const NAMES = { claude: "Claude Code", codex: "Codex", antigravity: "Antigravity", cursor: "Cursor / Grok Build" };
export const $ = id => document.getElementById(id);
export const usd = v => "$" + (v ?? 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const usdShort = v => v >= 1000 ? "$" + +(v / 1000).toFixed(v >= 10000 ? 0 : 1) + "k" : "$" + +v.toFixed(v >= 10 ? 1 : 2);
export const fmtDay = (s, opts = { month: "short", day: "numeric" }) => new Date(s + "T12:00:00").toLocaleDateString("en-US", opts);
export const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
export const tok = v => v >= 1e9 ? (v / 1e9).toFixed(2) + "B" : v >= 1e6 ? (v / 1e6).toFixed(v >= 1e8 ? 0 : 1) + "M" : v >= 1e3 ? (v / 1e3).toFixed(1) + "K" : String(v);
export const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
export const hourName = h => `${String(h % 24).padStart(2, "0")}:00`;
export const plural = (n, word) => `${n.toLocaleString("en-US")} ${word}${n === 1 ? "" : "s"}`;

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
// `ranks` lists each provider's models in the server's order.
export function modelShade(ranks, model, provider) {
  const list = SHADES[provider] || SHADES.codex, i = (ranks?.[provider] || []).indexOf(model);
  return list[(i >= 0 ? i : list.length - 1) % list.length];
}

// ---------- hover box ----------

// Shows a title and rows of [name, value, color] next to the mouse.
export function showTip(e, title, rows) {
  const box = $("hover");
  box.innerHTML = `<div style="font-weight:600;margin-bottom:4px">${esc(title)}</div>` + rows.map(([name, value, color]) =>
    `<div class="row"><span>${color ? `<i style="background:${color}"></i>` : ""}${esc(name)}</span><span class="num">${esc(value)}</span></div>`).join("");
  box.style.display = "block";
  const below = e.clientY + 16, right = e.clientX + 14;
  box.style.left = Math.min(right, innerWidth - box.offsetWidth - 8) + "px";
  box.style.top = (below + box.offsetHeight > innerHeight ? e.clientY - box.offsetHeight - 12 : below) + "px";
}
export const hideTip = () => { $("hover").style.display = "none"; };

// ---------- heat levels ----------

const STEPS = [1, 1.5, 2, 3, 4, 5, 6, 8, 10];
// The round number closest to v, or the first one above it.
const nice = (v, above = false) => {
  const p = 10 ** Math.floor(Math.log10(v) + 1e-9), n = v / p;
  return p * (above ? STEPS.find(s => s > n * 1.01) : STEPS.reduce((a, s) => Math.abs(s - n) < Math.abs(a - n) ? s : a));
};
// Three round limits that split the values into four levels. They follow how the values are
// spread, so one huge day does not turn every other day dark.
export function limits(values) {
  const v = values.filter(x => x > 0).sort((a, b) => a - b);
  if (!v.length) return [1, 2, 5];
  const out = [];
  for (const q of [0.35, 0.7, 0.92]) {
    let c = nice(v[Math.floor(q * (v.length - 1))]);
    if (out.length && c <= out.at(-1) * 1.01) c = nice(out.at(-1), true);
    out.push(c);
  }
  return out;
}
export const heatLevel = (v, cuts) => v > 0 ? 1 + cuts.filter(c => v >= c).length : 0;
export const heatKeys = ([a, b, c]) => ["None", `Under ${usdShort(a)}`, `${usdShort(a)} to ${usdShort(b)}`, `${usdShort(b)} to ${usdShort(c)}`, `${usdShort(c)} and up`]
  .map((l, i) => `<span><i style="background:var(--heat-${i})"></i>${l}</span>`).join("");
