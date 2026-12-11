// The case map's date strip with scripts on (0.7.5 item 8, F04c; the binding prototype `…_mapsidecolumn.html`'s drag across the bars):
// press on a day's bar and drag to another to choose those days, or press and release on one bar to choose that day. The days chosen go into
// the strip's own From and To boxes and the form is sent, so the page that comes back is the one the boxes would have asked for: this file
// decides nothing about the dates (`caseMap.ts` reads `from` and `to` as the graph does).
//
//   keyboard   the From and To boxes and "Show these dates" are the keyboard's way (they are the page's own form, in the tab order); the drag
//              is the pointer's. `keyboard/case-map-strip.spec.ts` proves the form end to end.
//   scripts off  the server draws the strip whole: the bars, the words and the form. This module is not run, so there is no drag.
//   words      "With a mouse, drag across the bars to choose dates." is added under the bars here, never by the server.
// The bar under the pointer is found from the pointer's place along the bars' width, so a day with a sliver of a bar, or one with none
// drawn, is still chosen by pressing over its column.

/** The days from `first` to `last` of `days`, the two in either order. */
export function daysBetween(days: readonly string[], first: number, last: number): string[] {
  const from = Math.max(0, Math.min(first, last));
  const to = Math.min(days.length - 1, Math.max(first, last));
  return days.slice(from, to + 1);
}

/** The index of the bar under `x`, of `count` bars across `width` from `left`; never outside the bars. */
export function indexAt(x: number, left: number, width: number, count: number): number {
  if (count <= 0 || width <= 0) return 0;
  return Math.max(0, Math.min(count - 1, Math.floor(((x - left) / width) * count)));
}

/** Wires the drag on the strip's bars; does nothing on a page with no bars (a read that failed, a case with no dated events). */
export function mountMapStrip(root: ParentNode = document): void {
  const svg = root.querySelector<SVGSVGElement>("#case-map-strip-bars");
  const form = root.querySelector<HTMLFormElement>("#case-map-strip-form");
  const from = root.querySelector<HTMLInputElement>("#case-map-strip-from");
  const to = root.querySelector<HTMLInputElement>("#case-map-strip-to");
  if (!svg || !form || !from || !to) return;
  const bars = Array.from(svg.querySelectorAll<SVGRectElement>("rect[data-day]"));
  const days = bars.map((b) => b.getAttribute("data-day") ?? "");
  if (bars.length === 0) return;
  const note = root.querySelector<HTMLElement>("[data-strip-note]");
  if (note && !note.querySelector("[data-strip-drag]")) {
    const hint = svg.ownerDocument.createElement("span");
    hint.setAttribute("data-strip-drag", "");
    hint.textContent = ` ${svg.getAttribute("data-drag") ?? ""}`;
    if (hint.textContent.trim() !== "") note.append(hint);
  }
  let anchor: number | null = null;
  const at = (e: PointerEvent): number => {
    const box = svg.getBoundingClientRect();
    return indexAt(e.clientX, box.left, box.width, bars.length);
  };
  /** Marks the days between the anchor and `index` while the pointer is down; the page's own marks come back with the page. */
  const show = (index: number): void => {
    if (anchor === null) return;
    const chosen = new Set(daysBetween(days, anchor, index));
    bars.forEach((bar, i) => {
      if (chosen.has(days[i] ?? "")) bar.setAttribute("data-on", "");
      else bar.removeAttribute("data-on");
    });
  };
  svg.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    anchor = at(e);
    svg.setPointerCapture?.(e.pointerId);
    show(anchor);
  });
  svg.addEventListener("pointermove", (e) => {
    if (anchor !== null) show(at(e));
  });
  svg.addEventListener("pointerup", (e) => {
    if (anchor === null) return;
    const chosen = daysBetween(days, anchor, at(e));
    anchor = null;
    const first = chosen[0];
    const last = chosen[chosen.length - 1];
    if (first === undefined || last === undefined) return;
    from.value = first;
    to.value = last;
    form.requestSubmit();
  });
  svg.addEventListener("pointercancel", () => {
    anchor = null;
  });
}
