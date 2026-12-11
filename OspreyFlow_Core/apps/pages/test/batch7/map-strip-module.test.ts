/**
 * The date strip's drag (0.7.5 item 8, F04c; `modules/map/caseMapStrip.ts`), read as plain functions and on a small page of its own. The
 * browser proves the same end to end (`test/govuk/keyboard/case-map-strip.spec.ts`: the boxes and the button by keyboard; the drag by the
 * pointer's events, no `page.mouse`).
 *
 * Which test fails if it is broken (rule 12):
 *  - the bar under the pointer wrong (an end clipped, a column past the last bar)                                         -> SM1
 *  - a drag the wrong way round choosing nothing or the wrong days                                                        -> SM1
 *  - a press and release on one bar not choosing that day; a drag not filling both boxes and sending the form            -> SM2
 *  - the days between the press and the pointer not marked while the pointer is down                                      -> SM2
 *  - a press with another button, or a cancelled press, sending the form                                                  -> SM3
 *  - a page with no bars (a read that failed) wiring anything                                                              -> SM3
 *  - the module drawing markup as a string or a colour of its own                                                         -> SM4
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { JSDOM } from "jsdom";
import { describe, expect, it } from "vitest";

import { daysBetween, indexAt, mountMapStrip } from "../../modules/map/caseMapStrip.js";

const PAGES = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const DAYS = ["2026-03-08", "2026-03-09", "2026-03-10", "2026-03-11", "2026-03-12"];

interface Strip {
  document: Document;
  svg: Element | null;
  from: HTMLInputElement;
  to: HTMLInputElement;
  sent: number[];
  down: (x: number, button?: number) => void;
  move: (x: number) => void;
  up: (x: number) => void;
  cancel: () => void;
}

function page(bars = true): Strip {
  const rects = DAYS.map((d) => '<rect data-day="' + d + '"></rect>').join("");
  const svgHtml = bars ? '<svg id="case-map-strip-bars" data-drag="With a mouse, drag across the bars to choose dates.">' + rects + '</svg><p data-strip-note>Chosen.</p>' : "";
  const html = '<section id="case-map-strip">' + svgHtml + '<form id="case-map-strip-form"><input id="case-map-strip-from" name="from"><input id="case-map-strip-to" name="to"></form></section>';
  const window = new JSDOM(html).window;
  const document = window.document;
  const svg = document.querySelector("#case-map-strip-bars");
  // 500 wide from 100 (a bar a hundred): a column's index is its hundred.
  if (svg) (svg as unknown as { getBoundingClientRect: () => unknown }).getBoundingClientRect = () => ({ left: 100, width: 500, top: 0, height: 40 });
  const form = document.querySelector("#case-map-strip-form") as HTMLFormElement;
  const sent: number[] = [];
  (form as unknown as { requestSubmit: () => void }).requestSubmit = () => void sent.push(sent.length);
  const fire = (type: string, x: number, button = 0): void => void svg?.dispatchEvent(new window.MouseEvent(type, { clientX: x, button, bubbles: true }));
  mountMapStrip(document);
  return {
    document,
    svg,
    from: document.querySelector("#case-map-strip-from") as HTMLInputElement,
    to: document.querySelector("#case-map-strip-to") as HTMLInputElement,
    sent,
    down: (x, button = 0) => fire("pointerdown", x, button),
    move: (x) => fire("pointermove", x),
    up: (x) => fire("pointerup", x),
    cancel: () => fire("pointercancel", 0),
  };
}
const marked = (p: Strip): string[] => Array.from(p.document.querySelectorAll("rect[data-on]")).map((r) => r.getAttribute("data-day") ?? "");

describe("the strip's drag", () => {
  it("SM1: the bar under the pointer, never outside the bars; the days between two bars, either way round", () => {
    expect([50, 100, 199, 200, 599, 600, 900].map((x) => indexAt(x, 100, 500, 5))).toEqual([0, 0, 0, 1, 4, 4, 4]);
    expect(indexAt(300, 100, 0, 5)).toBe(0);
    expect(indexAt(300, 100, 500, 0)).toBe(0);
    expect(daysBetween(DAYS, 1, 3)).toEqual(["2026-03-09", "2026-03-10", "2026-03-11"]);
    expect(daysBetween(DAYS, 3, 1)).toEqual(["2026-03-09", "2026-03-10", "2026-03-11"]);
    expect(daysBetween(DAYS, -4, 40)).toEqual(DAYS);
  });

  it("SM2: a drag marks the days between and sends the form with both boxes filled; a press and release on one bar is that day", () => {
    const p = page();
    p.down(350);
    expect(marked(p)).toEqual(["2026-03-10"]);
    p.move(550);
    expect(marked(p)).toEqual(["2026-03-10", "2026-03-11", "2026-03-12"]);
    p.move(250);
    expect(marked(p)).toEqual(["2026-03-09", "2026-03-10"]);
    p.up(250);
    expect([p.from.value, p.to.value, p.sent.length]).toEqual(["2026-03-09", "2026-03-10", 1]);
    p.down(550);
    p.up(550);
    expect([p.from.value, p.to.value, p.sent.length]).toEqual(["2026-03-12", "2026-03-12", 2]);
    expect(p.document.querySelector("[data-strip-note]")?.textContent).toBe("Chosen. With a mouse, drag across the bars to choose dates.");
  });

  it("SM3: another button, a cancelled press, or no bars send and wire nothing", () => {
    const p = page();
    p.down(250, 2);
    p.up(250);
    p.down(250);
    p.cancel();
    p.up(250);
    expect(p.sent).toEqual([]);
    const none = page(false);
    expect(none.svg).toBeNull();
    expect(none.sent).toEqual([]);
  });

  it("SM4: the module draws no markup as a string and has no colour of its own", () => {
    const source = readFileSync(join(PAGES, "modules", "map", "caseMapStrip.ts"), "utf8");
    expect(source).not.toMatch(/innerHTML|insertAdjacentHTML/);
    expect(source).not.toMatch(/#[0-9a-fA-F]{3,8}\b|rgb\(|hsl\(/);
  });
});
