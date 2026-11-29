// The text scan both keyboard coverage tests read a spec's source with (slice I7a, 29 November 2026): the workspace's
// (`apps/workspace/keyboard/registryCoverage.test.ts`, whose `assertedNamesIn` this is, moved here unchanged) and the page service's
// (`apps/pages/test/govuk/keyboard/registryCoverage.test.ts`). It is here, beside `provedActions.ts`, so neither test imports the other
// and no copy of it can drift. Plain TypeScript, no `node:` import: it reads a string it is given.

// Comments first: a call or a constant written in one is not in the spec.
function withoutComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
}

// `const` only (a `let` can be reassigned), and a name declared twice is never guessed between: one of them may be shadowed inside a
// `describe` (the independent review, 10 November 2026).
function stringConstants(code: string): Map<string, string | null> {
  const constants = new Map<string, string | null>();
  const declared = /\bconst\s+(\w+)\s*(?::\s*string\s*)?=\s*["']([\w-]+)["']/g;
  for (const [, name, value] of code.matchAll(declared)) {
    constants.set(name as string, constants.has(name as string) ? null : (value as string));
  }
  return constants;
}

// One argument: a string literal (an id may hold a hyphen), or else a template literal or a name, either of which the caller says it
// could not read unless the name is a string `const`.
const ARG = String.raw`(?:["']([\w-]+)["']|(\x60[^\x60]*\x60|[A-Za-z_$][\w$.]*))`;

function resolveArg(literal: string | undefined, other: string | undefined, constants: Map<string, string | null>): string | undefined {
  if (other === undefined) return literal;
  return constants.get(other) ?? undefined;
}

/**
 * The registry names one spec's source asserts: `assertAllCovered("<LITERAL>", …)`, or a name passed
 * through a string `const` the same file declares once (`const REGISTRY = "RULES_PLACE_ACTIONS";`, the
 * shape two lanes used on 10 November 2026 and this scan once read as "never asserted"). A first
 * argument it cannot resolve to a string is returned in `unread`, so the caller fails in words
 * rather than reading the registry as unasserted.
 */
export function assertedNamesIn(source: string): {
  names: string[];
  unread: string[];
} {
  const code = withoutComments(source);
  const constants = stringConstants(code);
  const names: string[] = [];
  const unread: string[] = [];
  for (const [, literal, other] of code.matchAll(new RegExp(String.raw`assertAllCovered\(\s*` + ARG, "g"))) {
    const resolved = resolveArg(literal, other, constants);
    if (resolved) names.push(resolved);
    else unread.push(other as string);
  }
  return { names, unread };
}

/**
 * The ids one spec's source proves: `registerCovered(<registry>, <id>)`, each argument a string literal or a string `const` the file
 * declares once, read as `assertedNamesIn` reads a registry's name. A call either of whose arguments it cannot resolve is returned in
 * `unread`, as `<first>, <second>`, so the caller says so rather than reading the id as unproved (slice I7a).
 */
export function coveredIdsIn(source: string): {
  covered: { registry: string; id: string }[];
  unread: string[];
} {
  const code = withoutComments(source);
  const constants = stringConstants(code);
  const covered: { registry: string; id: string }[] = [];
  const unread: string[] = [];
  const call = new RegExp(String.raw`registerCovered\(\s*` + ARG + String.raw`\s*,\s*` + ARG, "g");
  for (const [, regLiteral, regOther, idLiteral, idOther] of code.matchAll(call)) {
    const registry = resolveArg(regLiteral, regOther, constants);
    const id = resolveArg(idLiteral, idOther, constants);
    if (registry && id) covered.push({ registry, id });
    else unread.push(`${regOther ?? `"${regLiteral}"`}, ${idOther ?? `"${idLiteral}"`}`);
  }
  return { covered, unread };
}
