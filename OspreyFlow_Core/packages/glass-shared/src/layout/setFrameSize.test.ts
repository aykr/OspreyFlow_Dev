// `setFrameSize` is the one CSSOM write of the server-rendered pages' panel frame (slice PL8b; ADR-152 decision 3: "a
// CSSOM write is allowed only through a named helper the pattern note lists"). Two things are held here:
//
//   what it writes          one custom property of three, in whole pixels, or nothing at all
//   that it alone writes    no other source file of this folder or of `apps/pages/modules/` writes an element's style, or a
//                           style rule, in any of the shapes below; and `src/PATTERNS.md` names the helper and its file
//
// Each shape is planted as the line a module would really write (rule 15).
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import * as shared from "../index";
import { findInlineStyle } from "./panelFrameStore";
import { FRAME_SIZE_PROPERTIES, setFrameSize } from "./setFrameSize";

const HERE = dirname(fileURLToPath(import.meta.url));
const MODULES = join(HERE, "..", "..", "..", "..", "apps", "pages", "modules");
const HELPER = "setFrameSize.ts";

function element() {
  const written: string[] = [];
  const values = new Map<string, string>();
  return {
    written,
    values,
    style: {
      setProperty(name: string, value: string) {
        written.push(`set ${name} ${value}`);
        values.set(name, value);
      },
      removeProperty(name: string) {
        written.push(`remove ${name}`);
        values.delete(name);
        return "";
      },
    },
  };
}

describe("setFrameSize", () => {
  it.each([
    ["side-width", "--panel-frame-side-width"],
    ["timeline-height", "--panel-frame-timeline-height"],
    ["panel-height", "--panel-frame-panel-height"],
  ] as const)("writes the %s as its own custom property, in whole pixels", (axis, property) => {
    const target = element();
    setFrameSize(target, axis, 371.6);
    expect(target.written).toEqual([`set ${property} 372px`]);
    expect(FRAME_SIZE_PROPERTIES[axis]).toBe(property);
  });

  it("takes the property away for no size, so the stylesheet's own default applies", () => {
    const target = element();
    setFrameSize(target, "panel-height", 120);
    setFrameSize(target, "panel-height", null);
    expect(target.values.size).toBe(0);
    expect(target.written.at(-1)).toBe("remove --panel-frame-panel-height");
  });

  it.each([Number.NaN, Number.POSITIVE_INFINITY, -1])("takes the property away rather than write %s", (px) => {
    const target = element();
    setFrameSize(target, "side-width", px);
    expect(target.written).toEqual(["remove --panel-frame-side-width"]);
  });

  it("is exported from the shared package, which is where a page's module takes it from", () => {
    expect(shared.setFrameSize).toBe(setFrameSize);
  });
});

// -------------------------------------------------------------------------------------------------- the only writer

/** Ways to write a style that `findInlineStyle` does not name: through a name taken from the element, or as a rule. */
const OTHER_SHAPES: readonly RegExp[] = [
  /\{[^}]*\bstyle\b[^}]*\}\s*=\s*[A-Za-z_$]/, // const { style } = element;
  /\battributeStyleMap\b/,
  /\b(insertRule|replaceSync|adoptedStyleSheets)\b/,
  /createElement\(\s*["'`]style["'`]/,
  /\.cssText\b/,
];

function styleWrites(source: string): string[] {
  const code = source.replace(/\/\*[\s\S]*?\*\//g, " ").split("\n").map((line) => line.replace(/(^|\s)\/\/.*$/, ""));
  const other = code.flatMap((line, index) => (OTHER_SHAPES.some((shape) => shape.test(line)) ? [`${index + 1}: ${line.trim()}`] : []));
  return [...new Set([...findInlineStyle(source), ...other])];
}

const sources = (folder: string) =>
  readdirSync(folder, { recursive: true, encoding: "utf8" })
    .filter((name) => /\.(ts|tsx|mts|cts|js|mjs)$/.test(name) && !/\.(test|spec)\./.test(name))
    .map((name) => ({ name: join(folder, name), source: readFileSync(join(folder, name), "utf8") }));

describe("the one CSSOM write", () => {
  it("is in setFrameSize.ts and in no other source file of this folder or of the pages' modules", () => {
    const files = [...sources(HERE), ...sources(MODULES)];
    // The walk sees both folders: a walk that read nothing would find nothing.
    expect(files.map((file) => file.name)).toEqual(
      expect.arrayContaining([join(HERE, HELPER), join(HERE, "panelFrameAttach.ts"), join(MODULES, "panel-frame.ts")]),
    );
    const writers = files.filter((file) => styleWrites(file.source).length > 0).map((file) => file.name);
    expect(writers).toEqual([join(HERE, HELPER)]);
  });

  it.each([
    ["a module setting a width", "  side.style.width = `${px}px`;"],
    ["a module setting a custom property itself", '  side.style.setProperty("--panel-frame-side-width", "340px");'],
    ["a module hiding by style", '  control.style.display = "none";'],
    ["a style attribute", '  control.setAttribute("style", "display: none");'],
    ["a name taken from the element", "  const { style } = side;"],
    ["a typed style map", '  side.attributeStyleMap.set("width", CSS.px(340));'],
    ["a rule added to a sheet", "  sheet.insertRule(`.panel { width: ${px}px }`);"],
    ["a sheet made in script", '  const sheet = document.createElement("style");'],
  ])("would name %s", (_name, line) => {
    const real = readFileSync(join(MODULES, "panel-frame.ts"), "utf8");
    expect(styleWrites(`${real}\nexport function planted(side: any, control: any, sheet: any, px: number) {\n${line}\n}\n`).length).toBeGreaterThan(0);
  });

  it("is listed in the pattern note, with its file", () => {
    const note = readFileSync(join(HERE, "..", "PATTERNS.md"), "utf8");
    expect(note).toContain("`setFrameSize(element, axis, px)`");
    expect(note).toContain("`layout/setFrameSize.ts`");
    for (const property of Object.values(FRAME_SIZE_PROPERTIES)) expect(note).toContain(`\`${property}\``);
  });
});
