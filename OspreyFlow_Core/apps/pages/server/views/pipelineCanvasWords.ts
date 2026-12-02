/**
 * The pipeline canvas drawn by the server, on the GOV.UK tree (slice IS4g1; ADR-140 Amendment 23 points 1, 2 and 9;
 * `spec/09_INGEST_STUDIO.md` §1.5, item 2; Scenario PC). The layout is `glass-shared`'s `canvasLayout` (React's `pipelineLayout`,
 * ported, with the owner's folding and target columns); this file turns it into plain SVG geometry and words, for
 * `tree-govuk/studio/pipeline-canvas.njk`. Nothing here is a page or a call.
 *
 * **The drawing is the pointer's way; IS4a's list beside it is the keyboard's.** Each box is an SVG link to the box's drawer (the
 * same address as the list's link), holding a title of its kind and name, with `tabindex="-1"` so that it adds no tab stop the list
 * does not have. Each line is a path with an arrowhead, said once in the figure's own words ("Orders feeds Orders with
 * suppliers."), which a screen reader reads and the eye does not need. Colours come from the stylesheet's classes alone, and so
 * from the design tokens; position is the only thing an attribute sets (the CSP refuses an inline style).
 *
 * **Never a part of it** (rule 2): a pipeline of more than `MAX_BOXES` boxes is not drawn, and the page says so; the list shows it
 * whole.
 *
 * **In the editor** (slice IS4g2a; `edit` given) the canvas draws the working copy, and each box names the editor's own buttons
 * that open and remove it (`data-open`, `data-remove`: the values of the list's and the drawer's buttons), which
 * `modules/pipeline-canvas.ts` presses; its link goes to the box's entry in the editor's list (`#edit-<slug>`), because a link to
 * the read-only drawer would leave the working copy behind. The module's words are written here, into the figure's data
 * (`CANVAS_EDIT_WORDS`), so the words stay the server's.
 */
import { pipelineCanvas } from "@ospreyflow/glass-shared";

import { KIND_NAMES } from "./datasetMapWords.js";

const { canvasLayout } = pipelineCanvas;

/** The most boxes the canvas draws: measured in IS4g1's report (60 boxes drawn by the server well inside the page's time). */
export const MAX_BOXES = 60;

export const CANVAS_WORDS = {
  // A box's columns (batch 1, slice 10).
  moreColumns: (n: number) => `and ${n} more ${n === 1 ? "column" : "columns"}`,
  hasColumns: (box: string, columns: readonly string[]) => `${box} has the columns ${columns.join(", ")}.`,
  caption: "The pipeline, drawn left to right: each box is a source, a step, an item, a link or the load; each line joins a box to one it feeds. Each box opens its drawer. The list of steps below says the same.",
  tooLarge: `This pipeline has more than ${MAX_BOXES} boxes, so it is not drawn: the list of its steps below shows it whole.`,
  expert: "Expert step",
  itemKind: "Item",
  linkKind: "Link",
  loadsInto: (dataset: string) => `Loads into ${dataset}`,
  feeds: (from: string, to: string) => `${from} feeds ${to}.`,
  writesNothing: "This pipeline writes nothing yet.",
  linesHeading: "What each line joins",
  // An item whose choice is not made yet (slice IS4g2c): the drawing says so, in its box and its title.
  chooseShort: "Choose its match",
  choose: "Choose: use it, or create; use it only; create",
} as const;

/** "a Filter", "an Order total": the noun with its article, for the words that name what is added. */
export const withArticle = (noun: string): string => `${/^[AEIO]/i.test(noun) ? "an" : "a"} ${noun}`;

/** The editing module's words (slice IS4g2a), written into the figure's data for `modules/pipeline-canvas.ts` to read. */
export const CANVAS_EDIT_WORDS = {
  palette: "Add to the pipeline",
  paletteHint: "Drag an item onto a box to add it reading that box, or choose a box on the canvas and press an item. Nothing is saved until Save the pipeline.",
  addsReading: "Adds {what} reading {box}",
  addsNothing: "Adds {what} reading nothing yet: choose a box on the canvas first",
  addsAlone: "Adds {what}",
  cannotRemove: "{box} cannot be removed here: open its drawer to see why.",
  canvasHint: "Arrow keys choose a box, Enter opens its drawer, Delete removes it, and L says each line into it. A box's dots join it to another: press an output, then an input.",
  // The dots (slice IS4g2b).
  dotOut: "Output of {box}",
  dotIn: "Input of {box}",
  dotLeft: "Left input of {box}",
  dotRight: "Right input of {box}",
  heldOut: "{dot} chosen: now choose an input, or press Escape.",
  heldIn: "{dot} chosen: now choose an output, or press Escape.",
  letGo: "{dot} let go: nothing was joined.",
  lineOf: "Line {n} of {count} into {box}, from {from}. Press L for the next, Delete to remove it, or Escape.",
  noLines: "No line into {box} can be removed here.",
  // The items' link dots (slice IS4g2c).
  dotLink: "Link dot of {box}",
  heldLink: "{dot} chosen: now choose another item's link dot, or press Escape.",
  noLinkType: "No ontology edge type connects these two entity types.",
  // The palette's four groups (batch 1, slice 9; the design's §5.4): each folds, and counts what it holds.
  groupSources: "Sources",
  groupSteps: "Transformations",
  groupItems: "Domain model: items",
  groupLinks: "Domain model: links",
  groupCount: "{group} ({n})",
} as const;

/** What each transformation is, for its tooltip in the palette (batch 1, slice 9; the design's §8 question 10). */
export const STEP_TIPS: Record<string, string> = {
  lookup: "Lookup: adds columns from one of the dataset's reference lists, matched on a column you choose.",
  join: "Join: joins the rows of two boxes on a declared key on each side.",
  filter: "Filter: keeps the rows that pass every test you set, and says how many of how many it kept.",
  derive: "Derive: makes a new column from others, by an operation you choose.",
  union: "Union: puts the rows of two boxes one after the other.",
  dedupe: "Dedupe: keeps one row for each value of the columns you choose.",
  fuzzy_match: "Fuzzy match: finds rows that probably mean the same thing. What it finds is inferred until a person confirms it.",
  sql: "SQL transform: a SELECT over the boxes it reads, checked and run in a sandbox.",
};
export const SOURCE_TIP = (name: string): string => `${name}: a source registered for this dataset, with its own marking. Its rows feed the steps that read it.`;
export const ITEM_TIP = (type: string, klass: string): string => `An item of the domain model: ${type}, a kind of ${klass}.`;
export const LINK_TIP = "A link between two items, of a type the domain model allows between them.";

/** The editor's mode of the canvas: whether the person may change expert steps (the drawer offers Remove to a holder alone). */
export interface CanvasEditing {
  expertRight: boolean;
  /** The noun with its article for each value of the Add form (`step:filter` -> "a Filter"), for the palette's words. */
  named: Record<string, string>;
  /** The box to give the focus once the page is drawn, after a change. */
  focus: string | null;
  /** What each value of the Add form is, for its tooltip in the palette (batch 1, slice 9). */
  tips?: Record<string, string>;
  /** Each step's lines as its drawer lists them, by the box each comes from (slice IS4g2b): the lines Remove this line takes. */
  inputs: Record<string, string[]>;
  /** Each box's columns as the person may read them (batch 1, slice 10): a source's sample or profile, a Join's output. */
  columns?: Record<string, string[]>;
  /** The link types the domain model allows from one item to another, by `<from ref>|<to ref>` (slice IS4g2c). */
  linkTypes: Record<string, string[]>;
}

/** A box's size and the space between columns and rows, in the drawing's own units (one unit a CSS pixel). */
const BOX_W = 168;
const BOX_H = 52;
const COL_W = 208;
const ROW_H = 72;
const PAD = 12;

export interface DrawnBox {
  key: string;
  /** The box's key as an HTML id's tail (`box-<slug>`). */
  slug: string;
  href: string;
  title: string;
  /** One or two lines of words drawn inside the box, each short enough to fit. */
  lines: string[];
  x: number;
  y: number;
  w: number;
  h: number;
  classes: string;
  /** In the editor, the value of the list's button that opens this box's drawer; and of the button that removes it, if any. */
  open: string | null;
  remove: string | null;
  /** In the editor, a step that reads two boxes, each on its own side (a Join, a fuzzy match): its input dots are two. */
  sides: boolean;
  /** The box's columns, each drawn on a line of its own with its dot (batch 1, slice 10); "and n more columns" past the eighth. */
  columns: { text: string; y: number; dot: boolean }[];
}
export interface DrawnLine {
  from: string;
  to: string;
  d: string;
  head: string;
  /** In the editor, the value of the drawer's Remove this line for this line, if it is one a drawer lists. */
  unline: string | null;
}
export interface CanvasView {
  width: number;
  height: number;
  boxes: DrawnBox[];
  lines: DrawnLine[];
  said: string[];
  /** The finish rule's words, drawn where the items would stand, when the pipeline writes nothing. */
  warning: { x: number; y: number; text: string } | null;
  /** In the editor: the module's words (JSON) and the box to focus. */
  editing: { words: string; focus: string | null } | null;
}

const STAGING_KINDS = new Set(["lookup", "join", "filter", "derive", "union", "dedupe", "sql", "fuzzy_match"]);
const EXPERT_KINDS = new Set(["sql", "fuzzy_match"]);

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const text = (value: unknown): string => (typeof value === "string" ? value : "");
const clip = (s: string, n: number): string => (s.length <= n ? s : `${s.slice(0, n - 1)}…`);
/** The most columns a box lists (batch 1, slice 10); past it, how many more is said, never cut silently (rule 2). */
const MAX_COLUMNS = 8;
const COLUMN_H = 16;

/**
 * The canvas of one pipeline as its own read answered it (`body`), or `"tooLarge"`, or `null` for one with nothing to draw.
 * `here` is the pipeline's page; `chosen` the drawer the address opens, if any, which is outlined.
 */
export function canvasOf(body: Record<string, unknown>, at: { here: string; datasetName: string; chosen: string | null; edit?: CanvasEditing }): CanvasView | "tooLarge" | null {
  const graph = isObject(body["pipeline"]) ? body["pipeline"] : {};
  const nodes = (Array.isArray(graph["nodes"]) ? graph["nodes"] : []).filter(isObject);
  const edges = (Array.isArray(graph["edges"]) ? graph["edges"] : []).filter(isObject);
  const t = isObject(body["row_template"]) ? body["row_template"] : null;
  const entities = (t !== null && Array.isArray(t["entities"]) ? t["entities"] : []).filter(isObject);
  const links = (t !== null && Array.isArray(t["edges"]) ? t["edges"] : []).filter(isObject);
  const ends = (l: Record<string, unknown>): { to: string; head: string } => ({ to: text(l["to"]), head: text((l as { from?: unknown }).from) });
  const layout = canvasLayout(
    { nodes: nodes.map((n) => ({ id: text(n["id"]), kind: text(n["kind"]) })), edges: edges.map((e) => ({ source: text(e["source"]), target: text(e["target"]) })) },
    t === null ? null : { entities: entities.map((e) => ({ ref: text(e["ref"]) })), edges: links.map((l) => ({ from: ends(l).head, to: ends(l).to })) },
  );
  if (layout.boxes.length === 0) return null;
  if (layout.boxes.length > MAX_BOXES) return "tooLarge";
  const byId = new Map(nodes.map((n) => [text(n["id"]), n]));
  const typeOf = new Map(entities.map((e) => [text(e["ref"]), text(e["type"])]));
  const name = (key: string): string => {
    const [kind, id] = [key.slice(0, key.indexOf(":")), key.slice(key.indexOf(":") + 1)];
    if (kind === "item") return typeOf.get(text(entities[Number(id) - 1]?.["ref"])) ?? "";
    if (kind === "link") return text(links[Number(id) - 1]?.["type"]);
    if (kind === "end") return CANVAS_WORDS.loadsInto(at.datasetName);
    return text(byId.get(id)?.["label"]) || id;
  };
  const writesNothing = entities.length === 0 && links.length === 0;
  // A box listing its columns is taller; every box of the canvas takes the same height, so the rows stay a grid (slice 10).
  const columnsOf = (b: { kind: string; id: string }): string[] => (b.kind === "step" ? (at.edit?.columns?.[b.id] ?? []) : []);
  const tallest = Math.max(0, ...layout.boxes.map((b) => Math.min(columnsOf(b).length, MAX_COLUMNS + 1)));
  const boxH = BOX_H + (tallest > 0 ? tallest * COLUMN_H + 8 : 0);
  const rowH = ROW_H + (boxH - BOX_H);
  const extra = writesNothing ? 1 : 0;
  const columns = layout.columns + extra;
  const shift = (column: number, kind: string): number => (writesNothing && kind === "end" ? column + 1 : column);
  const boxes: DrawnBox[] = layout.boxes.map((b) => {
    const nodeKind = b.kind === "step" || b.kind === "end" ? text(byId.get(b.id)?.["kind"]) : b.kind;
    const kindName = b.kind === "item" ? CANVAS_WORDS.itemKind : b.kind === "link" ? CANVAS_WORDS.linkKind : Object.hasOwn(KIND_NAMES, nodeKind) ? (KIND_NAMES[nodeKind] as string) : nodeKind;
    const label = name(b.key);
    const item = b.kind === "item" ? entities.find((e) => text(e["ref"]) === b.id) : undefined;
    // An item whose choice is not made yet is drawn saying so: the choice is the person's (Amendment 23 point 5).
    const unchosen = item !== undefined && !["reference", "reference_only", "create"].includes(text(item["on_match"]));
    const linkAt = b.kind === "link" ? links[Number(b.id) - 1] : undefined;
    const title =
      b.kind === "link" && linkAt !== undefined
        ? `${kindName}: ${label}, ${typeOf.get(ends(linkAt).head) ?? ends(linkAt).head} to ${typeOf.get(ends(linkAt).to) ?? ends(linkAt).to}`
        : b.kind === "end"
          ? `${kindName}: ${label}`
          : b.expert
            ? `${CANVAS_WORDS.expert}, ${kindName}: ${label}`
            : `${kindName}: ${label}${item !== undefined ? ` (${text(item["ref"])})` : ""}${unchosen ? `, ${CANVAS_WORDS.choose}` : ""}`;
    const key = b.kind === "item" ? `item:${entities.findIndex((e) => text(e["ref"]) === b.id) + 1}` : b.key;
    const slug = key.replace(/[^A-Za-z0-9_-]/g, "-");
    const href =
      at.edit !== undefined
        ? `#edit-${b.kind === "end" ? `step-${b.id.replace(/[^A-Za-z0-9_-]/g, "-")}` : slug}`
        : b.kind === "step" || b.kind === "end"
          ? `${at.here}&step=${encodeURIComponent(b.id)}#drawer`
          : b.kind === "item"
            ? `${at.here}&item=${entities.findIndex((e) => text(e["ref"]) === b.id) + 1}#drawer`
            : `${at.here}&link=${b.id}#drawer`;
    const chosen = at.chosen !== null && at.chosen === key;
    const linkIndex = Number(b.id) - 1;
    const open =
      at.edit === undefined ? null : b.kind === "item" ? `open:item:${b.id}` : b.kind === "link" ? `open:link:${linkIndex}` : `open:${b.id}`;
    // Remove as the drawer offers it: a source or a step (an expert step to a holder of the right alone), an item, a link.
    const removable = b.kind === "step" && (nodeKind === "source" || (STAGING_KINDS.has(nodeKind) && (!EXPERT_KINDS.has(nodeKind) || at.edit?.expertRight === true)));
    const remove =
      at.edit === undefined ? null : b.kind === "item" ? `remove-item:${b.id}` : b.kind === "link" ? `remove-link:${linkIndex}` : removable ? `remove:${b.id}` : null;
    return {
      key,
      slug,
      href,
      title,
      lines: [clip(unchosen ? CANVAS_WORDS.chooseShort : kindName, 22), clip(label, 22)],
      x: PAD + shift(b.column, b.kind) * COL_W,
      y: PAD + b.row * rowH,
      w: BOX_W,
      h: boxH,
      columns: (() => {
        const all = columnsOf(b);
        const shown = all.length > MAX_COLUMNS ? all.slice(0, MAX_COLUMNS) : all;
        const lines = shown.map((c) => ({ text: clip(c, 22), dot: true }));
        if (all.length > MAX_COLUMNS) lines.push({ text: CANVAS_WORDS.moreColumns(all.length - MAX_COLUMNS), dot: false });
        return lines.map((l, i) => ({ ...l, y: PAD + b.row * rowH + BOX_H + 4 + (i + 1) * COLUMN_H - 4 }));
      })(),
      classes: ["pipeline-canvas__box", `pipeline-canvas__box--${b.kind}`, b.expert ? "pipeline-canvas__box--expert" : "", unchosen ? "pipeline-canvas__box--unchosen" : "", chosen ? "pipeline-canvas__box--chosen" : ""].filter(Boolean).join(" "),
      open,
      remove,
      sides: at.edit !== undefined && b.kind === "step" && (nodeKind === "join" || nodeKind === "fuzzy_match"),
    };
  });
  const placed = new Map(boxes.map((b) => [b.key, b]));
  const lines: DrawnLine[] = [];
  const said: string[] = [];
  for (const l of layout.lines) {
    // The layout counts items from 1 in the template's order, as the boxes' keys do.
    const a = placed.get(l.from);
    const b = placed.get(l.to);
    if (a === undefined || b === undefined) continue;
    const x1 = a.x + a.w;
    const y1 = a.y + a.h / 2;
    const x2 = b.x;
    const y2 = b.y + b.h / 2;
    const mid = Math.round((x1 + x2) / 2);
    const [fromId, toId] = [a.key.slice(a.key.indexOf(":") + 1), b.key.slice(b.key.indexOf(":") + 1)];
    const unline = at.edit !== undefined && b.key.startsWith("step:") && a.key.startsWith("step:") && (at.edit.inputs[toId] ?? []).includes(fromId) ? `unline:${toId}:${fromId}` : null;
    lines.push({ from: a.key, to: b.key, d: `M ${x1} ${y1} C ${mid} ${y1}, ${mid} ${y2}, ${x2 - 6} ${y2}`, head: `M ${x2 - 8} ${y2 - 5} L ${x2} ${y2} L ${x2 - 8} ${y2 + 5} Z`, unline });
    said.push(CANVAS_WORDS.feeds(a.title.slice(a.title.indexOf(": ") + 2), b.title.slice(b.title.indexOf(": ") + 2)));
  }
  const lastStepColumn = Math.max(0, ...layout.boxes.filter((b) => b.kind === "step").map((b) => b.column));
  const warning = writesNothing ? { x: PAD + (lastStepColumn + 1) * COL_W, y: PAD + BOX_H / 2, text: CANVAS_WORDS.writesNothing } : null;
  // The columns in words too, so the figure's text equivalent holds them (slice 10).
  for (const b of layout.boxes) {
    const all = columnsOf(b);
    if (all.length > 0) said.push(CANVAS_WORDS.hasColumns(name(b.key), all));
  }
  return {
    width: PAD * 2 + Math.max(1, columns) * COL_W - (COL_W - BOX_W),
    height: PAD * 2 + Math.max(1, layout.rows) * rowH - (rowH - boxH),
    boxes,
    lines,
    said,
    warning,
    editing: at.edit === undefined ? null : { words: JSON.stringify({ ...CANVAS_EDIT_WORDS, named: at.edit.named, linkTypes: at.edit.linkTypes, tips: at.edit.tips ?? {} }), focus: at.edit.focus },
  };
}
