import type { ParentProps } from "solid-js";

interface Props {
  /** For numbers. */
  right?: boolean;
  muted?: boolean;
  class?: string;
}

export function HeadCell(props: ParentProps<Props>) {
  return (
    <th
      class={[
        "border-line text-muted border-b p-2 text-[12.5px] font-normal",
        props.right ? "text-right" : "text-left",
      ]}
    >
      {props.children}
    </th>
  );
}

export function Cell(props: ParentProps<Props>) {
  return (
    <td
      class={[
        "border-line border-b px-2 py-2.5",
        props.class,
        { "text-right tabular-nums": props.right, "text-muted": props.muted },
      ]}
    >
      {props.children}
    </td>
  );
}
