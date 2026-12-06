/**
 * Changing what a case reads, as a scripts-off form on the case's settings page, on the GOV.UK tree (slice GR1f3; ADR-099 Amendments 6
 * and 12; ADR-145 Amendment 4 decision 2; ADR-126 Amendment 2; ADR-152 decisions 1, 5, 6 and 12; FUNCTIONS row `cases-and-views`;
 * scenario CS's rows CS74 to CS85 of `spec/08_ACCEPTANCE_SCENARIOS.md`, written first). Every question of GR1f3's draft (a), on the
 * owner's standing word (D274). `tests/glass_trees/test_govuk_cases_scenario.py` holds the scenario and this file in step.
 *
 * The proof is the real service started for the GOV.UK tree, the real page list and a fixture Conduit that refuses what the real
 * `PUT /v1/investigations/{id}/datasets` refuses, in its order (`casesConduit.ts`): the right before the case's gate, the Author level,
 * the body, the home case before the dataset, then exactly one dataset of the Author's unit that is a source or a composite.
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - a second field sent, the token passed on, no 303, the banner from the posted id, the banner said twice    -> CS74
 *  - the radios sorted, an id out of a label or in words, a typed field, the current one not checked           -> CS75
 *  - no choice or two sent                                                                                      -> CS76
 *  - the home case's refusal in the Conduit's words                                                             -> CS77
 *  - the dataset refusal said as could not be read, or in the Conduit's words                                   -> CS78
 *  - a domains field, or `domains` sent                                                                         -> CS79
 *  - the form offered on the right alone, on the level alone, or when the rights are unknown                    -> CS80
 *  - a change carried out without the anti-forgery token                                                        -> CS81
 *  - a fixture that checks the dataset before the home case, or grants what the route refuses                   -> CS82
 *  - a second datasets read, one read when no change is offered, a failure drawn as a form                      -> CS83
 *  - a radio with no label, no legend, a script, a stop out of order                                            -> CS84
 * Every planted fault is the real page with one thing changed, run through the same function that finds nothing in the real one (CS85).
 */
import type { Express } from "express";
import { afterEach, describe, expect, it } from "vitest";
import { FROM_THE_DATASET, datasetLabel } from "@ospreyflow/glass-shared";

import { createApp } from "../../server/app.js";
import type { IdentityProvider } from "../../server/identity.js";
import { PAGES } from "../../server/pageList.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import { DATASETS_CHANGE_FIELDS, SETTINGS_WORDS, changeBody } from "../../server/views/caseSettingsWords.js";
import { refusalWords } from "../../server/views/studioWords.js";
import { testClock } from "../support/clock.js";
import { cookieFrom, csrfFromPage, request } from "../support/http.js";
import { generateSecret } from "../support/secret.js";
import { FRAME_READS } from "../support/frameRead.js";
import { bearer, textOf } from "../support/studioWorld.js";
import { DATASET_REFUSED, NOT_FOUND_CASE, byRole, casesConduit, datasetOf, rightRefusal } from "./casesConduit.js";
import type { Case, CasesConduit, CasesConduitOptions, Reader, UnitDataset } from "./casesConduit.js";
import { withoutCaseBar } from "../support/caseBar.js";

const PATH = "/cases";
const NOWHERE = "/nothing-is-served-here";
const pageOf = (id: string): string => `${PATH}?case=${encodeURIComponent(id)}`;
const settingsOf = (id: string): string => `${pageOf(id)}&settings=1`;

// ------------------------------------------------------------------------------------------------ the world (synthetic throughout)

const conduits: CasesConduit[] = [];
afterEach(async () => {
  while (conduits.length > 0) await conduits.pop()?.stop();
});

const UNIT = "harbour-unit";
const ULID = "01JD3QZ8M5X7K2P4N6R8T0V9WB";

const DATASETS: UnitDataset[] = [
  { id: "ds-quay", name: "Quay ledger", owning_unit: UNIT },
  { id: ULID, name: "Port composite", owning_unit: UNIT, kind: "composite", members: ["ds-member-a", "ds-member-b", "ds-member-c"] },
  { id: "ds-logs", name: "Harbour logs 2026", owning_unit: UNIT },
  { id: "ds-home", name: "Home ledger", owning_unit: UNIT },
  { id: "ds-drawn", name: "Drawn sketch", owning_unit: UNIT, kind: "drawn" },
  { id: "ds-other", name: "Other unit's ledger", owning_unit: "other-unit" },
];

const blankBrief = { priority: "", requirements: [] };
const CASES: Case[] = [
  { id: "c-harbour", name: "Wharf watch", created_at: "2026-08-01T09:05:00Z", created_by: "acct-author", owning_unit: UNIT, domains: ["fibo"], datasets: [{ id: "ds-quay", name: "Quay ledger" }], brief: blankBrief },
  { id: "c-home", name: "Home case", created_at: "2026-08-02T09:05:00Z", created_by: "acct-author", owning_unit: UNIT, domains: [], datasets: [{ id: "ds-home", name: "Home ledger" }], brief: blankBrief, home_of: "ds-home" },
  // R90: a case the reader holds no level on is another unit's (a same-unit case is the reader's role's level).
  { id: "c-unshared", name: "Unshared case", created_at: "2026-10-06T09:00:00Z", created_by: "acct-zed", owning_unit: "third-unit", domains: [], datasets: [], brief: blankBrief },
  { id: "c-elsewhere", name: "Elsewhere case", created_at: "2026-10-05T09:00:00Z", created_by: "acct-zed", owning_unit: "other-unit", domains: [], datasets: [], brief: blankBrief },
];

type Who = "author" | "editor" | "authorNoShare";
const READERS: Record<Who, Omit<Reader, "token">> = {
  author: { unit: UNIT, rights: ["investigate", "work_cases"], levels: { "c-harbour": "author", "c-home": "author" }, account: "acct-author" },
  editor: { unit: UNIT, rights: ["investigate", "work_cases"], levels: { "c-harbour": "editor" }, account: "acct-zed" },
  authorNoShare: { unit: UNIT, rights: ["investigate"], levels: { "c-harbour": "author" }, account: "acct-anon" },
};

/** The radios' labels the author is offered, in the order `GET /v1/datasets` sends them (the unit's sources and composites, by name). */
const OFFERED = ["Harbour logs 2026 · ds-logs", "Home ledger · ds-home", `${datasetLabel(ULID, "Port composite")}, a composite of 3 datasets`, "Quay ledger · ds-quay"];
const OFFERED_IDS = ["ds-logs", "ds-home", ULID, "ds-quay"];

interface Session {
  cookie: string;
  csrf: string;
  token: string;
}

interface World {
  app: Express;
  conduit: CasesConduit;
  as(who: Who): Promise<Session>;
}

async function world(answers: Partial<Omit<CasesConduitOptions, "readers">> = {}, conduitUrl?: string): Promise<World> {
  const readers: Reader[] = [];
  const tokens = new Map<Who, string>();
  for (const who of Object.keys(READERS) as Who[]) {
    const token = bearer();
    tokens.set(who, token);
    readers.push({ token, ...READERS[who], levels: { ...READERS[who].levels } });
  }
  const conduit = await casesConduit(byRole({ readers, cases: CASES, datasets: DATASETS, ...answers }));
  conduits.push(conduit);
  let next = "";
  const provider: IdentityProvider = {
    async signIn() {
      return { subject: `sub-${next.slice(-6)}`, displayName: "Alex Example", accessToken: next, refreshToken: `refresh-${next}`, idpSessionExpiresAt: Date.now() + 10 * 3600 * 1000 };
    },
  };
  const app = createApp({
    store: new MemorySessionStore({ clock: testClock() }),
    identityProvider: provider,
    sessionSecret: generateSecret(48),
    pages: PAGES,
    tree: "govuk",
    forward: { conduitUrl: conduitUrl ?? conduit.url, bodyMaxBytes: 1024, uploadMaxBytes: 1024, upstreamTimeoutSeconds: 2 },
  });
  const as = async (who: Who): Promise<Session> => {
    next = tokens.get(who) as string;
    const res = await request(app).get("/session/sign-in");
    if (res.status !== 302) throw new Error(`sign-in answered ${res.status}`);
    const cookie = cookieFrom(res);
    const home = await request(app).get("/").set("Cookie", cookie);
    conduit.calls.splice(0);
    return { cookie, csrf: csrfFromPage(home.text), token: next };
  };
  return { app, conduit, as };
}

const getAs = (w: World, s: Session, path: string) => request(w.app).get(path).set("Cookie", s.cookie);
/** The change's form posted as the browser posts it: url-encoded, with the anti-forgery token unless told otherwise. */
const postAs = (w: World, s: Session, fields: Record<string, string | string[]>, csrf: string | null = s.csrf) =>
  request(w.app)
    .post(PATH)
    .set("Cookie", s.cookie)
    .type("form")
    .send(csrf === null ? fields : { _csrf: csrf, ...fields });
const changeOf = (dataset: string | string[] | undefined, id = "c-harbour"): Record<string, string | string[]> => ({ action: "datasets", case: id, ...(dataset === undefined ? {} : { dataset }) });
const calls = (c: CasesConduit): string[] => c.calls.map((call) => `${call.method} ${call.url}`);
const writes = (c: CasesConduit): string[] => calls(c).filter((call) => !call.startsWith("GET "));
const FIVE = (id: string): string[] => [`GET /v1/investigations/${id}`, "GET /v1/investigations", `GET /v1/investigations/${id}/datasets`, `GET /v1/investigations/${id}/access`, `GET /v1/investigations/${id}/access/history`, "GET /v1/me/rights"];

// ------------------------------------------------------------------------------------------------ reading a page

// The case bar is the frame's, as the sign-out is (0.7.5 batch 8): this page's own checks are of its own content.
const strip = (html: string): string => withoutCaseBar(html).replace(/<!--[\s\S]*?-->/g, "");
const tidy = (text: string): string => text.replace(/\s+/g, " ").replace(/ ([:,.])/g, "$1").trim();
const attr = (tag: string, name: string): string | undefined => new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1];
const withoutNonce = (html: string): string => html.replace(/nonce="[^"]*"/g, 'nonce="N"');
const unescape = (s: string): string => s.replace(/&amp;/g, "&").replace(/&#39;/g, "'").replace(/&quot;/g, '"');

function mainOf(html: string): string {
  const found = /<main\b[^>]*>([\s\S]*?)<\/main>/.exec(strip(html));
  return found ? (found[1] as string) : "";
}
const mainText = (html: string): string => unescape(textOf(mainOf(html)));
const headings = (html: string): { level: number; text: string }[] =>
  [...strip(html).matchAll(/<h([1-6])\b([^>]*)>([\s\S]*?)<\/h\1>/g)].map((m) => ({ level: Number(m[1]), text: unescape(textOf(m[3] as string)).trim() }));

interface Form {
  method: string;
  action: string;
  hidden: Record<string, string>;
  radios: { id: string; name: string; value: string; checked: boolean; label: string }[];
  typed: number;
  button: string;
  legend: string;
  says: string;
}

/** The forms of a page's main landmark, the change's parts read out of each. */
function formsOf(html: string): Form[] {
  const main = mainOf(html);
  return [...main.matchAll(/<form\b([^>]*)>([\s\S]*?)<\/form>/g)].map((f) => {
    const inner = f[2] as string;
    const hidden: Record<string, string> = {};
    const radios: Form["radios"] = [];
    let typed = 0;
    for (const input of inner.matchAll(/<input\b([^>]*)>/g)) {
      const a = input[1] as string;
      const type = attr(a, "type") ?? "text";
      if (type === "hidden") hidden[attr(a, "name") ?? ""] = unescape(attr(a, "value") ?? "");
      else if (type === "radio") {
        const id = attr(a, "id") ?? "";
        const label = new RegExp(`<label\\b[^>]*\\sfor="${id}"[^>]*>([\\s\\S]*?)<\\/label>`).exec(inner)?.[1];
        radios.push({ id, name: attr(a, "name") ?? "", value: unescape(attr(a, "value") ?? ""), checked: /\schecked\b/.test(a), label: label === undefined ? "" : tidy(unescape(textOf(label))) });
      } else typed += 1;
    }
    typed += [...inner.matchAll(/<(select|textarea)\b/g)].length;
    const button = /<button\b[^>]*>([\s\S]*?)<\/button>/.exec(inner);
    const legend = /<legend\b[^>]*>([\s\S]*?)<\/legend>/.exec(inner);
    const said = /<(?:p|div) id="dataset-hint"[^>]*>([\s\S]*?)<\/(?:p|div)>/.exec(inner);
    return {
      method: attr(f[1] as string, "method") ?? "",
      action: attr(f[1] as string, "action") ?? "",
      hidden,
      radios,
      typed,
      button: tidy(unescape(textOf(button?.[1] ?? ""))),
      legend: tidy(unescape(textOf(legend?.[1] ?? ""))),
      says: tidy(unescape(textOf(said?.[1] ?? ""))),
    };
  });
}

/** The page's error summary: its heading and each problem's words and link, in order; `undefined` when there is none. */
function summaryOf(html: string): { title: string; problems: { text: string; href: string | undefined }[] } | undefined {
  const found = /<div role="alert"[^>]*>([\s\S]*?)<\/div>/.exec(mainOf(html));
  if (!found) return undefined;
  const inner = found[1] as string;
  return {
    title: tidy(unescape(textOf(/<h2\b[^>]*>([\s\S]*?)<\/h2>/.exec(inner)?.[1] ?? ""))),
    problems: [...inner.matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/g)].map((m) => ({ text: tidy(unescape(textOf(m[1] as string))), href: attr(/<a\b([^>]*)>/.exec(m[1] as string)?.[1] ?? "", "href") })),
  };
}

const statusOf = (html: string): string | undefined => {
  const found = /<p role="status"[^>]*>([\s\S]*?)<\/p>/.exec(mainOf(html));
  return found ? tidy(unescape(textOf(found[1] as string))) : undefined;
};

/** What the case reads (R90's Case settings): the summary's "Reads dataset" row, each dataset its label. */
const readsOf = (html: string): string[] => {
  const row = /<dt class="govuk-summary-list__key">\s*Reads dataset\s*<\/dt>\s*<dd class="govuk-summary-list__value">([\s\S]*?)<\/dd>/.exec(mainOf(html))?.[1];
  if (row === undefined) return [];
  const text = tidy(unescape(textOf(row)));
  return text === SETTINGS_WORDS.noDatasets ? [] : text.split(", ");
};

// ------------------------------------------------------------------------------------------------ the checks, each returning what is wrong

/** The change's form, as the Author is offered it: its address, hidden fields, radios in order with labels and one checked, nothing typed. */
function formProblems(html: string, caseId: string, labels: string[], values: string[], checked: string): string[] {
  const forms = formsOf(html);
  if (forms.length !== 1) return [`the page has ${forms.length} forms, not the change's one`];
  const f = forms[0] as Form;
  const found: string[] = [];
  if (f.method !== "post" || f.action !== PATH) found.push(`the form posts ${f.method} to ${f.action}`);
  if (JSON.stringify(Object.keys(f.hidden).sort()) !== JSON.stringify(["_csrf", "action", "case"]) || f.hidden["action"] !== "datasets" || f.hidden["case"] !== caseId) found.push(`the form's hidden fields are ${JSON.stringify(f.hidden)}`);
  if (f.typed > 0) found.push(`the form has ${f.typed} typed field(s)`);
  if (JSON.stringify(f.radios.map((r) => r.label)) !== JSON.stringify(labels)) found.push(`the radios say ${JSON.stringify(f.radios.map((r) => r.label))}`);
  if (JSON.stringify(f.radios.map((r) => r.value)) !== JSON.stringify(values)) found.push(`the radios' values are ${JSON.stringify(f.radios.map((r) => r.value))}`);
  if (f.radios.some((r) => r.name !== "dataset")) found.push("a radio is not named dataset");
  const on = f.radios.filter((r) => r.checked).map((r) => r.value);
  if (JSON.stringify(on) !== JSON.stringify([checked])) found.push(`the radios checked are ${JSON.stringify(on)}, not ${checked}`);
  if (f.radios.some((r, i) => r.id !== (i === 0 ? "dataset" : `dataset-${i + 1}`))) found.push("a radio's id is not its place in the list");
  if (f.legend !== SETTINGS_WORDS.chooseLegend) found.push(`the legend is ${JSON.stringify(f.legend)}`);
  if (f.says !== SETTINGS_WORDS.changeSays) found.push(`the form says ${JSON.stringify(f.says)}`);
  if (f.button !== SETTINGS_WORDS.changeButton) found.push(`the button says ${JSON.stringify(f.button)}`);
  return found;
}

/** The ids are in a radio's value alone: nowhere else in the page's main landmark. */
function idProblems(html: string, ids: string[]): string[] {
  const main = mainOf(html).replace(/\svalue="[^"]*"/g, "");
  return ids.filter((id) => id.length > 12 && main.includes(id)).map((id) => `the id ${id} is on the page outside a radio's value`);
}

/** A problem said in the error summary and beside the choice (for a choice's problem), the title prefixed, the choice kept. */
function problemProblems(html: string, text: string, linked: boolean): string[] {
  const found: string[] = [];
  const summary = summaryOf(html);
  if (summary === undefined) return [`no error summary says ${JSON.stringify(text)}`];
  if (summary.title !== SETTINGS_WORDS.problem) found.push(`the summary is headed ${JSON.stringify(summary.title)}`);
  if (JSON.stringify(summary.problems.map((p) => p.text)) !== JSON.stringify([text])) found.push(`the summary says ${JSON.stringify(summary.problems)}`);
  if (linked && summary.problems[0]?.href !== "#dataset") found.push("the summary's problem does not link to the first radio");
  if (linked && !/<p id="dataset-error"[^>]*>[\s\S]*?<\/p>/.test(mainOf(html))) found.push("the problem is not said beside the choice");
  if (!/<title>Error: /.test(html)) found.push("the title does not say Error:");
  return found;
}

/** Every thing in a page that needs a script, an inline rule or a tab stop out of order; every field with its label and in a fieldset. */
function pageProblems(html: string): string[] {
  const page = strip(html);
  const found: string[] = [];
  for (const s of page.matchAll(/<script\b([^>]*)>/g)) if (attr(s[1] as string, "type") !== "application/json") found.push("a script element that is not a data block");
  if (/\son[a-z]+\s*=/i.test(page)) found.push("an event-handler attribute");
  if (/\sstyle\s*=/i.test(page)) found.push("an inline style attribute");
  for (const t of page.matchAll(/\stabindex="(-?\d+)"/g)) if (Number(t[1]) > 0) found.push(`a tab stop of ${t[1] as string}`);
  for (const input of mainOf(page).matchAll(/<input\b([^>]*)>/g)) {
    if (/\stype="hidden"/.test(input[1] as string)) continue;
    const id = attr(input[1] as string, "id");
    if (id === undefined || !new RegExp(`<label\\b[^>]*\\sfor="${id}"`).test(page)) found.push(`a field with no label: <input${input[1] as string}>`);
  }
  if (/type="radio"/.test(page) && !/<fieldset\b[\s\S]*?<legend\b[\s\S]*?type="radio"[\s\S]*?<\/fieldset>/.test(page)) found.push("the radios are not in a fieldset with a legend");
  const h = headings(mainOf(page));
  h.forEach((x, i) => {
    const before = h[i - 1]?.level ?? 0;
    if (x.level > before + 1) found.push(`the heading ${JSON.stringify(x.text)} skips a level`);
  });
  return found;
}

const refusalProblems = (refused: { status: number; text: string }, unknown: { status: number; text: string }): string[] =>
  refused.status === unknown.status && withoutNonce(refused.text) === withoutNonce(unknown.text) ? [] : [`the refusal (${refused.status}) is not the page of a path nothing serves`];

// ------------------------------------------------------------------------------------------------ the cases

describe("changing what a case reads on the GOV.UK tree (GR1f3)", () => {
  it("CS74: one PUT of exactly the chosen id, a 303 to the settings page, and the route's name said once", async () => {
    const w = await world();
    const s = await w.as("author");
    const res = await postAs(w, s, changeOf("ds-logs"));
    expect(res.status).toBe(303);
    expect(res.headers["location"]).toBe(settingsOf("c-harbour"));
    expect(calls(w.conduit)).toEqual(["PUT /v1/investigations/c-harbour/datasets"]);
    const sent = w.conduit.calls[0] as { body: string; headers: Record<string, unknown> };
    expect(JSON.parse(sent.body)).toEqual({ dataset_ids: ["ds-logs"] });
    expect(Object.keys(JSON.parse(sent.body))).toEqual([...DATASETS_CHANGE_FIELDS]);
    expect(changeBody("ds-logs")).toEqual({ dataset_ids: ["ds-logs"] });
    expect(sent.body).not.toContain(s.csrf);
    expect(sent.headers["authorization"]).toBe(`Bearer ${s.token}`);
    const after = await getAs(w, s, settingsOf("c-harbour"));
    expect(statusOf(after.text)).toBe(SETTINGS_WORDS.nowReads("Harbour logs 2026"));
    expect(readsOf(after.text)).toEqual(["Harbour logs 2026 · ds-logs"]);
    // Said once.
    expect(statusOf((await getAs(w, s, settingsOf("c-harbour"))).text)).toBeUndefined();
    // The name is the route's answer's, never the posted id's: an answer naming another dataset is what the page says.
    const w2 = await world({ change_answer: { status: 200, body: [datasetOf({ id: "ds-logs", name: "As the route says", owning_unit: UNIT })] } });
    const s2 = await w2.as("author");
    await postAs(w2, s2, changeOf("ds-logs"));
    expect(statusOf((await getAs(w2, s2, settingsOf("c-harbour"))).text)).toBe(SETTINGS_WORDS.nowReads("As the route says"));
    // An answer the page cannot read: the change was made, and the page says so without a name.
    const w3 = await world({ change_answer: { status: 200, body: { unexpected: true } } });
    const s3 = await w3.as("author");
    expect((await postAs(w3, s3, changeOf("ds-logs"))).status).toBe(303);
    expect(statusOf((await getAs(w3, s3, settingsOf("c-harbour"))).text)).toBe(SETTINGS_WORDS.changed);
    // The banner is for its own case's page alone.
    const w4 = await world();
    const s4 = await w4.as("author");
    await postAs(w4, s4, changeOf("ds-logs"));
    expect(statusOf((await getAs(w4, s4, settingsOf("c-home"))).text)).toBeUndefined();
  });

  it("CS75: one radio for each dataset sent, in its order, by datasetLabel, the current one checked, the id in a value alone", async () => {
    const w = await world();
    const s = await w.as("author");
    const res = await getAs(w, s, settingsOf("c-harbour"));
    expect(res.status).toBe(200);
    expect(formProblems(res.text, "c-harbour", OFFERED, OFFERED_IDS, "ds-quay")).toEqual([]);
    expect(idProblems(res.text, OFFERED_IDS)).toEqual([]);
    // Any order the route sends is kept: here the reverse of the store's.
    const reversed = [...OFFERED_IDS].reverse().map((id) => datasetOf(DATASETS.find((d) => d.id === id) as UnitDataset));
    const w2 = await world({ datasets_answer: { status: 200, body: reversed } });
    const again = await getAs(w2, await w2.as("author"), settingsOf("c-harbour"));
    expect(formProblems(again.text, "c-harbour", [...OFFERED].reverse(), [...OFFERED_IDS].reverse(), "ds-quay")).toEqual([]);
    // No dataset to choose: said, and no form.
    const w3 = await world({ datasets_answer: { status: 200, body: [] } });
    const none = await getAs(w3, await w3.as("author"), settingsOf("c-harbour"));
    expect(formsOf(none.text)).toEqual([]);
    expect(mainText(none.text)).toContain(SETTINGS_WORDS.noneToChoose);
  });

  it("CS76: no choice, an empty one, or two: Choose one dataset., the page again (422), and nothing sent", async () => {
    const w = await world();
    const s = await w.as("author");
    for (const dataset of [undefined, "", ["ds-logs", "ds-quay"]]) {
      w.conduit.calls.splice(0);
      const res = await postAs(w, s, changeOf(dataset));
      const said = JSON.stringify(dataset);
      expect(res.status, said).toBe(422);
      expect(writes(w.conduit), said).toEqual([]);
      expect(problemProblems(res.text, SETTINGS_WORDS.chooseOne, true), said).toEqual([]);
      expect(formsOf(res.text), said).toHaveLength(1);
    }
  });

  it("CS77: the home case's 409 is said in the page's words, nothing changed, the choice kept", async () => {
    const w = await world();
    const s = await w.as("author");
    const res = await postAs(w, s, changeOf("ds-quay", "c-home"));
    expect(res.status).toBe(409);
    expect(writes(w.conduit)).toEqual(["PUT /v1/investigations/c-home/datasets"]);
    expect(problemProblems(res.text, SETTINGS_WORDS.homeCase, false)).toEqual([]);
    expect(mainText(res.text)).not.toContain("holds the dataset's reports");
    expect(mainText(res.text)).not.toContain("home_case_kept");
    expect(formsOf(res.text)[0]?.radios.filter((r) => r.checked).map((r) => r.value)).toEqual(["ds-quay"]);
    expect(readsOf(res.text)).toEqual(["Home ledger · ds-home"]);
  });

  it("CS78: the dataset refusal and any refusal the page did not foresee are said in its words, never as could not be read", async () => {
    const w = await world();
    const s = await w.as("author");
    for (const id of ["ds-other", "ds-drawn", "ds-nothing"]) {
      const res = await postAs(w, s, changeOf(id));
      expect(res.status, id).toBe(422);
      expect(problemProblems(res.text, SETTINGS_WORDS.refusedDataset, true), id).toEqual([]);
      expect(mainText(res.text), id).not.toContain("dataset_refused");
      expect(mainText(res.text), id).not.toContain(SETTINGS_WORDS.unreadable);
    }
    for (const answer of [
      { status: 409, body: { detail: { error: "something_new", message: "a sentence of the Conduit's own" } } },
      { status: 422, body: { detail: [{ type: "list_type", loc: ["body", "dataset_ids"], msg: "a sentence of the Conduit's own" }] } },
      { status: 400, body: { detail: "a sentence of the Conduit's own" } },
    ]) {
      const wf = await world({ change_answer: answer });
      const res = await postAs(wf, await wf.as("author"), changeOf("ds-logs"));
      expect(res.status, JSON.stringify(answer)).toBe(answer.status);
      expect(problemProblems(res.text, SETTINGS_WORDS.nothingChanged, false), JSON.stringify(answer)).toEqual([]);
      expect(mainText(res.text)).not.toContain("a sentence of the Conduit's own");
    }
  });

  it("CS79: the domain models are never offered here, nor said (the prototype's screen: the case's About page says them); no call carries domains", async () => {
    const w = await world();
    const s = await w.as("author");
    const res = await getAs(w, s, settingsOf("c-harbour"));
    expect(mainText(res.text)).not.toContain(SETTINGS_WORDS.domainsFrom);
    expect(mainOf(res.text)).not.toMatch(/name="domains?"|value="(fibo|niem|stix)"/);
    for (const form of formsOf(res.text)) expect(Object.keys(form.hidden)).not.toContain("domains");
    await postAs(w, s, { ...changeOf("ds-logs"), domains: "stix" });
    for (const call of w.conduit.calls) expect(call.body).not.toContain("domains");
  });

  it("CS80: the form is offered to the Author holding work_cases alone; anyone else's hand post is said, or is the 404 page", async () => {
    const w = await world();
    for (const who of ["editor", "authorNoShare"] as const) {
      const s = await w.as(who);
      const page = await getAs(w, s, settingsOf("c-harbour"));
      expect(page.status, who).toBe(200);
      expect(formsOf(page.text), who).toEqual([]);
      w.conduit.calls.splice(0);
      const res = await postAs(w, s, changeOf("ds-logs"));
      expect(res.status, who).toBe(403);
      expect(problemProblems(res.text, SETTINGS_WORDS.onlyAuthor, false), who).toEqual([]);
      expect(formsOf(res.text), who).toEqual([]);
      expect(mainText(res.text)).not.toContain("right_required");
    }
    // Rights that cannot be read offer nothing, and the page says so.
    for (const answers of [{ rights_answer: { status: 500, body: "boom" } }, { rights_no_answer: true }, { rights_answer: { status: 200, body: { roles: [] } } }]) {
      const wr = await world(answers);
      const res = await getAs(wr, await wr.as("author"), settingsOf("c-harbour"));
      expect(res.status, JSON.stringify(answers)).toBe(200);
      expect(formsOf(res.text)).toEqual([]);
      expect(mainText(res.text)).toContain(SETTINGS_WORDS.rightsUnread);
      expect(calls(wr.conduit)).not.toContain("GET /v1/datasets");
    }
    // No level, another unit, no such case: the 404 page after the case's own read.
    const s = await w.as("author");
    const unknown = await getAs(w, s, NOWHERE);
    for (const id of ["c-unshared", "c-elsewhere", "c-nothing"]) {
      const res = await postAs(w, s, changeOf("ds-logs", id));
      expect(refusalProblems(res, unknown), id).toEqual([]);
    }
    // A form that is not the change's: an action or a case repeated, a case holding a slash: the 404 page, nothing asked.
    for (const fields of [{ action: ["datasets", "datasets"], case: "c-harbour", dataset: "ds-logs" }, { action: "datasets", case: ["c-harbour", "c-home"], dataset: "ds-logs" }, { action: "datasets", case: "c-harbour/brief", dataset: "ds-logs" }, { action: "datasets", dataset: "ds-logs" }] as Record<string, string | string[]>[]) {
      w.conduit.calls.splice(0);
      const res = await postAs(w, s, fields);
      expect(refusalProblems(res, unknown), JSON.stringify(fields)).toEqual([]);
      expect(calls(w.conduit), JSON.stringify(fields)).toEqual([]);
    }
  });

  it("CS81: the change without the anti-forgery token, with an empty one or a wrong one, is refused and asks nothing", async () => {
    const w = await world();
    const s = await w.as("author");
    for (const csrf of [null, "", "not-the-token"]) {
      w.conduit.calls.splice(0);
      const res = await postAs(w, s, changeOf("ds-logs"), csrf);
      expect(res.status, String(csrf)).toBe(403);
      expect(calls(w.conduit), String(csrf)).toEqual([]);
    }
  });

  it("CS82: the fixture refuses as the route does, in its order, and keeps the change", async () => {
    const readers: Reader[] = (Object.keys(READERS) as Who[]).map((who) => ({ token: `token-${who}`, ...READERS[who] }));
    const c = await casesConduit(byRole({ readers, cases: CASES, datasets: DATASETS }));
    conduits.push(c);
    const put = async (id: string, token: string | undefined, body: unknown): Promise<{ status: number; body: unknown }> => {
      const res = await fetch(`${c.url}/v1/investigations/${id}/datasets`, { method: "PUT", headers: { "Content-Type": "application/json", ...(token === undefined ? {} : { Authorization: `Bearer ${token}` }) }, body: JSON.stringify(body) });
      return { status: res.status, body: await res.json() };
    };
    expect((await fetch(`${c.url}/v1/investigations/c-harbour/datasets`, { method: "POST" })).status).toBe(405);
    expect((await put("c-harbour", undefined, { dataset_ids: ["ds-logs"] })).status).toBe(401);
    // The right before the case's gate: refused for a case that does not exist as for one that does.
    expect(await put("c-nothing", "token-authorNoShare", { dataset_ids: ["ds-logs"] })).toEqual({ status: 403, body: rightRefusal("work_cases") });
    expect(await put("c-harbour", "token-authorNoShare", { dataset_ids: ["ds-logs"] })).toEqual({ status: 403, body: rightRefusal("work_cases") });
    expect(await put("c-unshared", "token-author", { dataset_ids: ["ds-logs"] })).toEqual({ status: 404, body: NOT_FOUND_CASE });
    expect(await put("c-elsewhere", "token-author", { dataset_ids: ["ds-logs"] })).toEqual({ status: 404, body: NOT_FOUND_CASE });
    expect((await put("c-harbour", "token-editor", { dataset_ids: ["ds-logs"] })).status).toBe(403);
    // The body before the home case; the home case before the dataset.
    expect((await put("c-home", "token-author", { dataset_ids: [] })).status).toBe(422);
    expect((await put("c-home", "token-author", { dataset_ids: ["ds-other"] })).body).toEqual({ detail: { error: "home_case_kept", message: expect.any(String) } });
    expect((await put("c-home", "token-author", { dataset_ids: ["ds-home"] })).status).toBe(200);
    // Exactly one dataset of the Author's unit, a source or a composite; repeats folded.
    for (const ids of [["ds-logs", "ds-quay"], ["ds-other"], ["ds-drawn"], ["ds-nothing"]]) expect(await put("c-harbour", "token-author", { dataset_ids: ids }), JSON.stringify(ids)).toEqual({ status: 422, body: DATASET_REFUSED });
    const done = await put("c-harbour", "token-author", { dataset_ids: [ULID, ULID] });
    expect(done.status).toBe(200);
    expect((done.body as { id: string; kind: string }[]).map((d) => [d.id, d.kind])).toEqual([[ULID, "composite"]]);
    // The store keeps it, and the test's own cases are untouched.
    expect(c.cases.find((x) => x.id === "c-harbour")?.datasets.map((d) => d.id)).toEqual([ULID]);
    expect(CASES[0]?.datasets.map((d) => d.id)).toEqual(["ds-quay"]);
  });

  it("CS83: the settings page asks the rights once, then GET /v1/datasets once only when the change is offered; failures are said", async () => {
    const w = await world();
    const author = await w.as("author");
    await getAs(w, author, settingsOf("c-harbour"));
    expect(calls(w.conduit)).toEqual([...FIVE("c-harbour"), "GET /v1/datasets", ...FRAME_READS]);
    const editor = await w.as("editor");
    await getAs(w, editor, settingsOf("c-harbour"));
    expect(calls(w.conduit)).toEqual([...FIVE("c-harbour"), ...FRAME_READS]);
    // A failed or unreadable datasets read: could not be read, with no form.
    for (const answers of [{ datasets_answer: { status: 500, body: "boom" } }, { datasets_no_answer: true }, { datasets_answer: { status: 200, body: [{ id: "ds-logs" }] } }]) {
      const wf = await world(answers);
      const res = await getAs(wf, await wf.as("author"), settingsOf("c-harbour"));
      expect(res.status, JSON.stringify(answers)).toBe(502);
      expect(mainText(res.text)).toContain(SETTINGS_WORDS.unreadable);
      expect(formsOf(res.text)).toEqual([]);
    }
    const ended = unescape(refusalWords(401, undefined, ""));
    for (const answers of [{ datasets_answer: { status: 401, body: { detail: "Not authenticated" } } }, { rights_answer: { status: 401, body: { detail: "Not authenticated" } } }, { change_answer: { status: 401, body: { detail: "Not authenticated" } } }]) {
      const wf = await world(answers);
      const s = await wf.as("author");
      const res = "change_answer" in answers ? await postAs(wf, s, changeOf("ds-logs")) : await getAs(wf, s, settingsOf("c-harbour"));
      expect(res.status, JSON.stringify(answers)).toBe(401);
      expect(mainText(res.text)).toContain(ended);
    }
    // A write that fails or is not answered: nothing has changed, and nothing is claimed done.
    for (const [answers, url] of [[{ change_answer: { status: 500, body: "boom" } }, undefined], [{ change_no_answer: true }, undefined], [{}, "http://127.0.0.1:9"]] as [Partial<CasesConduitOptions>, string | undefined][]) {
      const wf = await world(answers, url);
      const s = await wf.as("author");
      const res = await postAs(wf, s, changeOf("ds-logs"));
      expect(res.status, JSON.stringify(answers)).toBe(502);
      expect(mainText(res.text)).toContain(SETTINGS_WORDS.writeFailed);
      expect(mainText(res.text)).not.toContain("now reads");
    }
  });

  it("CS84: the settings page with the form has no script, handler or inline style, every radio its label in a fieldset, its stops in order", async () => {
    const w = await world();
    const s = await w.as("author");
    const page = await getAs(w, s, settingsOf("c-harbour"));
    expect(pageProblems(page.text)).toEqual([]);
    const refused = await postAs(w, s, changeOf(undefined));
    expect(pageProblems(refused.text)).toEqual([]);
    expect(headings(mainOf(page.text)).map((h) => `${h.level} ${h.text}`)).toEqual([
      // The prototype's screen: the summary under the heading, who can work it, then the history (the change form between, for now).
      `1 ${SETTINGS_WORDS.title}`,
      `2 ${SETTINGS_WORDS.whoHeading}`,
      `2 ${SETTINGS_WORDS.changeHeading}`,
      `2 ${SETTINGS_WORDS.historyHeading}`,
    ]);
  });

  describe("CS85: each check is red against the real page with one thing changed", () => {
    it("CS85: the form, id, problem and page checks fail for a planted fault", async () => {
      const w = await world();
      const s = await w.as("author");
      const real = (await getAs(w, s, settingsOf("c-harbour"))).text;
      const ok = (html: string): string[] => formProblems(html, "c-harbour", OFFERED, OFFERED_IDS, "ds-quay");
      expect(ok(real)).toEqual([]);
      const radios = [...mainOf(real).matchAll(/<div class="govuk-radios__item">[\s\S]*?<\/div>/g)].map((m) => m[0]);
      expect(radios).toHaveLength(4);
      // The run of items as served, from the first item's start to the last's end (GOV.UK's radios put whitespace between them).
      const run = (html: string, items: string[]): string => html.slice(html.indexOf(items[0] as string), html.indexOf(items[items.length - 1] as string) + (items[items.length - 1] as string).length);
      const joined = run(real, radios);
      // The radios reversed; one left out. Sorted by their label: on an answer the route sent in another order than the store's (the
      // store's own order is by name, so a sort could not show itself on it).
      expect(ok(real.replace(joined, [...radios].reverse().join("\n")))).not.toEqual([]);
      const w2 = await world({ datasets_answer: { status: 200, body: [...OFFERED_IDS].reverse().map((id) => datasetOf(DATASETS.find((d) => d.id === id) as UnitDataset)) } });
      const other = (await getAs(w2, await w2.as("author"), settingsOf("c-harbour"))).text;
      const okOther = (html: string): string[] => formProblems(html, "c-harbour", [...OFFERED].reverse(), [...OFFERED_IDS].reverse(), "ds-quay");
      expect(okOther(other)).toEqual([]);
      const otherRadios = [...mainOf(other).matchAll(/<div class="govuk-radios__item">[\s\S]*?<\/div>/g)].map((m) => m[0]);
      const sorted = [...otherRadios].sort((a, b) => (tidy(textOf(a)) < tidy(textOf(b)) ? -1 : 1));
      expect(run(other, otherRadios)).toContain(otherRadios[1] as string);
      expect(okOther(other.replace(run(other, otherRadios), sorted.join("\n")))).not.toEqual([]);
      expect(ok(real.replace(radios[0] as string, ""))).not.toEqual([]);
      // An id out of a label; a typed field; another checked; a domains field; the token's field gone; the sentence gone.
      expect(ok(real.replace("Harbour logs 2026 · ds-logs", "Harbour logs 2026"))).not.toEqual([]);
      expect(ok(real.replace("</fieldset>", '</fieldset><label for="typed">Id</label><input id="typed" name="dataset" type="text">'))).not.toEqual([]);
      expect(ok(real.replace(" checked", "").replace('value="ds-logs"', 'value="ds-logs" checked'))).not.toEqual([]);
      expect(ok(real.replace('<input type="hidden" name="action" value="datasets">', '<input type="hidden" name="action" value="datasets"><input type="hidden" name="domains" value="stix">'))).not.toEqual([]);
      expect(ok(real.replace(SETTINGS_WORDS.changeSays.replace(/'/g, "&#39;"), ""))).not.toEqual([]);
      // The ULID drawn in words.
      expect(idProblems(real, OFFERED_IDS)).toEqual([]);
      expect(idProblems(real.replace("…0V9WB", ULID), OFFERED_IDS)).not.toEqual([]);
      // A problem: in the Conduit's words, unlinked, not beside the choice, no Error: in the title.
      const refused = (await postAs(w, s, changeOf(undefined))).text;
      expect(problemProblems(refused, SETTINGS_WORDS.chooseOne, true)).toEqual([]);
      expect(problemProblems(refused.replace(`>${SETTINGS_WORDS.chooseOne}</a>`, ">dataset_ids: Input should be a valid list</a>"), SETTINGS_WORDS.chooseOne, true)).not.toEqual([]);
      expect(problemProblems(refused.replace('href="#dataset"', 'href="#main"'), SETTINGS_WORDS.chooseOne, true)).not.toEqual([]);
      expect(problemProblems(refused.replace(/<p id="dataset-error"[^>]*>[\s\S]*?<\/p>/, ""), SETTINGS_WORDS.chooseOne, true)).not.toEqual([]);
      expect(problemProblems(refused.replace("<title>Error: ", "<title>"), SETTINGS_WORDS.chooseOne, true)).not.toEqual([]);
      // The page: a script, a handler, a radio with no label, the radios out of their fieldset, a stop out of order.
      expect(pageProblems(real.replace("</main>", '<script src="/x.js"></script></main>'))).not.toEqual([]);
      // The page's own first button (the frame's Search, before the main landmark since FE1, is the frame's).
      expect(pageProblems(real.replace(/(<main\b[\s\S]*?)<button /, '$1<button onclick="x()" '))).not.toEqual([]);
      expect(pageProblems(real.replace(/<label class="govuk-label govuk-radios__label" for="dataset-2">/, '<label class="govuk-label govuk-radios__label">'))).not.toEqual([]);
      expect(pageProblems(real.replace(/<\/?fieldset\b[^>]*>/g, "").replace(/<legend\b[\s\S]*?<\/legend>/, ""))).not.toEqual([]);
      expect(pageProblems(real.replace('<input class="govuk-radios__input"', '<input tabindex="3" class="govuk-radios__input"'))).not.toEqual([]);
      expect(pageProblems(real.replace(/<h2 id="change">([\s\S]*?)<\/h2>/, "<h4 id=\"change\">$1</h4>"))).not.toEqual([]);
    });
  });
});
