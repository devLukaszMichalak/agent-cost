interface Props {
  label: string;
  title: string | undefined;
  right: boolean;
  /** The order of this column, or null if the table is sorted by another one. */
  descending: boolean | null;
  onSort: () => void;
}

/** A column head that sorts the table. */
export function SortCell(props: Props) {
  const order = () => {
    if (props.descending === null) return "none";
    return props.descending ? "descending" : "ascending";
  };
  return (
    <th
      aria-sort={order()}
      class={["border-line border-b p-2 font-normal", props.right ? "text-right" : "text-left"]}
    >
      <button
        type="button"
        title={props.title ?? `Sort by ${props.label.toLowerCase()}`}
        class={[
          "hover:text-text cursor-pointer text-[12.5px]",
          props.descending === null ? "text-muted" : "text-text",
        ]}
        onClick={() => props.onSort()}
      >
        {props.label}
        <span aria-hidden="true">{{ none: "", descending: " ↓", ascending: " ↑" }[order()]}</span>
      </button>
    </th>
  );
}
