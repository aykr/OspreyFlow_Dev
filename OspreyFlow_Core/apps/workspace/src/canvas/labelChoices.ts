// Which property names a node of each type on screen (ADR-076).
//
// Six people of one family were each drawn as "Volkov", which tells an analyst nothing. The analyst
// can now choose, per entity type, the property that names its nodes; with no choice a person reads
// "Family, Given" and anything else keeps what it always had.
//
// The choice is a way of looking, so it is kept in this browser only, never sent to the server and
// not part of the case: the same standing the light/dark theme has (ADR-070). The canvas cannot
// read it from a component's state, so, like the theme, it is a small store the canvas listens to.
import type { Node } from "../../../../packages/schemas/generated";
import { LABEL_CHOICES_KEY, chosenLabelFrom, parseLabelChoices as parse, withLabelChoice } from "@ospreyflow/glass-shared";
import type { LabelChoices } from "@ospreyflow/glass-shared";

// What a node is called when nothing was chosen lives in the shared package (slice GG2d), so the saved view page names a node by the
// same rule; it is re-exported here for the workspace's importers.
export { defaultLabel } from "@ospreyflow/glass-shared";

// The choice's form, its parse, its application to a node and the properties a type offers are the shared package's (slice GG2h2, I11),
// so the GOV.UK live graph page names a node by the same rule; this file keeps the browser's own store, and re-exports them.
export { LABEL_CHOICES_KEY, labelPropertiesFor } from "@ospreyflow/glass-shared";
export type { LabelChoices } from "@ospreyflow/glass-shared";

let cache: LabelChoices | null = null;
const listeners = new Set<() => void>();

function load(): LabelChoices {
  if (cache === null) {
    try {
      cache = parse(localStorage.getItem(LABEL_CHOICES_KEY));
    } catch {
      // A private window or blocked site data: the choice then lasts for this page only.
      cache = {};
    }
  }
  return cache;
}

/** The choices now in force. */
export function getLabelChoices(): LabelChoices {
  return load();
}

/** Chooses `property` to name nodes of `entityType`, or, with `null`, goes back to the default. */
export function setLabelChoice(entityType: string, property: string | null): void {
  const before = load();
  if ((before[entityType] ?? null) === property) return;
  const next = withLabelChoice(before, entityType, property);
  cache = next;
  try {
    localStorage.setItem(LABEL_CHOICES_KEY, JSON.stringify(next));
  } catch {
    // Kept in memory for this page, which is the honest fallback.
  }
  listeners.forEach((listener) => listener());
}

/** Calls `listener` whenever a choice changes. Returns the function that stops it. */
export function onLabelChoicesChange(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Forgets what was read, so the next read comes from storage again. For tests. */
export function forgetLabelChoicesForTest(): void {
  cache = null;
  listeners.clear();
}

/** The label the analyst chose for this node's type, or `null` when none was chosen or this node
 * has no value for the chosen property (so a node is never left without a name). */
export function chosenLabel(node: Node): string | null {
  return chosenLabelFrom(load(), node);
}
