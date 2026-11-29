/**
 * The suggested mapping (slice IS4m1b; ADR-140 Amendment 23 point 7; INDEX.md O10 (a); `spec/09_INGEST_STUDIO.md` §1.5; Scenario
 * MF, rows MF10 to MF12): worked out by the page from the profile's recognised patterns, **shown as suggestions, each confirmed by
 * the person one at a time, never stored, with no "accept all"** (`CLAUDE.md` rule 5's ground: nothing promoted on the person's
 * behalf). This function binds nothing and stores nothing; it says, for the fields of one item, which column the profile points at.
 *
 * The rule, in order:
 *  - a column is a candidate for a field when the profile recognised it (`pattern_matches`) as an adapter at `SUGGESTION_THRESHOLD`
 *    or more (the profiler's own `PATTERN_MATCH_THRESHOLD`, `services/ingest/profiler.py`), and either that adapter is the field's
 *    name (`msisdn` <- `contact_number` recognised as msisdn) or the column is the field's name (`delivered_at` <- `delivered_at`
 *    recognised as datetime); the suggestion passes the column through that adapter;
 *  - only an adapter of the catalogue that takes one column and no part: a structured or a many-column binding is the person's;
 *  - no column already read by a binding or ignored (`taken`), and no column suggested for two fields: the earlier field has it;
 *  - the best rate wins, the column's order in the profile breaking a tie; one suggestion a field, in the fields' order.
 */

/** The profiler's threshold for a recognised pattern (`services/ingest/profiler.py`, `PATTERN_MATCH_THRESHOLD`). */
export const SUGGESTION_THRESHOLD = 0.6;

export interface SuggestColumn {
  name: string;
  matches: { adapter: string; rate: number }[];
}
export interface Suggestion {
  field: string;
  column: string;
  adapter: string;
  rate: number;
}

export function suggestMapping(
  fields: readonly string[],
  columns: readonly SuggestColumn[],
  taken: ReadonlySet<string>,
  catalogue: readonly { name: string; arity: number; parts: readonly string[] }[],
): Suggestion[] {
  const plain = new Set(catalogue.filter((t) => t.arity === 1 && t.parts.length === 0).map((t) => t.name));
  const used = new Set<string>();
  const out: Suggestion[] = [];
  for (const field of fields) {
    let best: Suggestion | null = null;
    for (const column of columns) {
      if (taken.has(column.name) || used.has(column.name)) continue;
      for (const m of column.matches) {
        if (m.rate < SUGGESTION_THRESHOLD || !plain.has(m.adapter)) continue;
        if (m.adapter !== field && column.name !== field) continue;
        if (best === null || m.rate > best.rate) best = { field, column: column.name, adapter: m.adapter, rate: m.rate };
      }
    }
    if (best !== null) {
      used.add(best.column);
      out.push(best);
    }
  }
  return out;
}
