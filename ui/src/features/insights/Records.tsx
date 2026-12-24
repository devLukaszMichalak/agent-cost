import { For } from "solid-js";

import type { Insights } from "../../api/types.ts";
import { Tile } from "../../components/Tile.tsx";
import { recordTiles } from "./records.ts";

export function Records(props: { insights: Insights }) {
  return (
    <div class="grid grid-cols-4 gap-x-4 gap-y-5.5">
      <For each={recordTiles(props.insights)}>
        {(tile) => <Tile label={tile.label} value={tile.value} detail={tile.detail} />}
      </For>
    </div>
  );
}
