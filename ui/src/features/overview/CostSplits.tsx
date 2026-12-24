import type { Summary } from "../../api/types.ts";
import { SplitBar } from "./SplitBar.tsx";

/** Cost by type of token and by speed. */
export function CostSplits(props: { data: Summary }) {
  const byType = () => {
    const { input, cacheRead, cacheWrite, output } = props.data.byType;
    return [
      { label: "Input", cost: input, color: "var(--color-type-input)" },
      { label: "Cache read", cost: cacheRead, color: "var(--color-type-read)" },
      { label: "Cache write", cost: cacheWrite, color: "var(--color-type-write)" },
      { label: "Output", cost: output, color: "var(--color-type-output)" },
    ];
  };
  const bySpeed = () => {
    const { standard, fast } = props.data.bySpeed;
    return [
      { label: "Standard", cost: standard, color: "var(--color-type-read)" },
      { label: "Fast", cost: fast, color: "var(--color-type-write)" },
    ];
  };
  return (
    <section class="mt-8 grid grid-cols-2 gap-12">
      <SplitBar title="Cost by type" parts={byType()} />
      <SplitBar title="Cost by speed" parts={bySpeed()} />
    </section>
  );
}
