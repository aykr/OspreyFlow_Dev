/**
 * The live graph's side column (slice PL8c; the owner's F1 (a) and F2 (a); PL8b's frame, `tree-govuk/panel-frame.njk`; scenario GW137 to
 * GW145): the four side panels in the workspace's order, each a named slot, and the one list a part adds a line to when it fills a slot.
 *
 * **A filler is one line a filler adds to `PANEL_FILLERS`**: the panel it fills, the part it is (`by`, a row of `slices.tsv`), and what
 * the slot says with scripts off. A part that fills a panel edits this list and its own module, never the live page's template: the
 * template writes each slot's words from `slotsOf` and "Nothing to show here yet." where no part has filled it. Two lines for one panel,
 * or a line for a panel that is not one of the four, are refused when the list is read, in words, so the second never wins in silence.
 * The list is append-only (one filler to a line): which slots GG3d1, GG4i2, GG4i3 and GG3d3 fill, each its own line.
 */
import { SIDE_PANEL_IDS } from "@ospreyflow/glass-shared";
import type { SidePanelId } from "@ospreyflow/glass-shared";

export const LIVE_PANEL_WORDS = {
  // The design's and the owner's name for it (G4 GRAPH d; ADR-082 Amendment 1: "Show the side column").
  sideName: "side column",
  empty: "Nothing to show here yet.",
} as const;

/**
 * The live page's two side panels (0.7.5 P5; the owner's 7c, ruled in R223). Inspector says what is chosen; Analyse holds the rest, as its
 * tabs: How are these connected?, Query (which opens the query builder) and Metrics (with the ranking, which the module brings into it).
 * Metrics and Query builder were panels of their own, two of the four the frame can draw, and said "nothing" beside Analyse's tabs; the
 * frame draws only the panels a page passes it, so neither is drawn here.
 */
export const SIDE_PANELS: readonly { id: SidePanelId; title: string }[] = [
  { id: "inspector", title: "Inspector" },
  // FC2 (R96): Analyse, where Find connections stood ("How are these two connected? (paths and connections merged), Query, Metrics"):
  // the slot keeps its id, which the workspace's panel order shares (`SIDE_PANEL_IDS`).
  { id: "connections", title: "Analyse" },
];

export interface PanelFiller {
  panel: SidePanelId;
  /** The part that fills it: a row of `slices.tsv`. */
  by: string;
  /** What the slot says with scripts off; the part's module fills it with scripts on. */
  scriptsOff: string;
}

/** The fillers of the live page's side panels: one line a filler, none yet. */
export const PANEL_FILLERS: readonly PanelFiller[] = [
];

/** Each side panel's words with scripts off: a filler's, or `null` for none (the template says it is empty). */
export function slotsOf(fillers: readonly PanelFiller[]): Record<SidePanelId, string | null> {
  const slots = Object.fromEntries(SIDE_PANEL_IDS.map((id) => [id, null])) as Record<SidePanelId, string | null>;
  const by = new Map<string, string>();
  for (const filler of fillers) {
    if (!(SIDE_PANEL_IDS as readonly string[]).includes(filler.panel)) throw new Error(`${filler.panel} is not one of the side column's four panels`);
    const first = by.get(filler.panel);
    if (first !== undefined) throw new Error(`two parts fill the ${filler.panel} panel: ${first} and ${filler.by}`);
    by.set(filler.panel, filler.by);
    slots[filler.panel] = filler.scriptsOff;
  }
  return slots;
}

/** The frame the live page passes to `panelFrame`: the side column alone (the live page has no timeline region and no Details). */
/** `flow`: the live page flows (its canvas, its controls and its Matrix one under another), so the frame is as tall as they are and the
 * page keeps its own scroll, the side column held in view beside them (`panel-frames--flow`). */
export const LIVE_FRAME = { side: { name: LIVE_PANEL_WORDS.sideName, panels: SIDE_PANELS }, flow: true } as const;

/** The `PANEL_FRAME_ACTIONS` ids the live page offers, each with its case in `keyboard/live-frame.spec.ts` (LW1 to LW5). The timeline's
 * two and Details are not offered here, and are tabled in `test/govuk/keyboard/pageRegistries.ts`. */
export const OFFERED_LIVE_PANEL_ACTIONS = [
  "hide-and-show-the-side-panel-by-keyboard",
  "open-the-side-panel-to-the-full-width-and-return-by-keyboard",
  "move-a-side-panel-up-and-down-by-keyboard",
  "move-a-side-panel-with-alt-arrows-by-keyboard",
  "fold-a-side-panel-by-keyboard",
  "resize-the-side-panel-by-keyboard",
  "resize-a-stacked-panel-by-keyboard",
] as const;
