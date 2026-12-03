/**
 * All alert rules' *About* column (0.7.5 batch 9; R52: "the rules list names what each rule is about"; the walkthrough v0.5's step 6):
 * the types of item each row covers, in words, worked out from what the person may read, as the person.
 *
 *  - a rule (`kind` `rule`): a sentence rule's subject, and its relationship's other type when it names one, from the case's rules
 *    (`GET …/rules`, `params.sentence`); any other rule (a typology, a drawn pattern) is not known;
 *  - a hotlist (`kind` `hotlist`): its Look in, "Any identifier" or the kind, from the person's own hotlists (`GET …/hotlists`);
 *  - a rule over several items (`kind` `watched_pattern`, a watched saved pattern): its saved pattern's node types, from the person's
 *    own watches and saved patterns (`GET …/monitors`, then `GET …/patterns`); a pattern the person may not read, or any refusal,
 *    leaves "Several items".
 *
 * Each read is made only when a row of its kind is there, once, after the inventory itself. **A read that fails or is refused changes
 * nothing else on the page** and is never a guess: its rows say "Not known" (or "Several items"), in words (rule 2). The Conduit
 * authorises every read (rules 3 and 4); this adds no access rule, and draws no id.
 */
import { ConduitUnreachable, v1 } from "./conduit.js";
import type { Conduit } from "./conduit.js";
import { lookInWords } from "./views/watchesWords.js";

export const ABOUT_WORDS = {
  column: "About",
  notKnown: "Not known",
  several: "Several items",
} as const;

type Fields = Record<string, unknown>;
const isObject = (value: unknown): value is Fields => typeof value === "object" && value !== null && !Array.isArray(value);
const isText = (value: unknown): value is string => typeof value === "string" && value.trim() !== "";
/** The types in order, each once, joined as the column says them. */
const typesWords = (types: string[]): string | undefined => (types.length === 0 ? undefined : [...new Set(types)].join(", "));

/** One read as the person: its body when it answered 200, otherwise `undefined` (a refusal, a failure, no answer). */
async function read(conduit: Conduit, path: string): Promise<unknown> {
  try {
    const reply = await conduit({ path });
    return reply.status === 200 ? reply.json : undefined;
  } catch (error) {
    if (error instanceof ConduitUnreachable) return undefined;
    throw error;
  }
}

/** A sentence rule's types: its subject, then its relationship's other type when it names one. */
function sentenceTypes(rule: Fields): string | undefined {
  const params = isObject(rule["params"]) ? rule["params"] : undefined;
  const sentence = params && isObject(params["sentence"]) ? params["sentence"] : undefined;
  if (!sentence || !isText(sentence["subject"])) return undefined;
  const relationship = isObject(sentence["relationship"]) ? sentence["relationship"] : undefined;
  return typesWords([sentence["subject"], ...(relationship && isText(relationship["other_type"]) ? [relationship["other_type"]] : [])]);
}

/** A saved pattern's node types, in the order it draws them; none named is not known. */
function patternTypes(pattern: Fields): string | undefined {
  const definition = isObject(pattern["definition"]) ? pattern["definition"] : undefined;
  const nodes = definition && Array.isArray(definition["nodes"]) ? definition["nodes"] : [];
  return typesWords(nodes.flatMap((n: unknown) => (isObject(n) && isText(n["entity_type"]) ? [n["entity_type"]] : [])));
}

/** Each row's About, in words, in the rows' order (a row is its kind and its id: two kinds' ids may be alike). */
export async function aboutOf(conduit: Conduit, caseId: string, rows: readonly { id: string; kind: string }[]): Promise<string[]> {
  const kinds = new Set(rows.map((r) => r.kind));
  const known = new Map<string, string>();
  if (kinds.has("rule")) {
    const rules = await read(conduit, v1("investigations", caseId, "rules"));
    for (const rule of Array.isArray(rules) ? rules : []) {
      const types = isObject(rule) && isText(rule["id"]) ? sentenceTypes(rule) : undefined;
      if (types !== undefined) known.set(`rule:${rule["id"] as string}`, types);
    }
  }
  if (kinds.has("hotlist")) {
    const hotlists = await read(conduit, v1("investigations", caseId, "hotlists"));
    const list = isObject(hotlists) && Array.isArray(hotlists["hotlists"]) ? hotlists["hotlists"] : [];
    for (const h of list) if (isObject(h) && isText(h["id"])) known.set(`hotlist:${h["id"]}`, lookInWords(h["look_in"]));
  }
  if (kinds.has("watched_pattern")) {
    const monitors = await read(conduit, v1("investigations", caseId, "monitors"));
    const watched = isObject(monitors) && Array.isArray(monitors["monitors"]) ? monitors["monitors"].filter(isObject) : [];
    // The patterns are read only when there is a watch of the person's to name, and a refusal leaves "Several items".
    const patterns = watched.length === 0 ? undefined : await read(conduit, v1("investigations", caseId, "patterns"));
    const saved = isObject(patterns) && Array.isArray(patterns["patterns"]) ? patterns["patterns"].filter(isObject) : [];
    for (const m of watched) {
      const pattern = saved.find((p) => isText(p["pattern_id"]) && p["pattern_id"] === m["pattern_id"]);
      const types = pattern ? patternTypes(pattern) : undefined;
      if (isText(m["id"]) && types !== undefined) known.set(`watched_pattern:${m["id"]}`, types);
    }
  }
  return rows.map((r) => known.get(`${r.kind}:${r.id}`) ?? (r.kind === "watched_pattern" ? ABOUT_WORDS.several : ABOUT_WORDS.notKnown));
}
