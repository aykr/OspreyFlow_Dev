/**
 * The design-system packs against their contract (0.7.5 foundation, slice S1). The contract is `packs/samples/<name>.json`, one file
 * per named component: its parameters and the words it must show. Every pack supplies `ui/<name>.njk` for every sample, with a macro
 * of the same name, so a page written against the names works with any pack and no page changes.
 *
 * Which test fails if the seam is broken (rule 15):
 *  - a pack without a component the contract names, or a component no sample covers   -> S1a
 *  - a component that drops a parameter's words, or renders nothing                     -> S1b
 *  - a component whose markup is not accessible                                         -> S1c
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import nunjucks from "nunjucks";
import { describe, expect, it } from "vitest";

import { PACKS, packFolder, packTemplateFolders, packsRoot } from "../../server/pack.js";
import { textOf } from "../support/studioWorld.js";
import { accessibilityProblems } from "./accessible.js";

const SAMPLES = join(packsRoot(), "samples");
const names = readdirSync(SAMPLES)
  .filter((f) => f.endsWith(".json"))
  .map((f) => f.slice(0, -".json".length))
  .sort();
const sample = (name: string): { params: Record<string, unknown>; shows: string[] } =>
  JSON.parse(readFileSync(join(SAMPLES, `${name}.json`), "utf8")) as { params: Record<string, unknown>; shows: string[] };

/** Renders one component of a pack with its sample's parameters. */
export function renderComponent(pack: (typeof PACKS)[number], name: string, params: unknown): string {
  const env = new nunjucks.Environment(new nunjucks.FileSystemLoader(packTemplateFolders(pack)), { autoescape: true });
  return env.renderString(`{% from "ui/${name}.njk" import ${name} %}{{ ${name}(p) }}`, { p: params });
}

const page = (body: string): string =>
  `<!DOCTYPE html><html lang="en"><head><title>Component</title></head><body><main><h1>Component</h1><form method="post" action="/x">${body}</form></main></body></html>`;

describe.each(PACKS)("the %s pack", (pack) => {
  it("S1a: supplies every component the contract names, and no component without a sample", () => {
    const supplied = readdirSync(join(packFolder(pack), "ui"))
      .filter((f) => f.endsWith(".njk"))
      .map((f) => f.slice(0, -".njk".length))
      .sort();
    expect(names.length).toBeGreaterThan(0);
    expect(supplied).toEqual(names);
  });

  it.each(names)("S1b: %s renders the sample's words", (name) => {
    const { params, shows } = sample(name);
    const html = renderComponent(pack, name, params);
    const text = textOf(html);
    for (const words of shows) expect(text, `${name} drops "${words}"`).toContain(words);
  });

  it.each(names)("S1c: %s is accessible", async (name) => {
    const html = renderComponent(pack, name, sample(name).params);
    const problems = await accessibilityProblems(page(html));
    expect(problems.map((p) => `${p.rule}: ${p.targets.join(", ")}`)).toEqual([]);
  });
});
