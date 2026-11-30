// The marking order's two pure functions, kept once for both front ends (ADR-152 decision 6; slice F2): the React strip
// (`apps/workspace/src/shell/ClassificationStrip.tsx`) imports them back, and the GOV.UK tree's strip will read them (SB2).
// The two bodies below are the React file's, moved byte for byte.

/** The highest of `classifications` in `order` (lowest first); the scheme's lowest for none. A
 * marking the scheme does not know is shown as itself, ranked above all, rather than hidden. */
export function highestMarking(classifications: readonly string[], order: readonly string[]): string {
  let best: string | null = null;
  let rank = -1;
  for (const marking of classifications) {
    const at = order.indexOf(marking);
    const r = at === -1 ? Number.MAX_SAFE_INTEGER : at;
    if (r > rank) {
      rank = r;
      best = marking;
    }
  }
  return best ?? order[0] ?? "";
}

/** What the strip says inside a case (ADR-115 decision 2): the highest on screen, never below the
 * deployment's own marking. */
export function screenMarking(
  classifications: readonly string[],
  order: readonly string[],
  floor: string | null,
): string {
  return highestMarking(floor ? [...classifications, floor] : classifications, order);
}
