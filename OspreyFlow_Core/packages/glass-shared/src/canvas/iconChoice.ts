// The reader's own icon choice for a type (ADR-079), its plain half (slice GG2h1): what a choice may be, how it is read from and
// written to the browser's storage, which icon a node is drawn with, and which value icon (ADR-128 decision 4) is then shown. Moved
// from the workspace's `canvas/iconChoices.ts`, which keeps its store and the canvas's listeners and calls these; the live graph page
// of the `pages` service keeps its own store over the same key and form and calls the same functions. Behaviour unchanged.
//
// The choice is a way of looking: kept in this browser only, never sent to the server and not part of the case.
import { glyphMarkup, hasGlyph } from "../color/nodeGlyphs";
import { readableTextOn } from "../color/oklab";
import { isSafeImageDataUrl } from "../color/nodeVisual";
import type { NodeIcon } from "../color/nodeVisual";
import { valueIconFor } from "./valueIcons";
import type { IconByValueRule, ValueIcon } from "./valueIcons";

/** The key both front ends keep the choice under, in this browser's `localStorage`. */
export const ICON_CHOICES_KEY = "ospreyflow.node-icons";

/** What the reader chose for a type. A type with no entry has no choice: the ontology's applies. */
export type IconChoice = { kind: "glyph"; name: string } | { kind: "none" } | { kind: "image"; dataUrl: string };

export type IconChoices = Readonly<Record<string, IconChoice>>;

/** The choice, if `value` is one: a listed drawing, none, or a small raster picture that passes the strict check. */
export function validIconChoice(value: unknown): IconChoice | null {
  if (typeof value !== "object" || value === null) return null;
  const record = value as Record<string, unknown>;
  if (record["kind"] === "none") return { kind: "none" };
  if (record["kind"] === "glyph" && typeof record["name"] === "string" && hasGlyph(record["name"])) return { kind: "glyph", name: record["name"] };
  if (record["kind"] === "image" && isSafeImageDataUrl(record["dataUrl"])) return { kind: "image", dataUrl: record["dataUrl"] };
  return null;
}

/** The choices kept under `ICON_CHOICES_KEY`; anything that is not a valid choice is left out, and text that is not JSON is none. */
export function parseIconChoices(raw: string | null): IconChoices {
  if (raw === null) return {};
  try {
    const value: unknown = JSON.parse(raw);
    if (typeof value !== "object" || value === null || Array.isArray(value)) return {};
    const out: Record<string, IconChoice> = {};
    for (const [type, entry] of Object.entries(value)) {
      const choice = validIconChoice(entry);
      if (choice !== null) out[type] = choice;
    }
    return out;
  } catch {
    return {};
  }
}

/** The choices with `entityType`'s set to `choice`, or taken out with `null`; `null` when `choice` is not a valid one. */
export function withIconChoice(choices: IconChoices, entityType: string, choice: IconChoice | null): IconChoices | null {
  const wanted = choice === null ? null : validIconChoice(choice);
  if (choice !== null && wanted === null) return null;
  const next: Record<string, IconChoice> = { ...choices };
  if (wanted === null) delete next[entityType];
  else next[entityType] = wanted;
  return next;
}

/** The icon to draw inside a node of `entityType`: the reader's choice for the type, else the node's value icon, else the ontology's
 * `ontologyIcon`, else none. A glyph is drawn in whichever of white and near-black reads better on `fillHex`. `imageKey` names a
 * picture's cache key, so the long text is never hashed per node per redraw. */
export function resolveNodeIcon(
  choices: IconChoices,
  entityType: string,
  ontologyIcon: string | null | undefined,
  fillHex: string,
  valueIcon: string | null | undefined,
  imageKey: (dataUrl: string) => string,
): NodeIcon | null {
  const choice = choices[entityType];
  if (choice?.kind === "none") return null;
  if (choice?.kind === "image") return { kind: "image", key: `${entityType}:${imageKey(choice.dataUrl)}`, dataUrl: choice.dataUrl };
  const name = choice?.kind === "glyph" ? choice.name : (valueIcon ?? ontologyIcon);
  if (typeof name !== "string" || glyphMarkup(name, fillHex) === null) return null;
  return { kind: "glyph", name, colourHex: readableTextOn(fillHex) };
}

/** The value icon a node is drawn with, or `null`: the entity's own picture (`hasOwnPicture`) and the reader's choice for its type
 * (none, a picture or a drawing) both come before a value icon, so a legend that asks this names only an icon the canvas draws. */
export function valueIconShownFor(
  choices: IconChoices,
  hasOwnPicture: boolean,
  entityType: string,
  rule: IconByValueRule | null | undefined,
  properties: Readonly<Record<string, unknown>> | undefined,
): ValueIcon | null {
  const given = valueIconFor(rule, properties);
  if (given === null) return null;
  if (hasOwnPicture) return null;
  if (choices[entityType] !== undefined) return null;
  return given;
}

/** The largest picture file the reader may choose for a type, before it is cut down (ADR-079). */
export const MAX_PICTURE_BYTES = 5 * 1024 * 1024;
/** The picture types a file input offers: rasters alone. */
export const PICTURE_ACCEPT = "image/png,image/jpeg,image/webp,image/gif";
const PICTURE_TYPES = new Set(PICTURE_ACCEPT.split(","));

/** Why a file cannot be taken as a picture for a type, or `null` when it can. An SVG is refused on purpose: it can carry scripts and
 * links, and only a raster is ever drawn into a node. */
export function checkPictureFile(file: { type: string; size: number }): string | null {
  if (!PICTURE_TYPES.has(file.type)) return "That file is not a picture I can use: png, jpeg, webp or gif.";
  if (file.size <= 0) return "That file is empty.";
  if (file.size > MAX_PICTURE_BYTES) return "That picture is too large: 5 MB at most.";
  return null;
}

/** The middle square of a `width` by `height` picture. */
export function squareCrop(width: number, height: number): { sx: number; sy: number; side: number } {
  const side = Math.max(1, Math.min(width, height));
  return { sx: Math.floor((width - side) / 2), sy: Math.floor((height - side) / 2), side };
}
