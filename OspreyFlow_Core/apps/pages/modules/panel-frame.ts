// The panel frame on a page (slice PL8b; ADR-152 decision 3, the one panel pattern; spec/02, "The ten panel actions"; the
// pattern note `packages/glass-shared/src/PATTERNS.md`). The state, the ten actions and what is kept are the shared store's
// (`panelFrameStore.ts`); the clicks, the keys and the data attributes are `attachPanelFrame`'s. What is left, and is here:
//
//   the controls      the server writes none (with scripts off a page has no control), so they are made here, from the
//                     markup's words and the tree's classes, before the attach draws on them. *Arrange the column* is one
//                     native `details` at the column's top (0.7.5 P5, the owner's 7c), which opens and closes with no listener
//                     of ours and holds each panel's *Move up* and *Move down*.
//   the panels drawn  a page may draw fewer than the four panels the workspace orders (the live graph draws two). The store's
//                     order is of all four, so a move of the one beside a panel not drawn would change nothing seen: the panels
//                     not drawn are kept last in the order, so the drawn ones are always each other's neighbours.
//   what is shown     which of Hide, Show, Full width and Normal width, which of the timeline's two, and which sashes.
//                     When the control that was just pressed goes, focus goes to the one that undoes it: after the column's
//                     *Hide* that is *Show*, or *Details* where the closed column is not drawn.
//   the sizes         put on the frame's elements by `setFrameSize`, the one CSSOM write; the stylesheet does the rest.
//   a measured height a stacked panel that shares the column has no height of its own, so its sash is told the height it
//                     has now (`data-from`), which is where a key steps from.
//   the wheel         a box of the frame that scrolls never moves the page: the workspace's own rule, shared
//                     (`containInnerScroll.ts`, which says why it is a script and not `overscroll-behavior`).
//
// A page with no `[data-panel-frame]` gets nothing: no store is made, so this browser's storage is not even read, and the
// module may be loaded on every page of a family. It reads and writes this browser's storage only and makes no request.
import { focusUndo, makeSideColumnBar } from "./side-column-bar.js";
import {
  attachPanelFrame,
  containInnerScroll,
  createPanelFrameStore,
  SIDE_PANEL_IDS,
  setFrameSize,
  shownSize,
  type PanelFrameRoot,
  type PanelFrameState,
  type SidePanelId,
} from "@ospreyflow/glass-shared";

const ROOT = "[data-panel-frames]";
const SIDE = '[data-panel-frame="side"]';
const TIMELINE = '[data-panel-frame="timeline"]';
const STACKED_SASH = ':scope > [data-sash="panel-height"]';

/** A control that goes when it is pressed, and the one that takes its place. */
const COUNTERPART: Record<string, string> = {
  "hide-side-panel": "show-side-panel",
  "show-side-panel": "hide-side-panel",
  "open-side-panel-full-width": "return-side-panel-to-normal-width",
  "return-side-panel-to-normal-width": "open-side-panel-full-width",
  "hide-timeline": "show-timeline",
  "show-timeline": "hide-timeline",
};

const find = (within: Element, selector: string): HTMLElement | null => within.querySelector<HTMLElement>(selector);
const slotsOf = (side: Element): HTMLElement[] => Array.from(side.querySelectorAll<HTMLElement>(":scope > [data-panel-slot]"));

function element<K extends keyof HTMLElementTagNameMap>(tag: K, attributes: Record<string, string>, text = ""): HTMLElementTagNameMap[K] {
  const made = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) made.setAttribute(name, value);
  made.textContent = text;
  return made;
}

/** A button: it shows `words`' `data-label-<key>` and is called by its `data-name-<key>`. */
function button(root: Element, words: Element, key: string, attributes: Record<string, string>): HTMLButtonElement {
  const label = words.getAttribute(`data-label-${key}`) ?? "";
  const name = words.getAttribute(`data-name-${key}`) ?? label;
  const classes = root.getAttribute("data-button-class") ?? "";
  return element("button", { type: "button", class: classes, ...(name === label ? {} : { "aria-label": name }), ...attributes }, label);
}

/** A sash: a separator the keyboard reaches. `attachPanelFrame` draws its value and its limits, and takes its keys. */
function sash(words: Element, axis: string, orientation: "vertical" | "horizontal", attributes: Record<string, string> = {}): HTMLElement {
  return element("div", {
    role: "separator",
    tabindex: "0",
    class: "panel-frames__sash",
    "aria-orientation": orientation,
    "aria-label": words.getAttribute("data-name-resize") ?? "",
    "data-action": "resize",
    "data-sash": axis,
    ...attributes,
  });
}

function chevron(): SVGElement {
  const SVG = "http://www.w3.org/2000/svg";
  const mark = document.createElementNS(SVG, "svg");
  for (const [name, value] of Object.entries({ class: "side-panel-header__chevron", width: "10", height: "10", viewBox: "0 0 10 10", "aria-hidden": "true" })) {
    mark.setAttribute(name, value);
  }
  const path = document.createElementNS(SVG, "path");
  for (const [name, value] of Object.entries({ d: "M3 2l4 3-4 3", fill: "none", stroke: "currentColor", "stroke-width": "1.5" })) {
    path.setAttribute(name, value);
  }
  mark.append(path);
  return mark;
}

/** One panel's header: its name folds it, and its sash stands below it. Its moves are the column's one *Arrange* control's. */
function addPanelControls(root: Element, slot: HTMLElement): void {
  const id = slot.getAttribute("data-panel-slot") ?? "";
  const header = find(slot, ":scope > [data-panel-header]");
  if (!header) return;
  const title = find(header, "h2");
  const body = find(slot, ":scope > [data-panel-body]");
  if (title) {
    const fold = element(
      "button",
      { type: "button", class: root.getAttribute("data-fold-class") ?? "", "data-action": "toggle-fold", "data-panel": id, "aria-controls": body?.id ?? "" },
      title.textContent?.trim() ?? "",
    );
    fold.prepend(chevron());
    title.replaceChildren(fold);
  }
  slot.append(sash(header, "panel-height", "horizontal", { "data-panel": id }));
}

/**
 * The column's one *Arrange* control (0.7.5 P5): a native `details` whose summary is the control, holding every panel's *Move up* and
 * *Move down*, each worded by its panel's header (`data-name-up`, `data-name-down`), which a button shows in full because the menu
 * holds more than one panel's.
 */
function arrangeMenu(root: Element, side: HTMLElement): HTMLElement {
  const label = side.getAttribute("data-label-arrange") ?? "";
  // `data-column-control`: the menu stands in the first panel's heading (N1) but is the column's, so the header's Alt+Arrow keys leave it alone.
  const menu = element("details", { class: "panel-frames__arrange", "data-column-control": "arrange" });
  const summary = element(
    "summary",
    { class: root.getAttribute("data-button-class") ?? "", ...(side.getAttribute("data-name-arrange") === label ? {} : { "aria-label": side.getAttribute("data-name-arrange") ?? label }) },
    label,
  );
  const moves = element("div", { class: "panel-frames__moves" });
  for (const slot of slotsOf(side)) {
    const id = slot.getAttribute("data-panel-slot") ?? "";
    const header = find(slot, ":scope > [data-panel-header]");
    if (!header) continue;
    for (const [key, action] of [["up", "move-side-panel-up"], ["down", "move-side-panel-down"]] as const) {
      const name = header.getAttribute(`data-name-${key}`) ?? header.getAttribute(`data-label-${key}`) ?? "";
      moves.append(element("button", { type: "button", class: root.getAttribute("data-button-class") ?? "", "data-action": action, "data-panel": id }, name));
    }
  }
  menu.append(summary, moves);
  return menu;
}

/** The panels this page draws, as the store names them. */
function drawnIds(side: Element): SidePanelId[] {
  return slotsOf(side).map((slot) => slot.getAttribute("data-panel-slot") as SidePanelId);
}

/** Keeps the panels this page does not draw last in the store's order, so the drawn panels are each other's neighbours. */
function keepUndrawnLast(side: Element, store: ReturnType<typeof createPanelFrameStore>, busy: { on: boolean }): void {
  if (busy.on) return;
  const drawn = drawnIds(side);
  if (drawn.length === 0 || drawn.length === SIDE_PANEL_IDS.length) return;
  busy.on = true;
  try {
    for (const id of SIDE_PANEL_IDS) {
      if (drawn.includes(id)) continue;
      const last = store.getState().order.at(-1);
      if (last !== undefined && last !== id) store.actions.dropSidePanelOn(id, last);
    }
  } finally {
    busy.on = false;
  }
}

function addControls(root: Element): void {
  const side = find(root, SIDE);
  if (side) {
    const controls = find(side, '[data-panel-controls="side"]');
    // 0.7.5 N2: one row, made by the code the case map's side column shares (`side-column-bar.ts`): the column's title, the width as one
    // segmented control, then Hide; Show stands apart, where the column was. ADR-082 Amendment 1: Narrow, where the frame names it
    // (`data-label-narrow`), a toggle beside Full width.
    const word = (key: string): { label: string; name: string } => {
      const label = side.getAttribute(`data-label-${key}`) ?? "";
      return { label, name: side.getAttribute(`data-name-${key}`) ?? label };
    };
    const made = makeSideColumnBar({
      title: side.getAttribute("data-label-title") ?? "",
      segmentsName: side.getAttribute("data-name-width") ?? "",
      buttonClass: root.getAttribute("data-button-class") ?? "",
      segments: [
        ...(side.hasAttribute("data-label-narrow") ? [{ action: "toggle-narrow", toggle: true, ...word("narrow") }] : []),
        { action: "open-side-panel-full-width", ...word("full") },
        { action: "return-side-panel-to-normal-width", ...word("normal") },
      ],
      hide: { action: "hide-side-panel", ...word("hide") },
      show: { action: "show-side-panel", ...word("show") },
    });
    controls?.append(made.bar, made.show);
    for (const slot of slotsOf(side)) addPanelControls(root, slot);
    // 0.7.5 N1: Arrange is a small link on the first panel's heading (drawSide keeps it on whichever panel is first).
    side.append(arrangeMenu(root, side));
    // On the column's left edge, and before its buttons in the tab order.
    side.prepend(sash(side, "side-width", "vertical"));
  }
  const timeline = find(root, TIMELINE);
  if (timeline) {
    const body = find(timeline, "[data-panel-timeline-body]");
    const named = { "aria-controls": body?.id ?? "" };
    find(timeline, '[data-panel-controls="timeline"]')?.prepend(
      button(root, timeline, "hide", { "data-action": "hide-timeline", "aria-expanded": "true", ...named }),
      button(root, timeline, "show", { "data-action": "show-timeline", "aria-expanded": "false", ...named }),
    );
    timeline.prepend(sash(timeline, "timeline-height", "horizontal"));
  }
  const details = find(root, '[data-panel-controls="details"]');
  details?.append(button(root, details, "details", { "data-action": "toggle-details" }));
}

function shows(within: Element, action: string, shown: boolean): void {
  const control = find(within, `[data-action="${action}"]`);
  if (control) control.hidden = !shown;
}

/** Tells a stacked panel's sash the height its panel has now: what a key steps from while the panel has none of its own. */
function measure(slot: HTMLElement, state: PanelFrameState): void {
  const handle = find(slot, STACKED_SASH);
  const height = Math.round(slot.getBoundingClientRect().height);
  if (!handle || handle.hidden || height <= 0) return;
  handle.setAttribute("data-from", String(height));
  const panel = handle.getAttribute("data-panel") as SidePanelId;
  const now = shownSize(state, "panel-height", { panel, from: height });
  if (now !== undefined) handle.setAttribute("aria-valuenow", String(Math.round(now)));
}

/**
 * 0.7.5 N1: the column's one Arrange stands on the first panel's heading, at its right, wherever the moves put that panel. A move made
 * from inside it carries the focus with it: the control that was pressed is focused again once the details has been set in its new place.
 */
function placeArrange(side: HTMLElement): void {
  const menu = find(side, ":scope > .panel-frames__arrange") ?? find(side, ".panel-frames__arrange");
  const header = find(side, ":scope > [data-panel-slot] > [data-panel-header]");
  if (!menu || !header || menu.parentElement === header) return;
  const held = document.activeElement as HTMLElement | null;
  header.append(menu);
  if (held && menu.contains(held)) held.focus();
}

function drawSide(root: Element, side: HTMLElement, state: PanelFrameState): void {
  const mode = state.sideMode;
  shows(side, "open-side-panel-full-width", mode === "normal");
  shows(side, "toggle-narrow", mode === "normal");
  shows(side, "return-side-panel-to-normal-width", mode === "full");
  shows(side, "hide-side-panel", mode !== "collapsed");
  shows(side, "show-side-panel", mode === "collapsed");
  // The row goes with the column: closed, the strip holds Show alone.
  const row = find(side, ".side-column-bar");
  if (row) row.hidden = mode === "collapsed";
  const edge = find(side, ':scope > [data-sash="side-width"]');
  if (edge) edge.hidden = mode !== "normal";
  // At the full width the column lies over the whole work area: what is under it takes no focus (WCAG 2.4.11).
  find(root, ".panel-frames__main")?.toggleAttribute("inert", mode === "full");
  // The attach has just written the width to draw, held to the window's limit.
  setFrameSize(side, "side-width", Number(side.getAttribute("data-side-width")));

  // The attach has just put the slots in the analyst's order.
  const slots = slotsOf(side);
  const folded = (slot: HTMLElement) => state.folded.includes(slot.getAttribute("data-panel-slot") as SidePanelId);
  const open = slots.filter((slot) => !folded(slot));
  for (const slot of slots) {
    const handle = find(slot, STACKED_SASH);
    // The sash goes with the place: every panel but the last has one while it is open.
    if (handle) handle.hidden = folded(slot) || slot === slots[slots.length - 1];
    // A height of its own is drawn unless the panel is folded, or is the last one open, which takes what is left.
    const id = slot.getAttribute("data-panel-slot") as SidePanelId;
    const sized = !folded(slot) && slot !== open[open.length - 1] && state.panelHeights[id] !== undefined;
    const height = sized ? (shownSize(state, "panel-height", { panel: id }) ?? null) : null;
    setFrameSize(slot, "panel-height", height);
    if (height === null) slot.removeAttribute("data-panel-height");
    else slot.setAttribute("data-panel-height", String(height));
  }
  placeArrange(side);
  // The moves of the drawn panels: the first cannot go up, the last cannot go down (the attach's own reading is of all four panels).
  for (const [index, slot] of slots.entries()) {
    const id = slot.getAttribute("data-panel-slot");
    side.querySelector(`[data-action="move-side-panel-up"][data-panel="${id}"]`)?.setAttribute("aria-disabled", String(index === 0));
    side.querySelector(`[data-action="move-side-panel-down"][data-panel="${id}"]`)?.setAttribute("aria-disabled", String(index === slots.length - 1));
  }
  // Measured once every size is in place.
  for (const slot of slots) measure(slot, state);
}

function draw(root: HTMLElement, state: PanelFrameState): void {
  const focused = document.activeElement as HTMLElement | null;
  const timeline = find(root, TIMELINE);
  if (timeline) {
    shows(timeline, "hide-timeline", state.timelineOpen);
    shows(timeline, "show-timeline", !state.timelineOpen);
    const edge = find(timeline, ':scope > [data-sash="timeline-height"]');
    if (edge) edge.hidden = !state.timelineOpen;
    setFrameSize(timeline, "timeline-height", Number(timeline.getAttribute("data-timeline-height")));
  }
  // The timeline first: its height decides the column's, which the panels are measured in.
  const side = find(root, SIDE);
  if (side) drawSide(root, side, state);
  if (focused && focused.hidden && root.contains(focused)) {
    const other = COUNTERPART[focused.getAttribute("data-action") ?? ""];
    if (other) {
      // Below 1200px a closed column on a page with *Details* is not drawn, nor its *Show*: *Details* undoes *Hide* there.
      focusUndo(focused, find(root, `[data-action="${other}"]`), find(root, '[data-action="toggle-details"]'));
    }
  }
}

/**
 * PV-ASK (the owner, 6 December): a panel the page's address asked for (the server marks it `data-open-asked`: Ask beside the graph on
 * `&ask=open`) is shown on load: the side column if hidden, its slot if folded, then focus on what it marks `autofocus` (the question),
 * which the browser could not focus while the column was hidden. Once, on load; the reader's own hide and folds otherwise stand.
 */
function openAsked(root: HTMLElement, store: ReturnType<typeof createPanelFrameStore>): void {
  // FC2: more than one may be asked for (Ask, and the Analyse panel on `&analyse=…`): each is unfolded, and focus goes to the first's.
  const side = root.querySelector(SIDE);
  const asked = Array.from(root.querySelectorAll<HTMLElement>("[data-open-asked]")).filter((el) => side?.contains(el));
  if (asked.length === 0) return;
  if (store.getState().sideMode === "collapsed") store.actions.showSidePanel();
  for (const panel of asked) {
    const id = panel.closest("[data-panel-slot]")?.getAttribute("data-panel-slot") as SidePanelId | null;
    if (id && store.getState().folded.includes(id)) store.actions.toggleFold(id);
  }
  // F10 (the owner's R208): a panel asked for with nothing marked `autofocus` (Analyse on `&analyse=…`) is landed on by its heading,
  // its own fold control, scrolled into view, so the page opens on the panel the address names and not as the plain graph.
  const marked = asked.map((panel) => panel.querySelector<HTMLElement>("[autofocus]")).find((el) => el !== null);
  if (marked) {
    marked.focus();
    return;
  }
  const title = asked[0]?.closest("[data-panel-slot]")?.querySelector<HTMLElement>(".panel-frames__title");
  if (!title) return;
  const land = (): void => {
    // F10 (review): only while focus is still on nothing. A reader who has pressed Tab before the load is not pulled back to the panel.
    const held = document.activeElement;
    if (held !== null && held !== document.body && held !== document.documentElement) return;
    // The heading's own control (the frame draws a panel's name as its fold button), else the heading itself.
    const target = title.querySelector<HTMLElement>("button") ?? title;
    if (target === title) title.setAttribute("tabindex", "-1");
    target.focus();
    target.scrollIntoView({ block: "nearest" });
  };
  // After the page has loaded: the browser's own scroll to the address's `#analyse` comes then, and takes focus from what was focused.
  if (document.readyState === "complete") requestAnimationFrame(land);
  else window.addEventListener("load", () => requestAnimationFrame(land), { once: true });
}

function mount(): void {
  // `attachPanelFrame` draws on what is inside the element it is given, so it is given the wrapper round the frames.
  const roots = new Set<HTMLElement>();
  for (const frame of Array.from(document.querySelectorAll("[data-panel-frame]"))) {
    const root = frame.closest<HTMLElement>(ROOT);
    if (root) roots.add(root);
  }
  if (roots.size === 0) return;
  const store = createPanelFrameStore();
  for (const root of Array.from(roots)) {
    addControls(root);
    const busy = { on: false };
    const sideNow = find(root, SIDE);
    if (sideNow) keepUndrawnLast(sideNow, store, busy);
    attachPanelFrame(root as unknown as PanelFrameRoot, store);
    // After the attach's own listener, so each draw here is on the attributes and the order it has just written. A move that swapped a
    // drawn panel with one not drawn (Alt+Arrow on a header) is put right first, so the next draw is of the drawn panels' order alone.
    store.subscribe(() => {
      if (sideNow) keepUndrawnLast(sideNow, store, busy);
      if (!busy.on) draw(root, store.getState());
    });
    draw(root, store.getState());
    openAsked(root, store);
    containInnerScroll(root);
    // A panel's height may have changed with no change of the store's (a window made narrower): measured again as a sash
    // takes focus, before any key reaches it.
    root.addEventListener("focusin", (event) => {
      const slot = (event.target as Element).closest<HTMLElement>("[data-panel-slot]");
      if (slot && (event.target as Element).matches('[data-sash="panel-height"]')) measure(slot, store.getState());
    });
  }
}

mount();
