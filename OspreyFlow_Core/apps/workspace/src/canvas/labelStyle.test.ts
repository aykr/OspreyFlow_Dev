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
  labelSides,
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

// The canvas's node reducer asks `labelSides` for the side of every labelled node at every refresh: 50,000 on the
// budget's fixture, several times before its first frame and at every refresh during a sweep. Measuring each label's
// text again each time was about a third of the budget's time on Sigma 4 (WS4b's report, question 8). A text's width in
// a face does not change until a face finishes loading, so it is measured once; and a label that starts past the
// right-hand edge goes on the left whatever its width. The answer is `labelPlacement`'s, unchanged.
describe("a label's side, decided at each refresh (WS4b-perf)", () => {
  const UI = "normal 11px Atkinson";
  const MONO = "normal 11px IBM Plex Mono";
  /** A face that is `perChar` pixels a character, counting what it is asked. */
  function face(perChar: (font: string) => number = (font) => (font === MONO ? 7 : 6)) {
    const asked: string[] = [];
    return {
      asked,
      measure: (text: string, font: string) => {
        asked.push(`${font}|${text}`);
        return text.length * perChar(font);
      },
    };
  }
  /** A stand-in for `document.fonts`: the one event the canvas listens for. */
  function fontSet() {
    const target = new EventTarget();
    return { target, loaded: () => target.dispatchEvent(new Event("loadingdone")) };
  }

  it("measures a text in a face once, however many refreshes ask", () => {
    const f = face();
    const sides = labelSides(f.measure, fontSet().target);
    for (let refresh = 0; refresh < 3; refresh += 1) {
      expect(sides.sideOf({ x: 100, size: 10, text: "Volkov, Anna", font: UI, canvasWidth: 400 })).toBe("right");
    }
    expect(f.asked).toEqual([`${UI}|Volkov, Anna`]);
  });

  it("decides a label by the right-hand edge from its width, to the pixel, and past the edge without measuring", () => {
    const f = face();
    const sides = labelSides(f.measure, fontSet().target);
    // "a" is 6 pixels; a 10-pixel node; the label starts 3 pixels out: at x 381 it ends on the 400-pixel edge.
    const at = (x: number) => sides.sideOf({ x, size: 10, text: "a", font: UI, canvasWidth: 400 });
    expect(at(381)).toBe("right");
    expect(at(382)).toBe("left");
    expect(f.asked).toEqual([`${UI}|a`]);
    // At 388 a label would start at 401, past the edge: on the left, a text never seen not measured.
    expect(sides.sideOf({ x: 388, size: 10, text: "Volkov, Anna", font: UI, canvasWidth: 400 })).toBe("left");
    expect(f.asked).toEqual([`${UI}|a`]);
  });

  it("keeps no more widths than its bound, and starts again past it", () => {
    const f = face();
    const sides = labelSides(f.measure, fontSet().target, 2);
    for (const text of ["a", "b", "c", "c", "d", "c", "a"]) {
      sides.sideOf({ x: 100, size: 10, text, font: UI, canvasWidth: 400 });
    }
    // a and b kept; c starts again (c kept); c kept; d kept beside it; c kept; a starts again.
    expect(f.asked.map((k) => k.split("|")[1])).toEqual(["a", "b", "c", "d", "a"]);
  });

  it("puts a label that starts past the right-hand edge on the left without measuring it", () => {
    const f = face();
    const sides = labelSides(f.measure, fontSet().target);
    // The label would start at 395 + 4 + 3 = 402, past a 400-pixel canvas.
    expect(sides.sideOf({ x: 395, size: 4, text: "Volkov, Anna", font: UI, canvasWidth: 400 })).toBe("left");
    expect(f.asked).toEqual([]);
  });

  it("measures again once a face has finished loading", () => {
    let loaded = false;
    const f = face(() => (loaded ? 30 : 6));
    const fonts = fontSet();
    const sides = labelSides(f.measure, fonts.target);
    const at = { x: 100, size: 10, text: "Volkov, Anna", font: UI, canvasWidth: 400 };
    expect(sides.sideOf(at)).toBe("right"); // 113 + 72 fits
    loaded = true;
    fonts.loaded();
    expect(sides.sideOf(at)).toBe("left"); // 113 + 360 does not
  });

  it("stops listening for faces when the canvas is taken down", () => {
    let loaded = false;
    const f = face(() => (loaded ? 30 : 6));
    const fonts = fontSet();
    const sides = labelSides(f.measure, fonts.target);
    const at = { x: 100, size: 10, text: "Volkov, Anna", font: UI, canvasWidth: 400 };
    sides.sideOf(at);
    sides.dispose();
    loaded = true;
    fonts.loaded();
    // Disposed, the event no longer reaches it: the width measured before stands.
    expect(sides.sideOf(at)).toBe("right");
  });

  it("gives labelPlacement's answer for every text, face, place and canvas, the same text in two faces apart", () => {
    // A seeded walk over places near and far from the right-hand edge, with texts that repeat in both faces.
    let seed = 7;
    const next = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
    // No empty text: the canvas never asks for one (an empty label is on the right before it gets here).
    const texts = ["a", "Volkov, Anna", "jeffrey.holloway@enron.example.com", "n12345", "Ω"];
    const widthOf = (text: string, font: string) => text.length * (font === MONO ? 7 : 6);
    const sides = labelSides(face().measure, fontSet().target);
    for (let i = 0; i < 5000; i += 1) {
      const text = texts[Math.floor(next() * texts.length)]!;
      const font = next() < 0.5 ? UI : MONO;
      const canvasWidth = 200 + Math.floor(next() * 800);
      const x = next() * (canvasWidth + 100) - 50;
      const size = next() * 20;
      expect(sides.sideOf({ x, size, text, font, canvasWidth })).toBe(
        labelPlacement({ x, size, textWidth: widthOf(text, font), canvasWidth }),
      );
    }
  });
});
