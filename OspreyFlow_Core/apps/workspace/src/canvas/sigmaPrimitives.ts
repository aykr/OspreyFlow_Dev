// What the canvas draws with, in Sigma 4's terms (slice WS4b; ADR-152 decision 9). A version-bound file (decision 6's
// table): Sigma 3 drew each kind of node and link with a program class of its own (`nodeProgramClasses`,
// `edgeProgramClasses`, and the Glass's own dotted programs); Sigma 4 has one node program and one link program per
// renderer, composed from shapes, layers, paths and extremities, and each node or link picks among them by its display
// data. So the program names the canvas's reducers have always returned (`glass-node`, `glass-arrow-dotted`, ...) are
// kept, and this file alone says what each one becomes: `displayForNodeProgram` and `displayForEdgeProgram`.
//
// - A node is the square tile its picture is drawn on (`@sigma/node-image`'s layer, the picture as it was in Sigma 3,
//   which drew it on the program's square), with `@sigma/node-border`'s rings over it in the same order as before; a
//   dot (ADR-119) is a circle filled with the node's colour.
// - A link is one dashed layer whose dash and gap are read per link: a gap of 0 draws it solid, and the dotted and
//   dashed patterns are the lengths `provenancePatterns.ts` has always given, in screen pixels (ADR-081; DESIGN.md
//   §3.8). That is draft question 3(a): Sigma 4's own dashed links, with the canvas-look comparison as the judge.
import { layerBorder } from "@sigma/node-border";
import { layerImage } from "@sigma/node-image";
import {
  extremityArrow,
  layerDashed,
  layerFill,
  pathLine,
  sdfCircle,
  sdfSquare,
} from "sigma/rendering";
import { DASH_LENGTH_PX, DASH_PERIOD_PX, DOT_LENGTH_PX, DOT_PERIOD_PX } from "@ospreyflow/glass-shared";
import { NODE_LABEL_FONT, NODE_LABEL_SIZE } from "./nodeLabel";

/** The node shapes, by the name each is drawn as. */
export const NODE_SHAPE = { tile: "square", dot: "circle" } as const;

/** Sigma 3's arrowhead was 6 by 5 times the line's width at one pixel (`ARROW_HEAD_OPTIONS`, ADR-097 step 2). */
export const ARROW_HEAD = { lengthRatio: 6, widthRatio: 5 } as const;

/** The primitives every Glass canvas's renderer is made with. */
export const GLASS_PRIMITIVES = {
  nodes: {
    shapes: [sdfSquare(), sdfCircle()],
    variables: {
      image: { type: "string", default: "" },
      clusterBorderColor: { type: "color", default: "#00000000" },
      clusterBorderSize: { type: "number", default: 0 },
      borderColor: { type: "color", default: "#00000000" },
      borderSize: { type: "number", default: 0 },
      selectionRingColor: { type: "color", default: "#00000000" },
      selectionRingSize: { type: "number", default: 0 },
      selectionGapColor: { type: "color", default: "#00000000" },
      selectionGapSize: { type: "number", default: 0 },
    },
    layers: [
      // A dot has no picture: its colour fills it. A tile's picture covers the fill entirely.
      layerFill(),
      layerImage({ drawingMode: "image", padding: 0, imageAttribute: "image" }),
      layerBorder({
        borders: [
          // Resolution-cluster ring (Phase 6a Stage 2) first/innermost, as in Sigma 3's program.
          { color: { attribute: "clusterBorderColor" }, size: { attribute: "clusterBorderSize", default: 0 }, mode: "pixels" },
          { color: { attribute: "borderColor" }, size: { attribute: "borderSize", default: 0 }, mode: "pixels" },
          // A selected node's own rings (owner, 4 October 2026): shares of the node's radius.
          { color: { attribute: "selectionRingColor" }, size: { attribute: "selectionRingSize", default: 0 }, mode: "relative" },
          { color: { attribute: "selectionGapColor" }, size: { attribute: "selectionGapSize", default: 0 }, mode: "relative" },
        ],
      }),
    ],
    label: { font: { family: NODE_LABEL_FONT, size: NODE_LABEL_SIZE } },
  },
  edges: {
    paths: [pathLine()],
    extremities: [extremityArrow(ARROW_HEAD)],
    variables: {
      dashSize: { type: "number", default: 1 },
      gapSize: { type: "number", default: 0 },
    },
    layers: [
      layerDashed({
        dashSize: { attribute: "dashSize", default: 1, mode: "pixels" },
        gapSize: { attribute: "gapSize", default: 0, mode: "pixels" },
      }),
    ],
    defaultHead: "none",
  },
} as const;

/** The names the canvas's reducers give a node's drawing (Sigma 3's program names, kept). */
export type NodeProgramName = "glass-node" | "glass-dot";

/** What a node's drawing name becomes in Sigma 4's display data. */
export function displayForNodeProgram(name: NodeProgramName): { shape: string } {
  return { shape: name === "glass-dot" ? NODE_SHAPE.dot : NODE_SHAPE.tile };
}

/** The pattern each link program drew, in screen pixels: on, then off. */
const PATTERNS = {
  solid: { dashSize: 1, gapSize: 0 },
  dotted: { dashSize: DOT_LENGTH_PX, gapSize: DOT_PERIOD_PX - DOT_LENGTH_PX },
  dashed: { dashSize: DASH_LENGTH_PX, gapSize: DASH_PERIOD_PX - DASH_LENGTH_PX },
} as const satisfies Readonly<Record<string, { dashSize: number; gapSize: number }>>;

/** What a link's program name (`edgeProgramFor`) becomes in Sigma 4's display data: its head and its pattern. */
export function displayForEdgeProgram(name: string): { head: string; dashSize: number; gapSize: number } {
  const head = name.startsWith("glass-arrow") ? "arrow" : "none";
  const pattern = name.endsWith("-dotted") ? PATTERNS.dotted : name.endsWith("-dashed") ? PATTERNS.dashed : PATTERNS.solid;
  return { head, ...pattern };
}

/** Every setting the canvas gives Sigma. Sigma 4 reads them in `options.settings` only (GG2a's finding: at the top level
 * they are ignored without a word), so `sigmaSettings.test.ts` reads each one back from a live renderer. */
export const GLASS_SIGMA_SETTINGS = {
  // The toolbar above and the selection bar below sit over the canvas: fitting with Sigma's
  // 30px framed the outermost nodes under them (found live, 11 October 2026).
  stagePadding: 80,
  hideEdgesOnMove: true, // §1.1: "buys the frame budget at 250,000 edges"
  renderLabels: true,
  // Edge labels were worked out (`computeEdgeAttributes`) but never drawn until this was
  // switched on. They appear only at the closest zoom, or beside the node under the pointer.
  renderEdgeLabels: true,
  labelRenderedSizeThreshold: 0,
  enableEdgeEvents: true, // needed for edge inspection (hover/click)
} as const;
