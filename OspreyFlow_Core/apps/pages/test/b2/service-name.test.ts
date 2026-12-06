/**
 * The service's name everywhere a person reads it (0.7.5 lane B2, FC17; the owner's ruling R102: "Service name: one setting, Admin >
 * Themes > Service name, used for every name a person sees: header, titles, emails, welcome, guides; internal names (server command,
 * packages, API paths, env vars) stay; a test refuses a hard-coded product name in user-facing words"). The pages' words say the
 * service through one marker (`server/serviceName.ts`'s `SERVICE`), put in as each page is sent from the setting in force (the
 * product's own name only when the deployment names no service).
 *
 * Which test fails if it is broken (rule 12):
 *  - a product name hard-coded in words a person reads (a words module, a template)                                    -> SN1
 *  - the scan blind to a name written in a template, a words module, or a theme's template (rule 15, its plants)           -> SN2
 *  - the setting not used where the words name the service, or the marker left on the page                              -> SN3
 *  - the product's name not said where the deployment names no service                                                   -> SN3
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

import { afterEach, describe, expect, it } from "vitest";

import { closeAll, openPage } from "../kit/page.js";

afterEach(closeAll);

const PAGES = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const THEMES = join(PAGES, "..", "..", "packages", "themes");

/** The folders whose files hold words a person reads: the words modules, the pages' templates and the theme's. */
const SCANNED = [join(PAGES, "server", "views"), join(PAGES, "views"), join(PAGES, "tree-govuk"), join(THEMES, "govuk")];

/**
 * Names that are not the product's name to a reader: internal names R102 keeps (a folder a command is run from, a data value the
 * Conduit stamps and the page checks), and the licence notice, which names the software the service runs on (the About page alone).
 */
const KEPT: readonly RegExp[] = [/OspreyFlow_Core/, /osprey_mark"\] !== "OspreyFlow"/, /is published under the Apache License/, /is run on \$\{PRODUCT\}/, /OspreyFlow is open-source software/];

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : /\.(ts|njk)$/.test(name) && !/\.test\.ts$/.test(name) ? [path] : [];
  });
}

/** Each line that names the product in words, outside a comment, and not one of the kept internal names. */
export function hardCoded(path: string, text: string): string[] {
  const found: string[] = [];
  const source = path.endsWith(".njk") ? text.replace(/\{#[\s\S]*?#\}/g, (c) => c.replace(/[^\n]/g, " ")) : text.replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, " "));
  source.split("\n").forEach((line, i) => {
    const code = path.endsWith(".njk") ? line : line.replace(/(^|\s)\/\/.*$/, "");
    if (!/OspreyFlow/.test(code)) return;
    if (/import |from "@ospreyflow|PRODUCT_NAME = "OspreyFlow"/.test(code)) return;
    if (KEPT.some((kept) => kept.test(code))) return;
    found.push(`${path}:${i + 1}: ${code.trim().slice(0, 100)}`);
  });
  return found;
}

describe("the service's name, never a hard-coded product name (R102)", () => {
  it("SN1: no words module or template names the product in words a person reads", () => {
    const found = SCANNED.flatMap((dir) => files(dir)).flatMap((path) => hardCoded(relative(PAGES, path), readFileSync(path, "utf8")));
    expect(found).toEqual([]);
  });

  it("SN2: the scan finds a name planted in a words module, a template and a comment-free line, and passes a comment and an internal name", () => {
    expect(hardCoded("server/views/x.ts", 'export const W = { lede: "OspreyFlow runs here." };')).toHaveLength(1);
    expect(hardCoded("views/x.njk", "<p>Welcome to OspreyFlow.</p>")).toHaveLength(1);
    expect(hardCoded("server/views/x.ts", "// OspreyFlow, a comment\nconst a = 1;")).toEqual([]);
    expect(hardCoded("views/x.njk", "{#- OspreyFlow in a comment -#}<p>Hi</p>")).toEqual([]);
    expect(hardCoded("server/views/x.ts", 'const run = "from OspreyFlow_Core:";')).toEqual([]);
  });

  it("SN3: a page that names the service says the setting in force, the product's name with none set, and never the marker", async () => {
    const named = await openPage("/admin?section=grading-scheme", { recording: "admin-grading-scheme", app: { frame: { phase: "none", serviceName: "Port intelligence" } } });
    expect(named.status).toBe(200);
    expect(named.text).toContain("The scheme is changed on the machine Port intelligence runs on");
    expect(named.html).not.toContain("⁣");
    const unnamed = await openPage("/admin?section=grading-scheme", { recording: "admin-grading-scheme" });
    expect(unnamed.text).toContain("The scheme is changed on the machine OspreyFlow runs on");
    expect(unnamed.html).not.toContain("⁣");
  });
});
