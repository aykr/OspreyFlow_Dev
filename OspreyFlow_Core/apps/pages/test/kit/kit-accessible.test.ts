/**
 * The test kit's accessibility check (0.7.5 foundation, slice K1). Every page test in a batch calls
 * `expectAccessible(html)` on what the page served.
 *
 * Which test fails if the check is broken (rule 15, red first): a planted page with an unlabelled field must be reported,
 * by the rule that names it; a clean page must pass.
 */
import { describe, expect, it } from "vitest";

import { accessibilityProblems, expectAccessible } from "./accessible.js";

const page = (main: string): string =>
  `<!DOCTYPE html><html lang="en"><head><title>Planted page</title></head><body><main id="main-content"><h1>Planted</h1>${main}</main></body></html>`;

describe("the kit's accessibility check", () => {
  it("K1a: reports an unlabelled text field, naming the rule", async () => {
    const problems = await accessibilityProblems(page(`<form method="post" action="/x"><input type="text" name="who"><button>Save</button></form>`));
    expect(problems.map((p) => p.rule)).toContain("label");
    await expect(expectAccessible(page(`<input type="text" name="who">`))).rejects.toThrow(/label/);
  });

  it("K1b: reports an image with no text alternative", async () => {
    const problems = await accessibilityProblems(page(`<img src="/a.png">`));
    expect(problems.map((p) => p.rule)).toContain("image-alt");
  });

  it("K1c: passes a page whose field is labelled", async () => {
    await expect(
      expectAccessible(page(`<form method="post" action="/x"><label for="who">Who</label><input id="who" type="text" name="who"><button>Save</button></form>`)),
    ).resolves.toBeUndefined();
  });
});
