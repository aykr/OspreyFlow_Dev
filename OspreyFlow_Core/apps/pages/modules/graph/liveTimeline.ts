/**
 * The graph page's timeline with scripts on (batch 8, 0.7.5; the owner's R50 (D), sketch 0.3 key D): the drags 0.7.0 had. The server
 * draws everything else, complete without a script (`tree-govuk/graph-timeline.njk`): the views, the words, the typed dates, "Choose
 * cells" and "Compare with another case" are plain GET forms and links.
 *
 *  - Drag across the strip (Over time): the span from the day under the press to the day under the release, either way round, whole
 *    days, drawn outlined as it moves.
 *  - Drag across the grid (By day and hour): the cells of the rectangle from the press to the release, outlined as it moves (0.7.0's
 *    `cellsFromRange`).
 *
 * A drag ends by opening the page at the address the typed dates or "Choose cells" would send (every other choice kept), so the words
 * said, the items the graph lights and the span playback plays are always the one address's, as with scripts off; the keyboard's way to
 * the same choice is those forms (R50: typed dates and "choose cells" are the keyboard's and scripts-off's). On the strip a press with no
 * movement chooses nothing; on the grid it chooses the one cell under it, as 0.7.0's did. Pointer events only: mouse, pen and touch alike (the strip and grid take no touch scrolling of their own).
 */

export interface TimelineAxis {
  /** The strip's first moment and the moment after its last, as the server drew them. */
  t0: string;
  t1: string;
}

const DAY_MS = 86_400_000;
const STRIP_LEFT = 10;
const STRIP_WIDTH = 700;
const STRIP_VIEW = 720;
const GRID_LEFT = 34;
const GRID_TOP = 20;
const GRID_CELL = 16;
const GRID_VIEW_WIDTH = 420;
const GRID_VIEW_HEIGHT = 136;
const DAY_KEYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];

const isoDay = (ms: number): string => new Date(ms).toISOString().slice(0, 10);

/** The plain day under a position along the strip's own box (0 to 1 of its width), held to the strip's days. */
export function dayAt(fraction: number, axis: TimelineAxis): string {
  const t0 = Date.parse(axis.t0);
  const t1 = Date.parse(axis.t1);
  const x = fraction * STRIP_VIEW;
  const along = Math.min(1, Math.max(0, (x - STRIP_LEFT) / STRIP_WIDTH));
  const at = Math.min(t1 - 1, Math.max(t0, t0 + along * (t1 - t0)));
  return isoDay(at);
}

/** The span a drag chose: the earlier day first. */
export function spanOf(a: string, b: string): { from: string; to: string } {
  return a <= b ? { from: a, to: b } : { from: b, to: a };
}

/** The cell under a position in the grid's own box (each 0 to 1), held to the grid: Monday 0, hour 0 to 23. */
export function cellAt(fx: number, fy: number): { weekday: number; hour: number } {
  const x = fx * GRID_VIEW_WIDTH;
  const y = fy * GRID_VIEW_HEIGHT;
  const hour = Math.min(23, Math.max(0, Math.floor((x - GRID_LEFT) / GRID_CELL)));
  const weekday = Math.min(6, Math.max(0, Math.floor((y - GRID_TOP) / GRID_CELL)));
  return { weekday, hour };
}

/** The cells of the rectangle between two cells, as the address names them: the days, and the hours from and to. */
export function rectangleOf(a: { weekday: number; hour: number }, b: { weekday: number; hour: number }): { days: number[]; from: number; to: number } {
  const lo = Math.min(a.weekday, b.weekday);
  const hi = Math.max(a.weekday, b.weekday);
  return { days: Array.from({ length: hi - lo + 1 }, (_, i) => lo + i), from: Math.min(a.hour, b.hour), to: Math.max(a.hour, b.hour) };
}

/** The page's address with the span, or the cells, in place of the ones it had; every other choice kept; the timeline's view set. */
export function addressWith(current: string, change: { span?: { from: string; to: string }; cells?: { days: number[]; from: number; to: number } }): string {
  const url = new URL(current);
  const q = url.searchParams;
  if (change.span) {
    q.set("timeline", "time");
    q.set("from", change.span.from);
    q.set("to", change.span.to);
  }
  if (change.cells) {
    q.set("timeline", "week");
    q.delete("day");
    q.delete("hour-from");
    q.delete("hour-to");
    for (const d of change.cells.days) q.append("day", DAY_KEYS[d] as string);
    if (!(change.cells.from === 0 && change.cells.to === 23)) {
      q.set("hour-from", String(change.cells.from));
      q.set("hour-to", String(change.cells.to));
    }
  }
  url.hash = "graph-timeline";
  return url.toString();
}

const fractionOf = (event: PointerEvent, box: DOMRect): { fx: number; fy: number } => ({
  fx: box.width > 0 ? (event.clientX - box.left) / box.width : 0,
  fy: box.height > 0 ? (event.clientY - box.top) / box.height : 0,
});

/** Sets the timeline's drags going on the page as the server drew it; `go` opens an address (the page's own `location.assign`). */
export function startTimeline(axis: TimelineAxis | undefined, go: (href: string) => void = (href) => window.location.assign(href)): void {
  for (const p of Array.from(document.querySelectorAll<HTMLElement>(".graph-timeline__scripted"))) p.hidden = false;
  for (const p of Array.from(document.querySelectorAll<HTMLElement>(".graph-timeline__unscripted"))) p.hidden = true;
  const strip = document.getElementById("graph-timeline-strip") as SVGSVGElement | null;
  if (strip && axis) {
    const ns = "http://www.w3.org/2000/svg";
    let start: string | null = null;
    let moved = false;
    let drawn = strip.querySelector<SVGRectElement>(".graph-timeline__span");
    const draw = (a: string, b: string): void => {
      const s = spanOf(a, b);
      const t0 = Date.parse(axis.t0);
      const length = Math.max(1, Date.parse(axis.t1) - t0);
      const x0 = STRIP_LEFT + ((Date.parse(`${s.from}T00:00:00Z`) - t0) / length) * STRIP_WIDTH;
      const x1 = STRIP_LEFT + ((Date.parse(`${s.to}T00:00:00Z`) + DAY_MS - t0) / length) * STRIP_WIDTH;
      if (!drawn) {
        drawn = document.createElementNS(ns, "rect") as SVGRectElement;
        drawn.setAttribute("class", "graph-timeline__span");
        drawn.setAttribute("y", "0");
        drawn.setAttribute("height", "92");
        strip.append(drawn);
      }
      drawn.setAttribute("x", String(Math.max(STRIP_LEFT, x0)));
      drawn.setAttribute("width", String(Math.max(1, Math.min(STRIP_LEFT + STRIP_WIDTH, x1) - Math.max(STRIP_LEFT, x0))));
    };
    strip.addEventListener("pointerdown", (event) => {
      start = dayAt(fractionOf(event, strip.getBoundingClientRect()).fx, axis);
      moved = false;
      strip.setPointerCapture?.(event.pointerId);
    });
    strip.addEventListener("pointermove", (event) => {
      if (start === null) return;
      moved = true;
      draw(start, dayAt(fractionOf(event, strip.getBoundingClientRect()).fx, axis));
    });
    strip.addEventListener("pointerup", (event) => {
      if (start === null) return;
      const end = dayAt(fractionOf(event, strip.getBoundingClientRect()).fx, axis);
      const began = start;
      start = null;
      if (!moved && end === began) return;
      go(addressWith(window.location.href, { span: spanOf(began, end) }));
    });
  }
  const grid = document.getElementById("graph-timeline-grid") as SVGSVGElement | null;
  if (grid) {
    let first: { weekday: number; hour: number } | null = null;
    let moved = false;
    const mark = (a: { weekday: number; hour: number }, b: { weekday: number; hour: number }): void => {
      const r = rectangleOf(a, b);
      for (const cell of Array.from(grid.querySelectorAll<SVGRectElement>("rect[data-weekday]"))) {
        const inside = r.days.includes(Number(cell.dataset["weekday"])) && Number(cell.dataset["hour"]) >= r.from && Number(cell.dataset["hour"]) <= r.to;
        cell.classList.toggle("graph-timeline__cell--chosen", inside);
      }
    };
    grid.addEventListener("pointerdown", (event) => {
      const f = fractionOf(event, grid.getBoundingClientRect());
      first = cellAt(f.fx, f.fy);
      moved = false;
      grid.setPointerCapture?.(event.pointerId);
    });
    grid.addEventListener("pointermove", (event) => {
      if (first === null) return;
      moved = true;
      const f = fractionOf(event, grid.getBoundingClientRect());
      mark(first, cellAt(f.fx, f.fy));
    });
    grid.addEventListener("pointerup", (event) => {
      if (first === null) return;
      const f = fractionOf(event, grid.getBoundingClientRect());
      const end = cellAt(f.fx, f.fy);
      const began = first;
      first = null;
      // A press with no movement chooses the one cell under it, as a click on 0.7.0's grid did.
      if (!moved && (end.weekday !== began.weekday || end.hour !== began.hour)) return;
      go(addressWith(window.location.href, { cells: rectangleOf(began, end) }));
    });
  }
}
