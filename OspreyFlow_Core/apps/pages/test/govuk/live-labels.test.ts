// The live graph's Labels and value icons with no browser in them (slice GG2h2; `modules/graph/liveLabels.ts`): the page's own store over
// the browser's storage, refused storage, the pickers over the canvas's types, and the legend's value-icon lines.
import { describe, expect, it } from "vitest";

import { ICON_CHOICES_KEY, iconSaid, labelStore, legendIconsOf, ownIconTypes, pickersOf } from "../../modules/graph/liveLabels.js";
import type { EntityTypeLike, StorageLike } from "../../modules/graph/liveLabels.js";

const memory = (start: Record<string, string> = {}): StorageLike & { held: Record<string, string> } => {
  const held = { ...start };
  return { held, getItem: (key) => held[key] ?? null, setItem: (key, value) => void (held[key] = value) };
};
const refusing: StorageLike = {
  getItem: () => {
    throw new Error("SecurityError");
  },
  setItem: () => {
    throw new Error("SecurityError");
  },
};

const DELIVERY: EntityTypeLike = { name: "Delivery", properties: [{ name: "status", type: "enum" }], icon_by_value: { property: "status", icons: { late: "flag", delivered: "box" } } };
const PERSON: EntityTypeLike = { name: "Person", identifiers: ["staff_number"], properties: [{ name: "staff_number", type: "string" }, { name: "family_name", type: "string" }, { name: "secret", type: "string", sensitivity: "high" }] };

describe("the page's own label store", () => {
  it("reads the workspace's key and writes each change back", () => {
    const storage = memory({ "ospreyflow.node-labels": '{"Person":"family_name"}' });
    const store = labelStore(() => storage);
    expect(store.choices()).toEqual({ Person: "family_name" });
    store.set("Delivery", "status");
    expect(JSON.parse(storage.held["ospreyflow.node-labels"] ?? "")).toEqual({ Person: "family_name", Delivery: "status" });
    store.set("Person", null);
    expect(store.choices()).toEqual({ Delivery: "status" });
  });

  it("with storage refused, holds the choice for the page and throws nothing", () => {
    const store = labelStore(() => refusing);
    expect(store.choices()).toEqual({});
    expect(() => store.set("Person", "family_name")).not.toThrow();
    expect(store.choices()).toEqual({ Person: "family_name" });
    expect(labelStore(() => undefined).choices()).toEqual({});
  });

  it("reads the reader's own icon types from the workspace's icon key, and nothing from refused storage", () => {
    expect(ICON_CHOICES_KEY).toBe("ospreyflow.node-icons");
    expect([...ownIconTypes(() => memory({ "ospreyflow.node-icons": '{"Delivery":{"kind":"glyph","name":"tag"},"Bad":3}' }))]).toEqual(["Delivery"]);
    expect([...ownIconTypes(() => refusing)]).toEqual([]);
  });
});

describe("the pickers", () => {
  it("are one for each type on the canvas, never a type of the ontology no item holds; Default first; a choice no longer offered reads as Default", () => {
    const pickers = pickersOf(["Person", "Delivery", "Person", "Order"], [PERSON, DELIVERY, { name: "Depot", properties: [{ name: "name", type: "string" }] }], { Person: "secret", Delivery: "status" });
    expect(pickers.map((p) => p.type)).toEqual(["Delivery", "Order", "Person"]);
    expect(pickers.find((p) => p.type === "Person")?.options.map((o) => o.label)).toEqual(["Default", "staff number", "family name"]);
    expect(pickers.find((p) => p.type === "Person")?.chosen).toBe("");
    expect(pickers.find((p) => p.type === "Delivery")?.chosen).toBe("status");
    expect(pickers.find((p) => p.type === "Order")?.options).toEqual([{ value: "", label: "Default" }]);
  });
});

describe("the legend's value icons", () => {
  const items = [
    { type: "Delivery", properties: { status: "late" } },
    { type: "Delivery", properties: { status: "late" } },
    { type: "Delivery", properties: { status: "booked" } },
    { type: "Delivery", properties: { status: "delivered" } },
    { type: "Person", properties: { status: "late" } },
  ];
  it("names each value shown once, and no value the canvas does not hold", () => {
    expect(legendIconsOf(items, [DELIVERY, PERSON], new Set())).toEqual([
      { glyph: "box", says: "Box: Delivery, status delivered" },
      { glyph: "flag", says: "Flag: Delivery, status late" },
    ]);
    expect(legendIconsOf(items.slice(0, 1), [DELIVERY], new Set())).toEqual([{ glyph: "flag", says: "Flag: Delivery, status late" }]);
  });
  it("gives way to the reader's own icon for the type", () => {
    expect(legendIconsOf(items, [DELIVERY], new Set(["Delivery"]))).toEqual([]);
    expect(iconSaid(items[0] as never, [DELIVERY], new Set(["Delivery"]))).toBeNull();
    expect(iconSaid(items[0] as never, [DELIVERY], new Set())).toBe("Flag (status late)");
  });
});
