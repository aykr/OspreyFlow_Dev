// A keyboard case waits for the page before its first key press (`CLAUDE.md` rules 12, 13 and 15; slice
// CO3c). `page.goto` returns before a React harness has drawn, and `page.keyboard` waits for nothing:
// on a slow runner a Tab pressed at once lands on the empty page, as `rule-standards.spec.ts`'s first
// case did on GitHub. So after each `goto` (or `reload`), a case must reach an `await expect(…)` before
// its first `page.keyboard` press. This reads the specs as text (TypeScript's parser, so a comment or a
// string is not read as code), and follows a case into the helpers it calls, in its own file or one it
// imports by a relative path, since a `tabTo(…)` presses Tab as surely as the case itself does.
//
// A wait is an awaited locator assertion that needs its element in the page (`isWait`, which lists what
// counts). Not counted, since a page with nothing drawn on it can pass them: anything of the page itself
// (`toHaveURL`, `toHaveTitle`, a locator of `html`, `body` or `:root`), `toHaveCount(0)`, `toBeHidden`,
// `toBeEmpty`, `visible: false`, `attached: false`, an empty list of texts, anything under `.not`, a
// plain value, and `expect.poll`. A case that rightly polls adds a locator's assertion before its key.
//
// What this cannot see: whether the thing waited for is the control about to be reached, or something
// the harness's static HTML holds before React draws (`#root`). That is the spec's author's to choose.
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import ts from "typescript";
import { describe, expect, it } from "vitest";

const APPS = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
/** The folders walked: every `*.spec.ts` in each. */
const FOLDERS = ["workspace/keyboard", "harness/keyboard"];

/** Cases allowed to press before any wait, each as `<path under apps/>:<the case's title>` with its reason. */
const EXCEPTIONS: Record<string, string> = {};

type Read = (path: string) => string | undefined;

export interface Violation {
  /** The spec, as a path under `apps/`. */
  spec: string;
  /** The line the case's `test(` is on. */
  line: number;
  title: string;
  /** Where the page was loaded and where the key was pressed, each `<file>:<line>`. */
  loaded: string;
  pressed: string;
}

interface Source {
  path: string;
  tree: ts.SourceFile;
}

type Body = { source: Source; node: ts.Node };

const KEYS = /\.keyboard\.(press|down|type|insertText)$/;
const LOADS = /\.(goto|reload)$/;
const CASE = /^test(\.only|\.skip|\.fixme|\.fail|\.slow)?$/;

const calleeOf = (call: ts.CallExpression, source: Source) =>
  call.expression.getText(source.tree).replace(/\s+/g, "");

const lineOf = (node: ts.Node, source: Source) =>
  source.tree.getLineAndCharacterOfPosition(node.getStart(source.tree)).line + 1;

const isFunction = (node: ts.Node): node is ts.ArrowFunction | ts.FunctionExpression =>
  ts.isArrowFunction(node) || ts.isFunctionExpression(node);

/** The locator assertions that cannot pass until their element is in the page. `toHaveCount` is below. */
const NEEDS_AN_ELEMENT = new Set(
  [
    "toBeVisible toBeAttached toBeEnabled toBeDisabled toBeEditable toBeChecked toBeFocused toBeInViewport",
    "toHaveText toContainText toHaveValue toHaveValues toHaveAttribute toHaveClass toContainClass toHaveCSS",
    "toHaveId toHaveJSProperty toHaveRole toHaveAccessibleName toHaveAccessibleDescription",
  ].flatMap((names) => names.split(" ")),
);
/** A locator of the page itself, which is there before anything is drawn on it. */
const THE_PAGE = /\.locator\((["'`])(html|body|:root)\1\)$/;

/** Whether `{ visible: … }` or `{ attached: … }` may turn the assertion round, to pass on nothing. */
const turnedRound = (argument: ts.Expression) =>
  ts.isObjectLiteralExpression(argument) &&
  argument.properties.some(
    (property) =>
      /^(visible|attached)$/.test(property.name?.getText() ?? "") &&
      !(ts.isPropertyAssignment(property) && property.initializer.kind === ts.SyntaxKind.TrueKeyword),
  );

/**
 * Whether an awaited expression waits for something to be drawn: `expect(locator).<matcher>(…)` or its
 * `.soft` form, with a matcher that needs an element. A list of what counts, not of what does not, so
 * that `.not`, a matcher of the page (`toHaveURL`), of a plain value (`toBe`) and `expect.poll`, whose
 * subject may be the test's own state, are all refused without being named.
 */
function isWait(node: ts.AwaitExpression, source: Source): boolean {
  const asserted = node.expression;
  if (!ts.isCallExpression(asserted) || !ts.isPropertyAccessExpression(asserted.expression)) return false;
  const { expression: expected, name } = asserted.expression;
  if (!ts.isCallExpression(expected) || !/^expect(\.soft)?$/.test(calleeOf(expected, source))) return false;
  const subject = expected.arguments[0]?.getText(source.tree).replace(/\s+/g, "") ?? "";
  if (THE_PAGE.test(subject)) return false;
  const [first] = asserted.arguments;
  // A count says so only as a number above none, written out.
  if (name.text === "toHaveCount") return !!first && ts.isNumericLiteral(first) && Number(first.text) > 0;
  if (!NEEDS_AN_ELEMENT.has(name.text)) return false;
  // An empty list of texts or classes is what a locator of nothing holds.
  if (first && ts.isArrayLiteralExpression(first) && first.elements.length === 0) return false;
  return !asserted.arguments.some(turnedRound);
}

export function scanner(read: Read) {
  const parsed = new Map<string, Source | undefined>();

  function load(path: string): Source | undefined {
    if (!parsed.has(path)) {
      const text = read(path);
      parsed.set(
        path,
        text === undefined
          ? undefined
          : { path, tree: ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true) },
      );
    }
    return parsed.get(path);
  }

  /** A function declared as `name` among these statements, as a declaration or a `const`. */
  function declaredIn(statements: ts.NodeArray<ts.Statement>, name: string): ts.Node | undefined {
    for (const statement of statements) {
      if (ts.isFunctionDeclaration(statement) && statement.name?.text === name) return statement.body;
      if (!ts.isVariableStatement(statement)) continue;
      for (const { name: bound, initializer } of statement.declarationList.declarations) {
        if (ts.isIdentifier(bound) && bound.text === name && initializer && isFunction(initializer))
          return initializer.body;
      }
    }
    return undefined;
  }

  /** The body a call by bare name runs: the nearest declaration in scope, else a relative import's. */
  function helper(call: ts.CallExpression, source: Source): Body | undefined {
    if (!ts.isIdentifier(call.expression)) return undefined;
    const name = call.expression.text;
    for (let at: ts.Node | undefined = call.parent; at; at = at.parent) {
      if (!ts.isBlock(at) && !ts.isSourceFile(at)) continue;
      const node = declaredIn(at.statements, name);
      if (node) return { source, node };
    }
    for (const statement of source.tree.statements) {
      if (!ts.isImportDeclaration(statement) || !ts.isStringLiteral(statement.moduleSpecifier)) continue;
      const from = statement.moduleSpecifier.text;
      const bindings = statement.importClause?.namedBindings;
      if (!from.startsWith(".") || !bindings || !ts.isNamedImports(bindings)) continue;
      const found = bindings.elements.find((element) => element.name.text === name);
      if (!found) continue;
      const base = join(dirname(source.path), from);
      const other = load(`${base}.ts`) ?? load(`${base}.tsx`) ?? load(base);
      const node = other && declaredIn(other.tree.statements, (found.propertyName ?? found.name).text);
      return other && node ? { source: other, node } : undefined;
    }
    return undefined;
  }

  /** The cases in one spec, and each one that presses a key on a page it has not waited for. */
  return function scan(spec: string): { cases: number; found: Violation[] } {
    const main = load(spec);
    if (!main) throw new Error(`no such spec: ${spec}`);
    const source: Source = main;
    const found: Violation[] = [];
    let cases = 0;

    function check(call: ts.CallExpression, title: string, bodies: ts.Node[]) {
      /** Where the page was loaded, while nothing has been waited for since. */
      let loaded: string | undefined;
      let reported = false;
      const running = new Set<ts.Node>();
      function walk(node: ts.Node, at: Source) {
        // A function runs where it is called, not where it is declared.
        if (ts.isFunctionDeclaration(node)) return;
        if (ts.isVariableDeclaration(node) && node.initializer && isFunction(node.initializer)) return;
        // What is awaited, or passed in, runs before the wait or the call it is part of.
        ts.forEachChild(node, (child) => walk(child, at));
        if (ts.isAwaitExpression(node) && isWait(node, at)) loaded = undefined;
        if (!ts.isCallExpression(node)) return;
        const callee = calleeOf(node, at);
        const here = `${at.path}:${lineOf(node, at)}`;
        if (LOADS.test(callee)) loaded = here;
        else if (KEYS.test(callee)) {
          if (loaded && !reported) {
            reported = true;
            found.push({ spec, line: lineOf(call, source), title, loaded, pressed: here });
          }
          loaded = undefined;
        } else {
          const body = helper(node, at);
          if (body && !running.has(body.node)) {
            running.add(body.node);
            walk(body.node, body.source);
            running.delete(body.node);
          }
        }
      }
      for (const body of bodies) walk(body, source);
    }

    function visit(node: ts.Node, hooks: ts.Node[]) {
      if (ts.isBlock(node) || ts.isSourceFile(node)) {
        for (const statement of node.statements) {
          if (!ts.isExpressionStatement(statement) || !ts.isCallExpression(statement.expression)) continue;
          const hook = statement.expression.arguments.at(-1);
          if (calleeOf(statement.expression, source) === "test.beforeEach" && hook && isFunction(hook))
            hooks = [...hooks, hook.body];
        }
      }
      if (ts.isCallExpression(node) && CASE.test(calleeOf(node, source))) {
        const run = node.arguments.at(-1);
        if (node.arguments.length >= 2 && run && isFunction(run)) {
          cases += 1;
          const title = node.arguments[0]!.getText(source.tree).slice(1, -1);
          check(node, title, [...hooks, run.body]);
          return;
        }
      }
      ts.forEachChild(node, (child) => visit(child, hooks));
    }

    visit(source.tree, []);
    return { cases, found };
  };
}

const fromDisk: Read = (path) => {
  const file = join(APPS, path);
  return /\.tsx?$/.test(file) && existsSync(file) ? readFileSync(file, "utf8") : undefined;
};

const specs = FOLDERS.flatMap((folder) =>
  readdirSync(join(APPS, folder))
    .filter((file) => file.endsWith(".spec.ts"))
    .sort()
    .map((file) => relative(APPS, join(APPS, folder, file))),
);

const report = ({ spec, line, title, loaded, pressed }: Violation) =>
  `${spec}:${line} "${title}": loaded at ${loaded}, then a key at ${pressed} with no wait between`;

describe("a keyboard case waits for the page before its first key press", () => {
  const scan = scanner(fromDisk);
  const results = specs.map((spec) => ({ spec, ...scan(spec) }));

  it("reads cases in every spec of both folders", () => {
    for (const folder of FOLDERS) expect(specs.some((spec) => spec.startsWith(folder))).toBe(true);
    expect(results.filter(({ cases }) => cases === 0).map(({ spec }) => spec)).toEqual([]);
  });

  it("finds no case that presses a key on a page it has not waited for", () => {
    const found = results
      .flatMap(({ found }) => found)
      .filter(({ spec, title }) => !(`${spec}:${title}` in EXCEPTIONS));
    expect(found.map(report).join("\n")).toBe("");
  });

  it("keeps no exception that no case needs", () => {
    const needed = new Set(results.flatMap(({ found }) => found).map(({ spec, title }) => `${spec}:${title}`));
    expect(Object.keys(EXCEPTIONS).filter((key) => !needed.has(key))).toEqual([]);
  });
});

describe("the guard is red for the shape it guards against (rule 15)", () => {
  const SPEC = "workspace/keyboard/planted.spec.ts";
  const planted = (text: string, others: Record<string, string> = {}) =>
    scanner((path) => ({ ...others, [SPEC]: text })[path])(SPEC).found.map(({ line }) => line);
  const aCase = (body: string) => `test("a", async ({ page }) => {\n${body}\n});`;

  it("names the real case that failed on GitHub once its wait is taken out again", () => {
    const spec = "workspace/keyboard/rule-standards.spec.ts";
    const real = fromDisk(spec)!;
    const wait = /(const button = [^\n]*\n)(?:[ \t]*\/\/[^\n]*\n)*[ \t]*await expect\(button\)\.toBeVisible\(\);\n/;
    expect(real).toMatch(wait);
    const cut = real.replace(wait, "$1");
    const { found } = scanner((path) => (path === spec ? cut : fromDisk(path)))(spec);
    const line = cut.split("\n").findIndex((text) => text.startsWith('test("Show as BPMN is reached by Tab')) + 1;
    expect(line).toBeGreaterThan(0);
    expect(found.map((violation) => violation.line)).toEqual([line]);
  });

  it("flags a Tab straight after goto, and passes it once a wait comes first", () => {
    expect(planted(aCase('await page.goto("/x");\nawait page.keyboard.press("Tab");'))).toEqual([1]);
    expect(
      planted(aCase('await page.goto("/x");\nawait expect(b).toBeVisible();\nawait page.keyboard.press("Tab");')),
    ).toEqual([]);
  });

  it("flags every way of pressing, and a reload as much as a goto", () => {
    for (const press of ["down", "type", "insertText"])
      expect(planted(aCase(`await page.goto("/x");\nawait page.keyboard.${press}("a");`))).toEqual([1]);
    expect(
      planted(aCase('await page.goto("/x");\nawait expect(b).toBeVisible();\nawait page.reload();\nawait page.keyboard.press("Tab");')),
    ).toEqual([1]);
  });

  it("does not take a locator's own action, a comment or an unawaited expect for a wait", () => {
    for (const between of ["await b.focus();", "// await expect(b).toBeVisible();", "expect(n).toBe(1);"])
      expect(planted(aCase(`await page.goto("/x");\n${between}\nawait page.keyboard.press("Enter");`))).toEqual([1]);
  });

  /** The lines flagged when `between` is all that separates a `goto` from a Tab. */
  const after = (between: string) =>
    planted(aCase(`await page.goto("/x");\n${between};\nawait page.keyboard.press("Tab");`));

  it("does not take an assertion an empty page passes for a wait", () => {
    for (const between of [
      // The page itself, which is there as soon as `goto` returns.
      "await expect(page).toHaveURL(/harness/)",
      'await expect(page).toHaveTitle("Harness")',
      'await expect(page.locator("html")).toHaveAttribute("data-brand", "govuk")',
      'await expect(page.locator("body")).toBeAttached()',
      'await expect(page.locator(":root")).toBeEnabled()',
      // A locator of nothing at all.
      "await expect(b).toHaveCount(0)",
      "await expect(b).toHaveCount(none)",
      "await expect(b).toHaveText([])",
      "await expect(b).toContainText([])",
      "await expect(b).toHaveClass([])",
      "await expect(b).toBeHidden()",
      "await expect(b).toBeEmpty()",
      "await expect(b).toBeVisible({ visible: false })",
      "await expect(b).toBeAttached({ attached: false })",
      "await expect(b).toBeVisible({ visible })",
      // Anything negated.
      "await expect(b).not.toBeVisible()",
      "await expect(b).not.toBeAttached()",
      'await expect(b).not.toContainText("x")',
      'await expect(b).not.toHaveText("x")',
      "await expect(b).not.toBeFocused()",
      "await expect(b).not.toBeChecked()",
      'await expect.soft(b).not.toHaveValue("x")',
      // A plain value, or a poll, which this cannot tell from one on the test's own state.
      "await expect(1).toBe(1)",
      "await expect(asked).not.toEqual([1])",
      "await expect.poll(() => asked.length).toBe(0)",
      "await expect.poll(() => state.queueFilters).toContain(\"closed\")",
    ])
      expect(after(between), between).toEqual([1]);
  });

  it("takes an assertion that needs its element drawn for a wait", () => {
    for (const between of [
      "await expect(b).toBeVisible()",
      "await expect(b).toBeVisible({ timeout: 30_000 })",
      "await expect(b, \"the button\").toBeVisible({ visible: true })",
      "await expect.soft(b).toBeAttached()",
      "await expect(b).toBeFocused()",
      'await expect(b).toContainText("x")',
      'await expect(b).toHaveText(["Graph", "Map"])',
      'await expect(b).toHaveAttribute("aria-pressed", "true")',
      "await expect(b).toHaveCount(1)",
      "await expect(b).toHaveCount(10)",
      'await expect(page.locator("html .drawn")).toBeVisible()',
    ])
      expect(after(between), between).toEqual([]);
  });

  it("names the real case when its wait is swapped for one the empty page passes", () => {
    const spec = "workspace/keyboard/rule-standards.spec.ts";
    const real = fromDisk(spec)!;
    const wait = /(const button = [^\n]*\n(?:[ \t]*\/\/[^\n]*\n)*[ \t]*)await expect\(button\)\.toBeVisible\(\);/;
    expect(real).toMatch(wait);
    const swapped = real.replace(wait, "$1await expect(page).toHaveURL(/harness/);");
    const { found } = scanner((path) => (path === spec ? swapped : fromDisk(path)))(spec);
    const line = swapped.split("\n").findIndex((text) => text.startsWith('test("Show as BPMN is reached by Tab')) + 1;
    expect(line).toBeGreaterThan(0);
    expect(found.map((violation) => violation.line)).toEqual([line]);
  });

  it("follows a case into its helpers, its file's hooks and the helpers it imports", () => {
    const tab = 'async function tab(page) {\n  await page.keyboard.press("Tab");\n}\n';
    expect(planted(`${tab}${aCase('await page.goto("/x");\nawait tab(page);')}`)).toEqual([4]);
    expect(
      planted(`test.beforeEach(async ({ page }) => {\n  await page.goto("/x");\n});\n${aCase('await page.keyboard.press("Tab");')}`),
    ).toEqual([4]);
    expect(
      planted(`import { tab } from "./tab";\n${aCase('await page.goto("/x");\nawait tab(page);')}`, {
        "workspace/keyboard/tab.ts": `export ${tab}`,
      }),
    ).toEqual([2]);
    // A wait inside the helper, before its press, is a wait.
    const waiting = 'const tab = async (page) => {\n  await expect(b).toBeVisible();\n  await page.keyboard.press("Tab");\n};\n';
    expect(planted(`${waiting}${aCase('await page.goto("/x");\nawait tab(page);')}`)).toEqual([]);
    // A helper that loads the page and does not wait leaves its caller to.
    const open = 'async function open(page) {\n  await page.goto("/x");\n}\n';
    expect(planted(`${open}${aCase('await open(page);\nawait page.keyboard.press("Tab");')}`)).toEqual([4]);
  });
});
