// The Matrix's grids on the saved view page (slice GG2d; `spec/02_GLASS_FRONTEND.md` §6; ADR-152 decision 3; scenario GV22, GV23 and
// GV26). A plain page module: no framework, no drawing library. The page is whole without it (each table's sort and page are links);
// this only adds the workspace Matrix's keys and the reader's own label choice.
//
//   each `table[data-matrix]`   an ARIA grid: one Tab stop; the arrow keys between cells; Home and End, and with Ctrl the corners;
//                               Page Down and Page Up follow the table's own page links; Enter on a column's heading follows its sort
//                               link; Enter selects a row, Space adds it to the selection or takes it out (`aria-selected`)
//   `saved-view:read`           the graph module's read of the view (its items' types and properties, in the route's order): each row's
//                               name is redrawn by the label this browser chose for its type, when it chose one (kept in this browser
//                               alone, never sent to the server: the workspace's `labelChoices.ts`, `LABEL_CHOICES_KEY`)
//
// It asks nothing of the Conduit, and reads a row by its `data-id`, its place in the route's answer: never an id of the store's.
import { asLabelText } from "@ospreyflow/glass-shared";

import { attachGrid } from "./matrix/grid.js";

/** The workspace's own key for the reader's label choices (`apps/workspace/src/canvas/labelChoices.ts`). */
const LABEL_CHOICES_KEY = "ospreyflow.node-labels";

/** The label this browser chose for each type, or none: the workspace's own store, read as it reads it. */
function labelChoices(): Record<string, string> {
  try {
    const raw = window.localStorage.getItem(LABEL_CHOICES_KEY);
    const value: unknown = raw === null ? {} : JSON.parse(raw);
    if (typeof value !== "object" || value === null || Array.isArray(value)) return {};
    return Object.fromEntries(Object.entries(value).filter((entry): entry is [string, string] => typeof entry[1] === "string" && entry[1] !== ""));
  } catch {
    return {};
  }
}

interface ReadItem {
  type: string;
  properties: Record<string, unknown>;
}

/** Each row's name by the reader's own choice for its type, where the item has a value for it; otherwise the name the server drew. */
function relabel(items: readonly ReadItem[]): void {
  const choices = labelChoices();
  if (Object.keys(choices).length === 0) return;
  const chosen = (place: string | null): string | null => {
    const item = place !== null && /^e\d+$/.test(place) ? items[Number(place.slice(1))] : undefined;
    const property = item ? choices[item.type] : undefined;
    return item && property !== undefined ? asLabelText(item.properties[property]) : null;
  };
  for (const row of Array.from(document.querySelectorAll<HTMLTableRowElement>("table[data-matrix='entities'] tbody tr"))) {
    const name = chosen(row.getAttribute("data-id"));
    if (name !== null && row.cells[0]) row.cells[0].textContent = name;
  }
  for (const row of Array.from(document.querySelectorAll<HTMLTableRowElement>("table[data-matrix='links'] tbody tr"))) {
    const from = chosen(row.getAttribute("data-from"));
    const to = chosen(row.getAttribute("data-to"));
    if (from !== null && row.cells[1]) row.cells[1].textContent = from;
    if (to !== null && row.cells[2]) row.cells[2].textContent = to;
  }
}

const grids = new Map<string, { focusFirst(): void }>();
for (const table of Array.from(document.querySelectorAll<HTMLTableElement>("table[data-matrix]"))) grids.set(table.id, attachGrid(table));
// A page turned by the keyboard comes back to the same grid, once the page has loaded (the browser's own move to the fragment comes first).
const returning = grids.get(window.location.hash.slice(1));
if (returning) {
  if (document.readyState === "complete") returning.focusFirst();
  else window.addEventListener("load", () => requestAnimationFrame(() => returning.focusFirst()), { once: true });
}
document.addEventListener("saved-view:read", (event) => {
  const detail = (event as CustomEvent<{ items?: ReadItem[] }>).detail;
  if (Array.isArray(detail?.items)) relabel(detail.items);
});
