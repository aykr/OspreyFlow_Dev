// WS4b-speed (Q4): Sigma's link picking on only where links are drawn one by one (`linkPicking.ts`). The live renderer is
// read by `keyboard/canvas-link-picking.spec.ts` (a small working set: on at every band) and by WS4b-speed's probe on
// the budget fixture (off zoomed out, on from the neighbourhood band in).
import { describe, expect, it } from "vitest";

import { COMMUNITY_LINKS_ABOVE } from "@ospreyflow/glass-shared";
import { picksLinks, syncLinkPicking } from "./linkPicking";

const LARGE = COMMUNITY_LINKS_ABOVE + 1;

describe("picksLinks", () => {
  it("is off for a large working set zoomed out, where its links are not drawn one by one (ADR-119)", () => {
    expect(picksLinks("overview", LARGE)).toBe(false);
    expect(picksLinks("structure", LARGE)).toBe(false);
  });

  it("is on for a large working set from the neighbourhood band in", () => {
    expect(picksLinks("neighbourhood", LARGE)).toBe(true);
    expect(picksLinks("link-detail", LARGE)).toBe(true);
  });

  it("is on zoomed out on a large view while a link is drawn by itself there (the chosen one, a found path's)", () => {
    expect(picksLinks("structure", LARGE, true)).toBe(true);
    expect(picksLinks("overview", LARGE, true)).toBe(true);
  });

  it("is on at every band for a working set whose links are always drawn one by one", () => {
    for (const band of ["overview", "structure", "neighbourhood", "link-detail"] as const) {
      expect(picksLinks(band, COMMUNITY_LINKS_ABOVE)).toBe(true);
    }
  });
});

describe("syncLinkPicking", () => {
  function fakeRenderer(ratio: number, on: boolean) {
    const set: boolean[] = [];
    const sigma = {
      setting: on,
      getSetting: () => sigma.setting,
      setSetting: (_: "enableEdgeEvents", value: boolean) => {
        set.push(value);
        sigma.setting = value;
      },
      getCamera: () => ({ ratio }),
    };
    return { sigma, set };
  }

  it("turns picking off zoomed out on a large view, and says Sigma has refreshed", () => {
    const { sigma, set } = fakeRenderer(1, true);
    expect(syncLinkPicking(sigma, LARGE)).toBe(true);
    expect(set).toEqual([false]);
  });

  it("turns it on from the neighbourhood band in", () => {
    const { sigma, set } = fakeRenderer(0.3, false);
    expect(syncLinkPicking(sigma, LARGE)).toBe(true);
    expect(set).toEqual([true]);
  });

  it("keeps it on zoomed out while a link is drawn by itself", () => {
    const { sigma, set } = fakeRenderer(1, false);
    expect(syncLinkPicking(sigma, LARGE, true)).toBe(true);
    expect(set).toEqual([true]);
  });

  it("leaves the setting alone when it is right already, so Sigma does not refresh for nothing", () => {
    const { sigma, set } = fakeRenderer(1, false);
    expect(syncLinkPicking(sigma, LARGE)).toBe(false);
    expect(set).toEqual([]);
  });
});
