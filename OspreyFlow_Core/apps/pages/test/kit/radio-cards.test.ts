/**
 * The pack's `radioCards` (the C3 review's M3; the recheck's N3 and N4): a fieldset of radios drawn as cards, which a page uses in
 * place of a raw <input>.
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - a fieldset drawn with no name, neither a legend nor a heading that labels it (N3)            -> RC1
 *  - an error read to a screen reader as plain words, without saying it is an error (N4)            -> RC2
 */
import { describe, expect, it } from "vitest";

import { PACKS } from "../../server/pack.js";
import { renderComponent } from "./pack.test.js";

const ITEMS = [
  { value: "site", id: "map-site", checked: true, html: "<span>Site plan</span>" },
  { value: "streets", id: "map-streets", html: "<span>Streets</span>" },
];

describe.each(PACKS)("the %s pack's radioCards", (pack) => {
  it("RC1 (N3): with neither a legend nor labelledBy it draws nothing; with either, the fieldset is named", () => {
    const unnamed = renderComponent(pack, "radioCards", { name: "map", block: "maps-card", items: ITEMS });
    expect(unnamed.trim()).toBe("");
    const legend = renderComponent(pack, "radioCards", { name: "map", legend: "Choose a map", items: ITEMS });
    expect(legend).toMatch(/<fieldset\b[^>]*>\s*<legend>Choose a map<\/legend>/);
    const labelled = renderComponent(pack, "radioCards", { name: "map", labelledBy: "maps-choose-heading", items: ITEMS });
    expect(labelled).toMatch(/<fieldset\b[^>]*aria-labelledby="maps-choose-heading"/);
  });

  it("RC2 (N4): an error is said as one, a visually hidden \"Error:\" before its words, tied to the fieldset", () => {
    const html = renderComponent(pack, "radioCards", { name: "map", legend: "Choose a map", error: "Choose a map to use", errorId: "maps-choice-error", items: ITEMS });
    expect(html).toMatch(/<fieldset\b[^>]*aria-describedby="maps-choice-error"/);
    expect(html).toMatch(/<p\b[^>]*id="maps-choice-error"[^>]*><span class="govuk-visually-hidden">Error:<\/span> Choose a map to use<\/p>/);
  });
});
