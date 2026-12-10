// Which labels a crowded graph draws (R241, the owner's ruling R248, "Organic A"), with no DOM in it: above `THIN_ABOVE` items the page
// names the items that matter most and the rest are named on hover or when chosen, because 47 names of 200 to 300 pixels cannot all
// be written clear of each other in the room a canvas has. Nothing is hidden without being said: `labelsShownSays` is the sentence the page
// puts beside the canvas (`#live-graph-labels-note`, a status for a screen reader).

/** Up to this many items every label is drawn (and kept clear of the others by the page's own spacing); above it, labels are thinned. */
export const THIN_ABOVE = 25;
/** The gap kept between two drawn labels, in pixels. */
export const LABEL_CLEARANCE_PX = 3;

export interface Box {
  l: number;
  t: number;
  r: number;
  b: number;
}

export interface LabelCandidate {
  id: string;
  /** The label's box on the canvas, as Sigma draws it; `null` for an item with no label. */
  box: Box | null;
  /** How many links the item has. */
  links: number;
}

const overlaps = (a: Box, b: Box, gap: number): boolean => a.l < b.r + gap && b.l < a.r + gap && a.t < b.b + gap && b.t < a.b + gap;

/**
 * The ids whose labels are drawn. In this order of priority: the items chosen; the items on the route lit (a found path); their
 * neighbours; then the most linked (ties by id, so the answer is repeatable). The chosen and the route's are always named, as ADR-071
 * item 1 requires (an item selected, under the pointer or on a found path); every other is taken if its label lies inside `room` and clear
 * of every label already taken, so no other two drawn labels overlap. The most are taken that fit.
 */
export function chooseLabels(candidates: readonly LabelCandidate[], chosen: ReadonlySet<string>, path: ReadonlySet<string>, neighbours: ReadonlySet<string>, room: Box): Set<string> {
  const rank = (c: LabelCandidate): number => (chosen.has(c.id) ? 0 : path.has(c.id) ? 1 : neighbours.has(c.id) ? 2 : 3);
  const ordered = [...candidates].filter((c) => c.box !== null).sort((a, b) => rank(a) - rank(b) || b.links - a.links || (a.id < b.id ? -1 : 1));
  const taken: Box[] = [];
  const out = new Set<string>();
  for (const c of ordered) {
    const box = c.box as Box;
    // The chosen and the route's are always named, even where the room's edge or another label is in the way.
    const inside = box.l >= room.l && box.r <= room.r && box.t >= room.t && box.b <= room.b;
    const clear = !taken.some((other) => overlaps(box, other, LABEL_CLEARANCE_PX));
    if (chosen.has(c.id) || path.has(c.id) || (inside && clear)) {
      out.add(c.id);
      taken.push(box);
    }
  }
  return out;
}

const COUNT = new Intl.NumberFormat("en-GB");

/** The sentence beside the canvas while labels are thinned; none (empty) when every item is named. */
export function labelsShownSays(shown: number, items: number): string {
  if (shown >= items) return "";
  return `Labels shown for ${COUNT.format(shown)} of ${COUNT.format(items)} items. Hover or choose an item to see its name.`;
}
