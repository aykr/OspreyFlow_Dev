/**
 * The glossary (0.7.5 foundation, slice H1; REQ-050): the one list that governs the words on screen. It is `apps/pages/glossary/`,
 * one JSON file per batch (no two batches edit the same file), read in name order: `{ "terms": [{ "term", "means", "replaces"? }] }`.
 * A term is the word a page shows; `means` says what it is, in plain words; `replaces` lists the words a page must no longer show
 * for it (the kit's every-page check flags them: `test/kit/pageRules.ts`). A term given twice, or a word replaced by two terms, is
 * refused, naming both files.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

export const GLOSSARY_DIR = fileURLToPath(new URL("../glossary", import.meta.url));

export class GlossaryError extends Error {
  override name = "GlossaryError";
}

export interface Term {
  term: string;
  means: string;
  replaces: readonly string[];
  file: string;
}

export interface Glossary {
  /** Each term, by the word a page shows. */
  terms: ReadonlyMap<string, Term>;
  /** Each replaced word, with the term a page says instead. */
  replaced: ReadonlyMap<string, string>;
}

/** The glossary in `dir`: every `.json` file, in name order. */
export function loadGlossary(dir: string = GLOSSARY_DIR): Glossary {
  const terms = new Map<string, Term>();
  const replaced = new Map<string, { term: string; file: string }>();
  const files = existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith(".json")).sort() : [];
  for (const file of files) {
    const body = JSON.parse(readFileSync(join(dir, file), "utf8")) as { terms?: unknown };
    if (!Array.isArray(body.terms)) throw new GlossaryError(`${file} has no list named terms`);
    for (const raw of body.terms as { term?: unknown; means?: unknown; replaces?: unknown }[]) {
      if (typeof raw.term !== "string" || raw.term === "" || typeof raw.means !== "string" || raw.means === "") {
        throw new GlossaryError(`${file}: each term needs a term and what it means`);
      }
      const replaces = Array.isArray(raw.replaces) ? raw.replaces.filter((w): w is string => typeof w === "string") : [];
      const first = terms.get(raw.term);
      if (first) throw new GlossaryError(`${raw.term} is given in ${first.file} and in ${file}`);
      terms.set(raw.term, { term: raw.term, means: raw.means, replaces, file });
      for (const word of replaces) {
        const other = replaced.get(word);
        if (other) throw new GlossaryError(`"${word}" is replaced by ${other.term} in ${other.file} and by ${raw.term} in ${file}`);
        replaced.set(word, { term: raw.term, file });
      }
    }
  }
  for (const word of replaced.keys()) {
    if (terms.has(word)) throw new GlossaryError(`"${word}" is both a term and a word a term replaces`);
  }
  return { terms, replaced: new Map([...replaced].map(([word, { term }]) => [word, term])) };
}
