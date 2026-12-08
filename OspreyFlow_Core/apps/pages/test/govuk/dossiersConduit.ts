/**
 * A fixture Conduit for the case's Dossiers page (FS2; R96, R97): a real HTTP server on a free port that RECORDS every call and REFUSES
 * what the real routes refuse (rule 15). Synthetic throughout (rule 9): the prototype's Fenwick Moor throw-overs.
 *
 * **It decides what each reader is sent as `services/api/dossier_service.py` decides it**, over its own small world:
 *  - a dossier is not there at all for a reader not shown every item it has cited (`hiddenFrom`): not listed, every route naming it
 *    the one 404 `{"error": "dossier_not_found", "detail": "That dossier is not in this case."}`, the body a dossier of none gets;
 *  - a cited dossier the reader may not read is left out of the dossier citing it, with no count;
 *  - a question answered only by dossiers the reader may not read reads as open, with no time (FS5's per-reader status).
 *
 * What it refuses, in the real routes' order (`app.py`'s dossier routes and the purpose's status route):
 *  - the router first: any path it does not model under `/v1/investigations` is 500 and recorded (never a 404 the real router would not
 *    give); any other path is 404 `{"detail": "Not Found"}`;
 *  - who the bearer is: none is 401;
 *  - the route's right: reads need `investigate`, changes `record_assessment`, the question's status `work_cases`: 403
 *    `{"detail": {"error": "right_required", "right": …}}`;
 *  - the case's gate: no level is 404 `{"error": "investigation_not_found"}`; a change below Editor (the status below Author) is 403;
 *  - the dossier's own refusals, each `{error, detail}` with the service's sentence: `dossier_closed` (409), `conclusion_needed` (422),
 *    `unknown_confidence` (422), `invalid_dossier_text` (422, empty or over 2,000 characters), `already_cited` (409),
 *    `citation_loop` (409), `item_not_found` (404), `dossier_entry_not_found` (404), `dossier_version_not_found` (404).
 * A change that passes is kept (so the next read shows it) and answered as the route answers, with the dossier as its person sees it.
 */
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import type { IncomingMessage, Server, ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";

export const CASE = "c-fenwick";
export const SCHEME = ["OFFICIAL", "OFFICIAL-SENSITIVE", "SECRET"] as const;
export const BANDS = ["remote chance", "highly unlikely", "unlikely", "realistic possibility", "likely", "highly likely", "almost certain"];

export interface Person {
  id: string;
  name: string;
  level: "viewer" | "editor" | "author" | undefined;
  rights: string[];
  clearance: (typeof SCHEME)[number];
}

export const PEOPLE: Record<string, Person> = {
  priya: { id: "acct-priya", name: "Priya Shah", level: "author", rights: ["investigate", "record_assessment", "work_cases", "read_reports"], clearance: "SECRET" },
  alex: { id: "acct-alex", name: "Alex Morgan", level: "editor", rights: ["investigate", "record_assessment", "read_reports"], clearance: "OFFICIAL" },
  olu: { id: "acct-olu", name: "Olu Adeyemi", level: "viewer", rights: ["investigate"], clearance: "OFFICIAL" },
  reports: { id: "acct-rv", name: "Rae Viewer", level: "viewer", rights: ["read_cases", "read_reports"], clearance: "OFFICIAL" },
  // Review S1 (R124): a Viewer of the case who holds the right to record assessments: the route refuses them a change by level.
  vic: { id: "acct-vic", name: "Vic Viewer", level: "viewer", rights: ["investigate", "record_assessment", "read_reports"], clearance: "OFFICIAL" },
  // The F2/C4 re-clearing's N4: an Editor of the case who holds the right to record assessments but not investigate, so may change no draft
  // they cannot read; Published offers them no Edit the draft.
  edna: { id: "acct-edna", name: "Edna Editor", level: "editor", rights: ["record_assessment", "read_reports"], clearance: "OFFICIAL" },
  // The F2/C4 third review's S2: an Author holding the right to work on cases but not investigate (only a custom role could give this).
  wren: { id: "acct-wren", name: "Wren Worker", level: "author", rights: ["work_cases", "read_reports"], clearance: "OFFICIAL" },
  stranger: { id: "acct-x", name: "Sam Stranger", level: undefined, rights: ["investigate", "record_assessment"], clearance: "OFFICIAL" },
  demo: { id: "acct-demo", name: "Demo Analyst", level: undefined, rights: [], clearance: "OFFICIAL" },
};

export interface Item {
  id: string;
  name: string;
  type: string;
  marking: (typeof SCHEME)[number];
}

export const ITEMS: Item[] = [
  { id: "n-vance", name: "Vance, Ryan", type: "Person", marking: "OFFICIAL" },
  { id: "n-handset", name: "Seized handset", type: "Device", marking: "OFFICIAL" },
  { id: "n-phone", name: "07700 900418", type: "Phone number", marking: "OFFICIAL" },
  { id: "n-fairlop", name: "Fairlop, Dominic", type: "Person", marking: "OFFICIAL" },
  { id: "n-source", name: "Source 41", type: "Person", marking: "SECRET" },
];

export interface Result {
  id: string;
  title: string;
  summary: string;
  /** The items it rests on: a reader may read it only when they may see every one. */
  rests: string[];
  saved_by: string;
  saved_at: string;
}

export interface Entry {
  id: string;
  kind: "item" | "dossier" | "result";
  side: "for" | "against";
  ref: string;
  comment: string;
  version?: number;
}

export interface Content {
  hypothesis: string;
  status: "working" | "supported" | "not_supported";
  question_id: string | null;
  entries: Entry[];
  gaps: { id: string; text: string }[];
  conclusion: { text: string; confidence: string | null } | null;
}

export interface Version {
  version: number;
  made_by: string;
  made_at: string;
  restored_from: number | null;
  content: Content;
  changes: string[];
}

export interface Dossier {
  id: string;
  started_by: string;
  started_at: string;
  versions: Version[];
  /** Versions published and not withdrawn (FS4). */
  published?: number[];
  /** Who published each version and when, by version (FC12: Reports › Published lists them). */
  publishedBy?: Record<string, { by: string; at: string }>;
}

export interface Question {
  id: string;
  text: string;
  status: "open" | "answered";
  answered_at: string | null;
  dossiers: string[];
}

export interface World {
  purpose: string;
  questions: Question[];
  dossiers: Dossier[];
  /** The working set's members, as `GET …/working-set/members` sends them to anyone (here all readers see the OFFICIAL ones). */
  members: string[];
  /** The case's saved results (FS3). */
  results: Result[];
}

/** Review M1 (rule 15): each version's change in the real service's words. `words.json` is held to
 * `DossierService`'s own sentences by `test_dossier_service.py`'s
 * `test_the_page_fixtures_version_words_are_the_services`; a key's `{name}`s are filled in here. */
const WORDS = JSON.parse(readFileSync(new URL("../fixtures/dossier_versions/words.json", import.meta.url), "utf8")) as Record<string, string[]>;
const say = (key: string, fill: Record<string, string | number> = {}): string[] =>
  (WORDS[key] ?? [`(no words for ${key})`]).map((s) => s.replace(/\{(\w+)\}/g, (_m, name: string) => String(fill[name] ?? `{${name}}`)));

const T = (day: number): string => `2026-12-0${day}T10:00:00Z`;
const nameOf = (id: string): string => Object.values(PEOPLE).find((p) => p.id === id)?.name ?? id;

function content(hypothesis: string, question: string | null, entries: Entry[] = [], gaps: string[] = []): Content {
  return { hypothesis, status: "working", question_id: question, entries, gaps: gaps.map((text, i) => ({ id: `g-${hypothesis.length}-${i}`, text })), conclusion: null };
}

/** The prototype's world: three dossiers, four questions; one more dossier, citing a secret source, that only Priya may read. */
export function dossiersWorld(): World {
  const handset = content("Ryan Vance runs the handset supply on Wing F", "q-1", [
    { id: "e-1", kind: "item", side: "for", ref: "n-vance", comment: "The handset was found in his cell, two days after the Yard 04 throw-over." },
    { id: "e-2", kind: "item", side: "for", ref: "n-handset", comment: "Called 07700 900418 eleven times in March." },
  ]);
  const v2 = { ...handset, entries: [...handset.entries, { id: "e-3", kind: "item" as const, side: "for" as const, ref: "n-phone", comment: "Used by Callum Vance, recorded as his brother." }, { id: "e-10", kind: "result" as const, side: "for" as const, ref: "r-route", comment: "" }], gaps: [{ id: "g-1", text: "No forensic report on the handset yet." }] };
  const v3 = { ...v2, entries: [...v2.entries, { id: "e-4", kind: "item" as const, side: "against" as const, ref: "n-fairlop", comment: "Also on Wing F and named in the throw-over: he may be the receiver, not Vance." }] };
  const callum: Content = { ...content("Callum Vance throws the packages himself", "q-1", [
    { id: "e-5", kind: "item", side: "for", ref: "n-phone", comment: "" },
    { id: "e-6", kind: "item", side: "against", ref: "n-fairlop", comment: "" },
  ]), status: "not_supported", conclusion: { text: "The phone places him elsewhere on two of the nights.", confidence: "unlikely" } };
  return {
    purpose: "Find who organises the throw-overs at Fenwick Moor, and how, so they can be disrupted.",
    questions: [
      { id: "q-1", text: "Who orchestrates the throw-overs?", status: "open", answered_at: null, dossiers: [] },
      { id: "q-2", text: "Where and when do the packages arrive?", status: "answered", answered_at: T(4), dossiers: ["d-secret"] },
      { id: "q-3", text: "How are they organised?", status: "open", answered_at: null, dossiers: [] },
      { id: "q-4", text: "What can be done to disrupt them?", status: "open", answered_at: null, dossiers: [] },
    ],
    dossiers: [
      { id: "d-family", started_by: PEOPLE.priya!.id, started_at: T(4), versions: [
        { version: 1, made_by: PEOPLE.priya!.id, made_at: T(4), restored_from: null, content: content("A family network on Wing F organises the throw-overs", "q-3", [
          { id: "e-7", kind: "item", side: "for", ref: "n-vance", comment: "" },
          { id: "e-8", kind: "dossier", side: "for", ref: "d-handset", comment: "", version: 3 },
        ]), changes: say("started") },
      ] },
      { id: "d-handset", started_by: PEOPLE.priya!.id, started_at: T(1), versions: [
        { version: 1, made_by: PEOPLE.priya!.id, made_at: T(1), restored_from: null, content: handset, changes: say("started") },
        { version: 2, made_by: PEOPLE.priya!.id, made_at: T(3), restored_from: null, content: v2, changes: [...say("added", { title: "07700 900418", side: "for" }), ...say("gap")] },
        { version: 3, made_by: PEOPLE.alex!.id, made_at: T(4), restored_from: null, content: v3, changes: say("added", { title: "Fairlop, Dominic", side: "against" }) },
      ] },
      { id: "d-callum", started_by: PEOPLE.alex!.id, started_at: T(2), versions: [
        { version: 1, made_by: PEOPLE.alex!.id, made_at: T(2), restored_from: null, content: { ...callum, status: "working" }, changes: say("started") },
        { version: 2, made_by: PEOPLE.alex!.id, made_at: T(4), restored_from: null, content: callum, changes: say("closed_not_supported") },
      ] },
      { id: "d-secret", started_by: PEOPLE.priya!.id, started_at: T(3), versions: [
        { version: 1, made_by: PEOPLE.priya!.id, made_at: T(3), restored_from: null, content: content("Source 41 names the drop times", "q-2", [
          { id: "e-9", kind: "item", side: "for", ref: "n-source", comment: "" },
        ]), changes: say("started") },
      ] },
    ],
    members: ["n-vance", "n-handset", "n-phone", "n-fairlop"],
    results: [
      { id: "r-route", title: "How are these connected? Vance, Ryan to Fairlop, Dominic", summary: "2 steps: through Seized handset",
        rests: ["n-vance", "n-handset", "n-fairlop"], saved_by: PEOPLE.priya!.id, saved_at: T(3) },
      { id: "r-source", title: "Drops named by Source 41", summary: "1 items and 0 links matched", rests: ["n-source"],
        saved_by: PEOPLE.priya!.id, saved_at: T(4) },
    ],
  };
}

/** The prototype's world with Callum Vance's closed dossier published (version 2), and the dossier citing a secret source too. */
export function publishedWorld(): World {
  const world = dossiersWorld();
  const callum = world.dossiers.find((d) => d.id === "d-callum")!;
  callum.published = [2];
  callum.publishedBy = { "2": { by: PEOPLE.alex!.id, at: "2026-12-05T10:00:00Z" } };
  const secret = world.dossiers.find((d) => d.id === "d-secret")!;
  secret.published = [1];
  secret.publishedBy = { "1": { by: PEOPLE.priya!.id, at: "2026-12-05T11:00:00Z" } };
  return world;
}

export interface Call {
  method: string;
  url: string;
  body?: unknown;
}

export interface DossiersConduit {
  url: string;
  calls: Call[];
  world: World;
  stop(): Promise<void>;
}

const RANK = (m: string): number => SCHEME.indexOf(m as (typeof SCHEME)[number]);
const sees = (who: Person, item: Item): boolean => RANK(item.marking) <= RANK(who.clearance);

/** Rule 3 as the service decides it: every item every version cites is one this person may see. */
function resultReadable(who: Person, result: Result): boolean {
  return result.rests.every((id) => sees(who, ITEMS.find((i) => i.id === id)!));
}

/** Every version this reader may read; with `through`, only the versions up to it (R131: who reads a publication is decided by
 * the published version and those before it, as `DossierService.published` decides). */
function readable(world: World, who: Person, dossier: Dossier, through = Infinity): boolean {
  return dossier.versions.filter((v) => v.version <= through).every((v) =>
    v.content.entries.every((e) => {
      if (e.kind === "item") return sees(who, ITEMS.find((i) => i.id === e.ref)!);
      if (e.kind === "result") {
        const r = world.results.find((x) => x.id === e.ref);
        return r !== undefined && resultReadable(who, r);
      }
      return true;
    }),
  );
}

const resultMarking = (r: Result): string =>
  r.rests.map((id) => ITEMS.find((i) => i.id === id)!.marking).reduce((top, m) => (RANK(m) > RANK(top) ? m : top), "OFFICIAL");
const resultView = (r: Result): Record<string, unknown> => ({
  id: r.id, kind: "connections", title: r.title, summary: r.summary, marking: resultMarking(r), inputs: {}, found: {},
  saved_by: r.saved_by, saved_by_name: nameOf(r.saved_by), saved_at: r.saved_at,
});
const NO_RESULT = { error: "result_not_found", detail: "That saved result is not in this case." };

const NOT_IN_CASE = { error: "dossier_not_found", detail: "That dossier is not in this case." };

export async function dossiersConduit(readers: { token: string; key: string }[], given?: World): Promise<DossiersConduit> {
  const world = given ?? dossiersWorld();
  const calls: Call[] = [];
  let n = 100;
  const next = (prefix: string): string => `${prefix}-${(n += 1)}`;

  const latest = (d: Dossier): Version => d.versions[d.versions.length - 1]!;
  const find = (who: Person, id: string): Dossier | undefined => {
    const d = world.dossiers.find((x) => x.id === id);
    return d !== undefined && readable(world, who, d) ? d : undefined;
  };
  const entryView = (who: Person, e: Entry, frozen = false): Record<string, unknown> | undefined => {
    if (e.kind === "item") {
      const item = ITEMS.find((i) => i.id === e.ref)!;
      return { id: e.id, kind: "item", side: e.side, ref: e.ref, comment: e.comment, title: item.name, detail: item.type, marking: item.marking, version: null, latest_version: null };
    }
    if (e.kind === "result") {
      const r = world.results.find((x) => x.id === e.ref);
      if (r === undefined || !resultReadable(who, r)) return undefined;
      return { id: e.id, kind: "result", side: e.side, ref: e.ref, comment: e.comment, title: r.title, detail: r.summary, marking: resultMarking(r), version: null, latest_version: null };
    }
    // R131 re-check M-R2: inside a publication, a cited dossier is shown by the version it pins, as the service decides.
    const whole = world.dossiers.find((x) => x.id === e.ref);
    const cited = frozen ? (whole !== undefined && readable(world, who, whole, e.version ?? 1) ? whole : undefined) : find(who, e.ref);
    if (cited === undefined) return undefined;
    const pinned = cited.versions[(e.version ?? 1) - 1]!;
    return { id: e.id, kind: "dossier", side: e.side, ref: e.ref, comment: e.comment, title: pinned.content.hypothesis, detail: pinned.content.status === "working" ? "Working" : pinned.content.status === "supported" ? "Supported" : "Not supported", marking: markingOf(who, pinned.content), version: e.version, latest_version: latest(cited).version };
  };
  const markingOf = (who: Person, c: Content): string => {
    const marks = c.entries.map((e) => entryView(who, e)?.["marking"] as string | undefined).filter((m): m is string => m !== undefined);
    return marks.reduce((top, m) => (RANK(m) > RANK(top) ? m : top), "OFFICIAL");
  };
  const view = (who: Person, d: Dossier, v: Version = latest(d), frozen = false): Record<string, unknown> => ({
    id: d.id, version: v.version, latest_version: frozen ? v.version : latest(d).version, hypothesis: v.content.hypothesis, status: v.content.status,
    question_id: v.content.question_id, marking: markingOf(who, v.content),
    entries: v.content.entries.map((e) => entryView(who, e, frozen)).filter((e) => e !== undefined).map((e) => (frozen ? { ...e, latest_version: null } : e)), gaps: v.content.gaps, conclusion: v.content.conclusion,
    started_by: d.started_by, started_by_name: nameOf(d.started_by), started_at: d.started_at, made_by: v.made_by, made_by_name: nameOf(v.made_by),
    made_at: v.made_at, restored_from: v.restored_from, folded: false,
    // R131 re-check M-R1: a frozen read lists only the publications this reader may read, up to the version sent.
    published: (d.published ?? []).filter((p) => !frozen || (p <= v.version && readable(world, who, d, p))),
  });
  /** `PublishedDossier`: one live publication as Reports › Published lists it. */
  const publication = (who: Person, d: Dossier, version: number): Record<string, unknown> => {
    const v = d.versions[version - 1]!;
    const by = d.publishedBy?.[String(version)] ?? { by: PEOPLE.priya!.id, at: T(5) };
    return { dossier_id: d.id, version, hypothesis: v.content.hypothesis, status: v.content.status, confidence: v.content.conclusion?.confidence ?? null,
      marking: markingOf(who, v.content), published_by: by.by, published_by_name: nameOf(by.by), published_at: by.at };
  };
  const summary = (who: Person, d: Dossier): Record<string, unknown> => {
    const v = latest(d);
    const shown = v.content.entries.map((e) => entryView(who, e)).filter((e): e is Record<string, unknown> => e !== undefined && e["kind"] !== "result");
    return { id: d.id, hypothesis: v.content.hypothesis, status: v.content.status, question_id: v.content.question_id,
      for_count: shown.filter((e) => e["side"] === "for").length, against_count: shown.filter((e) => e["side"] === "against").length,
      versions: v.version, started_by: d.started_by, started_by_name: nameOf(d.started_by), started_at: d.started_at,
      last_by: v.made_by, last_by_name: nameOf(v.made_by), last_at: v.made_at };
  };
  const purposeFor = (who: Person): Record<string, unknown> => ({
    purpose: world.purpose,
    questions: world.questions.map((q) => {
      const shown = q.dossiers.map((id) => find(who, id)).filter((d): d is Dossier => d !== undefined);
      const answered = q.status === "answered" && shown.length > 0;
      return { id: q.id, text: q.text, status: answered ? "answered" : "open",
        dossiers: shown.map((d) => ({ id: d.id, title: latest(d).content.hypothesis })) };
    }),
  });

  const server: Server = createServer((req: IncomingMessage, res: ServerResponse) => {
    const chunks: Buffer[] = [];
    req.on("data", (c: Buffer) => chunks.push(c));
    req.on("end", () => {
      const raw = Buffer.concat(chunks).toString("utf8");
      const body = raw === "" ? undefined : (JSON.parse(raw) as Record<string, unknown>);
      const method = req.method ?? "GET";
      const url = new URL(req.url ?? "/", "http://fixture");
      calls.push({ method, url: `${url.pathname}${url.search}`, ...(body === undefined ? {} : { body }) });
      const send = (status: number, payload: unknown): void => {
        res.writeHead(status, { "content-type": "application/json" });
        res.end(JSON.stringify(payload));
      };
      const token = (req.headers.authorization ?? "").replace(/^Bearer /, "");
      const key = readers.find((r) => r.token === token)?.key;
      if (key === undefined) return send(401, { detail: "Not authenticated" });
      const who = PEOPLE[key]!;
      const path = decodeURIComponent(url.pathname);

      if (path === "/v1/me/rights" && method === "GET") return send(200, { rights: who.rights });
      if (path === "/v1/handling-scheme" && method === "GET")
        return send(200, { name: "synthetic-scheme", classification: [...SCHEME], handling_codes: { P: {} }, action_codes: {}, sanitisation_codes: {} });
      if (path === "/v1/yardstick" && method === "GET") return send(200, { name: "PHIA probabilistic yardstick", bands: BANDS.map((label, i) => ({ label, lower: i / 10, upper: i / 10 + 0.05 })) });
      if (path === "/v1/investigations" && method === "GET")
        return send(200, who.level === undefined ? [] : [{ id: CASE, name: "Fenwick Moor throw-overs", level: who.level, created_at: T(1) }]);
      const m = /^\/v1\/investigations\/([^/]+)(\/.*)?$/.exec(path);
      if (m === null) return send(404, { detail: "Not Found" });
      const [, caseId, rest = ""] = m;

      // The router: what is modelled, and the right each needs.
      const routes: [RegExp, string, string, "viewer" | "editor" | "author"][] = [
        [/^$/, "GET", "investigate", "viewer"],
        [/^\/purpose$/, "GET", "investigate", "viewer"],
        [/^\/purpose\/questions\/[^/]+\/status$/, "PUT", "work_cases", "author"],
        [/^\/working-set\/members$/, "GET", "investigate", "viewer"],
        [/^\/dossiers$/, "GET", "investigate", "viewer"],
        [/^\/dossiers$/, "POST", "record_assessment", "editor"],
        [/^\/dossiers\/[^/]+$/, "GET", "investigate", "viewer"],
        [/^\/dossiers\/[^/]+\/versions$/, "GET", "investigate", "viewer"],
        [/^\/dossiers\/[^/]+\/compare$/, "GET", "investigate", "viewer"],
        [/^\/dossiers\/[^/]+\/(items|citations|gaps|close|restore|results|publish|reopen)$/, "POST", "record_assessment", "editor"],
        [/^\/results$/, "GET", "investigate", "viewer"],
        [/^\/case-history$/, "GET", "investigate", "viewer"],
        // The named-step history (`app.py`'s `get_investigation_history` and `restore_history_step`): read at the Viewer level, restored at the Editor's.
        [/^\/history$/, "GET", "investigate", "viewer"],
        [/^\/history\/[^/]+$/, "POST", "investigate", "editor"],
        [/^\/results\/[^/]+$/, "GET", "investigate", "viewer"],
        [/^\/published\/dossiers$/, "GET", "read_reports", "viewer"],
        [/^\/published\/dossiers\/[^/]+$/, "GET", "read_reports", "viewer"],
        [/^\/dossiers\/[^/]+\/publications\/\d+\/withdraw$/, "POST", "record_assessment", "editor"],
        [/^\/dossiers\/[^/]+\/(conclusion|question)$/, "PUT", "record_assessment", "editor"],
        [/^\/dossiers\/[^/]+\/entries\/[^/]+\/version$/, "PUT", "record_assessment", "editor"],
        [/^\/dossiers\/[^/]+\/entries\/[^/]+$/, "DELETE", "record_assessment", "editor"],
        [/^\/dossiers\/[^/]+\/gaps\/[^/]+$/, "DELETE", "record_assessment", "editor"],
      ];
      const route = routes.find(([re, verb]) => re.test(rest) && verb === method);
      if (route === undefined) return send(500, { detail: `not modelled: ${method} ${path}` });
      const [re, , right, needs] = route;
      // The case's own read takes `investigate` or `read_cases` (require_case_read); the purpose asks
      // `investigate` since FS5's recheck (72c563132), as the dossiers do.
      const caseRead = re.source === "^$";
      const held = who.rights.includes(right) || (caseRead && who.rights.includes("read_cases"));
      if (!held) return send(403, { detail: { error: "right_required", right } });
      // A write asks `investigate` as well, after `record_assessment` (`app.py`'s `_CHANGE_DOSSIERS`; the F2/C4 second round's review S3).
      // The purpose's write too (`_CHANGE_PURPOSE`; the third review's S2).
      if ((right === "record_assessment" || right === "work_cases") && !who.rights.includes("investigate")) return send(403, { detail: { error: "right_required", right: "investigate" } });
      if (caseId !== CASE || who.level === undefined) return send(404, { error: "investigation_not_found" });
      const order = ["viewer", "editor", "author"];
      if (order.indexOf(who.level) < order.indexOf(needs)) return send(403, { detail: `This needs ${needs} access to the case.` });

      if (rest === "") return send(200, { id: CASE, name: "Fenwick Moor throw-overs", created_at: T(1), created_by: PEOPLE.priya!.id, owning_unit: "unit-synthetic", domains: [] });
      if (rest === "/purpose") return send(200, purposeFor(who));
      if (rest === "/working-set/members")
        return send(200, { nodes: world.members.map((id) => ITEMS.find((i) => i.id === id)!).filter((i) => sees(who, i)).map((i) => ({ id: i.id, type: i.type, properties: { name: i.name }, handling: { classification: i.marking } })), edges: [] });
      const q = /^\/purpose\/questions\/([^/]+)\/status$/.exec(rest);
      if (q !== null) {
        const question = world.questions.find((x) => x.id === q[1]);
        if (question === undefined) return send(404, { error: "question_not_found", detail: "That question is not in this case." });
        if (body?.["status"] === "answered") {
          const named = (body["dossiers"] as string[] | undefined) ?? [];
          if (named.length === 0) return send(422, { error: "dossier_required", detail: "Name the dossier that answers this question." });
          if (named.some((id) => find(who, id) === undefined)) return send(404, { error: "dossier_not_found", detail: "That dossier cannot be named here." });
          const hidden = question.dossiers.filter((id) => find(who, id) === undefined);
          Object.assign(question, { status: "answered", answered_at: T(6), dossiers: [...hidden, ...named.filter((id) => !hidden.includes(id))] });
        } else {
          const hidden = question.dossiers.filter((id) => find(who, id) === undefined);
          Object.assign(question, hidden.length ? { dossiers: hidden } : { status: "open", answered_at: null, dossiers: [] });
        }
        return send(200, purposeFor(who));
      }
      if (rest === "/history") {
        return send(200, [
          { id: "s-1", label: "Seeded", created_at: "2026-12-02T10:00:00Z", restorable: true },
          { id: "s-2", label: "Expanded", created_at: "2026-12-06T09:20:00Z", restorable: true },
        ]);
      }
      const restoring = /^\/history\/([^/]+)$/.exec(rest);
      if (restoring !== null) {
        // As `restore_history_step` answers: a step not in this case's history is a 404, and nothing is written then.
        if (!["s-1", "s-2"].includes(restoring[1] ?? "")) return send(404, { error: "step_not_found" });
        return send(200, { nodes: [], edges: [] });
      }
      if (rest === "/case-history") {
        type E = { at: string; by: string; by_name: string; kind: string; what: string; restore_step: string | null; dossier_id: string | null; version: number | null; never_undone: boolean };
        const e = (at: string, by: string, kind: string, what: string, extra: Partial<E> = {}): E =>
          ({ at, by, by_name: nameOf(by), kind, what, restore_step: null, dossier_id: null, version: null, never_undone: false, ...extra });
        const entries: E[] = [
          e("2026-12-06T09:20:00Z", PEOPLE.priya!.id, "case_step", "Expanded", { restore_step: "s-2" }),
          e("2026-12-03T10:00:00Z", PEOPLE.priya!.id, "case_step", "Removed", { restore_step: "s-1" }),
          e("2026-12-02T10:00:00Z", "acct-demo", "case_step", "Seeded"),
          e("2026-12-03T11:00:00Z", PEOPLE.priya!.id, "data", "Submitted: 07700 900418", { never_undone: true }),
          e("2026-12-03T12:00:00Z", PEOPLE.alex!.id, "data", "Verified: 07700 900418", { never_undone: true }),
          e("2026-12-01T09:00:00Z", "acct-demo", "case", "Created the case"),
          e("2026-12-03T09:00:00Z", "acct-demo", "case", "Handed the case to Priya Shah"),
        ];
        if (sees(who, ITEMS.find((i) => i.id === "n-source")!)) entries.push(e("2026-12-04T11:00:00Z", PEOPLE.priya!.id, "data", "Submitted: Source 41", { never_undone: true }));
        for (const d of world.dossiers.filter((x) => readable(world, who, x))) {
          for (const v of d.versions)
            entries.push(e(v.made_at, v.made_by, "dossier", `Dossier “${latest(d).content.hypothesis}”: version ${v.version} (${v.changes.map((c) => c[0]!.toLowerCase() + c.slice(1)).join("; ")})`, { dossier_id: d.id, version: v.version }));
        }
        entries.sort((a, b) => b.at.localeCompare(a.at));
        const counts: Record<string, number> = { case_step: 0, dossier: 0, data: 0, case: 0 };
        for (const x of entries) counts[x.kind] = (counts[x.kind] ?? 0) + 1;
        return send(200, { entries, counts });
      }
      if (rest === "/results") return send(200, { results: world.results.filter((r) => resultReadable(who, r)).map(resultView) });
      const rm = /^\/results\/([^/]+)$/.exec(rest);
      if (rm !== null) {
        const r = world.results.find((x) => x.id === rm[1]);
        return r !== undefined && resultReadable(who, r) ? send(200, resultView(r)) : send(404, NO_RESULT);
      }
      // FC12: Reports › Published (`list_published_dossiers_route`, `read_published_dossier_route`): each live publication of a dossier
      // this reader may read, newest first; one read at its newest live version, frozen. Never published, withdrawn, or hidden: one 404.
      if (rest === "/published/dossiers")
        return send(200, { published: world.dossiers
          .flatMap((d) => (d.published ?? []).filter((v) => readable(world, who, d, v)).map((v) => publication(who, d, v)))
          .sort((a, b) => String(b["published_at"]).localeCompare(String(a["published_at"]))) });
      const pm = /^\/published\/dossiers\/([^/]+)$/.exec(rest);
      if (pm !== null) {
        const d = world.dossiers.find((x) => x.id === pm[1]);
        const live = d === undefined ? [] : (d.published ?? []).filter((v) => readable(world, who, d, v));
        if (d === undefined || (live.length === 0 && !readable(world, who, d))) return send(404, NOT_IN_CASE);
        if (live.length === 0) return send(404, { error: "publication_not_found", detail: "That version is not published, or was withdrawn already." });
        return send(200, view(who, d, d.versions[Math.max(...live) - 1], true));
      }
      if (rest === "/dossiers" && method === "GET") return send(200, { dossiers: world.dossiers.filter((d) => readable(world, who, d)).sort((a, b) => a.started_at.localeCompare(b.started_at)).map((d) => summary(who, d)) });
      const text = (value: unknown, what: string, empty = false): string | { error: string; detail: string } => {
        const t = typeof value === "string" ? value.trim() : "";
        if (!t && !empty) return { error: "invalid_dossier_text", detail: `A ${what} cannot be empty.` };
        if (t.length > 2000) return { error: "invalid_dossier_text", detail: `A ${what} can be at most 2000 characters.` };
        return t;
      };
      if (rest === "/dossiers" && method === "POST") {
        const h = text(body?.["hypothesis"], "hypothesis");
        if (typeof h !== "string") return send(422, h);
        const d: Dossier = { id: next("d"), started_by: who.id, started_at: T(6), versions: [{ version: 1, made_by: who.id, made_at: T(6), restored_from: null, content: content(h, null), changes: say("started") }] };
        world.dossiers.push(d);
        return send(201, view(who, d));
      }
      const dm = /^\/dossiers\/([^/]+)(\/.*)?$/.exec(rest)!;
      const [, dossierId, tail = ""] = dm;
      const dossier = find(who, dossierId!);
      if (dossier === undefined) return send(404, NOT_IN_CASE);
      const wm = /^\/publications\/(\d+)\/withdraw$/.exec(tail);
      if (wm !== null) {
        // `withdraw_dossier_version_route`: the reason is checked as every dossier word is; a version not live is the 404.
        const reason = text(body?.["reason"], "reason");
        if (typeof reason !== "string") return send(422, reason);
        const version = Number(wm[1]);
        if (!(dossier.published ?? []).includes(version)) return send(404, { error: "publication_not_found", detail: "That version is not published, or was withdrawn already." });
        const row = publication(who, dossier, version);
        dossier.published = (dossier.published ?? []).filter((v) => v !== version);
        return send(200, row);
      }
      const now = latest(dossier);
      if (method === "GET") {
        if (tail === "") {
          const asked = url.searchParams.get("version");
          const v = asked === null ? now : dossier.versions[Number(asked) - 1];
          return v === undefined ? send(404, { error: "dossier_version_not_found", detail: "That dossier has no such version." }) : send(200, view(who, dossier, v));
        }
        if (tail === "/versions")
          return send(200, { versions: dossier.versions.map((v) => ({ version: v.version, made_by: v.made_by, made_by_name: nameOf(v.made_by), made_at: v.made_at, restored_from: v.restored_from, changes: v.changes })) });
        const asked = Number(url.searchParams.get("version"));
        const then = dossier.versions[asked - 1];
        if (then === undefined) return send(404, { error: "dossier_version_not_found", detail: "That dossier has no such version." });
        const lines = (c: Content): Record<string, string[]> => ({
          Hypothesis: [c.hypothesis], Status: [c.status === "working" ? "Working" : c.status === "supported" ? "Supported" : "Not supported"],
          Items: c.entries.map((e) => entryView(who, e)).filter((e): e is Record<string, unknown> => e !== undefined && e["kind"] !== "result").map((e) => `${e["side"] === "for" ? "For" : "Against"}: ${e["title"]}`),
          "Analysis cited": [String(c.entries.filter((e) => e.kind === "result" && entryView(who, e) !== undefined).length)], Gaps: c.gaps.map((g) => g.text), Conclusion: [c.conclusion?.text ? `${c.conclusion.text} (${c.conclusion.confidence})` : "None"],
        });
        const a = lines(then.content);
        const b = lines(now.content);
        return send(200, { version: asked, now: now.version, rows: Object.keys(a).map((label) => ({ label, then: a[label], now: b[label], changed: JSON.stringify(a[label]) !== JSON.stringify(b[label]) })) });
      }
      if (tail === "/publish") {
        if (now.content.status === "working") return send(409, { error: "dossier_not_closed", detail: "Only a closed dossier's version can be published or reopened." });
        if ((dossier.published ?? []).includes(now.version)) return send(409, { error: "already_published", detail: "That version is already published." });
        dossier.published = [...(dossier.published ?? []), now.version];
        dossier.publishedBy = { ...(dossier.publishedBy ?? {}), [String(now.version)]: { by: who.id, at: T(6) } };
        return send(201, { dossier_id: dossier.id, version: now.version, hypothesis: now.content.hypothesis, status: now.content.status,
          confidence: now.content.conclusion?.confidence ?? null, marking: markingOf(who, now.content), published_by: who.id,
          published_by_name: who.name, published_at: T(6) });
      }
      if (tail === "/reopen") {
        if (now.content.status === "working") return send(409, { error: "dossier_not_closed", detail: "Only a closed dossier's version can be published or reopened." });
        dossier.versions.push({ version: now.version + 1, made_by: who.id, made_at: T(6), restored_from: null,
          content: { ...JSON.parse(JSON.stringify(now.content)) as Content, status: "working" }, changes: say("reopened") });
        return send(200, view(who, dossier));
      }
      // Every change from here on: refused when closed, else a new version.
      if (now.content.status !== "working") return send(409, { error: "dossier_closed", detail: "This dossier is closed, so it cannot be changed." });
      const c: Content = JSON.parse(JSON.stringify(now.content)) as Content;
      let said: string[] = [];
      let restored: number | null = null;
      if (tail === "/items") {
        const item = ITEMS.find((i) => i.id === body?.["node_id"]);
        if (item === undefined || !sees(who, item)) return send(404, { error: "item_not_found", detail: "That item cannot be found." });
        if (c.entries.some((e) => e.ref === item.id)) return send(409, { error: "already_cited", detail: "This dossier already cites that." });
        const comment = text(body?.["comment"] ?? "", "comment", true);
        if (typeof comment !== "string") return send(422, comment);
        c.entries.push({ id: next("e"), kind: "item", side: body?.["side"] as "for" | "against", ref: item.id, comment });
        said = say("added", { title: item.name, side: String(body?.["side"]) });
      } else if (tail === "/citations") {
        const citedId = String(body?.["dossier_id"]);
        if (citedId === dossier.id) return send(409, { error: "citation_loop", detail: "A dossier cannot cite itself." });
        const cited = find(who, citedId);
        if (cited === undefined || cited.versions[Number(body?.["version"]) - 1] === undefined)
          return send(404, { error: "cited_dossier_not_found", detail: "That dossier, at that version, cannot be cited here." });
        if (latest(cited).content.entries.some((e) => e.kind === "dossier" && e.ref === dossier.id))
          return send(409, { error: "citation_loop", detail: "That dossier cites this one, directly or through another, so citing it would make a loop." });
        if (c.entries.some((e) => e.ref === citedId)) return send(409, { error: "already_cited", detail: "This dossier already cites that." });
        c.entries.push({ id: next("e"), kind: "dossier", side: body?.["side"] as "for" | "against", ref: citedId, comment: String(body?.["comment"] ?? ""), version: Number(body?.["version"]) });
        said = say("cited", { dossier: latest(cited).content.hypothesis, side: String(body?.["side"]) });
      } else if (tail === "/results") {
        const r = world.results.find((x) => x.id === body?.["result_id"]);
        if (r === undefined || !resultReadable(who, r)) return send(404, NO_RESULT);
        if (c.entries.some((e) => e.ref === r.id)) return send(409, { error: "already_cited", detail: "This dossier already cites that." });
        c.entries.push({ id: next("e"), kind: "result", side: body?.["side"] as "for" | "against", ref: r.id, comment: String(body?.["comment"] ?? "") });
        said = [`Cited the saved result “${r.title}” as evidence ${String(body?.["side"])}`];
      } else if (tail === "/gaps" && method === "POST") {
        const t = text(body?.["text"], "gap");
        if (typeof t !== "string") return send(422, t);
        c.gaps.push({ id: next("g"), text: t });
        said = say("gap");
      } else if (tail.startsWith("/gaps/")) {
        const id = tail.slice(6);
        if (!c.gaps.some((g) => g.id === id)) return send(404, { error: "dossier_gap_not_found", detail: "That gap is not in this dossier." });
        c.gaps = c.gaps.filter((g) => g.id !== id);
        said = say("removed_gap");
      } else if (tail === "/conclusion") {
        const confidence = (body?.["confidence"] as string | null | undefined) ?? null;
        if (confidence !== null && !BANDS.includes(confidence)) return send(422, { error: "unknown_confidence", detail: "Choose a confidence from the yardstick." });
        const t = text(body?.["text"] ?? "", "conclusion", true);
        if (typeof t !== "string") return send(422, t);
        c.conclusion = { text: t, confidence };
        said = say("conclusion");
      } else if (tail === "/close") {
        if (!c.conclusion?.text || c.conclusion.confidence === null) return send(422, { error: "conclusion_needed", detail: "Closing a dossier needs a conclusion and a confidence." });
        c.status = body?.["status"] as "supported" | "not_supported";
        said = say(c.status === "supported" ? "closed_supported" : "closed_not_supported");
      } else if (tail === "/question") {
        const qid = (body?.["question_id"] as string | null | undefined) ?? null;
        if (qid !== null && !world.questions.some((x) => x.id === qid)) return send(404, { error: "question_not_found", detail: "That question is not in this case." });
        c.question_id = qid;
        said = ["Changed the question it addresses"];
      } else if (tail === "/restore") {
        const then = dossier.versions[Number(body?.["version"]) - 1];
        if (then === undefined) return send(404, { error: "dossier_version_not_found", detail: "That dossier has no such version." });
        Object.assign(c, JSON.parse(JSON.stringify(then.content)));
        restored = then.version;
        said = say("restored", { restored: then.version });
      } else {
        const em = /^\/entries\/([^/]+)(\/version)?$/.exec(tail)!;
        const entry = c.entries.find((e) => e.id === em[1] && entryView(who, e) !== undefined);
        if (entry === undefined) return send(404, { error: "dossier_entry_not_found", detail: "That is not cited in this dossier." });
        if (em[2] !== undefined) {
          entry.version = Number(body?.["version"]);
          said = say("used_version", { version: entry.version, dossier: (() => { const d = find(who, entry.ref); return d?.versions[entry.version - 1]?.content.hypothesis ?? ""; })() });
        } else {
          c.entries = c.entries.filter((e) => e.id !== entry.id);
          said = say("took_out", { title: String(entryView(who, entry)?.["title"]) });
        }
      }
      dossier.versions.push({ version: now.version + 1, made_by: who.id, made_at: T(6), restored_from: restored, content: c, changes: said });
      return send(method === "POST" && ["/items", "/citations", "/gaps", "/results"].includes(tail) ? 201 : 200, view(who, dossier));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  return { url: `http://127.0.0.1:${port}`, calls, world, stop: () => new Promise<void>((resolve) => server.close(() => resolve())) };
}
