// The live graph's selection bar (0.7.5 N2; the owner's "compare: 1", R241; REPORT 4a; the binding prototype's eight actions), drawn from a
// plain model so its shape can be read without a browser: the count, then the actions that act on what is chosen, inline (Expand, Provenance,
// Show on the map); a More menu for the rest; Remove from the case kept apart from them; and Clear (Esc), last.
//
//   More            a native `details`: it opens and closes with Enter and Space and is read as a disclosure with no listener of ours;
//                   Escape inside it closes it and puts focus back on its summary (the toolbar's own More does the same), and a choice
//                   made in it closes it. It is drawn only while it holds an action the reader is offered.
//   Provenance and Show on the map   plain links to the product's own pages (`provenanceHref`, `graphMapHref`/`playOnGraphMapHref`).
//   Remove          its own group, after a rule, so it is never struck beside an everyday action.
// The model is what `live-graph.page.ts` builds from the selection; this file has no page state and makes no request.

export const BAR_WORDS = {
  provenance: "Provenance",
  showOnMap: "Show on the map",
  more: "More",
  moreName: "More actions on the selection",
  clear: "Clear (Esc)",
} as const;

/** One action of the bar: a button that does something, or a link to a page of its own. */
export interface BarItem {
  says: string;
  /** What a button does. */
  act?: () => void;
  /** Where a link goes: a plain address. */
  href?: string;
}

export interface SelectionBarModel {
  inline: readonly BarItem[];
  more: readonly BarItem[];
  remove: BarItem | null;
  clear: BarItem;
}

const BUTTON = "govuk-button govuk-button--secondary";

function node<K extends keyof HTMLElementTagNameMap>(tag: K, attributes: Record<string, string>, text = ""): HTMLElementTagNameMap[K] {
  const made = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) made.setAttribute(name, value);
  made.textContent = text;
  return made;
}

function draw(item: BarItem, after: () => void = () => undefined): HTMLElement {
  if (item.href !== undefined) return node("a", { class: "live-graph__selection-link", href: item.href }, item.says);
  const button = node("button", { type: "button", class: BUTTON }, item.says);
  button.addEventListener("click", () => {
    after();
    item.act?.();
  });
  return button;
}

/** Draws the bar's actions into `host`, replacing what was there. */
export function drawSelectionBar(host: HTMLElement, model: SelectionBarModel): void {
  const parts: HTMLElement[] = model.inline.map((item) => draw(item));
  if (model.more.length > 0) {
    const menu = node("details", { class: "live-graph__selection-more" });
    const summary = node("summary", { class: "live-graph__selection-more-summary", "aria-label": BAR_WORDS.moreName }, BAR_WORDS.more);
    const list = node("div", { class: "live-graph__selection-more-items" });
    const close = (refocus: boolean): void => {
      const within = menu.contains(document.activeElement);
      menu.open = false;
      if (refocus && within) summary.focus();
    };
    list.append(...model.more.map((item) => draw(item, () => close(false))));
    menu.append(summary, list);
    menu.addEventListener("keydown", (event) => {
      if (event.key !== "Escape" || !menu.open) return;
      event.preventDefault();
      event.stopPropagation();
      close(true);
    });
    parts.push(menu);
  }
  if (model.remove !== null) {
    const apart = node("span", { class: "live-graph__selection-apart" });
    apart.append(draw(model.remove));
    parts.push(apart);
  }
  parts.push(draw(model.clear));
  host.replaceChildren(...parts);
}

/**
 * The keyboard actions this bar adds (rule 13), each proved end to end by a case of `test/govuk/keyboard/selection-bar.spec.ts`, and a last
 * case that checks every id was proved.
 */
export const OFFERED_SELECTION_BAR_ACTIONS = [
  "provenance-link-on-the-selection-bar-by-keyboard",
  "show-on-the-map-link-on-the-selection-bar-by-keyboard",
  "more-menu-opens-and-does-an-action-by-keyboard",
  "more-menu-closes-on-escape-and-returns-focus",
  "clear-esc-button-on-the-selection-bar-by-keyboard",
  "escape-on-the-canvas-clears-the-selection",
] as const;
