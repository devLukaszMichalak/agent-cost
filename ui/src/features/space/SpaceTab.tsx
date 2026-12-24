import { createMemo, createSignal } from "solid-js";

import { getInsights } from "../../api/client.ts";
import { Legend } from "../../components/Legend.tsx";
import { Segmented } from "../../components/Segmented.tsx";
import type { Period } from "../../lib/periods.ts";
import { createSetting } from "../../lib/settings.ts";
import { SCENES } from "./scenes.ts";
import { StageView } from "./StageView.tsx";

const SCENE_IDS = SCENES.map((scene) => scene.id);
const HINT = "Drag to turn, scroll to zoom.";

/** Usage as three-dimensional scenes. */
export function SpaceTab(props: { period: Period; scans: number }) {
  const request = () => ({ period: props.period, scan: props.scans }); // a scan brings new data
  const insights = createMemo(() => getInsights(request().period));
  const [sceneId, setSceneId] = createSetting("scene", SCENE_IDS, "year");
  const [resetView, setResetView] = createSignal<{ run: () => void } | null>(null);

  const scene = createMemo(() => SCENES.find(({ id }) => id === sceneId()));
  const emptyText = createMemo(() => scene()?.emptyText(insights()) ?? null);
  const plan = createMemo(() =>
    emptyText() === null ? (scene()?.plan(insights()) ?? null) : null,
  );
  const note = () => scene()?.note ?? "";

  return (
    // 63px is the height of the header.
    <main class="flex h-[calc(100vh-63px)] min-h-120 flex-col px-7 py-4">
      <div class="flex min-h-8 items-center gap-4.5">
        <Segmented label="3D view" options={SCENES} value={sceneId()} onChange={setSceneId} />
        <p class="text-muted flex-1 text-[12.5px]">{plan() ? `${note()} ${HINT}` : note()}</p>
        <button
          type="button"
          class="border-line bg-surface flex-none cursor-pointer rounded-lg border px-3 py-1.5 text-[13px]"
          onClick={() => resetView()?.run()}
        >
          Reset view
        </button>
      </div>
      <StageView
        view={sceneId()}
        description={note()}
        plan={plan()}
        emptyText={emptyText()}
        onReady={(run) => setResetView({ run })}
      />
      <Legend entries={plan()?.legend ?? []} />
    </main>
  );
}
