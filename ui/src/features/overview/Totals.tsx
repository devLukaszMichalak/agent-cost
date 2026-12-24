import type { Summary } from "../../api/types.ts";
import { Section } from "../../components/Section.tsx";
import { Tile } from "../../components/Tile.tsx";
import { tokens, usd } from "../../lib/format.ts";

/** Token counts and what caching saved. */
export function Totals(props: { totals: Summary["totals"] }) {
  return (
    <Section title="Totals">
      <div class="grid grid-cols-6 gap-4">
        <Tile label="Processed tokens" value={tokens(props.totals.processed)} />
        <Tile label="Cache read" value={tokens(props.totals.cacheRead)} />
        <Tile label="Cache write" value={tokens(props.totals.cacheWrite)} />
        <Tile label="Uncached input" value={tokens(props.totals.uncached)} />
        <Tile label="Output" value={tokens(props.totals.output)} />
        <Tile label="Cache savings" value={usd(props.totals.savings)} />
      </div>
    </Section>
  );
}
