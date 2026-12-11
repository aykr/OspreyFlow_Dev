// The side column's one-row bar (0.7.5 N2; the owner's "compare: 1" and R243/R250; the binding prototype `…_mapsidecolumn.html`): a title,
// the width as one segmented control, and Hide, in one row, with Show where the column was. It is the one piece of code behind the graph's
// panel frame (`panel-frame.ts`) and the case map (`map/map-side-column.ts`): each says what its buttons do, and this makes them, in the
// same markup, and moves the focus the same way.
//
//   no control with scripts off   the server writes none (R250: "the column is open with no control", on both pages); a page's module
//                                 calls `makeSideColumnBar`, so a page without the script has the column open, whole, and no button.
//   the markup                    `<div class="side-column-bar" role="group" aria-label="Side column"><b>Side column</b>
//                                 <span role="group" aria-label="Width"> …buttons… </span><button>Hide</button></div>`, and `Show` apart.
//   focus                         when the control just pressed goes (Hide, or the width control that the other replaces), focus goes to
//                                 the control that undoes it (`focusUndo`), never to the page's top.
//   words                         the page's own: a control shows its `label` and is called its `name`; no word is written here.
// It reads and writes no storage and makes no request: what is kept is the page's.

/** One button of the bar. */
export interface BarControl {
  /** What it does, for the page's own listener (`data-action`). */
  action: string;
  /** What it shows. */
  label: string;
  /** What it is called, where that is more than what it shows. */
  name?: string;
  /** A toggle: `aria-pressed`, false to start with. */
  toggle?: boolean;
  /** An id, where the page's tests or its own code name the button by one (the prototype's `sc-narrow`, `sc-hide`, `sc-show`). */
  id?: string;
}

export interface BarSpec {
  /** The title shown at the left, and the name of the group: the column's own name ("Side column"). */
  title: string;
  /** The segmented control's own name ("Width"). */
  segmentsName: string;
  /** The classes of every button (the tree's: `govuk-button govuk-button--secondary`). */
  buttonClass: string;
  /** The width controls, in order: one segmented control. The page shows the ones that apply (`hidden`) and presses the toggles. */
  segments: readonly BarControl[];
  hide: BarControl;
  show: BarControl;
}

export interface SideColumnBar {
  /** The row: title, segmented control, Hide. */
  bar: HTMLElement;
  /** Each segment, by its action. */
  segment: (action: string) => HTMLButtonElement | null;
  hide: HTMLButtonElement;
  /** Show, to be put where the column was. */
  show: HTMLButtonElement;
}

function made<K extends keyof HTMLElementTagNameMap>(tag: K, attributes: Record<string, string>, text = ""): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  node.textContent = text;
  return node;
}

function control(spec: BarSpec, c: BarControl, extra: Record<string, string> = {}): HTMLButtonElement {
  return made(
    "button",
    {
      type: "button",
      class: spec.buttonClass,
      "data-action": c.action,
      ...(c.id === undefined ? {} : { id: c.id }),
      ...(c.name === undefined || c.name === c.label ? {} : { "aria-label": c.name }),
      ...(c.toggle ? { "aria-pressed": "false" } : {}),
      ...extra,
    },
    c.label,
  );
}

/** Makes the bar and its Show. Nothing is put on the page: the caller places both, and listens to the `data-action`s. */
export function makeSideColumnBar(spec: BarSpec): SideColumnBar {
  const bar = made("div", { class: "side-column-bar", role: "group", "aria-label": spec.title });
  const title = made("b", { class: "side-column-bar__title" }, spec.title);
  const segments = made("span", { class: "side-column-bar__segments", role: "group", "aria-label": spec.segmentsName });
  segments.append(...spec.segments.map((s) => control(spec, s)));
  const hide = control(spec, spec.hide, { "aria-expanded": "true" });
  bar.append(title, segments, hide);
  const show = control(spec, spec.show, { "aria-expanded": "false" });
  return { bar, segment: (action) => segments.querySelector<HTMLButtonElement>(`[data-action="${action}"]`), hide, show };
}

/** Marks a toggle pressed or not, in the one place a toggle's state is written. */
export function setPressed(button: HTMLElement | null, on: boolean): void {
  button?.setAttribute("aria-pressed", String(on));
}

/**
 * Focus after a control has gone. The control just pressed is no longer drawn (`hidden`, or in a box that is not drawn, as Hide is with its column), so the browser
 * has dropped the focus to the page; it goes to `undo`, the control that undoes what was pressed, or failing that to `fallback`. Does
 * nothing if the focus is not on a control that has gone: a control that stays, and keeps its focus, is left alone.
 */
export function focusUndo(gone: HTMLElement | null, undo: HTMLElement | null, fallback: HTMLElement | null = null): void {
  const drawn = (control: HTMLElement | null): control is HTMLElement => control !== null && !control.hidden && control.getClientRects().length > 0;
  if (gone === null || drawn(gone)) return;
  (drawn(undo) ? undo : fallback)?.focus();
}
