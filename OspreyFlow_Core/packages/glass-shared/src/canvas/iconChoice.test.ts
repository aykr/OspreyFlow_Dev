// The icon choice's plain half (slice GG2h1, I11): its form, the order a node's icon is chosen in, and the picture file check, the same
// functions the React canvas (`apps/workspace/src/canvas/iconChoices.ts`) and the GOV.UK live graph page (`modules/graph/liveIcons.ts`)
// both use.
import { describe, expect, it } from "vitest";

import {
  ICON_CHOICES_KEY,
  MAX_PICTURE_BYTES,
  checkPictureFile,
  parseIconChoices,
  resolveNodeIcon,
  squareCrop,
  validIconChoice,
  valueIconShownFor,
  withIconChoice,
} from "./iconChoice";

const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
const key = (url: string): string => `k${url.length}`;
const RULE = { property: "status", icons: { late: "flag" } };

describe("the icon choice, both trees' one rule", () => {
  it("is kept under the workspace's own key", () => {
    expect(ICON_CHOICES_KEY).toBe("ospreyflow.node-icons");
  });

  it("takes a listed drawing, none, or a raster picture, and nothing else", () => {
    expect(validIconChoice({ kind: "glyph", name: "building" })).toEqual({ kind: "glyph", name: "building" });
    expect(validIconChoice({ kind: "none" })).toEqual({ kind: "none" });
    expect(validIconChoice({ kind: "image", dataUrl: PNG })).toEqual({ kind: "image", dataUrl: PNG });
    for (const bad of [null, "glyph", { kind: "glyph", name: "not-a-drawing" }, { kind: "image", dataUrl: "data:image/svg+xml,<svg/>" }, { kind: "image", dataUrl: "https://example.invalid/a.png" }]) {
      expect(validIconChoice(bad)).toBeNull();
    }
  });

  it("reads only valid entries, and anything that is not an object as none", () => {
    expect(parseIconChoices(JSON.stringify({ Depot: { kind: "glyph", name: "building" }, Order: { kind: "image", dataUrl: "data:image/svg+xml,x" } }))).toEqual({ Depot: { kind: "glyph", name: "building" } });
    for (const raw of [null, "", "not json", "[]", "null"]) expect(parseIconChoices(raw)).toEqual({});
  });

  it("sets and clears a type's choice, and refuses an SVG picture", () => {
    const one = withIconChoice({}, "Depot", { kind: "glyph", name: "building" });
    expect(one).toEqual({ Depot: { kind: "glyph", name: "building" } });
    expect(withIconChoice(one ?? {}, "Depot", null)).toEqual({});
    expect(withIconChoice({}, "Depot", { kind: "image", dataUrl: "data:image/svg+xml,<svg/>" })).toBeNull();
  });

  it("draws the reader's choice first, then the value icon, then the ontology's, and none when chosen", () => {
    expect(resolveNodeIcon({ Depot: { kind: "glyph", name: "building" } }, "Depot", "pin", "#ffffff", "flag", key)).toEqual({ kind: "glyph", name: "building", colourHex: "#101314" });
    expect(resolveNodeIcon({}, "Depot", "pin", "#000000", "flag", key)).toEqual({ kind: "glyph", name: "flag", colourHex: "#ffffff" });
    expect(resolveNodeIcon({}, "Depot", "pin", "#000000", null, key)).toEqual({ kind: "glyph", name: "pin", colourHex: "#ffffff" });
    expect(resolveNodeIcon({ Depot: { kind: "none" } }, "Depot", "pin", "#000000", "flag", key)).toBeNull();
    expect(resolveNodeIcon({ Depot: { kind: "image", dataUrl: PNG } }, "Depot", "pin", "#000000", null, key)).toEqual({ kind: "image", key: `Depot:k${PNG.length}`, dataUrl: PNG });
    expect(resolveNodeIcon({}, "Depot", null, "#000000", null, key)).toBeNull();
  });

  it("shows a value icon only where neither the entity's own picture nor the reader's choice takes over", () => {
    expect(valueIconShownFor({}, false, "Delivery", RULE, { status: "late" })).toEqual({ glyph: "flag", value: "late" });
    expect(valueIconShownFor({}, true, "Delivery", RULE, { status: "late" })).toBeNull();
    expect(valueIconShownFor({ Delivery: { kind: "none" } }, false, "Delivery", RULE, { status: "late" })).toBeNull();
    expect(valueIconShownFor({}, false, "Delivery", RULE, { status: "booked" })).toBeNull();
  });

  it("refuses an SVG, an empty file and one over 5 MB, in the panel's words", () => {
    expect(checkPictureFile({ type: "image/svg+xml", size: 10 })).toBe("That file is not a picture I can use: png, jpeg, webp or gif.");
    expect(checkPictureFile({ type: "image/png", size: 0 })).toBe("That file is empty.");
    expect(checkPictureFile({ type: "image/png", size: MAX_PICTURE_BYTES + 1 })).toBe("That picture is too large: 5 MB at most.");
    expect(checkPictureFile({ type: "image/webp", size: MAX_PICTURE_BYTES })).toBeNull();
  });

  it("cuts the middle square", () => {
    expect(squareCrop(100, 60)).toEqual({ sx: 20, sy: 0, side: 60 });
    expect(squareCrop(30, 90)).toEqual({ sx: 0, sy: 30, side: 30 });
  });
});
