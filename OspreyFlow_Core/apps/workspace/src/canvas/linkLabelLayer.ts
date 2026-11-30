// A link's label, written beside its line as Sigma 3 wrote it (the owner's ruling D281, item 2; WS4b's question 1,
// option (b), for link labels only). Sigma 4 writes a link's label on the line itself, from a glyph atlas in WebGL; the
// owner did not accept that for the hover and selected-link scenes. So the canvas draws link labels itself, on a 2D
// canvas of its own over Sigma 4's stage, with a local port of Sigma 3.0.3's edge-label renderer: which links are
// labelled (`renderEdgeLabels` and `edgeLabelsToDisplayFromNodes`) and how each is written (`drawStraightEdgeLabel`),
// line for line, with Sigma 3's own defaults for the face (the canvas never changed them). Sigma 4's own link labels are
// switched off (`renderEdgeLabels: false`, `sigmaSettings.ts`), so a label is never written twice.
//
// Kept from Sigma 3, and not changed here: the label sits beside the middle of the link, between the two nodes' edges,
// rotated with it and never upside down, half the line's size plus the label's size from its centre; a label longer
// than that stretch is cut with "…", and not written at all when under four characters are left; and a link is
// labelled when it touches the node under the pointer or when both its nodes' labels are written. Its text and colour
// are the canvas's: the link's `label` as the edge reducer gives it, in the theme's primary text.
//
// Two of Sigma 3's routes into the list are not ported, because the canvas never took either in Sigma 3 or Sigma 4: a
// link with a forced label (`forceLabel`; Sigma 4's `labelVisibility: "visible"`) and a node drawn highlighted
// (`highlighted`; Sigma 4's `isHighlighted` state). Neither is set anywhere in the workspace.
//
// Where it sits: Sigma 3 drew link labels on a canvas of their own over the links and under the nodes and their labels.
// Sigma 4 draws links, nodes and labels on one stage, so this canvas is over all of them (as the community links'
// canvas is, `communityLinkLayer.ts`); a link label crossing a node is now drawn over it. Its place is the owner's
// question (WS4B_LOOK_REPORT.md).
import type Sigma from "sigma";

import { markLayers } from "./canvasMarks";

const LAYER = "linkLabels";

/** Sigma 3.0.3's defaults for a link's label (`edgeLabelSize`, `edgeLabelFont`, `edgeLabelWeight`), which the canvas
 * never changed. */
export const LINK_LABEL_SIZE = 14;
export const LINK_LABEL_FONT = "Arial";
export const LINK_LABEL_WEIGHT = "normal";

/** One end of a link, where it is drawn: in pixels from the canvas's top-left corner, and its size on screen. */
export interface LinkEnd {
  x: number;
  y: number;
  size: number;
}

/** Sigma 3.0.3's `drawStraightEdgeLabel`, line for line: `label` beside the middle of the stretch between the two nodes'
 * edges, rotated with the link, `lineSize / 2 + LINK_LABEL_SIZE` from it. `lineSize` is the link's size as the canvas
 * gives it, on screen (Sigma 3's `size`; Sigma 4's programs are given twice it, `displayForEdgeProgram`). */
export function drawStraightLinkLabel(
  context: CanvasRenderingContext2D,
  text: string,
  lineSize: number,
  source: LinkEnd,
  target: LinkEnd,
  color: string,
): void {
  let label = text;
  if (!label) return;
  context.fillStyle = color;
  context.font = `${LINK_LABEL_WEIGHT} ${LINK_LABEL_SIZE}px ${LINK_LABEL_FONT}`;

  // Computing positions without considering nodes sizes:
  const sSize = source.size;
  const tSize = target.size;
  let sx = source.x;
  let sy = source.y;
  let tx = target.x;
  let ty = target.y;
  let cx = (sx + tx) / 2;
  let cy = (sy + ty) / 2;
  let dx = tx - sx;
  let dy = ty - sy;
  let d = Math.sqrt(dx * dx + dy * dy);
  if (d < sSize + tSize) return;

  // Adding nodes sizes:
  sx += (dx * sSize) / d;
  sy += (dy * sSize) / d;
  tx -= (dx * tSize) / d;
  ty -= (dy * tSize) / d;
  cx = (sx + tx) / 2;
  cy = (sy + ty) / 2;
  dx = tx - sx;
  dy = ty - sy;
  d = Math.sqrt(dx * dx + dy * dy);

  // Handling ellipsis
  let textLength = context.measureText(label).width;
  if (textLength > d) {
    const ellipsis = "…";
    label = label + ellipsis;
    textLength = context.measureText(label).width;
    while (textLength > d && label.length > 1) {
      label = label.slice(0, -2) + ellipsis;
      textLength = context.measureText(label).width;
    }
    if (label.length < 4) return;
  }

  let angle: number;
  if (dx > 0) {
    if (dy > 0) angle = Math.acos(dx / d);
    else angle = Math.asin(dy / d);
  } else {
    if (dy > 0) angle = Math.acos(dx / d) + Math.PI;
    else angle = Math.asin(dx / d) + Math.PI / 2;
  }

  context.save();
  context.translate(cx, cy);
  context.rotate(angle);
  context.fillText(label, -textLength / 2, lineSize / 2 + LINK_LABEL_SIZE);
  context.restore();
}

interface LinkGraph {
  forEachEdge(callback: (edge: string, attributes: unknown, source: string, target: string) => void): void;
}

/** Sigma 3.0.3's `edgeLabelsToDisplayFromNodes`, without its highlighted nodes (see the header): the links touching the
 * node under the pointer, and those both of whose nodes have their labels written, in the graph's order. */
export function linksToLabel(graph: LinkGraph, hoveredNode: string | null, displayedNodeLabels: ReadonlySet<string>): string[] {
  const worthy: string[] = [];
  graph.forEachEdge((edge, _attributes, source, target) => {
    if (
      source === hoveredNode ||
      target === hoveredNode ||
      (displayedNodeLabels.has(source) && displayedNodeLabels.has(target))
    ) {
      worthy.push(edge);
    }
  });
  return worthy;
}

/** What the layer reads of a link's display data: its text, whether it is drawn, and its size as the canvas gives it
 * (`lineSize`, set by the edge reducer). */
interface LinkDisplay {
  label?: string | null;
  visibility?: string;
  lineSize?: number;
}

/** Sigma 3.0.3's `renderEdgeLabels` for `sigma`, onto `context` (in CSS pixels, already cleared): each link in
 * `linksToLabel`'s list, unless it or either of its nodes is not drawn. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- any graph's renderer: only its display data is read
export function drawLinkLabels(context: CanvasRenderingContext2D, sigma: Sigma<any, any, any>, hoveredNode: string | null, color: string): void {
  const graph = sigma.getGraph();
  for (const edge of linksToLabel(graph as unknown as LinkGraph, hoveredNode, sigma.getNodeDisplayedLabels())) {
    const [source, target] = graph.extremities(edge);
    const link = sigma.getEdgeDisplayData(edge) as LinkDisplay | undefined;
    const from = sigma.getNodeDisplayData(source);
    const to = sigma.getNodeDisplayData(target);
    if (!link || !from || !to) continue;
    if (link.visibility === "hidden" || from.visibility === "hidden" || to.visibility === "hidden") continue;
    if (!link.label) continue;
    const a = sigma.framedGraphToViewport(from);
    const b = sigma.framedGraphToViewport(to);
    drawStraightLinkLabel(
      context,
      link.label,
      // Sigma 3's size for a link given none (its `applyEdgeDefaults`); the canvas's reducer always gives one.
      sigma.scaleSize(link.lineSize ?? 0.5),
      { x: a.x, y: a.y, size: sigma.scaleSize(from.size) },
      { x: b.x, y: b.y, size: sigma.scaleSize(to.size) },
      color,
    );
  }
}

export interface LinkLabelLayer {
  /** Draws the labels this layer would draw now, for `renderer` (the export's own), onto `context`. */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- any graph's renderer
  drawFor(context: CanvasRenderingContext2D, renderer: Sigma<any, any, any>): void;
  /** Takes the layer off. */
  detach(): void;
}

/** Puts the layer on `sigma`, redrawn after each of its renders; `color` is read at every draw (the theme's text). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- any graph's renderer
export function attachLinkLabelLayer(sigma: Sigma<any, any, any>, color: () => string): LinkLabelLayer {
  // Sigma gives a canvas it makes only `position: absolute`; this one covers the stage and lets the pointer through.
  const canvas = sigma.createCanvas(LAYER, {
    afterLayer: "stage",
    style: { top: "0", left: "0", width: "100%", height: "100%", pointerEvents: "none" },
  });
  markLayers(sigma, { [LAYER]: canvas });
  // The node under the pointer, as Sigma 3 kept it (its `hoveredNode`).
  let hovered: string | null = null;
  const enter = ({ node }: { node: string }) => {
    hovered = node;
  };
  const leave = () => {
    hovered = null;
  };
  sigma.on("enterNode", enter);
  sigma.on("leaveNode", leave);

  const draw = () => {
    const ratio = globalThis.devicePixelRatio || 1;
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (canvas.width !== Math.round(width * ratio) || canvas.height !== Math.round(height * ratio)) {
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
    }
    const context = canvas.getContext("2d");
    if (!context) return;
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.clearRect(0, 0, width, height);
    drawLinkLabels(context, sigma, hovered, color());
  };
  sigma.on("afterRender", draw);

  return {
    drawFor: (context, renderer) => drawLinkLabels(context, renderer, hovered, color()),
    detach: () => {
      sigma.removeListener("afterRender", draw);
      sigma.removeListener("enterNode", enter);
      sigma.removeListener("leaveNode", leave);
      sigma.killLayer(LAYER);
    },
  };
}
