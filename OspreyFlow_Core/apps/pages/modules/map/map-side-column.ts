// The case map's side column (0.7.5 N2; the owner's R243 and R244, sized in C-2520, agreed in R250; the binding prototype
// `OspreyFlow_prototype_2026-12-10_mapsidecolumn.html`): Narrow and Hide on the one-row bar the graph's column shares
// (`modules/side-column-bar.ts`), and "Show the side column" over the map once it is hidden. The state is this browser's, kept under
// `ospreyflow.map-side-column` (as the graph's are in localStorage; the prototype's "remembered for the person, here this browser").
//
//   open, narrow, hidden   written to the layout's `data-side-column`; the stylesheet (`plain.css`) lays the columns out and stacks them at
//                          900px and under, as the prototype does. This file writes no size.
//   focus                  Hide puts focus on Show, Show on Hide: the control that undoes the last action (`focusUndo`).
//   scripts off            the server draws the column open and no control; this module is not run, so there is none.
//   the Trail's player     lives in the map's region (`case-map-trail`), which Show does not touch: it stays on the map, usable, with the
//                          column hidden or not.
// Called by `case-map.page.ts` once a map is drawn: with no map the column is the page and has nothing to hide.
import { focusUndo, makeSideColumnBar, setPressed } from "../side-column-bar.js";

export const MAP_SIDE_COLUMN_KEY = "ospreyflow.map-side-column";
export type MapSideColumn = "open" | "narrow" | "hidden";

const STATES: readonly MapSideColumn[] = ["open", "narrow", "hidden"];

/** What this browser kept, or open: a value that is not one of the three (a hand-edited store, an older build) is open, never an error. */
export function kept(storage: Pick<Storage, "getItem"> | null): MapSideColumn {
  try {
    const value = storage?.getItem(MAP_SIDE_COLUMN_KEY);
    return STATES.includes(value as MapSideColumn) ? (value as MapSideColumn) : "open";
  } catch {
    return "open";
  }
}

function keep(storage: Pick<Storage, "setItem"> | null, state: MapSideColumn): void {
  try {
    storage?.setItem(MAP_SIDE_COLUMN_KEY, state);
  } catch {
    // A store that refuses a write (private mode, full) leaves the choice for this page only.
  }
}

function storage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/** Makes the bar and Show, and draws the kept state. Does nothing on a page with no side column. */
export function mountMapSideColumn(): void {
  const layout = document.getElementById("case-map-layout");
  const side = document.getElementById("sidecol");
  const region = document.getElementById("case-map");
  if (!layout || !side || !region) return;
  const word = (key: string): { label: string; name: string } => {
    const label = side.getAttribute(`data-label-${key}`) ?? "";
    return { label, name: side.getAttribute(`data-name-${key}`) ?? label };
  };
  const made = makeSideColumnBar({
    title: side.getAttribute("data-label-title") ?? "",
    segmentsName: side.getAttribute("data-name-width") ?? "",
    buttonClass: "govuk-button govuk-button--secondary",
    segments: [{ action: "narrow-side-column", id: "sc-narrow", toggle: true, ...word("narrow") }],
    hide: { action: "hide-side-column", id: "sc-hide", ...word("hide") },
    show: { action: "show-side-column", id: "sc-show", ...word("show") },
  });
  made.show.classList.add("case-map__show-side");
  side.prepend(made.bar);
  region.append(made.show);
  const narrow = made.segment("narrow-side-column");
  let state = kept(storage());
  const draw = (): void => {
    layout.setAttribute("data-side-column", state);
    side.hidden = state === "hidden";
    made.show.hidden = state !== "hidden";
    setPressed(narrow, state === "narrow");
  };
  const change = (next: MapSideColumn, pressed: HTMLElement | null, undo: HTMLElement): void => {
    state = next;
    keep(storage(), state);
    draw();
    // The control just pressed is no longer drawn (Hide goes with its column, Show with its own `hidden`): focus goes to the one that
    // undoes it. Narrow stays drawn and keeps its focus.
    focusUndo(pressed, undo);
  };
  narrow?.addEventListener("click", () => change(state === "narrow" ? "open" : "narrow", narrow, made.hide));
  made.hide.addEventListener("click", () => change("hidden", made.hide, made.show));
  made.show.addEventListener("click", () => change("open", made.show, made.hide));
  draw();
}
