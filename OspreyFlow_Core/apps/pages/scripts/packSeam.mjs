// The design-system seam's check (0.7.5 foundation, slice S2). A page template names no design system's class or file: only the
// pack does (`packs/<pack>/ui/`). A page also writes none of the raw controls the components supply (REQ-001, REQ-011): no
// button, no visible input, no select, no textarea, no table. A hidden input (the anti-forgery token, a carried value) is plain
// data and is allowed.
//
// It covers `apps/pages/views/`, the pack-neutral pages. Each batch moves its pages there from `tree-govuk/` as it converts them,
// so `tree-govuk/` shrinks to nothing and the check comes to cover every page. That is the S2 plan put to the owner as question 3
// of Part 1 (the check covers the converted folder; each batch moves its pages out of `tree-govuk/`), which the owner agreed in
// his answers of 1 December 2026, item 3 ("Your S2 plan is agreed").
//
//   node scripts/packSeam.mjs [folder]   lists each problem and exits 1 when there is one (default: views/)
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";

export const VIEWS_DIR = join(import.meta.dirname, "..", "views");

const CLASS = /\bgovuk-[a-z0-9!][a-z0-9!_-]*/gi;
const FILE = /["'](govuk(?:-frontend)?\/[^"']+)["']/gi;
const RAW = [
  [/<button\b/gi, "writes a raw <button> (use the button component)"],
  [/<input\b(?![^>]*\btype\s*=\s*["']?hidden\b)/gi, "writes a raw <input> (use a field component)"],
  [/<select\b/gi, "writes a raw <select> (use the select or radios component)"],
  [/<textarea\b/gi, "writes a raw <textarea> (use the textarea component)"],
  [/<table\b/gi, "writes a raw <table> (use the table component)"],
];

/** The template's text with its Nunjucks comments blanked (the same length, so positions hold). */
function withoutComments(text) {
  return text.replace(/\{#[\s\S]*?#\}/g, (c) => " ".repeat(c.length));
}

function* templates(dir) {
  for (const name of readdirSync(dir).sort()) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) yield* templates(path);
    else if (name.endsWith(".njk")) yield path;
  }
}

/** Each problem in the templates under `dir`, file by file, in the order it appears: `{ file, at, rule }`. */
export function seamProblems(dir = VIEWS_DIR) {
  if (!existsSync(dir)) return [];
  const problems = [];
  for (const path of templates(dir)) {
    const file = relative(dir, path).split(sep).join("/");
    const text = withoutComments(readFileSync(path, "utf8"));
    const found = [];
    for (const m of text.matchAll(FILE)) found.push({ at: m.index, rule: `names a design system's file (${m[1]})`, span: [m.index, m.index + m[0].length] });
    for (const m of text.matchAll(CLASS)) {
      if (found.some((f) => f.span && m.index >= f.span[0] && m.index < f.span[1])) continue;
      found.push({ at: m.index, rule: `names a design system's class (${m[0]})` });
    }
    for (const [pattern, rule] of RAW) for (const m of text.matchAll(pattern)) found.push({ at: m.index, rule });
    found.sort((a, b) => a.at - b.at);
    problems.push(...found.map(({ at, rule }) => ({ file, at, rule })));
  }
  return problems;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const dir = process.argv[2] ?? VIEWS_DIR;
  const problems = seamProblems(dir);
  for (const p of problems) console.log(`${p.file}: ${p.rule}`);
  if (problems.length > 0) {
    console.error(`the seam check: ${problems.length} problem(s) in ${dir}`);
    process.exit(1);
  }
}
