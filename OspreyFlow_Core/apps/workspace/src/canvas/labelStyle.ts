// How the graph's labels are coloured and placed, by theme (ADR-070).
//
// Sigma paints a label in black unless it is told otherwise, and the box it draws behind the label
// of the node under the pointer is white. On the dark canvas that left every label unreadable. The
// graph is painted by a canvas that cannot read the page's CSS variables, so the colours come from
// the palette (`packages/glass-shared/src/color/palette.ts`) and are pushed into the renderer's styles, again when the
// theme changes.
//
// Sigma 4 (slice WS4b) draws labels itself, in WebGL from a glyph atlas: there is no label-drawing function to give
// it, as Sigma 3 had (`defaultDrawNodeLabel`, `defaultDrawNodeHover`). So what those functions did is said here as
// Sigma 4's display data and styles, rule for rule: the theme's text colour; mono for a literal value; cut in the
// middle over 28 characters; on the left of the node when the right would leave the canvas; and under the pointer,
// a raised surface of the theme behind the node and its label, with the sunken surface as its shadow.
import type { Palette } from "@ospreyflow/glass-shared";
import { labelStartX, middleTruncate, NODE_LABEL_FONT, NODE_LABEL_MONO_FONT } from "./nodeLabel";

export interface LabelColours {
  labelColor: { color: string };
  edgeLabelColor: { color: string };
}

/** The colour of a node's label and of a link's label: the theme's primary text. */
export function labelColoursFor(palette: Palette): LabelColours {
  return {
    labelColor: { color: palette.textPrimary },
    edgeLabelColor: { color: palette.textPrimary },
  };
}

/** The label as drawn: over 28 characters, its first 19 and last 4 (DESIGN.md v0.3 §5a). */
export function drawnText(label: string | null | undefined): string {
  return typeof label === "string" ? middleTruncate(label) : "";
}

/** The face for a label: mono for a literal value (`labelLiteral`, set by the canvas's reducer). */
export function labelFontFor(literal: boolean): string {
  return literal ? NODE_LABEL_MONO_FONT : NODE_LABEL_FONT;
}

/** Which side of its node a label is drawn on: the right, unless that would leave the canvas (`labelStartX`). */
export function labelPlacement(at: { x: number; size: number; textWidth: number; canvasWidth: number }): "right" | "left" {
  const GAP = 3;
  return labelStartX(at) === at.x + at.size + GAP ? "right" : "left";
}

/** Decides a label's side (`labelPlacement`) for the canvas's node reducer, which asks it for every labelled node at
 * every refresh. `measure` gives a text's width in a face (a 2D context's `measureText`). */
export interface LabelSides {
  sideOf(at: { x: number; size: number; text: string; font: string; canvasWidth: number }): "right" | "left";
  /** Stops listening to `fonts` (the canvas is taken down). */
  dispose(): void;
}

/** `fonts` is the page's `document.fonts` (undefined where there is none): a text measured before a face finished
 * loading is measured again after its `loadingdone`. `limit` is how many widths are kept before starting again. */
export function labelSides(
  measure: (text: string, font: string) => number,
  fonts: Pick<EventTarget, "addEventListener" | "removeEventListener"> | undefined,
  limit = 200_000,
): LabelSides {
  // A text's width in each face, kept until a face finishes loading. Bounded, so a long session of changing working sets
  // does not keep every label it ever drew: past the bound it starts again, which costs one more measuring of each.
  const widths = new Map<string, Map<string, number>>();
  let kept = 0;
  const forget = () => {
    widths.clear();
    kept = 0;
  };
  fonts?.addEventListener("loadingdone", forget);
  const widthOf = (text: string, font: string): number => {
    let width = widths.get(font)?.get(text);
    if (width === undefined) {
      if (kept >= limit) forget();
      let inFace = widths.get(font);
      if (inFace === undefined) {
        inFace = new Map();
        widths.set(font, inFace);
      }
      width = measure(text, font);
      inFace.set(text, width);
      kept += 1;
    }
    return width;
  };
  return {
    sideOf: ({ x, size, text, font, canvasWidth }) => {
      // A label that would not fit on the right even with no width at all (it would start past the edge) does not
      // fit with any width, since a width is never negative: on the left, without measuring it.
      if (labelPlacement({ x, size, textWidth: 0, canvasWidth }) === "left") return "left";
      return labelPlacement({ x, size, textWidth: widthOf(text, font), canvasWidth });
    },
    dispose: () => fonts?.removeEventListener("loadingdone", forget),
  };
}

/** The hover box's padding round the node and its label, in pixels (Sigma 3's hover drawing's `PADDING`). */
export const HOVER_PADDING = 2;
/** The hover box's shadow, in pixels (Sigma 3's hover drawing's `shadowBlur`). */
export const HOVER_SHADOW_BLUR = 8;

/** The label and hover styles of the theme in force, as Sigma 4's node and link styles. Sigma 4 takes its styles once,
 * when the renderer is made, so each colour is a function of the theme read when the renderer works its styles out
 * (every refresh): a change of theme is a refresh. */
export function glassLabelStyles(palette: () => Palette) {
  return {
    nodes: {
      labelColor: () => palette().textPrimary,
      backdropColor: () => palette().surfaceRaised,
      backdropShadowColor: () => palette().surfaceSunken,
      backdropShadowBlur: HOVER_SHADOW_BLUR,
      backdropPadding: HOVER_PADDING,
    },
    edges: {
      labelColor: () => palette().textPrimary,
    },
  };
}
