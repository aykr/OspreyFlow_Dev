/**
 * No template reads a name it imports as a macro (found on the preview, 2 December 2026: the launcher, `views/places.njk`, imported
 * the `tiles` macro and was given its data as `tiles`; the macro shadowed the data, so `tiles === null` was false and
 * `not tiles.length` true, and every person was told their account opened no place).
 *
 * A name brought in by `{% from "…" import a, b as c %}` may only be called (`a(`). Any other use of it in an expression (`a.length`,
 * `a === null`, `items: a`) is the context variable of the same name the template meant, which the import hides.
 *
 * Which test fails if it is broken (rule 12): a template that reads an imported macro's name as data -> T1a. Shown red on a planted
 * template (T1b), the shape the launcher had.
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

const CORE = fileURLToPath(new URL("../../../../", import.meta.url));
const FOLDERS = ["apps/pages/views", "apps/pages/tree-govuk", "apps/pages/identity-govuk", "packages/themes"];

function templates(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === "node_modules" ? [] : templates(path);
    return name.endsWith(".njk") ? [path] : [];
  });
}

/** Each use of an imported macro's name other than a call, as "name: the expression it is in". */
export function shadowedReads(source: string): string[] {
  const imported = new Set<string>();
  const withoutImports = source.replace(/\{%-?\s*from\s+"[^"]+"\s+import\s+([^%]+?)\s*-?%\}/g, (_whole, names: string) => {
    for (const piece of names.split(",")) {
      const local = piece.trim().split(/\s+as\s+/).at(-1)?.trim();
      if (local) imported.add(local);
    }
    return "";
  });
  const found: string[] = [];
  // Only the expressions: `{{ … }}` and `{% … %}`. Comments `{# … #}` and markup are not read.
  const expressions = withoutImports.replace(/\{#[\s\S]*?#\}/g, "").match(/\{\{[\s\S]*?\}\}|\{%[\s\S]*?%\}/g) ?? [];
  for (const expression of expressions) {
    // Strings are not names.
    const code = expression.replace(/"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'/g, '""');
    for (const name of imported) {
      const use = new RegExp(`(?<![\\w.])${name}(?!\\w)(?!\\s*\\()`, "g");
      if (use.test(code)) found.push(`${name}: ${expression.replace(/\s+/g, " ").slice(0, 120)}`);
    }
  }
  return found;
}

describe("a template never reads a name it imports as a macro", () => {
  it("T1a: every template of the pages service and its theme packs", () => {
    const problems = FOLDERS.flatMap((folder) =>
      templates(join(CORE, folder)).flatMap((file) => shadowedReads(readFileSync(file, "utf8")).map((p) => `${relative(CORE, file)}: ${p}`)),
    );
    expect(problems).toEqual([]);
  });

  it("T1b: the check is red for the launcher's own shape, and quiet for a call", () => {
    const planted = `{% from "ui/tiles.njk" import tiles %}
{% if tiles === null %}<p>unread</p>{% elif not tiles.length %}none{% else %}{{ tiles({ items: tiles }) }}{% endif %}`;
    expect(shadowedReads(planted)).toEqual([
      "tiles: {% if tiles === null %}",
      "tiles: {% elif not tiles.length %}",
      "tiles: {{ tiles({ items: tiles }) }}",
    ]);
    expect(shadowedReads(`{% from "ui/tiles.njk" import tiles as drawTiles %}{{ drawTiles({ items: tiles }) }}`)).toEqual([]);
    expect(shadowedReads(`{% from "a.njk" import a, b as c %}{{ a({}) }}{% if c %}x{% endif %}`)).toEqual(["c: {% if c %}"]);
  });
});
