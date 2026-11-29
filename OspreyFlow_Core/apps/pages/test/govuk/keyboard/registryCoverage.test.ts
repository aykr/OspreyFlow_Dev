// The page service's keyboard coverage test (slice I7a; I7's second half, `spec/06_DECISIONS.md`'s I7 row: "`registryCoverage.test.ts`
// pointed at each folder"). The workspace has had its own since Phase 7 (`apps/workspace/keyboard/registryCoverage.test.ts`); this is the
// GOV.UK tree's, for `test/govuk/keyboard/`.
//
// It holds the registries a GOV.UK page offers at least one id of, and no others: those are the rows of `pageRegistries.ts`'s
// `PAGE_REGISTRIES`. A registry no GOV.UK page offers anything of is the workspace's alone, and its test holds it. For each tabled registry:
//   (i)   some spec in this folder calls `assertAllCovered` for it;
//   (ii)  every id of it is offered (a spec here proves it with `registerCovered`) or listed in `NOT_YET_OFFERED`, never both, never neither,
//         and nothing names an id the registry does not declare;
//   (iii) every part a listed id waits for is a row of `slices.tsv`, or the word `unowned` (which goes to the backlog);
//   (iv)  every first argument the scan cannot read is said, with its file, never read as unasserted.
// The scan is `apps/registryScan.ts`, shared with the workspace's test, never copied. It reads source text and makes no request: there is
// no read path here, so rule 4 has nothing to hold.
//
// On the day it was built the table was empty, so the case over the real folder passes vacuously. That is why every check is shown red
// first against planted tables and planted spec text, in the shapes the real specs take (a registry's name through a `const`, as the
// graph spine's specs pass it), through the same `checkPageRegistries` the real case calls (rule 15).
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { afterEach, describe, expect, it } from "vitest";

import { ALL_REGISTRIES } from "@ospreyflow/glass-shared";
import type { ActionRegistry } from "@ospreyflow/glass-shared";

import { assertedNamesIn, coveredIdsIn } from "../../../../registryScan.js";
import { NOT_YET_OFFERED, PAGE_REGISTRIES } from "./pageRegistries.js";
import type { NotYetOffered } from "./pageRegistries.js";

const KEYBOARD_DIR = dirname(fileURLToPath(import.meta.url));
const SLICES_TSV = resolve(KEYBOARD_DIR, "../../../../../../OspreyFlow_Build/process/lanes/v062/slices.tsv");

interface SpecText {
  readonly file: string;
  readonly source: string;
}

interface Inputs {
  readonly registries: readonly string[];
  readonly notYetOffered: readonly NotYetOffered[];
  readonly specs: readonly SpecText[];
  readonly declared: readonly ActionRegistry[];
  readonly sliceIds: ReadonlySet<string>;
}

/** Every fault the table and the folder's specs show together, each in words naming what is wrong; and every argument the scan could not read. */
function checkPageRegistries(inputs: Inputs): { problems: string[]; unread: string[]; held: number } {
  const problems: string[] = [];
  const unread: string[] = [];
  const asserted = new Set<string>();
  const offered = new Map<string, Set<string>>();
  for (const { file, source } of inputs.specs) {
    const names = assertedNamesIn(source);
    for (const name of names.names) asserted.add(name);
    for (const arg of names.unread) unread.push(`${file}: assertAllCovered(${arg}, …)`);
    const covered = coveredIdsIn(source);
    for (const { registry, id } of covered.covered) {
      if (!offered.has(registry)) offered.set(registry, new Set());
      offered.get(registry)?.add(id);
    }
    for (const arg of covered.unread) unread.push(`${file}: registerCovered(${arg})`);
  }
  const seen = new Set<string>();
  for (const name of inputs.registries) {
    if (seen.has(name)) problems.push(`${name} is tabled twice in PAGE_REGISTRIES`);
    seen.add(name);
  }
  for (const row of inputs.notYetOffered) {
    if (!seen.has(row.registry))
      problems.push(`${row.registry}'s ${row.id} is listed as not yet offered, but ${row.registry} is not in PAGE_REGISTRIES`);
  }
  for (const name of seen) {
    const registry = inputs.declared.find((r) => r.name === name);
    if (registry === undefined) {
      problems.push(`${name} is in PAGE_REGISTRIES but no registry of that name is declared in glass-shared`);
      continue;
    }
    if (!asserted.has(name))
      problems.push(`${name} is tabled, but no spec in test/govuk/keyboard calls assertAllCovered for it, so its offer is proved by nothing`);
    const ids = new Set(registry.actions);
    const proved = offered.get(name) ?? new Set<string>();
    const listed = new Map<string, number>();
    for (const row of inputs.notYetOffered.filter((r) => r.registry === name))
      listed.set(row.id, (listed.get(row.id) ?? 0) + 1);
    for (const [id, count] of listed) {
      if (count > 1) problems.push(`${name}'s ${id} is listed as not yet offered ${count} times`);
      if (!ids.has(id)) problems.push(`${name}'s ${id} is listed as not yet offered, but ${name} declares no such id`);
      if (proved.has(id)) problems.push(`${name}'s ${id} is both offered (a spec proves it) and listed as not yet offered`);
    }
    for (const id of proved) {
      if (!ids.has(id)) problems.push(`${name}'s ${id} is proved by a spec, but ${name} declares no such id`);
    }
    for (const id of registry.actions) {
      if (!proved.has(id) && !listed.has(id))
        problems.push(`${name}'s ${id} is neither offered (no spec proves it) nor listed as not yet offered`);
    }
  }
  for (const row of inputs.notYetOffered) {
    if (row.by !== "unowned" && !inputs.sliceIds.has(row.by))
      problems.push(`${row.registry}'s ${row.id} waits for ${row.by}, which is not a row of slices.tsv and not "unowned"`);
  }
  return { problems, unread, held: seen.size };
}

function realSpecs(): SpecText[] {
  return readdirSync(KEYBOARD_DIR)
    .filter((file) => file.endsWith(".spec.ts"))
    .map((file) => ({ file, source: readFileSync(join(KEYBOARD_DIR, file), "utf8") }));
}

function realSliceIds(): Set<string> {
  const ids = new Set<string>();
  for (const line of readFileSync(SLICES_TSV, "utf8").split("\n")) {
    if (line.startsWith("#") || line.trim() === "") continue;
    const id = line.split("\t")[0];
    if (id && id !== "id") ids.add(id);
  }
  return ids;
}

// A planted registry, so no case depends on what the real CANVAS_ACTIONS holds on the day: three ids, as a real one is declared.
const CANVAS: ActionRegistry = { name: "CANVAS_ACTIONS", actions: ["focus-establishes-ring", "arrow-walk-forward", "fit-to-view-by-keyboard"] };

// A spec in the graph spine's shape: the registry's name passed through a `const`, each id proved where it is, and a last case asserting.
const SPINE_SHAPED_SPEC =
  'import { assertAllCovered, registerCovered } from "../../../../provedActions.js";\n' +
  'const REGISTRY = "CANVAS_ACTIONS";\n' +
  'test("focus", async () => {\n  registerCovered(REGISTRY, "focus-establishes-ring");\n});\n' +
  'test("walk", async () => {\n  registerCovered(REGISTRY, "arrow-walk-forward");\n});\n' +
  'test("every offered action has a case", () => {\n  assertAllCovered(REGISTRY, OFFERED_ACTIONS);\n});\n';

const planted = (over: Partial<Inputs>): Inputs => ({
  registries: ["CANVAS_ACTIONS"],
  notYetOffered: [{ registry: "CANVAS_ACTIONS", id: "fit-to-view-by-keyboard", by: "GG2b" }],
  specs: [{ file: "saved-view.spec.ts", source: SPINE_SHAPED_SPEC }],
  declared: [CANVAS],
  sliceIds: new Set(["GG2b"]),
  ...over,
});

describe("the planted tables and specs, through the check the real folder's case uses", () => {
  it("a whole, consistent table and spec pass (the baseline each planted fault departs from)", () => {
    expect(checkPageRegistries(planted({}))).toEqual({ problems: [], unread: [], held: 1 });
  });

  it("1. a tabled registry with no spec calling assertAllCovered for it is red, naming it; a call in a comment is not a call", () => {
    const commented =
      'const REGISTRY = "CANVAS_ACTIONS";\n' +
      'registerCovered(REGISTRY, "focus-establishes-ring");\nregisterCovered(REGISTRY, "arrow-walk-forward");\n' +
      '// assertAllCovered("CANVAS_ACTIONS", OFFERED_ACTIONS);\n/* assertAllCovered(REGISTRY, OFFERED_ACTIONS); */\n';
    const { problems } = checkPageRegistries(planted({ specs: [{ file: "saved-view.spec.ts", source: commented }] }));
    expect(problems).toEqual([
      "CANVAS_ACTIONS is tabled, but no spec in test/govuk/keyboard calls assertAllCovered for it, so its offer is proved by nothing",
    ]);
  });

  it("2. a spec passing the registry's name through a const is read as asserting it, and its proofs as offered", () => {
    expect(assertedNamesIn(SPINE_SHAPED_SPEC)).toEqual({ names: ["CANVAS_ACTIONS"], unread: [] });
    expect(coveredIdsIn(SPINE_SHAPED_SPEC)).toEqual({
      covered: [
        { registry: "CANVAS_ACTIONS", id: "focus-establishes-ring" },
        { registry: "CANVAS_ACTIONS", id: "arrow-walk-forward" },
      ],
      unread: [],
    });
  });

  it("3. an id both offered (proved by a spec's registerCovered) and listed as not offered is red, naming it", () => {
    const { problems } = checkPageRegistries(
      planted({
        notYetOffered: [
          { registry: "CANVAS_ACTIONS", id: "fit-to-view-by-keyboard", by: "GG2b" },
          { registry: "CANVAS_ACTIONS", id: "arrow-walk-forward", by: "GG2b" },
        ],
      }),
    );
    expect(problems).toEqual(["CANVAS_ACTIONS's arrow-walk-forward is both offered (a spec proves it) and listed as not yet offered"]);
  });

  it("4. an id of a tabled registry neither offered nor listed is red, naming it", () => {
    const { problems } = checkPageRegistries(planted({ notYetOffered: [] }));
    expect(problems).toEqual(["CANVAS_ACTIONS's fit-to-view-by-keyboard is neither offered (no spec proves it) nor listed as not yet offered"]);
  });

  it("5. a listed id waiting for a part that is not a row of slices.tsv, and not unowned, is red; unowned passes", () => {
    const named = (by: string) =>
      checkPageRegistries(planted({ notYetOffered: [{ registry: "CANVAS_ACTIONS", id: "fit-to-view-by-keyboard", by }] })).problems;
    expect(named("GG9z")).toEqual([
      'CANVAS_ACTIONS\'s fit-to-view-by-keyboard waits for GG9z, which is not a row of slices.tsv and not "unowned"',
    ]);
    expect(named("unowned")).toEqual([]);
  });

  it("6. a first argument the scan cannot read is said, with its file, and the registry is not read as asserted", () => {
    const templated = SPINE_SHAPED_SPEC.replace("assertAllCovered(REGISTRY,", "assertAllCovered(`CANVAS_ACTIONS`,");
    const result = checkPageRegistries(planted({ specs: [{ file: "saved-view.spec.ts", source: templated }] }));
    expect(result.unread).toEqual(["saved-view.spec.ts: assertAllCovered(`CANVAS_ACTIONS`, …)"]);
    expect(result.problems).toEqual([
      "CANVAS_ACTIONS is tabled, but no spec in test/govuk/keyboard calls assertAllCovered for it, so its offer is proved by nothing",
    ]);
    const looped = SPINE_SHAPED_SPEC.replace('registerCovered(REGISTRY, "arrow-walk-forward")', "registerCovered(REGISTRY, id)");
    expect(checkPageRegistries(planted({ specs: [{ file: "live-graph.spec.ts", source: looped }] })).unread).toEqual([
      "live-graph.spec.ts: registerCovered(REGISTRY, id)",
    ]);
  });

  it("an id listed that the registry does not declare, or listed twice, or a registry tabled that is not declared, is red", () => {
    expect(
      checkPageRegistries(
        planted({
          notYetOffered: [
            { registry: "CANVAS_ACTIONS", id: "fit-to-view-by-keyboard", by: "GG2b" },
            { registry: "CANVAS_ACTIONS", id: "fit-to-view-by-keyboard", by: "GG2b" },
            { registry: "CANVAS_ACTIONS", id: "no-such-action", by: "unowned" },
          ],
        }),
      ).problems,
    ).toEqual([
      "CANVAS_ACTIONS's fit-to-view-by-keyboard is listed as not yet offered 2 times",
      "CANVAS_ACTIONS's no-such-action is listed as not yet offered, but CANVAS_ACTIONS declares no such id",
    ]);
    expect(checkPageRegistries(planted({ declared: [] })).problems).toEqual([
      "CANVAS_ACTIONS is in PAGE_REGISTRIES but no registry of that name is declared in glass-shared",
    ]);
    expect(
      checkPageRegistries(planted({ notYetOffered: [{ registry: "MATRIX_ACTIONS", id: "x", by: "unowned" }, ...planted({}).notYetOffered] }))
        .problems,
    ).toEqual(["MATRIX_ACTIONS's x is listed as not yet offered, but MATRIX_ACTIONS is not in PAGE_REGISTRIES"]);
  });

  it("a proof for one registry never counts as another's offer", () => {
    const other = SPINE_SHAPED_SPEC.replace('const REGISTRY = "CANVAS_ACTIONS";', 'const REGISTRY = "CANVAS_ACTIONS";\nconst OTHER = "MATRIX_ACTIONS";').replace(
      'registerCovered(REGISTRY, "arrow-walk-forward")',
      'registerCovered(OTHER, "arrow-walk-forward")',
    );
    expect(checkPageRegistries(planted({ specs: [{ file: "x.spec.ts", source: other }] })).problems).toEqual([
      "CANVAS_ACTIONS's arrow-walk-forward is neither offered (no spec proves it) nor listed as not yet offered",
    ]);
  });
});

describe("the real table and the real folder", () => {
  it("7. every tabled registry is asserted, every id of it offered or listed, every owner real, every argument read", () => {
    const result = checkPageRegistries({
      registries: PAGE_REGISTRIES,
      notYetOffered: NOT_YET_OFFERED,
      specs: realSpecs(),
      declared: ALL_REGISTRIES,
      sliceIds: realSliceIds(),
    });
    expect(result.unread, "pass a registry's name, and each proved id, as a string literal or a once-declared string const").toEqual([]);
    expect(result.problems).toEqual([]);
    // Said, never trusted: on the day it was built this held none, so the planted cases above are what show it can fail.
    console.info(`test/govuk/keyboard: ${result.held} registr${result.held === 1 ? "y" : "ies"} held in pageRegistries.ts`);
    expect(result.held).toBe(PAGE_REGISTRIES.length);
  });

  it("slices.tsv is read: the ids it holds include this part's own stream's first and the graph spine's", () => {
    // Without this, a path that moved would give an empty set, and case (iii) would refuse every owner but say nothing of why.
    const ids = realSliceIds();
    expect(ids.has("GG2b")).toBe(true);
    expect(ids.size).toBeGreaterThan(50);
  });
});

describe("8. the GOV.UK config's globalSetup is apps/provedActions.ts, so a pages spec's assertAllCovered runs", () => {
  const before = process.env["OSPREY_PROVED_DIR"];
  afterEach(() => {
    if (before === undefined) delete process.env["OSPREY_PROVED_DIR"];
    else process.env["OSPREY_PROVED_DIR"] = before;
  });

  it("the config names it, and the module it names gives a run its folder, in which a proof and its assertion work", async () => {
    const configDir = resolve(KEYBOARD_DIR, "..");
    const config = (await import(pathToFileURL(join(configDir, "playwright.config.ts")).href)) as { default: { globalSetup?: string | string[] } };
    const setup = config.default.globalSetup;
    expect(typeof setup, "test/govuk/playwright.config.ts names no globalSetup, so assertAllCovered there refuses to run").toBe("string");
    const named = resolve(configDir, setup as string);
    expect(named).toBe(resolve(KEYBOARD_DIR, "../../../../provedActions.ts"));

    delete process.env["OSPREY_PROVED_DIR"];
    const proved = (await import(pathToFileURL(named).href)) as typeof import("../../../../provedActions.js");
    expect(() => proved.assertAllCovered("CANVAS_ACTIONS", ["focus-establishes-ring"])).toThrow(/names no folder/);
    const teardown = proved.default();
    try {
      expect(() => proved.assertAllCovered("CANVAS_ACTIONS", ["focus-establishes-ring"])).toThrow(/focus-establishes-ring/);
      proved.registerCovered("CANVAS_ACTIONS", "focus-establishes-ring");
      expect(() => proved.assertAllCovered("CANVAS_ACTIONS", ["focus-establishes-ring"])).not.toThrow();
    } finally {
      teardown();
    }
  });
});
