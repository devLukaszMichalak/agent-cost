// The 3D tab, drawn with three.js: the past year and the work week as towers, and projects with
// their sessions in orbit. Tower height and sphere volume are proportional to cost.
import {
  AmbientLight, Box3, BoxGeometry, BufferGeometry, CanvasTexture, Color, DirectionalLight, Group, InstancedMesh,
  Line, LineBasicMaterial, Matrix4, Mesh, MeshLambertMaterial, PerspectiveCamera, Raycaster, Scene,
  SphereGeometry, Sprite, SpriteMaterial, SRGBColorSpace, Vector2, Vector3, WebGLRenderer,
} from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { $, COLORS, NAMES, WEEKDAYS, esc, fmtDay, heatKeys, heatLevel, hideTip, hourName, limits, modelShade, showTip, tok, usd, usdShort } from "./format.js";

const NOTES = {
  year: "Every day of the past year. Taller means more expensive. The period buttons don't change this view.",
  week: "Cost by weekday and hour in the selected period. Taller means more expensive.",
  models: "What each model cost over time, newest model in front.",
  map: "Each sphere is a model. Its volume shows its total cost.",
  galaxy: "Each blue sphere is a project, and the spheres around it are its sessions. Volume shows cost.",
};
const HINT = " Drag to turn, scroll to zoom.";
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
const cssVar = name => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
const color = c => new Color(c.startsWith("var(") ? cssVar(c.slice(4, -1)) : c);

let kind = localStorage.scene in NOTES ? localStorage.scene : "year";
let data = null, renderer = null, camera, controls, scene, running = 0;
let world = null;       // { root, pick: [meshes], grow, tick, names } of the current view
let shown = null;       // the view the camera was last placed for
let started = 0, dirty = true, hovered = null, dragging = false;

// ---------- setup ----------

function setup() {
  const host = $("stage");
  try {
    renderer = new WebGLRenderer({ antialias: true, alpha: true });
  } catch {
    host.innerHTML = `<div class="empty">3D graphics are not available on this computer</div>`;
    return false;
  }
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  host.append(renderer.domElement);
  camera = new PerspectiveCamera(38, 1, 0.1, 2000);
  scene = new Scene();
  const sun = new DirectionalLight("#ffffff", 2.4);
  sun.position.set(-0.6, 1.5, 1);
  scene.add(new AmbientLight("#ffffff", 1.5), sun);
  controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.maxPolarAngle = Math.PI * 0.48;  // stay above the ground
  controls.addEventListener("start", () => { dragging = true; unhover(); });
  controls.addEventListener("end", () => { dragging = false; });
  new ResizeObserver(resize).observe(host);
  renderer.domElement.addEventListener("pointermove", hover);
  renderer.domElement.addEventListener("pointerleave", unhover);
  $("stageReset").onclick = () => { place(); dirty = true; };
  return true;
}

function resize() {
  const { clientWidth: w, clientHeight: h } = $("stage");
  if (!w || !h) return;
  renderer.setSize(w, h);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  dirty = true;
}

// Puts the camera as close as it can be with every corner of the view's box still visible.
function place() {
  const { box, from } = world, toCamera = from.clone().normalize();
  const right = new Vector3(0, 1, 0).cross(toCamera).normalize(), up = toCamera.clone().cross(right);
  const tall = Math.tan(camera.fov * Math.PI / 360), wide = tall * camera.aspect;
  const corners = [0, 1, 2, 3, 4, 5, 6, 7].map(i =>
    new Vector3(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z));
  const target = box.getCenter(new Vector3());
  let distance = 1;
  for (let pass = 0; pass < 8; pass++) {
    const seen = corners.map(c => { const d = c.clone().sub(target); return [d.dot(right), d.dot(up), d.dot(toCamera)]; });
    distance = Math.max(...seen.map(([x, y, near]) => Math.max(Math.abs(x) / wide, Math.abs(y) / tall) + near));
    // Near corners look bigger, so shift the target until the margins on both sides are equal.
    const edge = i => { const v = seen.map(s => s[i] / (distance - s[2])); return (Math.max(...v) + Math.min(...v)) / 2 * distance; };
    target.addScaledVector(right, edge(0)).addScaledVector(up, edge(1));
  }
  distance *= 1.03;
  controls.target.copy(target);
  camera.position.copy(toCamera).multiplyScalar(distance).add(target);
  controls.minDistance = distance * 0.1;
  controls.maxDistance = distance * 2;
  controls.update();
}

function frame(now) {
  running = requestAnimationFrame(frame);
  const t = Math.min(1, (now - started) / 800);
  if (world.grow && world.root.userData.t !== t) {
    world.grow.scale.y = calm ? 1 : Math.max(0.001, 1 - (1 - t) ** 3);
    world.root.userData.t = t;
    dirty = true;
  }
  if (world.tick && !calm && !hovered) { world.tick(now); dirty = true; }
  if (controls.update()) dirty = true;
  if (dirty) { if (world.names) declutter(world.names); renderer.render(scene, camera); dirty = false; }  // nothing moved: leave the GPU alone
}

// Hides names that would cover a name earlier in the list (the more expensive ones come first).
function declutter(names) {
  const { clientWidth: w, clientHeight: h } = renderer.domElement, scale = h / 2 / Math.tan(camera.fov * Math.PI / 360);
  const taken = [], at = new Vector3();
  camera.updateMatrixWorld();
  for (const s of names) {
    s.getWorldPosition(at);
    const size = scale / -at.clone().applyMatrix4(camera.matrixWorldInverse).z;
    at.project(camera);
    const x = (at.x + 1) / 2 * w, y = (1 - at.y) / 2 * h, a = s.scale.x * size / 2, b = s.scale.y * size * 0.4;
    s.visible = !taken.some(t => Math.abs(t.x - x) < t.a + a && Math.abs(t.y - y) < t.b + b);
    if (s.visible) taken.push({ x, y, a, b });
  }
}

// ---------- hover ----------

const ray = new Raycaster(), mouse = new Vector2();
function hover(e) {
  if (dragging || !world) return;
  const box = renderer.domElement.getBoundingClientRect();
  mouse.set((e.clientX - box.x) / box.width * 2 - 1, 1 - (e.clientY - box.y) / box.height * 2);
  ray.setFromCamera(mouse, camera);
  const hit = ray.intersectObjects(world.pick)[0];
  if (!hit) return unhover();
  if (hovered?.mesh !== hit.object || hovered.id !== hit.instanceId) {
    unhover();
    hovered = { mesh: hit.object, id: hit.instanceId, color: new Color() };
    hit.object.getColorAt(hit.instanceId, hovered.color);
    paint(hit.object, hit.instanceId, hovered.color.clone().lerp(new Color("#ffffff"), 0.45));
  }
  showTip(e, ...hit.object.userData.tips[hit.instanceId]);
}
function unhover() {
  if (hovered) paint(hovered.mesh, hovered.id, hovered.color);
  hovered = null;
  hideTip();
}
function paint(mesh, id, c) {
  mesh.setColorAt(id, c);
  mesh.instanceColor.needsUpdate = true;
  dirty = true;
}

// ---------- building blocks ----------

// Many copies of one shape: items are { matrix, color, tip }.
function copies(geometry, items) {
  const mesh = new InstancedMesh(geometry, new MeshLambertMaterial(), items.length);
  items.forEach((it, i) => { mesh.setMatrixAt(i, it.matrix); mesh.setColorAt(i, it.color); });
  mesh.userData.tips = items.map(it => it.tip);
  return mesh;
}

// Text that always faces the camera. With `front` it is drawn over everything, with an outline.
// `anchor` is the part of the text placed at x: 0 its left end, 0.5 its middle, 1 its right end.
function label(text, x, y, z, height, shade = "--text-2", front = false, anchor = 0.5) {
  const canvas = document.createElement("canvas"), g = canvas.getContext("2d");
  const font = `600 48px "Segoe UI", system-ui, sans-serif`;
  g.font = font;
  canvas.width = Math.ceil(g.measureText(text).width) + 24;
  canvas.height = 64;
  g.font = font;
  g.fillStyle = cssVar(shade);
  g.textBaseline = "middle";
  if (front) {
    g.strokeStyle = cssVar("--bg");
    g.lineWidth = 14;
    g.lineJoin = "round";
    g.strokeText(text, 12, 34);
  }
  g.fillText(text, 12, 34);
  const map = new CanvasTexture(canvas);
  map.colorSpace = SRGBColorSpace;
  const sprite = new Sprite(new SpriteMaterial({ map, transparent: true, depthWrite: false, depthTest: !front }));
  if (front) sprite.renderOrder = 1;
  sprite.scale.set(height * canvas.width / canvas.height, height, 1);
  sprite.center.set(anchor, 0.5);
  sprite.position.set(x, y, z);
  return sprite;
}

// A grid of towers centred on the origin; cells are { x, z, v, tip } and colored by cost unless
// they have a color. `left` is the room the labels on the left need.
function towers(cells, { width, depth, cell, top, labels, left = 2 }) {
  const root = new Group(), grow = new Group();
  const cuts = limits(cells.map(c => c.v)), max = Math.max(...cells.map(c => c.v)) || 1;
  const heats = [0, 1, 2, 3, 4].map(i => color(`var(--heat-${i})`));
  const geometry = new BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
  const height = v => 0.08 + v / max * top;
  const mesh = copies(geometry, cells.map(c => ({
    matrix: new Matrix4().makeScale(cell.x, height(c.v), cell.z).setPosition(c.x - width / 2, 0, c.z - depth / 2),
    color: c.color || heats[heatLevel(c.v, cuts)], tip: c.tip,
  })));
  grow.add(mesh);
  root.add(grow);
  for (const [text, x, z, size, anchor] of labels) root.add(label(text, x - width / 2, 0, z - depth / 2, size, "--text-2", false, anchor));
  const peak = cells.reduce((a, c) => c.v > a.v ? c : a);
  if (peak.v > 0) root.add(label(usd(peak.v), peak.x - width / 2, height(peak.v) + top * 0.1, peak.z - depth / 2, top * 0.11, "--text"));
  $("stageKeys").innerHTML = heatKeys(cuts);
  const box = new Box3(new Vector3(-width / 2 - left, 0, -depth / 2 - 1), new Vector3(width / 2 + 1, top * 1.15, depth / 2 + 3));
  return { root, grow, pick: [mesh], box };
}

// ---------- views ----------

function year({ calendar: { start, end, days } }) {
  const cells = [], labels = [], at = new Date(start + "T12:00:00"), Z = 1.5;
  // Leave out the months before the first usage, but show at least half a year.
  const first = new Date(Object.keys(days).sort()[0] + "T12:00:00"), latest = new Date(end + "T12:00:00");
  const skip = Math.min((first - at) / 864e5, (latest - at) / 864e5 - 26 * 7);
  if (skip > 0) at.setDate(at.getDate() + Math.floor(skip / 7) * 7);
  const iso = t => `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}-${String(t.getDate()).padStart(2, "0")}`;
  let month = at.getMonth(), week = 0;
  for (let i = 0; iso(at) <= end; i++, at.setDate(at.getDate() + 1)) {
    const key = iso(at), v = days[key] || 0;
    week = Math.floor(i / 7);
    if (i % 7 === 0 && at.getMonth() !== month) {
      month = at.getMonth();
      labels.push([fmtDay(key, { month: "short" }), week + 0.5, 7 * Z + 0.6, 1.3]);
    }
    cells.push({ x: week, z: i % 7 * Z, v, tip: [fmtDay(key, { weekday: "short", month: "short", day: "numeric", year: "numeric" }), [["Cost", usd(v)]]] });
  }
  for (const d of [0, 2, 4]) labels.push([WEEKDAYS[d].slice(0, 3), -2.2, d * Z, 1.2]);
  return { ...towers(cells, { width: week, depth: 6 * Z, cell: { x: 0.84, z: Z - 0.16 }, top: 12, labels }), from: new Vector3(-0.45, 0.6, 1) };
}

function week({ hours, total }) {
  const cells = [], labels = [], X = 1.15, Z = 1.5;
  hours.forEach((row, d) => {
    labels.push([WEEKDAYS[d].slice(0, 3), -1.9, d * Z, 0.9]);
    row.forEach((v, h) => cells.push({ x: h * X, z: d * Z, v, tip: [`${WEEKDAYS[d]} · ${hourName(h)}–${hourName(h + 1)}`,
      [["Cost", usd(v)], ["Share of cost", (total ? v / total * 100 : 0).toFixed(1) + "%"]]] }));
  });
  for (let h = 0; h < 24; h += 3) labels.push([hourName(h), h * X, 7 * Z, 0.85]);
  return { ...towers(cells, { width: 23 * X, depth: 6 * Z, cell: { x: X - 0.14, z: Z - 0.14 }, top: 8, labels }), from: new Vector3(-0.45, 0.7, 1) };
}

const modelKeys = (list, ranks) => list.map(m => `<span><i style="background:${modelShade(ranks, m.model, m.provider)}"></i>${esc(m.model)}</span>`).join("");

function models({ models: all, ranks }) {
  const byCost = [...all].sort((a, b) => b.cost - a.cost).slice(0, 12);  // more rows would hide each other
  const firstDay = m => Object.keys(m.days).sort()[0];
  const rows = byCost.sort((a, b) => firstDay(a) < firstDay(b) ? -1 : 1);
  const used = rows.flatMap(m => Object.keys(m.days)).sort();
  const noon = d => new Date(d + "T12:00:00"), dayOf = d => Math.round((noon(d) - noon(used[0])) / 864e5);
  const span = dayOf(used.at(-1)) + 1, weekly = span > 45, columns = Math.ceil(span / (weekly ? 7 : 1));
  const X = Math.min(3, Math.max(1, 30 / columns)), Z = 1.7, cells = [], labels = [];
  const dateOf = c => { const d = noon(used[0]); d.setDate(d.getDate() + c * (weekly ? 7 : 1)); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
  const size = Math.max(0.8, Math.max(columns * X, rows.length * Z * 1.6) / 42);
  rows.forEach((m, r) => {
    const sums = Array(columns).fill(0), shade = color(modelShade(ranks, m.model, m.provider)), floor = color("var(--heat-0)");
    for (const [d, c] of Object.entries(m.days)) sums[Math.floor(dayOf(d) / (weekly ? 7 : 1))] += c;
    sums.forEach((v, c) => cells.push({ x: c * X, z: r * Z, v, color: v > 0 ? shade : floor,
      tip: [m.model, [[weekly ? `Week from ${fmtDay(dateOf(c))}` : fmtDay(dateOf(c)), usd(v)], ["Whole period", usd(m.cost)]]] }));
    labels.push([m.model, -X, r * Z, size, 1]);
  });
  const step = Math.ceil(columns * X / 7 / X);  // about seven dates along the front
  for (let c = 0; c < columns; c += step) labels.push([fmtDay(dateOf(c)), c * X, rows.length * Z + 0.4, size]);
  const longest = Math.max(...rows.map(m => m.model.length));
  const view = towers(cells, { width: (columns - 1) * X, depth: (rows.length - 1) * Z, cell: { x: X - 0.14, z: 0.9 }, top: 9, labels, left: X + longest * size * 0.42 });
  $("stageKeys").innerHTML = modelKeys(rows, ranks);
  return { ...view, from: new Vector3(-0.3, 0.75, 1) };
}

function map({ models: all, ranks }) {
  const list = all.filter(m => m.calls >= 20).sort((a, b) => b.cost - a.cost);  // fewer calls say little about a model
  const rate = m => m.cost / m.calls * 100, W = 20, H = 11, TICKS = 4;
  const tick = v => tok(Math.round(v)).replace(".0", "");
  // A round axis end that leaves some room above the highest value and divides into round ticks.
  const end = v => { const p = 10 ** Math.floor(Math.log10(v * 1.08)), n = v * 1.08 / p; return p * [1, 1.2, 1.6, 2, 2.4, 3.2, 4, 6, 8, 10].find(s => s >= n - 1e-9); };
  const axis = f => end(Math.max(...list.map(f)));
  const xEnd = axis(m => m.context), yEnd = axis(rate), zEnd = axis(m => m.output);
  const root = new Group(), grid = new LineBasicMaterial({ color: color("#383838") }), drop = new LineBasicMaterial({ color: color("#6e6e6e") });
  const line = (material, ...p) => root.add(new Line(new BufferGeometry().setFromPoints(p.map(v => new Vector3(...v))), material));
  const L = -W / 2, R = W / 2;
  for (let i = 0; i <= TICKS; i++) {
    const t = i / TICKS, a = L + t * W, h = t * H;
    line(grid, [a, 0, L], [a, 0, R]);
    line(grid, [L, 0, a], [R, 0, a]);
    line(grid, [L, h, R], [L, h, L], [R, h, L]);
    line(grid, [a, 0, L], [a, H, L]);
    line(grid, [L, 0, a], [L, H, a]);
    root.add(label(tick(xEnd * t), a, 0, R + 1, 0.75));
    if (i) root.add(label(tick(zEnd * t), R + 0.6, 0, a, 0.75, "--text-2", false, 0));
    if (i) root.add(label(usdShort(yEnd * t), L - 0.4, h, R, 0.75, "--text-2", false, 1));
  }
  root.add(label("Context per call (tokens)", 0, 0, R + 2.6, 0.85, "--text"),
           label("Output per call", R + 3.2, 0, 0, 0.85, "--text", false, 0),
           label("Cost per 100 calls", L - 0.4, H + 1, R, 0.85, "--text"));
  const biggest = list[0].cost, names = [];
  const items = list.map(m => {
    const x = L + m.context / xEnd * W, y = rate(m) / yEnd * H, z = L + m.output / zEnd * W, r = Math.max(0.16, 1.25 * Math.cbrt(m.cost / biggest));
    line(drop, [x, 0, z], [x, y, z]);
    names.push(label(m.model, x, y + r + 0.45, z, 0.7, "--text", true));
    return { matrix: new Matrix4().makeScale(r, r, r).setPosition(x, y, z), color: color(modelShade(ranks, m.model, m.provider)),
      tip: [m.model, [["Cost per 100 calls", usd(rate(m))], ["Context per call", `${tok(Math.round(m.context))} tokens`],
        ["Output per call", `${tok(Math.round(m.output))} tokens`], ["Calls", m.calls.toLocaleString("en-US")], ["Total cost", usd(m.cost)]]] };
  });
  const mesh = copies(new SphereGeometry(1, 32, 20), items);
  root.add(mesh, ...names);
  $("stageKeys").innerHTML = modelKeys(list, ranks);
  return { root, names, pick: [mesh], box: new Box3(new Vector3(L - 3, 0, L), new Vector3(R + 5, H + 1.5, R + 3)), from: new Vector3(0.55, 0.5, 1) };
}

function galaxy({ projects }) {
  const root = new Group(), pick = [], spins = [], placed = [], names = [];
  const radius = cost => 0.12 * Math.cbrt(cost);  // volume follows cost
  const ball = new SphereGeometry(1, 24, 16), blue = color("var(--heat-2)");
  const orbit = new LineBasicMaterial({ color: color("#333333") });
  const agent = Object.fromEntries(Object.keys(COLORS).map(id => [id, color(COLORS[id])]));
  const sphere = (r, x, z) => new Matrix4().makeScale(r, r, r).setPosition(x, 0, z);

  projects.forEach((p, n) => {
    const core = radius(p.cost), disc = new Group(), items = [];
    // Fill rings from the inside out, biggest sessions first.
    let ring = core, i = 0;
    while (i < p.sessions.length) {
      const big = radius(p.sessions[i].cost), r = ring + big + 0.1, row = [];
      for (let used = 0; i < p.sessions.length; i++) {
        const need = (2 * radius(p.sessions[i].cost) + 0.08) / r;
        if (row.length && used + need > 2 * Math.PI) break;
        used += need;
        row.push(p.sessions[i]);
      }
      row.forEach(({ provider: id, cost, day }, k) => {
        const a = k / row.length * 2 * Math.PI + r * 2.4;
        items.push({ matrix: sphere(radius(cost), Math.cos(a) * r, Math.sin(a) * r), color: agent[id],
          tip: [p.name, [[NAMES[id], usd(cost), COLORS[id]], ["Started", fmtDay(day)]]] });
      });
      const circle = Array.from({ length: 97 }, (_, k) => new Vector3(Math.cos(k / 48 * Math.PI) * r, 0, Math.sin(k / 48 * Math.PI) * r));
      disc.add(new Line(new BufferGeometry().setFromPoints(circle), orbit));
      ring = r + big;
    }
    // Walk outwards along a spiral to the first free spot, so big projects end up in the middle.
    let x = 0, z = 0;
    for (let s = 0; placed.some(q => Math.hypot(q.x - x, q.z - z) < q.r + ring + 0.35); s += 0.1) {
      x = Math.cos(s * 1.7) * s * 0.35 * 1.35;  // wider than deep, like the window
      z = Math.sin(s * 1.7) * s * 0.35;
    }
    placed.push({ x, z, r: ring });
    const middle = copies(ball, [{ matrix: sphere(core, 0, 0), color: blue,
      tip: [p.name, [["Cost", usd(p.cost)], ["Sessions", p.sessions.length.toLocaleString("en-US")]]] }]);
    const sessions = copies(ball, items);
    disc.add(sessions);
    const system = new Group();
    system.add(middle, disc);
    system.rotation.set(Math.sin(n * 2.1) * 0.16, 0, Math.cos(n * 1.3) * 0.16);
    system.position.set(x, 0, z);
    names.push(label(p.name, x, core + 0.4, z, 0.46, "--text", true));
    root.add(system);
    pick.push(middle, sessions);
    spins.push([disc, 0.05 / Math.sqrt(ring + 0.3)]);
  });

  root.add(...names);
  const lo = f => Math.min(...placed.map(q => q[f] - q.r)), hi = f => Math.max(...placed.map(q => q[f] + q.r));
  const box = { x: [lo("x"), hi("x")], z: [lo("z"), hi("z")] };
  root.position.set(-(box.x[0] + box.x[1]) / 2, 0, -(box.z[0] + box.z[1]) / 2);
  $("stageKeys").innerHTML = `<span><i style="background:var(--heat-2)"></i>Project</span>` + Object.keys(NAMES)
    .filter(id => projects.some(p => p.providers[id] > 0)).map(id => `<span><i style="background:${COLORS[id]}"></i>${NAMES[id]} session</span>`).join("");
  const half = new Vector3((box.x[1] - box.x[0]) / 2 + 0.3, 0.6, (box.z[1] - box.z[0]) / 2 + 0.3);
  return { root, names, pick, box: new Box3(half.clone().negate(), half), from: new Vector3(0, 1, 1),
    tick: now => spins.forEach(([g, speed]) => { g.rotation.y = now / 1000 * speed; }) };
}

// ---------- entry points ----------

$("scenes").onclick = e => {
  const b = e.target.closest("button"); if (!b) return;
  kind = localStorage.scene = b.dataset.s;
  render(data);
};

export function render(d) {
  data = d;
  [...$("scenes").children].forEach(b => b.setAttribute("aria-pressed", b.dataset.s === kind));
  if (!renderer && !setup()) return;
  unhover();
  if (world) {
    scene.remove(world.root);
    world.root.traverse(o => { o.geometry?.dispose(); o.material?.map?.dispose(); o.material?.dispose(); o.dispose?.(); });
    world = null;
  }
  $("stage").querySelector(".empty")?.remove();
  const nothing = kind === "year" ? !Object.keys(d.calendar.days).length
    : kind === "map" ? !d.models.some(m => m.calls >= 20) : !d.projects.length;
  renderer.domElement.hidden = nothing;
  $("stageNote").textContent = NOTES[kind] + (nothing ? "" : HINT);
  $("stageKeys").innerHTML = "";
  if (nothing) {
    stop();
    shown = null;
    $("stage").insertAdjacentHTML("beforeend", `<div class="empty">${kind === "map" && d.models.length ? "No model has 20 calls in this period" : "No usage in this period"}</div>`);
    return;
  }
  world = { year, week, models, map, galaxy }[kind](d);
  scene.add(world.root);
  renderer.domElement.setAttribute("role", "img");
  renderer.domElement.setAttribute("aria-label", NOTES[kind]);
  resize();
  started = performance.now();
  const view = kind === "galaxy" ? `galaxy ${world.box.max.x}` : kind;
  if (shown !== view) { place(); shown = view; }  // a rescan keeps the angle you chose
  if (!running) running = requestAnimationFrame(frame);
}

export function stop() {
  cancelAnimationFrame(running);
  running = 0;
}
