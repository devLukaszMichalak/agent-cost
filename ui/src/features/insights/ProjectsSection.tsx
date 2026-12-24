import { Show, createMemo, createSignal } from "solid-js";

import type { Project } from "../../api/types.ts";
import { Section } from "../../components/Section.tsx";
import { BarList } from "./BarList.tsx";
import { projectRow, TOP_PROJECTS, usedProviders } from "./projects.ts";
import { ProviderLegend } from "./ProviderLegend.tsx";

// Kept here so the list stays open when switching tabs.
const [showAll, setShowAll] = createSignal(false);

export function ProjectsSection(props: { projects: readonly Project[]; total: number }) {
  const shown = createMemo(() =>
    showAll() ? props.projects : props.projects.slice(0, TOP_PROJECTS),
  );
  return (
    <Section title="Cost by project">
      <Show
        when={shown().length > 0}
        fallback={<p class="text-muted text-[12.5px]">No usage in this period</p>}
      >
        <BarList
          rows={shown().map((project) => projectRow(project, props.total))}
          max={shown()[0]?.cost ?? 1}
        />
        <Show when={props.projects.length > TOP_PROJECTS}>
          <button
            type="button"
            class="text-muted hover:text-text mt-2 block cursor-pointer text-[12.5px] underline"
            onClick={() => setShowAll((all) => !all)}
          >
            {showAll() ? "Show fewer" : `Show all ${props.projects.length} projects`}
          </button>
        </Show>
        <ProviderLegend ids={usedProviders(shown())} />
      </Show>
    </Section>
  );
}
