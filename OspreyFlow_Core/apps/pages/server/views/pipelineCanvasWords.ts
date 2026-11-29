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
 */
import { pipelineCanvas } from "@ospreyflow/glass-shared";

import { KIND_NAMES } from "./datasetMapWords.js";

const { canvasLayout } = pipelineCanvas;

/** The most boxes the canvas draws: measured in IS4g1's report (60 boxes drawn by the server well inside the page's time). */
export const MAX_BOXES = 60;

export const CANVAS_WORDS = {
  caption: "The pipeline, drawn left to right: each box is a source, a step, an item, a link or the load; each line joins a box to one it feeds. Each box opens its drawer. The list of steps below says the same.",
  tooLarge: `This pipeline has more than ${MAX_BOXES} boxes, so it is not drawn: the list of its steps below shows it whole.`,
  expert: "Expert step",
  itemKind: "Item",
  linkKind: "Link",
  loadsInto: (dataset: string) => `Loads into ${dataset}`,
  feeds: (from: string, to: string) => `${from} feeds ${to}.`,
  writesNothing: "This pipeline writes nothing yet.",
  linesHeading: "What each line joins",
} as const;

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
}
export interface DrawnLine {
  from: string;
  to: string;
  d: string;
  head: string;
}
export interface CanvasView {
  width: number;
  height: number;
  boxes: DrawnBox[];
  lines: DrawnLine[];
  said: string[];
  /** The finish rule's words, drawn where the items would stand, when the pipeline writes nothing. */
  warning: { x: number; y: number; text: string } | null;
}

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const text = (value: unknown): string => (typeof value === "string" ? value : "");
const clip = (s: string, n: number): string => (s.length <= n ? s : `${s.slice(0, n - 1)}…`);

/**
 * The canvas of one pipeline as its own read answered it (`body`), or `"tooLarge"`, or `null` for one with nothing to draw.
 * `here` is the pipeline's page; `chosen` the drawer the address opens, if any, which is outlined.
 */
export function canvasOf(body: Record<string, unknown>, at: { here: string; datasetName: string; chosen: string | null }): CanvasView | "tooLarge" | null {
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
  const extra = writesNothing ? 1 : 0;
  const columns = layout.columns + extra;
  const shift = (column: number, kind: string): number => (writesNothing && kind === "end" ? column + 1 : column);
  const boxes: DrawnBox[] = layout.boxes.map((b) => {
    const nodeKind = b.kind === "step" || b.kind === "end" ? text(byId.get(b.id)?.["kind"]) : b.kind;
    const kindName = b.kind === "item" ? CANVAS_WORDS.itemKind : b.kind === "link" ? CANVAS_WORDS.linkKind : Object.hasOwn(KIND_NAMES, nodeKind) ? (KIND_NAMES[nodeKind] as string) : nodeKind;
    const label = name(b.key);
    const item = b.kind === "item" ? entities.find((e) => text(e["ref"]) === b.id) : undefined;
    const linkAt = b.kind === "link" ? links[Number(b.id) - 1] : undefined;
    const title =
      b.kind === "link" && linkAt !== undefined
        ? `${kindName}: ${label}, ${typeOf.get(ends(linkAt).head) ?? ends(linkAt).head} to ${typeOf.get(ends(linkAt).to) ?? ends(linkAt).to}`
        : b.kind === "end"
          ? `${kindName}: ${label}`
          : b.expert
            ? `${CANVAS_WORDS.expert}, ${kindName}: ${label}`
            : `${kindName}: ${label}${item !== undefined ? ` (${text(item["ref"])})` : ""}`;
    const href =
      b.kind === "step" || b.kind === "end"
        ? `${at.here}&step=${encodeURIComponent(b.id)}#drawer`
        : b.kind === "item"
          ? `${at.here}&item=${entities.findIndex((e) => text(e["ref"]) === b.id) + 1}#drawer`
          : `${at.here}&link=${b.id}#drawer`;
    const key = b.kind === "item" ? `item:${entities.findIndex((e) => text(e["ref"]) === b.id) + 1}` : b.key;
    const chosen = at.chosen !== null && at.chosen === key;
    return {
      key,
      slug: key.replace(/[^A-Za-z0-9_-]/g, "-"),
      href,
      title,
      lines: [clip(kindName, 22), clip(label, 22)],
      x: PAD + shift(b.column, b.kind) * COL_W,
      y: PAD + b.row * ROW_H,
      w: BOX_W,
      h: BOX_H,
      classes: ["pipeline-canvas__box", `pipeline-canvas__box--${b.kind}`, b.expert ? "pipeline-canvas__box--expert" : "", chosen ? "pipeline-canvas__box--chosen" : ""].filter(Boolean).join(" "),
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
    lines.push({ from: a.key, to: b.key, d: `M ${x1} ${y1} C ${mid} ${y1}, ${mid} ${y2}, ${x2 - 6} ${y2}`, head: `M ${x2 - 8} ${y2 - 5} L ${x2} ${y2} L ${x2 - 8} ${y2 + 5} Z` });
    said.push(CANVAS_WORDS.feeds(a.title.slice(a.title.indexOf(": ") + 2), b.title.slice(b.title.indexOf(": ") + 2)));
  }
  const lastStepColumn = Math.max(0, ...layout.boxes.filter((b) => b.kind === "step").map((b) => b.column));
  const warning = writesNothing ? { x: PAD + (lastStepColumn + 1) * COL_W, y: PAD + BOX_H / 2, text: CANVAS_WORDS.writesNothing } : null;
  return {
    width: PAD * 2 + Math.max(1, columns) * COL_W - (COL_W - BOX_W),
    height: PAD * 2 + Math.max(1, layout.rows) * ROW_H - (ROW_H - BOX_H),
    boxes,
    lines,
    said,
    warning,
  };
}
