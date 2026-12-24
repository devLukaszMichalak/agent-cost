import { Show, createEffect, createSignal, onSettled } from "solid-js";

import { Stage } from "./Stage.ts";
import type { Viewpoint } from "./Stage.ts";
import type { Plan } from "./world.ts";

interface Props {
  /** What is on screen. A different view places the camera again. */
  view: string;
  /** What the picture shows, for screen readers. */
  description: string;
  plan: Plan | null;
  /** Shown when there is no plan. */
  emptyText: string | null;
  /** Hands out a function that puts the camera back. */
  onReady: (resetView: () => void) => void;
}

let lastViewpoint: Viewpoint | null = null; // keeps the angle while another tab is open

/** The canvas. Lives as long as the 3D tab is open. */
export function StageView(props: Props) {
  const [stage, setStage] = createSignal<Stage | null>(null);
  const [failed, setFailed] = createSignal(false);
  let host: HTMLDivElement | undefined;

  onSettled(() => {
    const created = host && createStage(host);
    if (!created) {
      setFailed(true);
      return undefined;
    }
    setStage(created);
    props.onReady(() => created.resetView());
    return () => {
      lastViewpoint = created.viewpoint;
      created.dispose();
    };
  });

  createEffect(
    () => ({
      stage: stage(),
      plan: props.plan,
      view: props.view,
      description: props.description,
    }),
    (now) => {
      if (now.stage) draw(now.stage, now.plan, now.view, now.description);
    },
  );

  const message = () =>
    failed() ? "3D graphics are not available on this computer" : props.emptyText;
  return (
    <div
      ref={(element) => {
        host = element;
      }}
      class="relative mt-2 min-h-0 flex-1 [&>canvas]:absolute [&>canvas]:inset-0 [&>canvas]:cursor-grab [&>canvas]:touch-none [&>canvas]:active:cursor-grabbing"
    >
      <Show when={message()}>
        {(text) => (
          <p class="text-muted absolute inset-0 grid place-items-center text-center">{text()}</p>
        )}
      </Show>
    </div>
  );
}

function createStage(host: HTMLElement): Stage | null {
  try {
    return new Stage(host);
  } catch {
    return null; // no WebGL
  }
}

function draw(stage: Stage, plan: Plan | null, view: string, description: string): void {
  if (!plan) {
    stage.clear();
    stage.forgetView();
    return;
  }
  stage.canvas.setAttribute("aria-label", description);
  stage.show(plan.build(), `${view} ${plan.extent ?? ""}`);
  if (lastViewpoint) stage.restore(lastViewpoint);
  lastViewpoint = null;
}
