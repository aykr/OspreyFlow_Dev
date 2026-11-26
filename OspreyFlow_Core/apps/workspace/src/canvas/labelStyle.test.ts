import { describe, expect, it } from "vitest";
import { paletteFor } from "@ospreyflow/glass-shared";
import {
  drawnText,
  glassLabelStyles,
  HOVER_PADDING,
  HOVER_SHADOW_BLUR,
  labelColoursFor,
  labelFontFor,
  labelPlacement,
} from "./labelStyle";

// Sigma paints a label in black unless it is told otherwise, which is invisible on the dark canvas.
// These tests pin that the label colours come from the theme's palette and that the box drawn
// behind a hovered node's label is a surface of that theme, so the text on it can be read.

/** The relative luminance of a "#rrggbb" colour (WCAG 2). */
function luminance(hex: string): number {
  const channel = (start: number): number => {
    const c = parseInt(hex.slice(start, start + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

describe("label colours", () => {
  it("are the theme's primary text colour, for node labels and link labels", () => {
    for (const theme of ["dark", "light"] as const) {
      const palette = paletteFor(theme);
      const colours = labelColoursFor(palette);
      expect(colours.labelColor).toEqual({ color: palette.textPrimary });
      expect(colours.edgeLabelColor).toEqual({ color: palette.textPrimary });
    }
  });

  it("can be read against the canvas of each theme (WCAG AA, 4.5:1)", () => {
    for (const theme of ["dark", "light"] as const) {
      const palette = paletteFor(theme);
      const colours = labelColoursFor(palette);
      expect(contrast(colours.labelColor.color, palette.surfaceSunken)).toBeGreaterThanOrEqual(4.5);
    }
  });
});

// Sigma 4 (slice WS4b) draws labels and the hover box itself, from styles: the rules Sigma 3's drawing functions held
// are pinned here as the styles and display data the canvas gives it. Whether Sigma 4 draws them as Sigma 3 did is the
// canvas-look comparison's to say (`keyboard/canvas-compare.spec.ts`).
describe("the box behind a hovered node's label", () => {
  for (const theme of ["dark", "light"] as const) {
    it(`is a ${theme} surface with the theme's text on it, readable`, () => {
      const palette = paletteFor(theme);
      const styles = glassLabelStyles(() => palette);
      expect(styles.nodes.backdropColor()).toBe(palette.surfaceRaised);
      expect(styles.nodes.backdropShadowColor()).toBe(palette.surfaceSunken);
      expect(styles.nodes.labelColor()).toBe(palette.textPrimary);
      expect(contrast(palette.textPrimary, palette.surfaceRaised)).toBeGreaterThanOrEqual(4.5);
    });
  }

  it("keeps Sigma 3's hover drawing's padding and shadow", () => {
    const styles = glassLabelStyles(() => paletteFor("dark"));
    expect(styles.nodes.backdropPadding).toBe(HOVER_PADDING);
    expect(HOVER_PADDING).toBe(2);
    expect(styles.nodes.backdropShadowBlur).toBe(HOVER_SHADOW_BLUR);
    expect(HOVER_SHADOW_BLUR).toBe(8);
  });

  it("follows the theme in force each time the renderer reads it (a change of theme is a refresh)", () => {
    let theme: "dark" | "light" = "dark";
    const styles = glassLabelStyles(() => paletteFor(theme));
    expect(styles.nodes.labelColor()).toBe(paletteFor("dark").textPrimary);
    theme = "light";
    expect(styles.nodes.labelColor()).toBe(paletteFor("light").textPrimary);
    expect(styles.edges.labelColor()).toBe(paletteFor("light").textPrimary);
  });
});

describe("a node's label (ADR-097 step 2)", () => {
  it("is cut in the middle over 28 characters, in mono for a literal (DESIGN.md v0.3 §5a)", () => {
    expect(drawnText("jeffrey.holloway@enron.example.com")).toHaveLength(24);
    expect(labelFontFor(true)).toContain("IBM Plex Mono");
    expect(drawnText(null)).toBe("");
  });

  it("is in the UI face, and on the left of a node by the right-hand edge", () => {
    expect(labelFontFor(false)).toContain("Atkinson");
    const textWidth = "Volkov, Anna".length * 7;
    expect(labelPlacement({ x: 390, size: 10, textWidth, canvasWidth: 400 })).toBe("left");
    expect(labelPlacement({ x: 100, size: 10, textWidth, canvasWidth: 400 })).toBe("right");
  });
});
