// The Matrix's grid keys (slice GG2d; moved here by slice GG2e2 so the saved view's Matrix module and the live page's Matrix share them):
// `spec/02_GLASS_FRONTEND.md` §6's ARIA grid, the workspace Matrix's keys. One Tab stop; the arrow keys between cells; Home and End, and with
// Ctrl the corners; Page Down and Page Up turn the page; Enter on a heading follows its sort link; Enter selects a row; Space adds it to
// the selection or takes it out. A file in a folder of `modules/` with no `index.ts` and no `*.page.ts`: no module entry of its own.

/** The cell's focusable part: a heading's sort link or button, a row's own button, or the cell itself. */
const targetOf = (cell: HTMLTableCellElement): HTMLElement => cell.querySelector<HTMLElement>("a, button") ?? cell;

export interface GridOptions {
  /** Page Down and Page Up: by default the table's own page links (the saved view's server pages); the live Matrix turns its own. */
  turn?: (rel: "next" | "prev") => void;
  /** A row selected (Enter, alone) or added and taken out (Space), with its place among the body's rows; by default `aria-selected` alone. */
  select?: (place: number, add: boolean) => void;
}

export function attachGrid(table: HTMLTableElement, options: GridOptions = {}): { focusFirst(): void } {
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

  const turn = options.turn ?? ((rel: "next" | "prev"): void => {
    const link = document.querySelector<HTMLAnchorElement>(`nav[data-pager="${name}"] a[rel="${rel}"]`);
    if (link) window.location.assign(`${link.href}#matrix-${name}`);
  });
  const select = (r: number, add: boolean): void => {
    const row = rows[r];
    if (!row || r === 0) return;
    if (options.select) return options.select(r - 1, add);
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
        // On a column's heading the sort link follows itself, and a row's own button presses itself; on a row, Enter selects it.
        if (at.r === 0 || (event.target as HTMLElement).tagName === "BUTTON") return;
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
