// Slice GG2a, case 9: Sigma 4 and its graphology pass `make licence-check` (the code gate: `license-checker` over the installed
// packages, against `spec/00_ARCHITECTURE.md` §7's allowlist). No licence register row (the register is for what the code gate
// does not see: its header; the conductor's correction of 25 November 2026).
//
// The budget page's Sigma is installed nested (`apps/pages/node_modules/sigma`, beside the workspace's Sigma 3), so this asks
// the same report `tools/licence_check.mjs` reads whether that copy, and what it brings, are in it and allowed: a gate that
// never saw the nested copy would pass it whatever its licence. Shown red on 25 November 2026 by setting the installed
// `sigma@4.0.6`'s declared licence to `GPL-3.0`: the gate failed naming it, and so did this.

import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { isAllowed } from "../../tools/licence_check.mjs";

const CORE = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "OspreyFlow_Core");
const PINS = JSON.parse(readFileSync(join(CORE, "apps", "pages", "package.json"), "utf8")).devDependencies;

// The report the gate reads, as the gate runs it, from the checkout's own root.
const report = JSON.parse(execFileSync("npx", ["--yes", "license-checker", "--json"], { cwd: CORE, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 }));

function licences(key) {
  const info = report[key];
  assert.ok(info, `${key} is not in license-checker's report, so the gate never read its licence`);
  return Array.isArray(info.licenses) ? info.licenses.join(" AND ") : info.licenses;
}

test("the budget page's pins are the ones checked", () => {
  assert.equal(PINS.sigma, "4.0.6");
  assert.equal(PINS.graphology, "0.26.0");
});

for (const key of [`sigma@${PINS.sigma}`, `graphology@${PINS.graphology}`]) {
  test(`${key} is read by the gate and its licence is allowed`, () => {
    const declared = licences(key);
    assert.equal(declared, "MIT");
    assert.equal(isAllowed(declared, key.slice(0, key.lastIndexOf("@"))), true);
  });
}

test("the nested Sigma 4 is the one the gate read, beside the workspace's Sigma 3", () => {
  const info = report[`sigma@${PINS.sigma}`];
  assert.match(info.path, /pages\/node_modules\/sigma$/);
  assert.ok(Object.keys(report).some((key) => /^sigma@3\./.test(key)), "the workspace's Sigma 3 is read too");
});

test("what Sigma 4 brings is read by the gate and allowed", () => {
  const manifest = JSON.parse(readFileSync(join(CORE, "apps", "pages", "node_modules", "sigma", "package.json"), "utf8"));
  const brought = Object.keys(manifest.dependencies ?? {});
  assert.ok(brought.length > 0);
  for (const name of brought) {
    const keys = Object.keys(report).filter((key) => key.slice(0, key.lastIndexOf("@")) === name);
    assert.ok(keys.length > 0, `${name} (a dependency of sigma@${PINS.sigma}) is not in the report`);
    for (const key of keys) assert.equal(isAllowed(licences(key), name), true, `${key}: ${licences(key)}`);
  }
});
