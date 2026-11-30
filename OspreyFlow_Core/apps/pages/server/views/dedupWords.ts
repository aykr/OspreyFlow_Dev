/**
 * The deduplication key on Connect's form, on the GOV.UK tree: the words and the plain logic they read from (slice IS5f3; ADR-127
 * decision 5; scenario CN, rows CN23 to CN32), re-expressed from the React control (`apps/workspace/src/ingest/DeduplicateControl.tsx`).
 * `cleanBinding`, `singleColumn`, `describeBinding` and `oneColumnTransforms` are React's written once more, held to React's own by
 * `test/govuk/studio-deduplicate.test.ts` (CN23, CN26). Nothing here is a page or a call.
 */

/** A `FieldBinding` as the route serialises it: a source field, optionally through a transform, never an expression (rule 8). */
export type Binding = Record<string, unknown>;

/** A binding with its unset entries dropped, so what is sent back is what the author set (React's `cleanBinding`). */
export function cleanBinding(binding: Binding): Binding {
  return Object.fromEntries(Object.entries(binding).filter(([, value]) => value !== null && value !== undefined));
}

/** The one source column a binding is keyed on, or null for one the control does not edit (React's `singleColumn`). */
export function singleColumn(binding: Binding): string | null {
  if (binding["literal"] !== undefined && binding["literal"] !== null) return null;
  if (binding["map"]) return null;
  const fields = binding["fields"];
  if (Array.isArray(fields) && fields.length > 0) return null;
  return typeof binding["field"] === "string" ? binding["field"] : null;
}

/** A binding in words, for the ones the control does not edit (React's `describeBinding`). */
export function describeBinding(binding: Binding): string {
  const column = singleColumn(binding);
  if (column !== null) return column;
  const transform = binding["transform"] ? ` (${String(binding["transform"])})` : "";
  const fields = binding["fields"];
  if (Array.isArray(fields) && fields.length > 0) return `${fields.join(" + ")}${transform}`;
  if (binding["literal"] !== undefined && binding["literal"] !== null) return `the fixed value ${String(binding["literal"])}`;
  if (binding["map"]) return `${typeof binding["field"] === "string" ? binding["field"] : "a column"}, through a value map`;
  return "(empty)";
}

/** The transforms a one-column key part may take (React's `oneColumnTransforms`). */
export function oneColumnTransforms(transforms: { name: string; arity: number; parts?: string[] }[]): { value: string; label: string }[] {
  return transforms
    .filter((t) => t.arity <= 1)
    .flatMap((t) => ((t.parts ?? []).length > 0 ? (t.parts ?? []).map((part) => ({ value: `${t.name}(part=${part})`, label: `${t.name} — ${part}` })) : [{ value: t.name, label: t.name }]));
}

/** One row of the key as the form draws and posts it: a column (with its transform), or a binding kept as it is, in JSON. */
export type KeyRow = { kind: "column"; field: string; transform: string } | { kind: "kept"; binding: Binding };

/** The key's rows from a draft's stored key. */
export function rowsOf(key: Binding[]): KeyRow[] {
  return key.map((b) => {
    const column = singleColumn(b);
    return column === null ? { kind: "kept", binding: cleanBinding(b) } : { kind: "column", field: column, transform: typeof b["transform"] === "string" ? b["transform"] : "" };
  });
}

/** The key's rows as posted: `key_<n>_field` and `key_<n>_transform`, or `key_<n>_kept` (a binding's JSON, sent back unchanged). */
export function rowsFrom(fields: Record<string, string>): KeyRow[] {
  const rows: KeyRow[] = [];
  for (let n = 0; n < 50; n += 1) {
    const kept = fields[`key_${n}_kept`];
    const field = fields[`key_${n}_field`];
    if (kept === undefined && field === undefined) continue;
    if (kept !== undefined) {
      try {
        const parsed: unknown = JSON.parse(kept);
        if (typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)) rows.push({ kind: "kept", binding: parsed as Binding });
      } catch {
        // A binding the page did not write is not one it sends.
      }
      continue;
    }
    rows.push({ kind: "column", field: field ?? "", transform: fields[`key_${n}_transform`] ?? "" });
  }
  return rows;
}

/** The key the rows make, blank columns dropped: each a `{field}` or `{field, transform}`, a kept binding as it was. */
export function keyOf(rows: KeyRow[]): Binding[] {
  return rows.flatMap((r) => {
    if (r.kind === "kept") return [r.binding];
    const field = r.field.trim();
    if (field === "") return [];
    return [r.transform ? { field, transform: r.transform } : { field }];
  });
}

/** A column named twice, in React's words; null when none is. */
export function repeatedOf(rows: KeyRow[]): string | null {
  const seen = new Set<string>();
  for (const r of rows) {
    if (r.kind !== "column" || r.field.trim() === "") continue;
    const name = r.field.trim();
    if (seen.has(name)) return `${name} is already in the key`;
    seen.add(name);
  }
  return null;
}

/**
 * `deduplicate` as the save sends it (the brief's item 2): the key when the person changed it, `{"key": []}` when they cleared it,
 * nothing when they left it as stored, so the draft's own is kept. `stored` is the draft's key as read before the save.
 */
export function deduplicateOf(key: Binding[], stored: Binding[]): { key: Binding[] } | undefined {
  const same = JSON.stringify(key.map(cleanBinding)) === JSON.stringify(stored.map(cleanBinding));
  if (same) return undefined;
  return { key };
}

export const DEDUP_WORDS = {
  legend: "Skip rows this case has already loaded",
  intro: "Name the columns that identify a row, in order. A second run into the same case skips every row it has already loaded. A row with an empty key column is never skipped.",
  column: (n: number) => `Key column ${n}`,
  transform: (n: number) => `Transform for key column ${n}`,
  noTransform: "No transform",
  kept: (words: string) => `${words} (kept as it is: its columns are Map's to change)`,
  add: "Add key column",
  clear: "Clear the key",
  newVersion: "Changing the key will refuse later runs into a case that already holds rows loaded under the old key, until those loads are reverted.",
  transformsUnreadable: "The transforms could not be read just now, so a key column is offered without one.",
  hint: "Column name (for example, payer)",
} as const;
