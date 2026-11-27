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
import {
  DASH_LENGTH_PX,
  DASH_PERIOD_PX,
  DOT_LENGTH_PX,
  DOT_PERIOD_PX,
  withChunkedLayerRefresh,
  type Refreshable,
} from "@ospreyflow/glass-shared";
import { NODE_LABEL_FONT, NODE_LABEL_SIZE } from "./nodeLabel";

/** Nothing drawn: Sigma 4 parses the CSS keyword (a hex literal would not be a colour DESIGN.md holds). */
const TRANSPARENT = "transparent";

/** The node shapes, by the name each is drawn as. */
export const NODE_SHAPE = { tile: "square", dot: "circle" } as const;

/** Sigma 3's arrowhead was 6 by 5 times the line's width (`ARROW_HEAD_OPTIONS`, ADR-097 step 2): its shader's
 * `thickness * ratio * 2` is the ratio times the full width, Sigma 3's thickness being the half-width. */
export const ARROW_HEAD = { lengthRatio: 6, widthRatio: 5 } as const;

/** Sigma 3 drew a label 3 pixels from its node's edge (`labelStartX`'s gap); Sigma 4's own margin is 5. */
export const LABEL_MARGIN = 3;

/** The node pictures' layer: one, so its texture atlas is shared by every renderer, as before. */
export const NODE_IMAGE_LAYER = layerImage({ drawingMode: "image", padding: 0, imageAttribute: "image" });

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
      NODE_IMAGE_LAYER,
      layerBorder({
        borders: [
          // @sigma/node-border 4.0.0 turns the whole layer off when its first border's attribute-bound size is 0 (its
          // "early return ... layer disabled"), and the cluster ring below is 0 on nearly every node: every ring after
          // it went with it (WS4b: the selected node's brass ring was not drawn). A first border of constant size 0
          // draws nothing and gates nothing.
          { color: TRANSPARENT, size: 0, mode: "pixels" },
          // Resolution-cluster ring (Phase 6a Stage 2) first/innermost, as in Sigma 3's program.
          { color: { attribute: "clusterBorderColor" }, size: { attribute: "clusterBorderSize", default: 0 }, mode: "pixels" },
          { color: { attribute: "borderColor" }, size: { attribute: "borderSize", default: 0 }, mode: "pixels" },
          // A selected node's own rings (owner, 4 October 2026): shares of the node's radius.
          { color: { attribute: "selectionRingColor" }, size: { attribute: "selectionRingSize", default: 0 }, mode: "relative" },
          { color: { attribute: "selectionGapColor" }, size: { attribute: "selectionGapSize", default: 0 }, mode: "relative" },
          // Inside the rings, nothing: the picture beneath shows (without a fill border, @sigma/node-border 4 paints the
          // inside in the last ring's colour).
          { color: TRANSPARENT, size: 0, fill: true },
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

/** The primitives for one renderer, `renderer()` once it exists: the node pictures' layer asks for its refresh, when a
 * texture is ready, as a refresh of the nodes a share per frame, not Sigma's full refresh of every node and link in
 * one task (`withChunkedLayerRefresh`; Sigma 3's `withChunkedTextureRefresh`, WS4b-speed Q5). Nothing drawn changes. */
export function glassPrimitivesFor(renderer: () => Refreshable | undefined) {
  return {
    ...GLASS_PRIMITIVES,
    nodes: {
      ...GLASS_PRIMITIVES.nodes,
      layers: GLASS_PRIMITIVES.nodes.layers.map((layer) =>
        layer === NODE_IMAGE_LAYER ? withChunkedLayerRefresh(layer, renderer) : layer,
      ),
    },
  };
}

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
 * (`glass-edge`) drew one pixel whatever the size; its others drew twice the size (the size was the half-width, a
 * normal of that length each side); Sigma 4 draws a link as wide as its size. Measured (WS4b, `link-style.spec.ts`):
 * a declared thickness of 5 read 4 pixels across drawn at its size, as thin as a plain link, and 7 at twice it. (The
 * canvas-look comparison's pixel count rose with the doubling, 9,316 to 11,997 in the links scene: a count of
 * differing pixels is not a measure of width, and the doubling is what Sigma 3's own programs did.) */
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
