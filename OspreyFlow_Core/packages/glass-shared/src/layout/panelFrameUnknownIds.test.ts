// The pages and the React workspace are one origin (ADR-152 decision 7) and keep the panel frame's choices under the same
// keys, with the workspace's four panel ids (slice PL8b, the brief's answer 2). A page that writes a name the Glass does not
// know is ignored by the two normalisers, never an error: this pins it, for the order and for the fold, from the stored
// text to what each reader draws.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { DEFAULT_FOLDED_PANELS, FOLDED_PANELS_KEY, createPanelFrameStore, normaliseFolded } from "./panelFrameStore";
import {
  SIDE_PANEL_IDS,
  SIDE_PANEL_ORDER_KEY,
  forgetSidePanelOrderForTest,
  getSidePanelOrder,
  normaliseSidePanelOrder,
} from "./panelOrder";
import { forgetSidePanelForTest } from "./sidePanelState";

const items = new Map<string, string>();

beforeEach(() => {
  items.clear();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
  });
  forgetSidePanelOrderForTest();
  forgetSidePanelForTest();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("a panel id the Glass does not know, in the shared storage", () => {
  it("keeps the four ids the workspace has, and no other", () => {
    expect(SIDE_PANEL_IDS).toEqual(["inspector", "metrics", "query-builder", "connections"]);
  });

  it("is dropped from a stored order, the rest kept as written and the missing panels put after", () => {
    expect(normaliseSidePanelOrder(["notes", "connections", "inspector", "notes"])).toEqual(["connections", "inspector", "metrics", "query-builder"]);
    expect(normaliseSidePanelOrder(["notes"])).toEqual([...SIDE_PANEL_IDS]);
  });

  it("is dropped from a stored fold, and a fold that names no known panel is the normal state", () => {
    expect(normaliseFolded(["notes", "metrics"])).toEqual(["metrics"]);
    expect(normaliseFolded(["notes"])).toEqual([...DEFAULT_FOLDED_PANELS]);
  });

  it("makes no error from the stored text to the store, and the next write holds only known ids", () => {
    items.set(SIDE_PANEL_ORDER_KEY, JSON.stringify(["notes", "connections", "inspector"]));
    items.set(FOLDED_PANELS_KEY, JSON.stringify(["notes", "inspector"]));
    const store = createPanelFrameStore();
    expect(store.getState().order).toEqual(["connections", "inspector", "metrics", "query-builder"]);
    expect(store.getState().folded).toEqual(["inspector"]);
    store.actions.moveSidePanel("inspector", "up");
    store.actions.toggleFold("metrics");
    expect(JSON.parse(items.get(SIDE_PANEL_ORDER_KEY) ?? "null")).toEqual(["inspector", "connections", "metrics", "query-builder"]);
    expect(JSON.parse(items.get(FOLDED_PANELS_KEY) ?? "null")).toEqual(["inspector", "metrics"]);
    expect(getSidePanelOrder()).toEqual(["inspector", "connections", "metrics", "query-builder"]);
    store.destroy();
  });
});
