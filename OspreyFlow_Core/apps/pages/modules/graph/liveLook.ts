// The owner's look of 6 December 2026, 17:08, item 2 ("items don't stand out"): each item drawn in its type's channel colour and shape,
// as the ontology assigns them (`packages/schemas/domain.py` `EntityTypeDef.channel` and `.shape`; DESIGN.md §3.4: hue is never the
// only encoding, every channel is paired with a shape), sized by how connected it is, and the same mark beside its type in the legend.
// Plain TypeScript, no DOM: the page reads the tokens and writes the drawing's attributes.

/** The shapes the canvas draws (Sigma 4's SDF shapes). */
export const CANVAS_SHAPES = ["circle", "square", "diamond", "triangle"] as const;
export type CanvasShape = (typeof CANVAS_SHAPES)[number];

/** The nine channels the design system defines (`DATA_CHANNELS`); anything else is no channel. */
export const CHANNELS = ["ochre", "rose", "plum", "violet", "indigo", "azure", "cyan", "jade", "moss"] as const;

/** An ontology's shape name drawn as the nearest shape the canvas has: a pin as a diamond (it points), a page and a rounded square as
 * a square, a ring and a hexagon as a circle. A shape the canvas does not know is a circle. */
const NEAREST: Readonly<Record<string, CanvasShape>> = {
  circle: "circle",
  ring: "circle",
  hexagon: "circle",
  square: "square",
  "rounded square": "square",
  page: "square",
  diamond: "diamond",
  pin: "diamond",
  triangle: "triangle",
};

export function canvasShapeOf(shape: unknown): CanvasShape {
  return typeof shape === "string" ? (NEAREST[shape.trim().toLowerCase()] ?? "circle") : "circle";
}

export interface ItemLook {
  /** One of `CHANNELS`, or null: the type has none in the ontology (or the ontology is unread), and is drawn in the quiet colour. */
  channel: string | null;
  shape: CanvasShape;
}

/** A type's look from the ontology's entity types as `/v1/ontology` sends them. */
export function lookOf(type: string, entityTypes: readonly { name: string; channel?: unknown; shape?: unknown }[]): ItemLook {
  const def = entityTypes.find((t) => t.name === type);
  const channel = typeof def?.channel === "string" && (CHANNELS as readonly string[]).includes(def.channel) ? def.channel : null;
  return { channel, shape: canvasShapeOf(def?.shape) };
}

/** The smallest and largest an item is drawn on a small graph (Sigma's size: its radius in pixels). */
export const LOOK_SIZE_LEAST = 10;
export const LOOK_SIZE_MOST = 22;

/** An item's size by its links against the most any item has: the square root, so a hub stands out and a leaf stays readable. */
export function sizeByLinks(links: number, most: number): number {
  if (most <= 0 || links <= 0) return LOOK_SIZE_LEAST;
  const part = Math.sqrt(Math.min(links, most) / most);
  return Math.round((LOOK_SIZE_LEAST + (LOOK_SIZE_MOST - LOOK_SIZE_LEAST) * part) * 10) / 10;
}
