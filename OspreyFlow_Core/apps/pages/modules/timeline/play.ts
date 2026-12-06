// The timeline's Play, its steps as plain functions of the page (FC6 part 3; R100; scenario TL28 to TL31), for `modules/timeline.ts`.
//
// A step never makes an address of its own: the first is the page's own Show one week at a time (`a[data-week=first]`), and each
// later one is the shown week's Next week link (`a[data-week=next]`), as the server drew it. The fetched page's part a step swaps
// (`[data-part=stepped]`: the views, the window, the week, a chosen event and the body) takes the place of the shown one's, as nodes
// adopted from the parsed page; no markup is written as a string, and the player, outside that part, is never touched.

const STEPPED = "[data-part=stepped]";

/** The page's own Show one week at a time address, where Play starts; `undefined` on a page that shows a week. */
export function firstWeekOf(doc: Document): string | undefined {
  return doc.querySelector(`${STEPPED} a[data-week=first]`)?.getAttribute("href") ?? undefined;
}

/** The shown week's Next week address, as the server drew it; `undefined` on a page that shows no week. */
export function nextWeekOf(doc: Document): string | undefined {
  return doc.querySelector(`${STEPPED} a[data-week=next]`)?.getAttribute("href") ?? undefined;
}

/** The first day of the week an address shows (its `from`), or `undefined`. */
export function weekStartOf(href: string): string | undefined {
  const from = new URL(href, "https://timeline.invalid").searchParams.get("from");
  return from !== null && /^\d{4}-\d{2}-\d{2}$/.test(from) ? from : undefined;
}

/** Whether a week starting on `from` is past the last day to play to (both whole days, `YYYY-MM-DD`, so compared as written). */
export function isPastEnd(from: string, end: string): boolean {
  return from > end;
}

/** The fetched page's stepped part in place of the shown one's; `false`, and nothing changed, when either has none. */
export function stepInto(shown: Document, fetched: Document): boolean {
  const here = shown.querySelector(STEPPED);
  const there = fetched.querySelector(STEPPED);
  if (here === null || there === null) return false;
  here.replaceWith(shown.importNode(there, true));
  return true;
}

/** The live line: the state, the week as the page says it ("From 2 March 2026 to 8 March 2026"), and its count. */
export function weekSaid(doc: Document, state: string): string {
  const said = doc.querySelector(`${STEPPED} #timeline-window-said`)?.textContent?.trim() ?? "";
  const heading = doc.querySelector(`${STEPPED} #week-heading`)?.textContent?.trim() ?? "";
  return [state, said, heading].filter((part) => part !== "").join(" · ");
}
