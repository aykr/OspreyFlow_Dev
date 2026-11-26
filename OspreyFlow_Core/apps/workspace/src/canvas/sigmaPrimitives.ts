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
// - A link is Sigma 4's plain layer under its dashed layer. A solid link is drawn by the plain layer alone (the dashed
//   layer draws nothing where a link has no gap: Sigma's own rule); a dotted or dashed one by the dashed layer alone
//   (its plain colour transparent), with the lengths `provenancePatterns.ts` has always given, in screen pixels
//   (ADR-081; DESIGN.md §3.8). That is draft question 3(a): Sigma 4's own dashed links, judged by the canvas-look
//   comparison.
import { layerBorder } from "@sigma/node-border";
import { layerImage } from "@sigma/node-image";
import {
  extremityArrow,
  layerDashed,
  layerFill,
  layerPlain,
  pathLine,
  sdfCircle,
  sdfSquare,
} from "sigma/rendering";
import { DASH_LENGTH_PX, DASH_PERIOD_PX, DOT_LENGTH_PX, DOT_PERIOD_PX } from "@ospreyflow/glass-shared";
import { NODE_LABEL_FONT, NODE_LABEL_SIZE } from "./nodeLabel";

const TRANSPARENT = "#00000000";

/** The node shapes, by the name each is drawn as. */
export const NODE_SHAPE = { tile: "square", dot: "circle" } as const;

/** Sigma 3's arrowhead was 6 by 5 times the line's width (`ARROW_HEAD_OPTIONS`, ADR-097 step 2): its shader's
 * `thickness * ratio * 2` is the ratio times the full width, since Sigma 3's thickness was the half-width. */
export const ARROW_HEAD = { lengthRatio: 6, widthRatio: 5 } as const;

/** Sigma 3 drew a label 3 pixels from its node's edge (`labelStartX`'s gap); Sigma 4's own margin is 5. */
export const LABEL_MARGIN = 3;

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
    label: { font: { family: NODE_LABEL_FONT, size: NODE_LABEL_SIZE }, margin: LABEL_MARGIN },
  },
  edges: {
    paths: [pathLine()],
    extremities: [extremityArrow(ARROW_HEAD)],
    variables: {
      plainColor: { type: "color", default: TRANSPARENT },
      dashSize: { type: "number", default: 0 },
      gapSize: { type: "number", default: 0 },
    },
    layers: [
      layerPlain({ color: { attribute: "plainColor", default: TRANSPARENT } }),
      // An attribute of 0 reads as the default (Sigma's rule), and a gap of 0 draws nothing: a solid link.
      layerDashed({
        dashSize: { attribute: "dashSize", default: 0, mode: "pixels" },
        gapSize: { attribute: "gapSize", default: 0, mode: "pixels" },
        // Sigma 3 drew a dotted arrow's head whole (`DottedArrowProgram`: Sigma's own arrowhead after a dotted shaft).
        solidExtremities: "head",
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

/** Sigma 4.0.6's dashed layer draws a length given in "pixels" at half that many screen pixels (measured: the
 * canvas-look comparison's links scene, WS4b; its `pixelToWorld` lacks the factor of 2 its node radius has). */
const DASH_PIXEL_SCALE = 2;

/** The pattern each link program drew, in screen pixels: on, then off. */
const PATTERNS = {
  solid: { dashSize: 0, gapSize: 0 },
  dotted: { dashSize: DOT_LENGTH_PX * DASH_PIXEL_SCALE, gapSize: (DOT_PERIOD_PX - DOT_LENGTH_PX) * DASH_PIXEL_SCALE },
  dashed: { dashSize: DASH_LENGTH_PX * DASH_PIXEL_SCALE, gapSize: (DASH_PERIOD_PX - DASH_LENGTH_PX) * DASH_PIXEL_SCALE },
} as const satisfies Readonly<Record<string, { dashSize: number; gapSize: number }>>;

/** What a link's program name (`edgeProgramFor`) becomes in Sigma 4's display data: its head, its pattern, the
 * colour of its plain layer (its own colour if it is solid, none otherwise), and its width. Sigma 3's line program
 * (`glass-edge`) drew one pixel whatever the size; its other programs drew twice the size (the size was the
 * half-width, a normal of that length each side); Sigma 4 draws a link as wide as its size. */
export function displayForEdgeProgram(
  name: string,
  color: string,
  size: number,
): { head: string; dashSize: number; gapSize: number; plainColor: string; size: number } {
  const head = name.startsWith("glass-arrow") ? "arrow" : "none";
  const patterned = name.endsWith("-dotted") || name.endsWith("-dashed");
  const pattern = name.endsWith("-dotted") ? PATTERNS.dotted : name.endsWith("-dashed") ? PATTERNS.dashed : PATTERNS.solid;
  return {
    head,
    ...pattern,
    plainColor: patterned ? TRANSPARENT : color,
    size: name === "glass-edge" ? 1 : size * 2,
  };
}

/** Every setting the canvas gives Sigma. Sigma 4 reads them in `options.settings` only (GG2a's finding: at the top level
 * they are ignored without a word), so `sigmaSettings.test.ts` reads each one back from a live renderer. */
export const GLASS_SIGMA_SETTINGS = {
  // The toolbar above and the selection bar below sit over the canvas: fitting with Sigma's
  // 30px framed the outermost nodes under them (found live, 11 October 2026).
  stagePadding: 80,
  hideEdgesOnMove: true, // §1.1: "buys the frame budget at 250,000 edges"
  renderLabels: true,
  // Sigma 3's default, which the canvas has always drawn by: a node's size is in screen pixels. Sigma 4's default is
  // "positions" (graph units), which drew every node about five times larger (WS4b, the comparison's first run).
  itemSizesReference: "screen",
  // Edge labels were worked out (`computeEdgeAttributes`) but never drawn until this was
  // switched on. They appear only at the closest zoom, or beside the node under the pointer.
  renderEdgeLabels: true,
  labelRenderedSizeThreshold: 0,
  // Sigma 3 drew a label where its node fell, not snapped to a whole pixel (Sigma 4's default snaps).
  labelPixelSnapping: false,
  enableEdgeEvents: true, // needed for edge inspection (hover/click)
} as const;
