// The one CSSOM write of the server-rendered pages' panel frame (slice PL8b; ADR-152 decision 3: "a CSSOM write is allowed
// only through a named helper the pattern note lists"; the note is `../PATTERNS.md`).
//
// A number of pixels becomes a width or a height in two steps. This helper puts it on one element as one of three custom
// properties; the stylesheet (`packages/design/panelFrame.css`) reads the property and holds the default for when there is
// none. Nothing here sets a width, a height or a display, and no markup carries a style attribute: the pages' policy
// (`style-src 'self' 'nonce-…'`) refuses a style attribute written in markup or by `setAttribute`, and does not refuse a
// write through the CSSOM, which is what `setProperty` is.
//
// `setFrameSize.test.ts` fails if any other file in this folder or in `apps/pages/modules/` writes a style, but for the
// other helpers the pattern note lists (the graph pages' `setCanvasHeight` and the map pages' `setMapHeight`).
import type { ResizeAxis } from "./panelFrameStore";

/** The custom property each size is put in. The stylesheet reads these names and no others. */
export const FRAME_SIZE_PROPERTIES = {
  "side-width": "--panel-frame-side-width",
  "timeline-height": "--panel-frame-timeline-height",
  "panel-height": "--panel-frame-panel-height",
} as const satisfies Record<ResizeAxis, string>;

/** What the helper needs of an element. A DOM element has it. */
export interface FrameSizeTarget {
  style: {
    setProperty(name: string, value: string): void;
    removeProperty(name: string): string;
  };
}

/**
 * Puts `px`, in whole pixels, on `element` as the custom property of `axis`. With no size to give (`null`, or a number that
 * is no size) the property is taken away, and the stylesheet's own default applies.
 */
export function setFrameSize(element: FrameSizeTarget, axis: ResizeAxis, px: number | null): void {
  const property = FRAME_SIZE_PROPERTIES[axis];
  if (px === null || !Number.isFinite(px) || px < 0) element.style.removeProperty(property);
  else element.style.setProperty(property, `${Math.round(px)}px`);
}
