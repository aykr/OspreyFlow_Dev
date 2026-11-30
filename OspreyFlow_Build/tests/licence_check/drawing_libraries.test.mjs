// Slice GG2a, case 9: Sigma 4 and its graphology pass `make licence-check` (the code gate: `license-checker` over the installed
// packages, against `spec/00_ARCHITECTURE.md` §7's allowlist). No licence register row (the register is for what the code gate
// does not see: its header; the conductor's correction of 25 November 2026).
//
// So this asks the same report `tools/licence_check.mjs` reads whether the installed Sigma 4, and what it brings, are in
// it and allowed. Shown red on 25 November 2026 by setting the installed `sigma@4.0.6`'s declared licence to `GPL-3.0`:
// the gate failed naming it, and so did this.
//
// Since WS4b both front ends draw with the one Sigma 4, shared at the root (`node_modules/sigma`). The lockfile also keeps
// a second install of the same tarball under `apps/pages/node_modules/` (GG2a's, from when the root held Sigma 3), and
// the pages load that one. `license-checker` keys its report on name@version, so the gate reads only one of the two:
// on 29 November 2026, with `GPL-3.0` declared in the pages' copy, `licence_check.mjs` passed all 446 packages. So
// this pins which copy the gate reads, and holds every other installed copy to it: the same tarball in the lockfile,
// and on disk the same version and declared licence.

import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync, realpathSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, relative } from "node:path";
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

/** The manifest installed in a package's folder. */
function manifestIn(folder) {
  return JSON.parse(readFileSync(join(folder, "package.json"), "utf8"));
}

/** The folder `app` loads `sigma` from, as Node resolves it from that app. */
function sigmaLoadedBy(app) {
  const entry = createRequire(join(CORE, app, "package.json")).resolve("sigma");
  const marker = join("node_modules", "sigma");
  return entry.slice(0, entry.lastIndexOf(marker) + marker.length);
}

const SHARED = "node_modules/sigma";

test("the one shared Sigma 4, installed at the root, is the one the gate read", () => {
  assert.deepEqual(Object.keys(report).filter((key) => key.startsWith("sigma@")), [`sigma@${PINS.sigma}`]);
  const info = report[`sigma@${PINS.sigma}`];
  assert.equal(relative(realpathSync(CORE), realpathSync(info.path)), SHARED);
  assert.equal(manifestIn(info.path).version, PINS.sigma);
  assert.equal(realpathSync(sigmaLoadedBy("apps/workspace")), realpathSync(info.path));
});

test("every installed copy of Sigma is the one the gate read: tarball, version and declared licence", () => {
  const lock = JSON.parse(readFileSync(join(CORE, "package-lock.json"), "utf8")).packages;
  const copies = Object.keys(lock).filter((path) => /(^|\/)node_modules\/sigma$/.test(path));
  assert.ok(copies.includes(SHARED), `the lockfile has no ${SHARED}`);
  for (const app of ["apps/workspace", "apps/pages"]) {
    const loaded = relative(realpathSync(CORE), realpathSync(sigmaLoadedBy(app)));
    assert.ok(copies.includes(loaded), `${app} loads ${loaded}, which is not a copy the lockfile installs`);
  }
  for (const copy of copies) {
    const installed = manifestIn(join(CORE, copy));
    assert.equal(lock[copy].integrity, lock[SHARED].integrity, `${copy} is another tarball than ${SHARED}`);
    assert.equal(installed.version, PINS.sigma, `${copy} holds another version`);
    assert.equal(installed.license, licences(`sigma@${PINS.sigma}`), `${copy} declares another licence than the gate read`);
  }
});

test("what Sigma 4 brings is read by the gate and allowed", () => {
  const manifest = manifestIn(report[`sigma@${PINS.sigma}`].path);
  const brought = Object.keys(manifest.dependencies ?? {});
  assert.ok(brought.length > 0);
  for (const name of brought) {
    const keys = Object.keys(report).filter((key) => key.slice(0, key.lastIndexOf("@")) === name);
    assert.ok(keys.length > 0, `${name} (a dependency of sigma@${PINS.sigma}) is not in the report`);
    for (const key of keys) assert.equal(isAllowed(licences(key), name), true, `${key}: ${licences(key)}`);
  }
});
