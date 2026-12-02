// The live graph's *Icons* menu, with no DOM in it (slice GG2h1; ADR-079; `spec/02_GLASS_FRONTEND.md` §3.1b's icons; scenario GW146 to
// GW159): one picker for each type now on this reader's canvas, offering the type's default, no icon, each of the built-in drawings, or a
// picture of the reader's own from a file (png, jpeg, webp or gif up to 5 MB, an SVG refused, cut to its middle square and kept as a
// 64-unit thumbnail). **Kept in this browser only**: under the workspace's own key and form (`ICON_CHOICES_KEY`, the shared package's),
// never sent to the server and not part of the case. With the browser's storage refused, the choice lasts for this page only.
//
// Which picture a node is drawn with is `nodeImageOf`: the item's own picture first (ADR-105), then the reader's choice for its type.
import { GLYPH_NAMES, ICON_CHOICES_KEY, MAX_IMAGE_ICON_CHARS, isSafeImageDataUrl, parseIconChoices, resolveNodeIcon, withIconChoice } from "@ospreyflow/glass-shared";
import type { IconChoice, IconChoices } from "@ospreyflow/glass-shared";

import type { StorageLike } from "./liveLabels.js";

/** The words the module writes; the panel's heading, its sentence and its buttons are the server's (`views/liveGraphWords.ts`). */
export const ICON_WORDS = {
  // Batch 2: the picture's marking list's name, as the page's legend says it.
  marking: "Marking",
  drawWith: (type: string): string => `Draw each ${type} with`,
  fromFile: (type: string): string => `Or a picture of your own for each ${type} (png, jpeg, webp or gif, up to 5 MB)`,
  default: "Its type's default",
  none: "No icon",
  own: "Your own picture",
  noTypes: "There is nothing on the graph to draw yet.",
  chosen: (type: string): string => `Each ${type} is drawn with your own picture.`,
  pageOnly: "This browser would not keep the choice, so it lasts for this page only.",
} as const;

/** A drawing's name in words: `id_card` is "id card". */
export const drawingWords = (name: string): string => name.replaceAll("_", " ");

export interface IconStore {
  choices(): IconChoices;
  /** Sets the type's choice, or clears it with `null`; whether it was kept in this browser's storage (it holds for the page either way). */
  set(entityType: string, choice: IconChoice | null): boolean;
}

/** The choice, read from the browser's storage once and written back on each change; with storage refused, it lasts for this page only. */
export function iconStore(storage: () => StorageLike | undefined): IconStore {
  let held: IconChoices | null = null;
  const load = (): IconChoices => {
    if (held === null) {
      try {
        held = parseIconChoices(storage()?.getItem(ICON_CHOICES_KEY) ?? null);
      } catch {
        held = {};
      }
    }
    return held;
  };
  return {
    choices: load,
    set(entityType, choice) {
      const next = withIconChoice(load(), entityType, choice);
      if (next === null) return false;
      held = next;
      try {
        const kept = storage();
        if (!kept) return false;
        kept.setItem(ICON_CHOICES_KEY, JSON.stringify(held));
        return true;
      } catch {
        return false;
      }
    },
  };
}

export interface IconPicker {
  type: string;
  /** The type's default first (value ""), then no icon, each drawing, and the reader's own picture where they have one. */
  options: { value: string; label: string }[];
  chosen: string;
}

/** A picker's value for a choice: "" none chosen, `none`, `glyph:<name>`, or `image`. */
export function valueOfChoice(choice: IconChoice | undefined): string {
  if (choice === undefined) return "";
  return choice.kind === "glyph" ? `glyph:${choice.name}` : choice.kind;
}

/** The choice a picker's value stands for: `null` for the type's default; `undefined` for the own picture (kept as it is). */
export function choiceOfValue(value: string): IconChoice | null | undefined {
  if (value === "") return null;
  if (value === "none") return { kind: "none" };
  if (value.startsWith("glyph:")) return { kind: "glyph", name: value.slice("glyph:".length) };
  return undefined;
}

/** One picker for each type on the canvas, in the order of their names. */
export function iconPickersOf(typesOnCanvas: Iterable<string>, choices: IconChoices): IconPicker[] {
  return [...new Set(typesOnCanvas)]
    .sort((a, b) => a.localeCompare(b, "en-GB"))
    .map((type) => {
      const chosen = choices[type];
      return {
        type,
        options: [
          { value: "", label: ICON_WORDS.default },
          { value: "none", label: ICON_WORDS.none },
          ...GLYPH_NAMES.map((name) => ({ value: `glyph:${name}`, label: drawingWords(name) })),
          ...(chosen?.kind === "image" ? [{ value: "image", label: ICON_WORDS.own }] : []),
        ],
        chosen: valueOfChoice(chosen),
      };
    });
}

/** The item's own picture, where it is one the canvas will draw: a raster data address that passes the strict check. */
export function ownPictureOf(own: string | undefined): string | undefined {
  return own !== undefined && isSafeImageDataUrl(own) && own.length <= MAX_IMAGE_ICON_CHARS ? own : undefined;
}

/** What a node is drawn with: its own picture (`own`), else the reader's choice for its type, a drawing in the colour that reads on
 * `fillHex` (`glyphUri` makes its address) or their picture, else nothing (`""`: the node is its type's circle, as before). */
export function nodeImageOf(
  type: string,
  own: string | undefined,
  choices: IconChoices,
  fillHex: string,
  glyphUri: (name: string, colourHex: string) => string | null,
): { image: string; from: "own" | "type" | "none" } {
  const picture = ownPictureOf(own);
  if (picture !== undefined) return { image: picture, from: "own" };
  // Only the reader's own choice is drawn: the ontology's default and a value icon stay in the legend and the live region (GG2h2).
  if (choices[type] === undefined) return { image: "", from: "none" };
  const icon = resolveNodeIcon(choices, type, null, fillHex, null, (url) => String(url.length));
  if (icon === null) return { image: "", from: "none" };
  if (icon.kind === "image") return { image: icon.dataUrl, from: "type" };
  const uri = glyphUri(icon.name, icon.colourHex);
  return uri === null ? { image: "", from: "none" } : { image: uri, from: "type" };
}
