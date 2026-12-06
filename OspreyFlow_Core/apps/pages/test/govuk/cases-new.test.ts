/**
 * New case as a GOV.UK form, scripts off (slice GR1b, and the owner's ruling R86 of 5 December 2026; ADR-152 decisions 1, 4, 5, 6, 7 and
 * 12; ADR-099 Amendment 12 item 6 and Amendment 17; ADR-126; FUNCTIONS row `cases-and-views`; scenario CS of
 * `spec/08_ACCEPTANCE_SCENARIOS.md`, rows CS27 to CS44). `tests/glass_trees/test_govuk_cases_scenario.py` holds the scenario and this
 * file in step: each case's id is a row of the scenario.
 *
 * R86: New case asks only which existing dataset of the person's unit the case reads; it never makes a dataset (new datasets come only
 * through Load data), and each dataset is shown with its unit.
 *
 * The proof is the real service started for the GOV.UK tree, the real page list and a fixture Conduit that refuses what the real routes
 * refuse, in their order (`casesConduit.ts`). **A case is made as a browser makes it**: the form is read off the real page, filled by
 * its labels and sent with exactly the controls a browser would send, so a field the page names and the handler does not read, or the
 * other way round, fails here. A post "by hand" is what a person could send without the form.
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - the dataset chosen not sent by its id, or anything but the create's fields sent                              -> CS27
 *  - a new dataset offered, or `new_dataset_name` sent, from the form or from a post by hand                     -> CS28
 *  - an empty case name sent as anything but `Untitled case`                                                      -> CS29, CS30
 *  - a pack's label sent in place of its id                                                                       -> CS31
 *  - `domains` left out with none ticked ("never chosen"), or the core model not said                             -> CS32
 *  - no dataset chosen sent to the Conduit, or not said against the choice                                        -> CS33
 *  - a refused dataset not said against the choice, words lost, or a case made                                    -> CS34
 *  - *New case* offered by the case level, or without `create_case`                                               -> CS35
 *  - a form drawn with no dataset to choose, or datasets that could not be read drawn as none                     -> CS36
 *  - the post outside the anti-forgery check                                                                      -> CS37
 *  - a failure said as a success, an ended session not said                                                       -> CS38
 *  - a second post (no 303), a banner said twice, by another case or by an address                                -> CS39
 *  - a control with no label, out of the tab order, not native, or a dataset without its unit                      -> CS40
 *  - a script, or a field hidden until a script shows it                                                          -> CS41
 *  - a dataset's id printed                                                                                       -> CS42
 *  - a field of `Dataset` neither drawn nor left out, another address answered                                    -> CS43
 *  - a check that cannot fail, a fixture that grants what the route refuses                                       -> CS44
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import type { Express } from "express";
import { afterEach, describe, expect, it } from "vitest";
import { FOOTER_TEXTS } from "../support/footerStops.js";
import { FRAME_READS, GLASS_PLACE_HREFS, GLASS_PLACE_STOPS } from "../support/frameRead.js";
import type * as Real from "@ospreyflow/glass-shared";
import { DOMAIN_PACKS, POLE_LABEL } from "@ospreyflow/glass-shared";

import { createApp } from "../../server/app.js";
import { PAGES } from "../../server/pageList.js";
import type * as Stub from "../../server/types/glassShared.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import { CREATE_FIELDS, NEW_CASE_CENSUS } from "../../server/views/casesWords.js";
import { refusalWords } from "../../server/views/studioWords.js";
import { testClock } from "../support/clock.js";
import { cookieFrom, csrfFromPage, request } from "../support/http.js";
import { generateSecret } from "../support/secret.js";
import { bearer, providerFor, textOf } from "../support/studioWorld.js";
import { DATASET_REFUSED, byRole, casesConduit, datasetOf, rightRefusal } from "./casesConduit.js";
import type { Case, CasesConduit, CasesConduitOptions, Reader, UnitDataset } from "./casesConduit.js";
import { closedAddress } from "./pageChecks.js";
import { withoutCaseBar } from "../support/caseBar.js";

// The compiled service is checked against `server/types/glassShared.d.ts`; this holds each declaration New case added to the package's
// own type, so that a shape the package changes and the stub still has as it was fails `npm run typecheck`.
type Conforms<R, S> = R extends S ? true : never;
export const NEW_CASE_STUB_CONFORMS_TO_THE_PACKAGE: [
  Conforms<typeof Real.UNTITLED_CASE, typeof Stub.UNTITLED_CASE>,
  Conforms<typeof Real.datasetChoiceLabel, typeof Stub.datasetChoiceLabel>,
] = [true, true];

const PAGES_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const read = (...parts: string[]): string => readFileSync(join(...parts), "utf8");

const LIST = "/cases";
const FORM = "/cases?new=1";
const NOWHERE = "/nothing-is-served-here";
const pageOf = (id: string): string => `/cases?case=${encodeURIComponent(id)}`;

/** The owner's ruled words, written out here and not read from the page's own list. */
const SAID = {
  newCase: "New case",
  cannot: "You cannot make cases",
  chooseDataset: "Choose the dataset this case reads",
  datasetRefused: "That dataset cannot be used for a new case",
  made: "Case made.",
  question: "Which dataset does this case read?",
  noDataset: "Your unit has no dataset yet. A data engineer loads data in Load data; then you can start a case on it.",
  unit: (unit: string): string => `Unit: ${unit}`,
  caseName: "Case name",
  domains: "Domain models",
  create: "Create case",
} as const;

// ------------------------------------------------------------------------------------------------ the world

const conduits: CasesConduit[] = [];
afterEach(async () => {
  while (conduits.length > 0) await conduits.pop()?.stop();
});

const UNIT = "harbour-unit";
const CREATOR = ["create_case", "investigate"];

const QUAY = "ds-01HQUAY7";
const GATE = "ds-01HGATE3";
const BOTH = "ds-01HBOTH9";
const LIVE = "ds-01HLIVE5";
const DRAWN = "ds-01HDRAWN2";
const ELSEWHERE = "ds-01HOTHER8";
const DATASETS: UnitDataset[] = [
  { id: QUAY, name: "Quay ledger", owning_unit: UNIT },
  { id: BOTH, name: "Quay and gate together", owning_unit: UNIT, kind: "composite", members: [QUAY, GATE] },
  { id: LIVE, name: "Ledger with a model", owning_unit: UNIT, live_packs: ["stix"] },
  { id: GATE, name: "Gate camera log", owning_unit: UNIT },
  { id: DRAWN, name: "A board's drawing", owning_unit: UNIT, kind: "drawn" },
  { id: ELSEWHERE, name: "Another unit's extract", owning_unit: "other-unit" },
];
const EVERY_ID = DATASETS.map((d) => d.id);
/** The labels of the datasets the unit offers, in the order the route sends them (by name). */
const OFFERED_LABELS = ["Gate camera log", "Ledger with a model", "Quay and gate together (a composite of 2 datasets)", "Quay ledger"];

const CASES: Case[] = [
  {
    id: "c-harbour",
    name: "Wharf watch",
    created_at: "2026-08-01T09:05:00Z",
    created_by: "acct-blake",
    owning_unit: UNIT,
    domains: ["fibo"],
    datasets: [{ id: QUAY, name: "Quay ledger" }],
    brief: { priority: "", requirements: [] },
  },
];
const LEVELS: Reader["levels"] = { "c-harbour": "author" };

interface World {
  app: Express;
  conduit: CasesConduit;
  reader: Reader;
  cookie: string;
  csrf: string;
}

interface WorldOptions extends Partial<Omit<CasesConduitOptions, "readers">> {
  rights?: string[];
  levels?: Reader["levels"];
  tree?: "govuk";
  conduitUrl?: string;
}

async function signedIn(app: Express): Promise<{ cookie: string; csrf: string }> {
  const res = await request(app).get("/session/sign-in");
  if (res.status !== 302) throw new Error(`sign-in answered ${res.status}`);
  const cookie = cookieFrom(res);
  const home = await request(app).get("/").set("Cookie", cookie);
  return { cookie, csrf: csrfFromPage(home.text) };
}

async function world(options: WorldOptions = {}): Promise<World> {
  const token = bearer();
  const reader: Reader = { token, unit: UNIT, rights: options.rights ?? CREATOR, levels: { ...(options.levels ?? LEVELS) }, hidden: [] };
  const { rights: _r, levels: _l, tree: _t, conduitUrl: _c, ...answers } = options;
  const conduit = await casesConduit(byRole({ ...answers, readers: [reader], cases: options.cases ?? CASES, datasets: options.datasets ?? DATASETS }));
  conduits.push(conduit);
  const app = createApp({
    store: new MemorySessionStore({ clock: testClock() }),
    identityProvider: providerFor(token),
    sessionSecret: generateSecret(48),
    pages: PAGES,
    tree: options.tree ?? "govuk",
    // The sign-in's report to the Conduit is not awaited and could arrive among a test's calls: this page's calls are what is counted.
    sessionEvents: { report: async () => undefined, settled: async () => undefined, misses: 0 },
    forward: { conduitUrl: options.conduitUrl ?? conduit.url, bodyMaxBytes: 1024, uploadMaxBytes: 1024, upstreamTimeoutSeconds: 2 },
  });
  const signed = await signedIn(app);
  conduit.calls.splice(0);
  return { app, conduit, reader, ...signed };
}

const getAs = (w: World, path: string) => request(w.app).get(path).set("Cookie", w.cookie);
/** A post of these pairs, in order, as the signed-in person; `_csrf` is the session's unless the pairs hold one or `token` is false. */
function postAs(w: World, path: string, pairs: [string, string][], token = true) {
  const all: [string, string][] = token && !pairs.some(([name]) => name === "_csrf") ? [["_csrf", w.csrf], ...pairs] : pairs;
  return request(w.app).post(path).set("Cookie", w.cookie).type("form").send(new URLSearchParams(all).toString());
}

const calls = (c: CasesConduit): string[] => c.calls.map((call) => `${call.method} ${call.url}`);
const posts = (c: CasesConduit): Record<string, unknown>[] => c.calls.filter((call) => call.method === "POST").map((call) => JSON.parse(call.body) as Record<string, unknown>);
const size = (c: CasesConduit): { cases: number; datasets: number } => ({ cases: c.cases.length, datasets: c.datasets.length });

// ------------------------------------------------------------------------------------------------ reading a page

// The case bar is the frame's, as the sign-out is (0.7.5 batch 8): this page's own checks are of its own content.
const strip = (html: string): string => withoutCaseBar(html).replace(/<!--[\s\S]*?-->/g, "");
const unescape = (s: string): string => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&");
const attr = (tag: string, name: string): string | undefined => {
  const found = new RegExp(`(?:^|\\s)${name}="([^"]*)"`).exec(tag)?.[1];
  return found === undefined ? undefined : unescape(found);
};
const flag = (tag: string, name: string): boolean => new RegExp(`(?:^|\\s)${name}(?=\\s|=|/|$)`).test(tag.replace(/="[^"]*"/g, '=""'));
const withoutNonce = (html: string): string => html.replace(/nonce="[^"]*"/g, 'nonce="N"');
const said = (html: string): string => unescape(textOf(html)).replace(/\s+/g, " ").trim();

function mainOf(html: string): string {
  const found = /<main\b[^>]*>([\s\S]*?)<\/main>/.exec(strip(html));
  return found ? (found[1] as string) : "";
}
const mainText = (html: string): string => said(mainOf(html));
const h1sOf = (html: string): string[] => [...mainOf(html).matchAll(/<h1\b[^>]*>([\s\S]*?)<\/h1>/g)].map((m) => said(m[1] as string));
/** The case a case's page is about: its name, the caption above About this case (R54). */
const captionOf = (html: string): string[] => [...mainOf(html).matchAll(/<p\b[^>]*data-case-caption[^>]*>([\s\S]*?)<\/p>/g)].map((m) => said(m[1] as string));

interface Control {
  type: string;
  name: string;
  id: string;
  value: string;
  checked: boolean;
  label: string;
  tag: string;
}

function labelsOf(html: string): Map<string, string> {
  return new Map([...strip(html).matchAll(/<label\b([^>]*)>([\s\S]*?)<\/label>/g)].map((m) => [attr(m[1] as string, "for") ?? "", said(m[2] as string)]));
}

/** The New case form of a page: its method, its action and its inputs in the page's order; `undefined` when there is none. */
function formOf(html: string): { method: string; action: string; inner: string; controls: Control[] } | undefined {
  const forms = [...mainOf(html).matchAll(/<form\b([^>]*)>([\s\S]*?)<\/form>/g)];
  if (forms.length !== 1) return undefined;
  const tag = (forms[0] as RegExpMatchArray)[1] as string;
  const inner = (forms[0] as RegExpMatchArray)[2] as string;
  const labels = labelsOf(html);
  const controls = [...inner.matchAll(/<input\b([^>]*)>/g)].map((m): Control => {
    const a = m[1] as string;
    const type = attr(a, "type") ?? "text";
    const id = attr(a, "id") ?? "";
    return { type, name: attr(a, "name") ?? "", id, value: attr(a, "value") ?? (type === "checkbox" ? "on" : ""), checked: flag(a, "checked"), label: labels.get(id) ?? "", tag: a };
  });
  return { method: attr(tag, "method") ?? "", action: attr(tag, "action") ?? "", inner, controls };
}

interface Edits {
  /** Text typed into the field with this label. */
  type?: Record<string, string>;
  /** Radios chosen, by label. */
  choose?: string[];
  /** Boxes ticked, by label. */
  tick?: string[];
}

/** What a browser would send for this form once filled so: each text and hidden field, each checked radio and box, in the page's order.
 * Throws when a label names no control of the page's form. */
function filled(html: string, edits: Edits = {}): [string, string][] {
  const form = formOf(html);
  if (!form) throw new Error(`the page has no one form: ${mainText(html).slice(0, 200)}`);
  const controls = form.controls.map((c) => ({ ...c }));
  const labelled = (label: string, types: string[]): Control => {
    const found = controls.filter((c) => types.includes(c.type) && c.label === label);
    if (found.length !== 1) throw new Error(`${found.length} ${types.join("/")} controls are labelled ${JSON.stringify(label)}`);
    return found[0] as Control;
  };
  for (const [label, text] of Object.entries(edits.type ?? {})) labelled(label, ["text"]).value = text;
  for (const label of edits.choose ?? []) {
    const radio = labelled(label, ["radio"]);
    for (const other of controls) if (other.type === "radio" && other.name === radio.name) other.checked = false;
    radio.checked = true;
  }
  for (const label of edits.tick ?? []) labelled(label, ["checkbox"]).checked = true;
  return controls.filter((c) => (c.type === "radio" || c.type === "checkbox" ? c.checked : true)).map((c) => [c.name, c.value]);
}

/** The form read off the real page, filled and sent where the form says. */
async function submit(w: World, edits: Edits = {}) {
  const page = await getAs(w, FORM);
  expect(page.status, "the form").toBe(200);
  const form = formOf(page.text);
  const pairs = filled(page.text, edits);
  w.conduit.calls.splice(0);
  const res = await request(w.app)[(form?.method ?? "get") === "post" ? "post" : "get"](form?.action ?? "")
    .set("Cookie", w.cookie)
    .type("form")
    .send(new URLSearchParams(pairs).toString());
  return { res, pairs, page: page.text };
}

// ------------------------------------------------------------------------------------------------ the checks, each shown red in CS44

/** The one create call's body is exactly this: the same fields, no other, the same values. */
function bodyProblems(sent: Record<string, unknown>[], want: Record<string, unknown>): string[] {
  if (sent.length !== 1) return [`${sent.length} POSTs were sent, not one`];
  const body = sent[0] as Record<string, unknown>;
  const ordered = (o: Record<string, unknown>): string => JSON.stringify(Object.keys(o).sort().map((k) => [k, o[k]]));
  return ordered(body) === ordered(want) ? [] : [`the page sent ${JSON.stringify(body)}, not ${JSON.stringify(want)}`];
}

// The made case's banner (slice C8): an alert headed by its own title, its words and link in the block after the heading.
const bannerOf = (html: string): string | undefined => /<div role="alert" aria-labelledby="cases-banner-title">\s*<h2 id="cases-banner-title">[\s\S]*?<\/h2>\s*<div>([\s\S]*?)<\/div>/.exec(mainOf(html))?.[1];

/** The made case's banner: the ruled words, and no link (R86: no dataset is made with a case, so there is no Load data to go to). */
function bannerProblems(html: string, studio: string | undefined = undefined): string[] {
  const banner = bannerOf(html);
  if (banner === undefined) return ["there is no banner"];
  const found: string[] = [];
  if (!said(banner).startsWith(SAID.made)) found.push(`the banner says ${JSON.stringify(said(banner))}`);
  const links = [...banner.matchAll(/<a\b([^>]*)>/g)].map((m) => attr(m[1] as string, "href"));
  if (JSON.stringify(links) !== JSON.stringify(studio === undefined ? [] : [studio])) found.push(`the banner's links are ${JSON.stringify(links)}, not ${JSON.stringify(studio ?? null)}`);
  if (studio !== undefined && !/<a\b[^>]*>[^<]*Load data[^<]*<\/a>/.test(banner)) found.push("the link does not name Load data");
  return found;
}

const noBannerProblems = (html: string): string[] => (bannerOf(html) === undefined && !mainText(html).includes("Case made") ? [] : ["the page says a case was made"]);

/** The innermost fieldset holding the element with this id: its opening tag's attributes. */
function fieldsetAround(html: string, id: string): string | undefined {
  const page = strip(html);
  const at = page.indexOf(` id="${id}"`);
  const open: string[] = [];
  for (const m of page.matchAll(/<fieldset\b([^>]*)>|<\/fieldset>/g)) {
    if ((m.index ?? 0) > at) break;
    if (m[0] === "</fieldset>") open.pop();
    else open.push(m[1] as string);
  }
  return at === -1 ? undefined : open.at(-1);
}

/** Whether `tag`'s `aria-describedby` names an error message that says `sentence`. */
function describedByError(html: string, tag: string, sentence: string): boolean {
  const ids = (attr(tag, "aria-describedby") ?? "").split(/\s+/);
  return [...strip(html).matchAll(/<p\b([^>]*)>([\s\S]*?)<\/p>/g)].some(
    (m) => ids.includes(attr(m[1] as string, "id") ?? "none") && (attr(m[1] as string, "class") ?? "").includes("govuk-error-message") && said(m[2] as string).includes(sentence),
  );
}

/** A refused form: the GOV.UK error summary with the one sentence, linked to the first dataset's radio, and the same sentence describing the
 * choice's group. */
function errorProblems(html: string, sentence: string): string[] {
  const found: string[] = [];
  if (!/<title>Error: /.test(html)) found.push("the title does not start with Error:");
  const summary = /<div class="govuk-error-summary">([\s\S]*?)<\/ul>/.exec(mainOf(html))?.[1];
  if (summary === undefined || !/role="alert"/.test(summary)) return [...found, "there is no error summary announced as an alert"];
  const links = [...summary.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/g)].map((m) => ({ href: attr(m[1] as string, "href") ?? "", text: said(m[2] as string) }));
  if (JSON.stringify(links.map((l) => l.text)) !== JSON.stringify([sentence])) found.push(`the summary says ${JSON.stringify(links.map((l) => l.text))}`);
  const controls = formOf(html)?.controls ?? [];
  const id = (links[0]?.href ?? "").replace(/^#/, "");
  const target = controls.find((c) => c.id === id);
  if (!target) return [...found, `the summary links to ${JSON.stringify(links[0]?.href)}, which is no control of the form`];
  if (target.type !== "radio" || target.name !== "dataset_id") found.push(`the summary links to ${JSON.stringify(target.label)}, not the choice of dataset`);
  const fieldset = fieldsetAround(html, id);
  if (fieldset === undefined || !describedByError(html, fieldset, sentence)) found.push("the choice is not described by the error");
  return found;
}

/** The refused form holds what was sent: sending it again unchanged sends the same. */
function keptProblems(html: string, sent: [string, string][]): string[] {
  const again = filled(html);
  return JSON.stringify(again) === JSON.stringify(sent) ? [] : [`the form holds ${JSON.stringify(again)}, not ${JSON.stringify(sent)}`];
}

const madeNothingProblems = (c: CasesConduit, before: { cases: number; datasets: number }): string[] =>
  JSON.stringify(size(c)) === JSON.stringify(before) ? [] : [`the store holds ${JSON.stringify(size(c))}, not ${JSON.stringify(before)}`];

/** The links to the New case form on a page's main landmark. */
const newCaseLinks = (html: string): string[] => [...mainOf(html).matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/g)].filter((m) => attr(m[1] as string, "href") === FORM || said(m[2] as string) === SAID.newCase).map((m) => `${attr(m[1] as string, "href") ?? ""} ${said(m[2] as string)}`);
const offeredProblems = (html: string, offered: boolean): string[] =>
  JSON.stringify(newCaseLinks(html)) === JSON.stringify(offered ? [`${FORM} ${SAID.newCase}`] : []) ? [] : [`New case's links are ${JSON.stringify(newCaseLinks(html))}`];

/** With no dataset sent (R86): the page says why, and there is no form, no radio and no Create case button to press. */
function noDatasetProblems(html: string): string[] {
  const found: string[] = [];
  if (/<form\b/.test(mainOf(html)) || /<input\b/.test(mainOf(html))) found.push("a form is drawn with no dataset to choose");
  if (!mainText(html).includes(SAID.noDataset)) found.push("the page does not say why there is no form");
  if (mainText(html).includes(SAID.create)) found.push("Create case is offered");
  return found;
}

/** No dataset's id anywhere on the page but in a control's value. */
const idProblems = (html: string): string[] => {
  const rest = html.replace(/\svalue="[^"]*"/g, "");
  return EVERY_ID.filter((id) => rest.includes(id)).map((id) => `the page shows ${id} outside a value`);
};

const notMadeProblems = (res: { status: number; text: string }): string[] => {
  const found: string[] = [];
  if (res.status !== 502) found.push(`the status is ${res.status}`);
  const alert = /<p role="alert">([\s\S]*?)<\/p>/.exec(mainOf(res.text))?.[1] ?? "";
  if (!/could not be made/.test(said(alert)) || !/nothing was made/i.test(said(alert))) found.push(`the alert says ${JSON.stringify(said(alert))}`);
  if (!/<a href="\/cases">/.test(mainOf(res.text))) found.push("there is no way to the list of cases");
  return [...found, ...noBannerProblems(res.text)];
};

const formUnreadableProblems = (res: { status: number; text: string }): string[] => {
  const found: string[] = [];
  if (res.status !== 502) found.push(`the status is ${res.status}`);
  if (/<form\b/.test(mainOf(res.text)) || /<input\b/.test(mainOf(res.text))) found.push("a form is drawn from a read that failed");
  if (!/<p role="alert">[^<]*could not be read/.test(mainOf(res.text))) found.push("the failure is not said as an alert");
  return found;
};

/** One case made is one POST: nothing in these calls sends it again. */
const onePostProblems = (made: string[]): string[] => {
  const sent = made.filter((call) => call.startsWith("POST "));
  return sent.length === 1 && sent[0] === "POST /v1/investigations" ? [] : [`the POSTs are ${JSON.stringify(sent)}`];
};

/** The form's stops in the page's order, each said by its label, with the groups they are in. */
const FORM_STOPS = [
  "Skip to main content",
  "Home",
  // The frame's places (slice HM2): this reader's rights open the Glass.
  "Analyse networks",
  "Your account",
  "Sign out",
  SAID.caseName,
  ...OFFERED_LABELS,
  ...DOMAIN_PACKS.map((p) => p.label),
  SAID.create,
  "Back to your cases",
  "Back to Home",
  ...FOOTER_TEXTS,
];

function stopProblems(html: string): string[] {
  const page = strip(html);
  const labels = labelsOf(html);
  const found: string[] = [];
  const stops: string[] = [];
  for (const m of page.matchAll(/<(a|button)\b([^>]*)>([\s\S]*?)<\/\1>|<(input|select|textarea)\b([^>]*)>/g)) {
    const a = (m[2] ?? m[5]) as string;
    if (attr(a, "type") === "hidden") continue;
    if (m[4] !== undefined) {
      const label = labels.get(attr(a, "id") ?? "");
      if (label === undefined || label === "") found.push(`a control with no label: ${a}`);
      stops.push(label ?? "");
    } else stops.push(said(m[3] as string));
    if (flag(a, "tabindex") || flag(a, "disabled")) found.push(`a stop taken out of the order or disabled: ${a}`);
  }
  if (JSON.stringify(stops) !== JSON.stringify(FORM_STOPS)) found.push(`the stops are ${JSON.stringify(stops)}`);
  const ids = [...page.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1] as string);
  if (new Set(ids).size !== ids.length) found.push("an id is used twice");
  const groups = (name: string): string[] => (formOf(html)?.controls ?? []).filter((c) => c.name === name).map((c) => `${c.type} ${c.label}`);
  if (groups("data").length > 0 || groups("new_dataset_name").length > 0) found.push("a new dataset is offered");
  if (JSON.stringify(groups("dataset_id")) !== JSON.stringify(OFFERED_LABELS.map((l) => `radio ${l}`))) found.push(`the dataset group is ${JSON.stringify(groups("dataset_id"))}`);
  const legends = [...page.matchAll(/<fieldset\b[^>]*>\s*<legend\b[^>]*>([\s\S]*?)<\/legend>/g)].map((m) => said(m[1] as string));
  if (legends.length !== [...page.matchAll(/<fieldset\b/g)].length || legends[0] !== SAID.question || !legends.includes(SAID.domains)) found.push(`the groups' legends are ${JSON.stringify(legends)}`);
  if (!/<button\b[^>]*type="submit"[^>]*>\s*Create case\s*<\/button>/.test(formOf(html)?.inner ?? "")) found.push("the form has no submit button");
  return found;
}

/** Everything that needs a script, an inline rule, or shows a field only once a script has run. */
function scriptsOffProblems(html: string): string[] {
  const page = strip(html);
  const found: string[] = [];
  for (const s of page.matchAll(/<script\b([^>]*)>/g)) if (attr(s[1] as string, "type") !== "application/json") found.push(`a script element: ${s[0]}`);
  if (/\son[a-z]+\s*=/i.test(page)) found.push("an event-handler attribute");
  if (/\sstyle\s*=|<style\b/i.test(page)) found.push("an inline style");
  if (/javascript:/i.test(page)) found.push("a javascript: address");
  for (const m of mainOf(html).matchAll(/<(?!input\b)[a-z0-9]+\b([^>]*)>/g)) if (flag(m[1] as string, "hidden") || /--hidden/.test(m[1] as string)) found.push(`something hidden: ${m[0]}`);
  const form = formOf(html);
  if (!form || form.method !== "post" || form.action !== FORM) found.push("the form does not post to its own address");
  return found;
}

const sources = (): { name: string; text: string }[] => ["server/cases.ts", "server/views/casesWords.ts", "views/cases.njk", "tree-govuk/new-case.njk"].map((name) => ({ name, text: read(PAGES_DIR, name) }));
const withoutComments = (text: string): string => text.replace(/\/\*[\s\S]*?\*\/|\/\/.*$|\{#[\s\S]*?#\}/gm, "");
const AMERICAN = /\b(?:color|colors|organization|organizations|center|centers|authorize|authorized|behavior|license|licenses|analyze|favorite|catalog)\b/gi;

// ------------------------------------------------------------------------------------------------ the cases

const QUAY_PAIRS: [string, string][] = [["name", "By hand"], ["dataset_id", QUAY]];

describe("New case on the GOV.UK tree (scenario CS)", () => {
  it("CS27: a dataset chosen is one POST with the case's name, the dataset's id and the packs and nothing else, then a 303 to the case and the banner", async () => {
    const w = await world();
    const before = size(w.conduit);
    const { res } = await submit(w, { type: { [SAID.caseName]: "Harbour thefts" }, choose: ["Gate camera log"] });
    expect(res.status).toBe(303);
    expect(res.headers["location"]).toBe(pageOf("c-made-1"));
    expect(bodyProblems(posts(w.conduit), { name: "Harbour thefts", dataset_ids: [GATE], domains: [] })).toEqual([]);
    expect(calls(w.conduit)).toEqual(["POST /v1/investigations"]);
    // A case, and no dataset, was made.
    expect(size(w.conduit)).toEqual({ cases: before.cases + 1, datasets: before.datasets });
    expect(w.conduit.cases[0]?.datasets.map((d) => d.id)).toEqual([GATE]);
    expect(bannerProblems((await getAs(w, res.headers["location"] as string)).text)).toEqual([]);
  });

  it("CS28: no new dataset is offered or ever sent: no such field on the form, and a post by hand naming one sends only the dataset chosen", async () => {
    const w = await world();
    const page = await getAs(w, FORM);
    const names = (formOf(page.text)?.controls ?? []).map((c) => c.name);
    expect(names).not.toContain("new_dataset_name");
    expect(names).not.toContain("data");
    expect(mainText(page.text)).not.toMatch(/new dataset|Make a new/i);
    w.conduit.calls.splice(0);
    const res = await postAs(w, FORM, [["name", "By hand"], ["data", "new"], ["new_dataset_name", "Made with the case"], ["dataset_id", QUAY]]);
    expect(res.status).toBe(303);
    expect(bodyProblems(posts(w.conduit), { name: "By hand", dataset_ids: [QUAY], domains: [] })).toEqual([]);
    expect(w.conduit.datasets.map((d) => d.name)).not.toContain("Made with the case");
  });

  it("CS29: a case name left empty, or all spaces, is `Untitled case`", async () => {
    for (const typed of ["", "   "]) {
      const w = await world();
      const { res } = await submit(w, { type: { [SAID.caseName]: typed }, choose: ["Quay ledger"] });
      expect(res.status).toBe(303);
      expect(bodyProblems(posts(w.conduit), { name: "Untitled case", dataset_ids: [QUAY], domains: [] })).toEqual([]);
    }
  });

  it("CS30: the case's name is sent trimmed, and nothing of the person's is refused", async () => {
    const w = await world();
    const { res } = await submit(w, { type: { [SAID.caseName]: "  Harbour thefts  " }, choose: ["Quay ledger"] });
    expect(res.status).toBe(303);
    expect(bodyProblems(posts(w.conduit), { name: "Harbour thefts", dataset_ids: [QUAY], domains: [] })).toEqual([]);
  });

  it("CS31: three boxes labelled as the shared package labels the packs; those ticked are sent by id, one as a list of one", async () => {
    const w = await world();
    const page = await getAs(w, FORM);
    const boxes = (formOf(page.text)?.controls ?? []).filter((c) => c.type === "checkbox");
    expect(boxes.map((b) => [b.label, b.value])).toEqual(DOMAIN_PACKS.map((p) => [p.label, p.name]));
    const two = await submit(w, { type: { [SAID.caseName]: "Two packs" }, choose: ["Quay ledger"], tick: [DOMAIN_PACKS[0]?.label ?? "", DOMAIN_PACKS[2]?.label ?? ""] });
    expect(two.res.status).toBe(303);
    expect(bodyProblems(posts(w.conduit), { name: "Two packs", dataset_ids: [QUAY], domains: ["fibo", "stix"] })).toEqual([]);
    const one = await submit(w, { type: { [SAID.caseName]: "One pack" }, choose: ["Quay ledger"], tick: [DOMAIN_PACKS[1]?.label ?? ""] });
    expect(one.res.status).toBe(303);
    expect(bodyProblems(posts(w.conduit), { name: "One pack", dataset_ids: [QUAY], domains: ["niem"] })).toEqual([]);
  });

  it("CS32: none ticked sends `domains: []`, a choice, and the form drawn so says the core model beside the boxes", async () => {
    const w = await world();
    const page = await getAs(w, FORM);
    expect(mainText(page.text)).toContain(`With no box ticked: ${POLE_LABEL}`);
    const none = await submit(w, { type: { [SAID.caseName]: "No packs" }, choose: ["Quay ledger"] });
    expect(none.res.status).toBe(303);
    expect(bodyProblems(posts(w.conduit), { name: "No packs", dataset_ids: [QUAY], domains: [] })).toEqual([]);
    // A dataset with a live model: its packs are the case's, whatever was ticked.
    const live = await submit(w, { type: { [SAID.caseName]: "On a model" }, choose: ["Ledger with a model"], tick: [DOMAIN_PACKS[0]?.label ?? ""] });
    expect(live.res.status).toBe(303);
    expect(w.conduit.cases[0]?.domains).toEqual(["stix"]);
  });

  it("CS33: no dataset chosen is said against the choice, every word kept, and nothing is sent or made", async () => {
    const w = await world();
    const before = size(w.conduit);
    const { res, pairs } = await submit(w, { type: { [SAID.caseName]: "None chosen" }, tick: [DOMAIN_PACKS[0]?.label ?? ""] });
    expect(res.status).toBe(422);
    expect(errorProblems(res.text, SAID.chooseDataset)).toEqual([]);
    expect(keptProblems(res.text, pairs)).toEqual([]);
    expect(calls(w.conduit)).toEqual(["GET /v1/datasets"]);
    expect(madeNothingProblems(w.conduit, before)).toEqual([]);
  });

  it("CS34: a dataset that is not the unit's is refused by the route and said against the choice, the words kept, and nothing is made", async () => {
    const w = await world();
    const before = size(w.conduit);
    for (const id of [ELSEWHERE, DRAWN, "ds-no-such"]) {
      w.conduit.calls.splice(0);
      const res = await postAs(w, FORM, [["name", "By hand"], ["dataset_id", id]]);
      expect(res.status, id).toBe(422);
      expect(errorProblems(res.text, SAID.datasetRefused), id).toEqual([]);
      expect(calls(w.conduit).slice(0, 2), id).toEqual(["POST /v1/investigations", "GET /v1/datasets"]);
      expect(filled(res.text).filter(([name]) => name !== "_csrf"), id).toEqual([["name", "By hand"]]);
    }
    expect(madeNothingProblems(w.conduit, before)).toEqual([]);
  });

  it("CS35: New case is offered by `create_case` alone; without it there is no button, and the form and a post by hand say you cannot make cases", async () => {
    for (const levels of [LEVELS, {}]) {
      const creator = await world({ levels });
      const list = await getAs(creator, LIST);
      expect(list.status).toBe(200);
      expect(offeredProblems(list.text, true)).toEqual([]);
      expect(calls(creator.conduit)).toEqual(["GET /v1/investigations", "GET /v1/me/rights", ...FRAME_READS]);
      const other = await world({ levels, rights: ["investigate", "work_cases"] });
      const without = await getAs(other, LIST);
      expect(without.status).toBe(200);
      expect(offeredProblems(without.text, false)).toEqual([]);
    }
    for (const rights of [["investigate"], []]) {
      const w = await world({ rights });
      const form = await getAs(w, FORM);
      expect(form.status).toBe(403);
      expect(h1sOf(form.text)).toEqual([SAID.cannot]);
      expect(formOf(form.text)).toBeUndefined();
      expect(calls(w.conduit)).toEqual(["GET /v1/me/rights"]);
      const before = size(w.conduit);
      w.conduit.calls.splice(0);
      const res = await postAs(w, FORM, QUAY_PAIRS);
      expect(res.status).toBe(403);
      expect(h1sOf(res.text)).toEqual([SAID.cannot]);
      expect(calls(w.conduit)).toEqual(["POST /v1/investigations"]);
      expect(res.text).not.toContain("right_required");
      expect(madeNothingProblems(w.conduit, before)).toEqual([]);
    }
    for (const options of [{ rights_answer: { status: 500, body: {} } }, { rights_answer: { status: 200, body: { rights: "create_case" } } }, { rights_no_answer: true }] as WorldOptions[]) {
      const w = await world(options);
      const list = await getAs(w, LIST);
      expect(offeredProblems(list.text, false)).toEqual([]);
      expect(mainText(list.text)).toMatch(/could not be read.*New case/);
      expect(formUnreadableProblems(await getAs(w, FORM)), JSON.stringify(options)).toEqual([]);
    }
  });

  it("CS36: with no dataset sent the page says a data engineer loads data, and offers no form; datasets that cannot be read draw no form", async () => {
    const w = await world({ datasets: [] });
    const page = await getAs(w, FORM);
    expect(page.status).toBe(200);
    expect(noDatasetProblems(page.text)).toEqual([]);
    expect(calls(w.conduit)).toEqual(["GET /v1/me/rights", "GET /v1/datasets", ...FRAME_READS]);
    const row = datasetOf(DATASETS[1] as UnitDataset);
    const failures: [string, WorldOptions][] = [
      ["a 500", { datasets_answer: { status: 500, body: { detail: "boom" } } }],
      ["text", { datasets_answer: { status: 200, body: "not json" } }],
      ["no list", { datasets_answer: { status: 200, body: { datasets: [] } } }],
      ["no answer", { datasets_no_answer: true }],
      ["a kind the model has not", { datasets_answer: { status: 200, body: [{ ...row, kind: "folder" }] } }],
    ];
    const fields = [...NEW_CASE_CENSUS.Dataset.drawn, ...NEW_CASE_CENSUS.Dataset.left];
    expect(fields.length).toBe(11);
    for (const field of fields) {
      const missing: Record<string, unknown> = { ...row };
      delete missing[field];
      failures.push([`${field} missing`, { datasets_answer: { status: 200, body: [missing] } }]);
    }
    for (const [label, options] of failures) {
      const broken = await world(options);
      expect(formUnreadableProblems(await getAs(broken, FORM)), label).toEqual([]);
    }
    // A refusal whose form cannot be drawn again: the case was not made, and that is what is said.
    const refused = await world({ create_answer: { status: 422, body: DATASET_REFUSED }, datasets_answer: { status: 500, body: {} } });
    expect(notMadeProblems(await postAs(refused, FORM, QUAY_PAIRS))).toEqual([]);
  });

  it("CS37: a post with no anti-forgery token, an empty one or another session's is refused and nothing is sent", async () => {
    const w = await world();
    const page = await getAs(w, FORM);
    expect(formOf(page.text)?.controls.filter((c) => c.name === "_csrf").map((c) => [c.type, c.value])).toEqual([["hidden", w.csrf]]);
    const theirs = await signedIn(w.app);
    const before = size(w.conduit);
    for (const pairs of [QUAY_PAIRS, [["_csrf", ""], ...QUAY_PAIRS], [["_csrf", theirs.csrf], ...QUAY_PAIRS]] as [string, string][][]) {
      w.conduit.calls.splice(0);
      const res = await postAs(w, FORM, pairs, false);
      expect(res.status, JSON.stringify(pairs[0])).toBe(403);
      expect(calls(w.conduit)).toEqual([]);
    }
    expect(madeNothingProblems(w.conduit, before)).toEqual([]);
    expect((await postAs(w, FORM, QUAY_PAIRS)).status).toBe(303);
  });

  it("CS38: no answer or a failing Conduit is a 502 saying nothing was made, with no banner; a 401 says to sign in again", async () => {
    const failures: [string, WorldOptions][] = [
      ["a 500", { create_answer: { status: 500, body: { detail: "boom" } } }],
      ["no answer", { create_no_answer: true }],
      ["a 200", { create_answer: { status: 200, body: "not json" } }],
      ["a body's 422", { create_answer: { status: 422, body: { detail: [{ type: "list_type", loc: ["body", "dataset_ids"] }] } } }],
      ["a 409", { create_answer: { status: 409, body: { error: "conflict" } } }],
    ];
    for (const [label, options] of failures) {
      const w = await world(options);
      const res = await postAs(w, FORM, QUAY_PAIRS);
      expect(notMadeProblems(res), label).toEqual([]);
      expect(res.text, label).not.toContain("boom");
    }
    const closed = await world({ conduitUrl: await closedAddress() });
    expect(notMadeProblems(await postAs(closed, FORM, QUAY_PAIRS))).toEqual([]);
    const ended = await world({ create_answer: { status: 401, body: { detail: "Not authenticated" } } });
    const res = await postAs(ended, FORM, QUAY_PAIRS);
    expect(res.status).toBe(401);
    expect(mainText(res.text)).toContain(said(refusalWords(401, undefined, "")));
    for (const body of ["not json", {}, { id: "../datasets" }]) {
      const w = await world({ create_answer: { status: 201, body } });
      const made = await postAs(w, FORM, QUAY_PAIRS);
      expect(made.status, JSON.stringify(body)).toBe(303);
      expect(made.headers["location"]).toBe(LIST);
    }
  });

  it("CS39: one case made is one POST and a 303; following and reloading send nothing again, and the banner is said once, by that case alone", async () => {
    const w = await world();
    const { res } = await submit(w, { type: { [SAID.caseName]: "Once" }, choose: ["Quay ledger"] });
    expect(res.status).toBe(303);
    const to = res.headers["location"] as string;
    expect(noBannerProblems((await getAs(w, pageOf("c-harbour"))).text)).toEqual([]);
    const first = await getAs(w, to);
    expect(bannerProblems(first.text)).toEqual([]);
    const reload = await getAs(w, to);
    expect(noBannerProblems(reload.text)).toEqual([]);
    expect(onePostProblems(calls(w.conduit))).toEqual([]);
    const fresh = await world();
    for (const path of [`${pageOf("c-harbour")}&made=1`, `${LIST}?made=c-harbour`]) expect(noBannerProblems((await getAs(fresh, path)).text), path).toEqual([]);
  });

  it("CS40: the form's controls are native and labelled, in the page's order, each dataset with its unit as its hint, the radios and the boxes each a group with a legend", async () => {
    const w = await world();
    const page = await getAs(w, FORM);
    expect(stopProblems(page.text)).toEqual([]);
    expect(h1sOf(page.text)).toEqual([SAID.newCase]);
    const radios = (formOf(page.text)?.controls ?? []).filter((c) => c.type === "radio");
    expect(radios.filter((r) => r.checked)).toEqual([]);
    // R89: every dataset shows its unit, as the radio's own hint.
    for (const radio of radios) {
      const hintId = attr(radio.tag, "aria-describedby") ?? "";
      const hint = new RegExp(`<div id="${hintId}" class="govuk-hint govuk-radios__hint">([^<]*)</div>`).exec(page.text)?.[1];
      expect(hint, radio.label).toBe(SAID.unit(UNIT));
    }
    const list = await getAs(w, LIST);
    expect(mainOf(list.text)).toMatch(/<a href="\/cases\?new=1" role="button"[^>]*class="govuk-button"[^>]*>\s*New case\s*<\/a>/);
  });

  it("CS41: with scripts off the form is whole, nothing waits to be shown, and it posts a case", async () => {
    const w = await world();
    const page = await getAs(w, FORM);
    expect(scriptsOffProblems(page.text)).toEqual([]);
    const refused = await submit(w, { type: { [SAID.caseName]: "No choice" } });
    expect(scriptsOffProblems(refused.res.text)).toEqual([]);
    const { res } = await submit(w, { type: { [SAID.caseName]: "No script" }, choose: ["Quay ledger"] });
    expect(res.status).toBe(303);
  });

  it("CS42: no dataset's id is on the page outside a form value, drawn first or again; each is named by its name alone, a composite saying how many it joins", async () => {
    const w = await world();
    const page = await getAs(w, FORM);
    const datasets = (formOf(page.text)?.controls ?? []).filter((c) => c.name === "dataset_id");
    expect(datasets.map((c) => c.label)).toEqual(OFFERED_LABELS);
    expect(datasets.map((c) => c.value)).toEqual([GATE, LIVE, BOTH, QUAY]);
    expect(idProblems(page.text)).toEqual([]);
    const refused = await submit(w, { type: { [SAID.caseName]: "Again" } });
    expect(refused.res.status).toBe(422);
    expect(idProblems(refused.res.text)).toEqual([]);
    expect(mainText(page.text)).not.toContain("A board's drawing");
    expect(mainText(page.text)).not.toContain("Another unit's extract");
  });

  it("CS43: every field of Dataset changes the form or is named as left out; the page sends the create's fields; no other address or method answers", async () => {
    const base = { ...datasetOf(DATASETS[1] as UnitDataset) };
    const other: Record<string, unknown> = {
      id: "ds-changed", name: "A changed name", owning_unit: "a-changed-unit", created_at: "2025-01-03T04:05:00Z", created_by: "acct-changed",
      egress: "any", kind: "source", members: [QUAY, GATE, LIVE], layer_of: "c-changed", highest_marking: "A changed marking",
      promotion_policy: "second_person",
    };
    const drawn = async (row: Record<string, unknown>): Promise<string> => {
      const w = await world({ datasets_answer: { status: 200, body: [row] } });
      const res = await getAs(w, FORM);
      expect(res.status).toBe(200);
      return withoutNonce(mainOf(res.text)).replace(/name="_csrf" value="[^"]*"/, "");
    };
    const was = await drawn(base);
    expect(Object.keys(other).sort()).toEqual([...NEW_CASE_CENSUS.Dataset.drawn, ...NEW_CASE_CENSUS.Dataset.left].sort());
    expect([...NEW_CASE_CENSUS.Dataset.drawn].sort()).toEqual(["id", "kind", "members", "name", "owning_unit"]);
    for (const [field, value] of Object.entries(other)) {
      const moved = (await drawn({ ...base, [field]: value })) !== was;
      expect(moved, field).toBe((NEW_CASE_CENSUS.Dataset.drawn as readonly string[]).includes(field));
    }
    const w = await world();
    await submit(w, { type: { [SAID.caseName]: "a" }, choose: ["Gate camera log"] });
    expect(Object.keys(posts(w.conduit)[0] ?? {}).sort()).toEqual([...CREATE_FIELDS].sort());
    const unknown = await getAs(w, NOWHERE);
    const same = (res: { status: number; text: string }, label: string): void => {
      expect(res.status, label).toBe(404);
      expect(withoutNonce(res.text), label).toBe(withoutNonce(unknown.text));
    };
    const before = size(w.conduit);
    for (const path of ["/cases?new=", "/cases?new=2", "/cases?new=1&new=1", "/cases?new=1&case=c-harbour"]) {
      w.conduit.calls.splice(0);
      same(await getAs(w, path), `GET ${path}`);
      same(await postAs(w, path, QUAY_PAIRS), `POST ${path}`);
      expect(calls(w.conduit), path).toEqual([]);
    }
    // A dataset sent twice is no post of the form: not there, and nothing is asked.
    w.conduit.calls.splice(0);
    same(await postAs(w, FORM, [["dataset_id", QUAY], ["dataset_id", GATE]]), "two datasets");
    expect(calls(w.conduit)).toEqual([]);
    expect(madeNothingProblems(w.conduit, before)).toEqual([]);
    for (const s of sources()) expect(withoutComments(s.text).match(AMERICAN), s.name).toBeNull();
  });

  describe("CS44: each check shown red", () => {
    it("CS44: the call's check, for each thing the fixture or the route would take differently", async () => {
      const real = { name: "Harbour thefts", dataset_ids: [QUAY], domains: [] };
      expect(bodyProblems([real], real)).toEqual([]);
      for (const planted of [{ ...real, new_dataset_name: "Harbour" }, { ...real, dataset_ids: [] }, { ...real, name: " Harbour thefts " }, { ...real, domains: [DOMAIN_PACKS[0]?.label] }]) {
        expect(bodyProblems([planted], real), JSON.stringify(planted)).not.toEqual([]);
      }
      expect(bodyProblems([real, real], real)).not.toEqual([]);
    });

    it("CS44: the refused form's checks, for no summary, a sentence against nothing, words lost", async () => {
      const w = await world();
      const { res, pairs } = await submit(w, { type: { [SAID.caseName]: "Kept" } });
      expect(errorProblems(res.text, SAID.chooseDataset)).toEqual([]);
      expect(errorProblems(res.text.replace('<div class="govuk-error-summary">', "<div>"), SAID.chooseDataset)).not.toEqual([]);
      expect(errorProblems(res.text.replace('href="#dataset-1"', 'href="#nowhere"'), SAID.chooseDataset)).not.toEqual([]);
      expect(errorProblems(res.text.replace(/ dataset-error"/, '"'), SAID.chooseDataset)).not.toEqual([]);
      expect(keptProblems(res.text.replace('value="Kept"', 'value=""'), pairs)).not.toEqual([]);
    });

    it("CS44: the page's checks, for a new dataset offered, a form with no dataset, a radio without its unit, an id, a script", async () => {
      const w = await world();
      const page = await getAs(w, FORM);
      expect(stopProblems(page.text)).toEqual([]);
      const planted = page.text.replace('<div class="govuk-radios">', '<div class="govuk-radios"><div class="govuk-radios__item"><input class="govuk-radios__input" id="data-new" name="data" type="radio" value="new"> <label class="govuk-label govuk-radios__label" for="data-new">Make a new dataset</label></div>');
      expect(stopProblems(planted)).not.toEqual([]);
      const none = await getAs(await world({ datasets: [] }), FORM);
      expect(noDatasetProblems(none.text)).toEqual([]);
      expect(noDatasetProblems(page.text)).not.toEqual([]);
      expect(idProblems(page.text.replace("</h1>", `</h1>${QUAY}`))).not.toEqual([]);
      expect(scriptsOffProblems(page.text.replace("</h1>", "</h1><script>x()</script>"))).not.toEqual([]);
      expect(bannerProblems('<main><div role="alert" aria-labelledby="cases-banner-title"><h2 id="cases-banner-title">Success</h2><div><p>Case made.</p><p><a href="/studio">Open Load data</a></p></div></div></main>')).not.toEqual([]);
    });

    it("CS44: the fixture Conduit refuses a new case as the route does: a dataset never made, one id of the unit, nothing made on a refusal", async () => {
      const w = await world();
      const before = size(w.conduit);
      const post = (body: unknown) =>
        fetch(`${w.conduit.url}/v1/investigations`, { method: "POST", headers: { Authorization: `Bearer ${w.reader.token}`, "Content-Type": "application/json" }, body: JSON.stringify(body) });
      for (const body of [{ new_dataset_name: "Made" }, { dataset_ids: [QUAY], new_dataset_name: "Also" }, { dataset_ids: [] }, { dataset_ids: [QUAY, GATE] }, { dataset_ids: [ELSEWHERE] }, { dataset_ids: [DRAWN] }, {}]) {
        const res = await post(body);
        expect(res.status, JSON.stringify(body)).toBe(422);
        expect(await res.json()).toEqual(DATASET_REFUSED);
      }
      expect(madeNothingProblems(w.conduit, before)).toEqual([]);
      expect((await post({ dataset_ids: [QUAY] })).status).toBe(201);
    });
  });
});
