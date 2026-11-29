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

/** The workspace's own key for the reader's label choices (`apps/workspace/src/canvas/labelChoices.ts`). */
const LABEL_CHOICES_KEY = "ospreyflow.node-labels";

/** The cell's focusable part: a heading's sort link, or the cell itself. */
const targetOf = (cell: HTMLTableCellElement): HTMLElement => cell.querySelector<HTMLAnchorElement>("a") ?? cell;

function grid(table: HTMLTableElement): { focusFirst(): void } {
  const name = table.getAttribute("data-matrix") ?? "";
  table.setAttribute("role", "grid");
  table.setAttribute("aria-multiselectable", "true");
  const rows = Array.from(table.rows);
  const body = rows.slice(1);
  for (const row of body) row.setAttribute("aria-selected", "false");
  for (const row of rows) for (const cell of Array.from(row.cells)) targetOf(cell).tabIndex = -1;
  let at = { r: body.length > 0 ? 1 : 0, c: 0 };

  const cellAt = (r: number, c: number): HTMLTableCellElement | undefined => rows[r]?.cells[c];
  const place = (r: number, c: number, focus: boolean): void => {
    const row = Math.max(0, Math.min(rows.length - 1, r));
    const col = Math.max(0, Math.min((rows[row]?.cells.length ?? 1) - 1, c));
    const before = cellAt(at.r, at.c);
    if (before) targetOf(before).tabIndex = -1;
    at = { r: row, c: col };
    const now = cellAt(row, col);
    if (!now) return;
    targetOf(now).tabIndex = 0;
    if (focus) targetOf(now).focus();
  };
  place(at.r, at.c, false);

  const turn = (rel: "next" | "prev"): void => {
    const link = document.querySelector<HTMLAnchorElement>(`nav[data-pager="${name}"] a[rel="${rel}"]`);
    if (link) window.location.assign(`${link.href}#matrix-${name}`);
  };
  const select = (r: number, add: boolean): void => {
    const row = rows[r];
    if (!row || r === 0) return;
    if (add) row.setAttribute("aria-selected", row.getAttribute("aria-selected") === "true" ? "false" : "true");
    else for (const other of body) other.setAttribute("aria-selected", other === row ? "true" : "false");
  };

  table.addEventListener("focusin", (event) => {
    const cell = (event.target as HTMLElement).closest<HTMLTableCellElement>("th, td");
    const row = cell?.parentElement as HTMLTableRowElement | null;
    if (!cell || !row) return;
    const r = rows.indexOf(row);
    if (r >= 0 && (r !== at.r || cell.cellIndex !== at.c)) place(r, cell.cellIndex, false);
  });
  table.addEventListener("keydown", (event) => {
    const last = (rows[at.r]?.cells.length ?? 1) - 1;
    switch (event.key) {
      case "ArrowRight":
        place(at.r, at.c + 1, true);
        break;
      case "ArrowLeft":
        place(at.r, at.c - 1, true);
        break;
      case "ArrowDown":
        place(at.r + 1, at.c, true);
        break;
      case "ArrowUp":
        place(at.r - 1, at.c, true);
        break;
      case "Home":
        if (event.ctrlKey || event.metaKey) place(0, 0, true);
        else place(at.r, 0, true);
        break;
      case "End":
        if (event.ctrlKey || event.metaKey) place(rows.length - 1, (rows[rows.length - 1]?.cells.length ?? 1) - 1, true);
        else place(at.r, last, true);
        break;
      case "PageDown":
        turn("next");
        break;
      case "PageUp":
        turn("prev");
        break;
      case "Enter":
        // On a column's heading the sort link follows itself; on a row, Enter selects it.
        if (at.r === 0) return;
        select(at.r, false);
        break;
      case " ":
        if (at.r === 0) return;
        select(at.r, true);
        break;
      default:
        return;
    }
    event.preventDefault();
  });
  return { focusFirst: () => place(body.length > 0 ? 1 : 0, 0, true) };
}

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
for (const table of Array.from(document.querySelectorAll<HTMLTableElement>("table[data-matrix]"))) grids.set(table.id, grid(table));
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
