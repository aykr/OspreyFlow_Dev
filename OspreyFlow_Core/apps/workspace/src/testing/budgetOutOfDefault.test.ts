// The timed budget tests are not part of the per-merge proof (the owner, 29 November 2026): a timed
// case read on a loaded machine measures the load. `npm test`, which every merge's proof runs, times
// nothing; `npm run test:budget` runs every `*.budget.test.*` file, for the release check on a quiet
// machine. Which files each script runs is asked of Vitest itself (`vitest list`, with the script's
// own arguments), so a config that lets a budget file in, or drops one, is red here however the
// script reads.
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, relative } from "node:path";

import { describe, expect, it } from "vitest";

const ROOT = join(__dirname, "..", "..");
const VITEST = join(dirname(createRequire(__filename).resolve("vitest/package.json")), "vitest.mjs");
const IS_BUDGET_FILE = /\.budget\.test\.[^/]+$/;

const { scripts } = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")) as {
  scripts: Record<string, string | undefined>;
};

/**
 * The test files a script runs: each of its `vitest run <arguments>` commands, joined by `&&`, is
 * listed with its own arguments. A command of any other shape cannot be listed, and is an error.
 */
function filesRunBy(script: string): string[] {
  // The child is a run of its own: it takes nothing from the run this test is in.
  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith("VITEST")));
  return script
    .split("&&")
    .flatMap((command) => {
      const [tool, verb, ...args] = command.trim().split(/\s+/);
      if (tool !== "vitest" || verb !== "run") throw new Error(`not a \`vitest run\` command: "${command}"`);
      // `--json` last: it takes an optional path to write to, and would take the argument after it.
      const out = execFileSync(process.execPath, [VITEST, "list", ...args, "--filesOnly", "--json"], {
        cwd: ROOT,
        env,
        encoding: "utf8",
        stdio: ["ignore", "pipe", "pipe"],
      });
      return (JSON.parse(out) as { file: string }[]).map(({ file }) => relative(ROOT, file));
    })
    .sort();
}

describe("the timed budget tests are a release check, not part of npm test", () => {
  it("has an npm test that is one run of the default config, with nothing run before or after it", () => {
    expect(scripts.test).toBe("vitest run");
    expect(scripts.pretest).toBeUndefined();
    expect(scripts.posttest).toBeUndefined();
  });

  it("runs no budget file in npm test", () => {
    const files = filesRunBy(scripts.test ?? "");
    // This file among them: an empty list would hold no budget file either.
    expect(files).toContain(relative(ROOT, __filename));
    expect(files.filter((file) => IS_BUDGET_FILE.test(file))).toEqual([]);
  });

  it("runs every budget file under src/, and nothing else, by npm run test:budget", () => {
    expect(scripts["test:budget"]).toBe("vitest run --config vitest.budget.config.ts");
    const onDisk = readdirSync(join(ROOT, "src"), { recursive: true, encoding: "utf8" })
      .filter((name) => IS_BUDGET_FILE.test(name))
      .map((name) => join("src", name))
      .sort();
    // Not two empty lists that agree.
    expect(onDisk).toContain(join("src", "matrix", "MatrixView.budget.test.tsx"));
    expect(filesRunBy(scripts["test:budget"] ?? "")).toEqual(onDisk);
  });
});
