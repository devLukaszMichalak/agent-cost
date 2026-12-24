import { For, Show, createMemo, createSignal } from "solid-js";

import { getInsights, getSpace } from "../../api/client.ts";
import type { Insights } from "../../api/types.ts";
import { Legend } from "../../components/Legend.tsx";
import { Segmented } from "../../components/Segmented.tsx";
import type { Period } from "../../lib/periods.ts";
import { createSetting } from "../../lib/settings.ts";
import type { Metric } from "./metrics.ts";
import { METRICS, callsOf, ranked, compact } from "./metrics.ts";
import type { SceneId } from "./scenes.ts";
import { SCENES, makePlan, needsEvents } from "./scenes.ts";
import { StageView } from "./StageView.tsx";
import type { Playback } from "./views/network.ts";

const control = "border-line bg-surface cursor-pointer rounded-lg border px-3 py-1.5 text-[13px]";
function createSpace(props: { period: Period; scans: number }) {
  const request = createMemo(() => ({ period: props.period, scan: props.scans }));
  const insights = createMemo(() => getInsights(request().period));
  const [sceneId, setSceneId] = createSetting(
    "scene",
    SCENES.map((s) => s.id),
    "year",
  );
  const [metric, setMetric] = createSetting(
    "spaceMetric",
    METRICS.map((m) => m.id),
    "cost",
  );
  const [resetView, setResetView] = createSignal<{ run: () => void } | null>(null);
  const [selected, setSelection] = createSignal({ id: -1, period: "" });
  const select = (id: number) => setSelection({ id, period: props.period.id });
  const scene = createMemo(() => SCENES.find((s) => s.id === sceneId()) ?? SCENES[0]);
  const calls = createCalls(request, insights, sceneId, metric);
  const sessions = createMemo(() =>
    sceneId() === "dna" ? ranked(calls(), metric(), (c) => c.session) : [],
  );
  const session = () =>
    sessions().find(
      (g) => g.first.session === selected().id && selected().period === props.period.id,
    )?.first.session ??
    sessions()[0]?.first.session ??
    -1;
  const { position, playing, clock } = createClock();
  const result = createMemo(() =>
    makePlan(sceneId(), insights(), { metric: metric(), calls: calls() }, session(), clock),
  );
  const plan = createMemo(() => {
    const r = result();
    return typeof r === "string" ? null : r;
  });
  const empty = createMemo(() => {
    const r = result();
    return typeof r === "string" ? r : null;
  });
  const stamp = () => {
    const a = calls()[0]?.ts ?? 0,
      b = calls().at(-1)?.ts ?? a;
    return new Date(a + (b - a) * Math.min(1, (position() * 45) / 44)).toLocaleString();
  };
  function choose(id: string) {
    const next = SCENES.find((s) => s.id === id);
    if (next) {
      clock.playing = false;
      clock.progress = 0;
      clock.report(0);
      setSceneId(next.id);
    }
  }
  function move(step: number) {
    choose(SCENES[(SCENES.indexOf(scene()) + step + SCENES.length) % SCENES.length]?.id ?? "year");
  }
  return {
    scene,
    sceneId,
    move,
    choose,
    metric,
    setMetric,
    resetView,
    setResetView,
    plan,
    empty,
    session,
    sessions,
    select,
    clock,
    stamp,
    position,
    playing,
  };
}
export function SpaceTab(props: { period: Period; scans: number }) {
  const state = createSpace(props);
  const {
    scene,
    sceneId,
    move,
    choose,
    metric,
    setMetric,
    resetView,
    setResetView,
    plan,
    empty,
    session,
    sessions,
    select,
  } = state;
  return (
    <main class="flex h-[calc(100vh-63px)] min-h-120 flex-col px-7 py-4">
      <div class="flex flex-wrap items-center gap-2">
        <button class={control} type="button" aria-label="Previous view" onClick={() => move(-1)}>
          ‹
        </button>
        <select
          aria-label="3D view"
          class={control + " w-56"}
          value={sceneId()}
          onChange={(e) => choose(e.currentTarget.value)}
        >
          <For each={SCENES}>{(s) => <option value={s.id}>{s.label}</option>}</For>
        </select>
        <button class={control} type="button" aria-label="Next view" onClick={() => move(1)}>
          ›
        </button>
        <Segmented label="3D metric" options={METRICS} value={metric()} onChange={setMetric} />
        <button class={control + " ml-auto"} type="button" onClick={() => resetView()?.run()}>
          Reset view
        </button>
      </div>
      <p class="text-muted mt-2 text-[12.5px]">
        {scene().note} {plan() ? "Drag to turn, scroll to zoom." : ""}
      </p>
      <Show when={sceneId() === "dna" && plan()}>
        <select
          class={control + " mt-2 max-w-full self-start"}
          aria-label="Session"
          value={String(session())}
          onChange={(e) => select(Number(e.currentTarget.value))}
        >
          <For each={sessions()}>
            {(g) => (
              <option value={g.first.session}>
                #{g.first.session + 1} · {g.first.project} · {new Date(g.first.ts).toLocaleString()}{" "}
                · {g.list.length} calls · {compact(metric(), g.value)}
              </option>
            )}
          </For>
        </select>
      </Show>
      <Show when={sceneId() === "replay" && plan()}>
        <Replay state={state} />
      </Show>
      <StageView
        view={sceneId()}
        description={scene().note}
        plan={plan()}
        emptyText={empty()}
        onReady={(run) => setResetView({ run })}
      />
      <Legend entries={plan()?.legend ?? []} />
    </main>
  );
}
function Replay(props: { state: ReturnType<typeof createSpace> }) {
  const { clock, stamp, position, playing } = props.state;
  return (
    <div class="mt-2 flex items-center gap-3 text-xs tabular-nums">
      <button
        class={control}
        type="button"
        onClick={() => {
          if (clock.progress === 1) clock.progress = 0;
          clock.playing = !clock.playing;
          clock.report(clock.progress);
        }}
      >
        {playing() ? "Pause" : position() === 1 ? "Restart" : "Play"}
      </button>
      <input
        aria-label="Replay position"
        class="min-w-0 flex-1"
        type="range"
        min="0"
        max="1"
        step="0.0001"
        value={position()}
        onInput={(e) => {
          clock.progress = Number(e.currentTarget.value);
          clock.report(clock.progress);
        }}
      />
      <span>{stamp()}</span>
      <select
        class={control}
        aria-label="Playback speed"
        value={String(clock.speed)}
        onChange={(e) => {
          clock.speed = Number(e.currentTarget.value);
        }}
      >
        <For each={[0.25, 0.5, 1, 2, 4]}>{(speed) => <option value={speed}>{speed}×</option>}</For>
      </select>
    </div>
  );
}
function createCalls(
  request: () => { period: Period },
  insights: () => Insights,
  sceneId: () => SceneId,
  metric: () => Metric,
) {
  const source = createMemo(() =>
    sceneId() === "year"
      ? "year"
      : needsEvents(sceneId()) || metric() !== "cost"
        ? "period"
        : "none",
  );
  const events = createMemo(async () => {
    const { period } = request();
    if (source() === "none" || (source() === "year" && metric() === "cost")) return [];
    const data = await getSpace(
      source() === "year" ? { ...period, days: 371, hourly: false, today: false } : period,
    );
    return data;
  });
  const calls = createMemo(() => {
    const data = events();
    return Array.isArray(data) ? [] : callsOf(data, insights().ranks);
  });
  return calls;
}
function createClock() {
  const [position, setPosition] = createSignal(0);
  const [playing, setPlaying] = createSignal(false);
  const clock: Playback = {
    progress: 0,
    playing: false,
    speed: 1,
    report: (p) => {
      setPosition(p);
      setPlaying(clock.playing);
    },
  };
  return { position, playing, clock };
}
