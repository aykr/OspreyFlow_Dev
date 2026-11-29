// The label choice's plain half (slice GG2h2, I11): its form, its application to a node and the properties a type offers, the same
// functions the React canvas (`apps/workspace/src/canvas/labelChoices.ts`) and the GOV.UK live graph page (`modules/graph/liveLabels.ts`)
// both use.
import { describe, expect, it } from "vitest";

import { LABEL_CHOICES_KEY, chosenLabelFrom, labelPropertiesFor, parseLabelChoices, withLabelChoice } from "./labelChoice";

describe("the label choice, both trees' one rule", () => {
  it("is kept under the workspace's own key", () => {
    expect(LABEL_CHOICES_KEY).toBe("ospreyflow.node-labels");
  });

  it("reads an object of non-empty strings, and anything else as no choice", () => {
    expect(parseLabelChoices('{"Person":"nickname","Vessel":""}')).toEqual({ Person: "nickname" });
    for (const raw of [null, "", "not json", "[]", "null", '"Person"', '{"Person":3}']) expect(parseLabelChoices(raw)).toEqual({});
  });

  it("sets a choice and goes back to the default with null, leaving the others", () => {
    const one = withLabelChoice({ Vessel: "name" }, "Person", "nickname");
    expect(one).toEqual({ Vessel: "name", Person: "nickname" });
    expect(withLabelChoice(one, "Person", null)).toEqual({ Vessel: "name" });
  });

  it("names a node by its type's chosen property, and gives null where it has no value for it, so the default stands", () => {
    const choices = { Person: "nickname" };
    expect(chosenLabelFrom(choices, { type: "Person", properties: { nickname: "Ace" } })).toBe("Ace");
    expect(chosenLabelFrom(choices, { type: "Person", properties: { family_name: "Volkov" } })).toBeNull();
    expect(chosenLabelFrom(choices, { type: "Person", properties: { nickname: "" } })).toBeNull();
    expect(chosenLabelFrom(choices, { type: "Vessel", properties: { nickname: "Ace" } })).toBeNull();
    expect(chosenLabelFrom({ Order: "number" }, { type: "Order", properties: { number: 42 } })).toBe("42");
  });

  it("offers a type's identifiers, then its other properties, each once; never a sensitive one, never a list", () => {
    const type = {
      identifiers: ["staff_number", "national_ref"],
      properties: [
        { name: "staff_number", type: "string" },
        { name: "national_ref", type: "string", sensitivity: "high" },
        { name: "family_name", type: "string" },
        { name: "aliases", type: "string[]" },
        { name: "nickname", type: "string", sensitivity: "medium" },
      ],
    };
    expect(labelPropertiesFor(type as never)).toEqual(["staff_number", "family_name", "nickname"]);
  });
});
