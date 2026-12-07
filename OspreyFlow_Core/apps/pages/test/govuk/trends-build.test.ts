/**
 * A trend built on the GOV.UK Trends page (slice GR4d2; ADR-113 decision 1; ADR-126 decision 6; ADR-134 decision 3; rule 8; FUNCTIONS row
 * `reports-trends`; scenario TB's rows from TB17, written first): "New trend" as a form in two steps with no script, every choice from a
 * list the Conduit sent (`GET …/trends/options`), then Preview (`POST …/trends/preview`, drawn at once on the POST: Q2 (a)) and Save trend
 * (`POST …/trends`, then a 303 to the new trend). No expression and no formula: a filter's value is a literal compared for equality.
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - a field offered that not every chosen event type declares                                        -> TB17
 *  - event types, or a sum, offered for an alert trend                                                -> TB18
 *  - a preview sending other than exactly the definition chosen, saving it, or not filling the form again -> TB19
 *  - a save sent twice, or not landing on the new trend                                               -> TB20
 *  - a value, a type count or a filter count out of bounds sent rather than said                      -> TB21
 *  - the route's refusal shown raw                                                                    -> TB22
 *  - a trend past its bound drawn or cut (rule 2)                                                     -> TB23
 *  - one reader's options drawn for another (rule 4)                                                  -> TB24
 *  - one reader's preview drawn for another (rule 3)                                                  -> TB25
 *  - a refusal of the options read answered other than as the unknown path's page                     -> TB26
 *  - the level's refusal of a save said as the unknown path, or raw                                   -> TB27
 *  - a preview or a save without the anti-forgery token taken                                         -> TB28
 *  - a free-text field but the title, the period and a filter's value (rule 8)                        -> TB29
 *  - the row without its route                                                                        -> TB30
 *  - Next, Preview or Save trend not reached by keyboard (rule 13)                                     -> TB31
 *  - a need for a script                                                                              -> TB32
 */
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { afterEach, describe, expect, it } from "vitest";

import { trendFormFields } from "../../server/views/timelineWords.js";

import { PAGES } from "../../server/pageList.js";
import { build } from "../support/build.js";
import { goldenConduit, goldenOf, goldenReaders } from "../support/goldenConduit.js";
import type { GoldenConduit } from "../support/goldenConduit.js";
import { request, signIn } from "../support/http.js";
import { providerFor, textOf } from "../support/studioWorld.js";

const PAGES_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const read = (...parts: string[]): string => readFileSync(join(PAGES_DIR, ...parts), "utf8");

const ROUTE = "trend-routes";
const CASE = "case-estuary";
const PAGE = `/reports/trends?case=${CASE}`;
const NOWHERE = "/nothing-is-served-here";
const OPTIONS = `/v1/investigations/${CASE}/trends/options`;

const stops: (() => Promise<void>)[] = [];
afterEach(async () => {
  while (stops.length > 0) await stops.pop()?.();
});

type Form = Record<string, string | string[]>;
interface Person {
  conduit: GoldenConduit;
  csrf: string;
  get(path: string): ReturnType<ReturnType<typeof request>["get"]>;
  post(form: Form, csrf?: boolean): ReturnType<ReturnType<typeof request>["post"]>;
}

const encoded = (form: Form): string =>
  new URLSearchParams(Object.entries(form).flatMap(([k, v]) => (Array.isArray(v) ? v.map((x) => [k, x]) : [[k, v]]))).toString();

async function as(reader: string): Promise<Person> {
  const tokens = Object.fromEntries(goldenReaders([ROUTE]).map((r) => [r, `tok-${r}-${randomBytes(12).toString("hex")}`]));
  const conduit = await goldenConduit([ROUTE], tokens);
  stops.push(() => conduit.stop());
  const built = build({
    pages: PAGES,
    tree: "govuk",
    identityProvider: providerFor(conduit.tokens[reader] as string, `sub-${reader}`),
    forward: { conduitUrl: conduit.url, bodyMaxBytes: 64 * 1024, uploadMaxBytes: 1024, upstreamTimeoutSeconds: 5 },
    log: () => undefined,
  });
  const signed = await signIn(built.app);
  const api = request(built.app);
  return {
    conduit,
    csrf: signed.csrf,
    get: (path) => api.get(path).set("Cookie", signed.cookie),
    post: (form, csrf = true) => api.post(PAGE).set("Cookie", signed.cookie).type("form").send(encoded(csrf ? { _csrf: signed.csrf, ...form } : form)),
  };
}

const strip = (html: string): string => html.replace(/<!--[\s\S]*?-->/g, "");
const unescaped = (text: string): string => text.replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
const mainOf = (html: string): string => (/<main\b[^>]*>([\s\S]*?)<\/main>/.exec(strip(html))?.[1] as string | undefined) ?? "";
const words = (html: string): string => unescaped(textOf(mainOf(html))).replace(/\s+/g, " ").trim();
const withoutNonce = (html: string): string => html.replace(/nonce="[^"]*"/g, 'nonce="N"');
const sameFor = (html: string, csrf: string): string => withoutNonce(html.split(csrf).join("CSRF"));
const offered = (html: string, name: string): string[] =>
  [...mainOf(html).matchAll(new RegExp(`<input class="govuk-(?:checkboxes|radios)__input"[^>]*name="${name}"[^>]*value="([^"]*)"`, "g"))].map((m) => unescaped(m[1] as string));
const typed = (html: string): string[] => [
  ...[...mainOf(html).matchAll(/<input\b(?![^>]*type="(?:hidden|checkbox|radio)")[^>]*name="([^"]+)"/g)].map((m) => m[1] as string),
  ...[...mainOf(html).matchAll(/<textarea\b[^>]*name="([^"]+)"/g)].map((m) => m[1] as string),
];
const writesOf = (p: Person): { method: string; url: string; json: unknown }[] =>
  p.conduit.calls.filter((c) => c.method !== "GET").map((c) => ({ method: c.method, url: c.url, json: c.json }));
const figuresOf = (html: string): number[] =>
  // 0.7.5 batch 4: the pack's table component, its classes and its line breaks between cells.
  [...((/<tbody\b[^>]*>([\s\S]*?)<\/tbody>/.exec(mainOf(html))?.[1] as string | undefined) ?? "").matchAll(/<tr\b[^>]*>\s*<th\b[^>]*scope="row"[^>]*>[^<]*<\/th>((?:\s*<td\b[^>]*>[^<]*<\/td>)+)\s*<\/tr>/g)].map((m) => {
    const cells = [...(m[1] as string).matchAll(/<td\b[^>]*>([^<]*)<\/td>/g)].map((c) => Number((c[1] as string).replace(/,/g, "")));
    return cells[cells.length - 1] as number;
  });

const STEP2 = (fields: Form): string => `${PAGE}&${encoded({ new: "1", next: "1", ...fields })}`;
const MEETINGS_AND_CALLS = { title: "Meetings and calls", source: "events", types: ["MET", "CALLED"] };
const HOW = { measure: "count", interval: "week", weeks: "8", group_by: "event_type" };
const PREVIEW = { title: "Meetings and calls", source: "events", event_types: ["MET", "CALLED"], measure: "count", measure_field: null, interval: "week", weeks: 8, group_by: "event_type", filters: [] };
const SAVED = { title: "Meetings by week", source: "events", event_types: ["MET"], measure: "count", measure_field: null, interval: "week", weeks: 8, group_by: null, filters: [] };

describe("a trend built on the GOV.UK Trends page", () => {
  it("TB17: step 1 offers the options' event types; step 2 offers only what every chosen type declares", async () => {
    const p = await as("trend-builder");
    const list = await p.get(PAGE);
    expect(mainOf(list.text)).toContain(`href="${PAGE.replace(/&/g, "&amp;")}&amp;new=1"`);
    const first = await p.get(`${PAGE}&new=1`);
    expect(first.status).toBe(200);
    expect(offered(first.text, "types")).toEqual(["MET", "CALLED"]);
    expect(offered(first.text, "source")).toEqual(["events", "alerts"]);
    const second = await p.get(STEP2(MEETINGS_AND_CALLS));
    expect(second.status).toBe(200);
    // Each declares a duration (a number) and a category of its own (place, caller): only the shared number is offered.
    expect(offered(second.text, "measure_field")).toEqual(["duration"]);
    expect(offered(second.text, "group_by")).toEqual(["", "event_type"]);
    // Catch-up, 29 November 2026: a filter is checked by the route as a category (`trends.py`'s `declared(f.field, "category")`), so a
    // number is never offered as a filter's field: the route would refuse every one.
    // 0.7.5 batch 4 (REQ-006): a filter's field is radios under seven choices, a select from seven up; either is read here.
    const filterChoices = [
      ...[...((/<select\b[^>]*name="filter_field_1"[^>]*>([\s\S]*?)<\/select>/.exec(mainOf(second.text))?.[1] as string | undefined) ?? "").matchAll(/<option value="([^"]*)"/g)].map((m) => m[1] as string),
      ...offered(second.text, "filter_field_1"),
    ];
    expect(filterChoices.length).toBeGreaterThan(0);
    expect(filterChoices).not.toContain("duration");
    expect(writesOf(p)).toEqual([]);
  });

  it("TB18: an alert trend offers no event type, no sum, and the four alert fields", async () => {
    const p = await as("trend-builder");
    const second = await p.get(STEP2({ title: "Alerts by week", source: "alerts" }));
    expect(offered(second.text, "measure")).toEqual(["count"]);
    expect(offered(second.text, "measure_field")).toEqual([]);
    expect(offered(second.text, "group_by")).toEqual(["", "rule", "typology", "severity", "outcome"]);
    expect(mainOf(second.text)).not.toContain('name="types"');
  });

  it("TB19: Preview sends exactly the definition chosen, stores nothing, and draws the figures with the form filled again", async () => {
    const p = await as("trend-builder");
    const res = await p.post({ action: "preview", ...MEETINGS_AND_CALLS, ...HOW });
    expect(res.status).toBe(200);
    expect(writesOf(p)).toEqual([{ method: "POST", url: `/v1/investigations/${CASE}/trends/preview`, json: PREVIEW }]);
    expect(mainOf(res.text)).toContain('<svg class="pack-trend__chart"');
    expect(figuresOf(res.text).reduce((a, b) => a + b, 0)).toBe(17);
    expect(mainOf(res.text)).toContain('value="Meetings and calls"');
    expect(mainOf(res.text)).toMatch(/name="group_by" type="radio" value="event_type" checked/);
  });

  it("TB20: Save trend sends one POST, and a 303 opens the new trend", async () => {
    const p = await as("trend-saver");
    const res = await p.post({ action: "save", title: "Meetings by week", source: "events", types: "MET", measure: "count", interval: "week", weeks: "8", group_by: "" });
    expect(res.status).toBe(303);
    expect(res.headers["location"]).toBe(`${PAGE}&trend=trend-made-1`);
    expect(writesOf(p)).toEqual([{ method: "POST", url: `/v1/investigations/${CASE}/trends`, json: SAVED }]);
    const opened = await p.get(res.headers["location"] as string);
    expect(words(opened.text)).toContain("Meetings by week");
  });

  it("TB33: the timeline's Save as a trend (FC6 part 5; R135 (a)) is a save this page takes as it is: one POST, and a 303 to the new trend", async () => {
    // The very fields the timeline draws (`trendFormFields`), with the title its reader may change: a field renamed on either side is red.
    const p = await as("trend-timeline-saver");
    const form: Form = { title: "Met and Called by week" };
    for (const f of trendFormFields(["MET", "CALLED"], 3)) {
      const held = form[f.name];
      form[f.name] = f.name === "types" ? [...(Array.isArray(held) ? held : []), f.value] : f.value;
    }
    const res = await p.post(form);
    expect(res.status).toBe(303);
    expect(res.headers["location"]).toBe(`${PAGE}&trend=trend-made-1`);
    expect(writesOf(p)).toEqual([{ method: "POST", url: `/v1/investigations/${CASE}/trends`, json: { title: "Met and Called by week", source: "events", event_types: ["MET", "CALLED"], measure: "count", measure_field: null, interval: "week", weeks: 3, group_by: "event_type", filters: [] } }]);
  });

  it("TB21: a filter value of 201 characters, a 13th event type and a sixth filter are each the error summary, and nothing is sent", async () => {
    const p = await as("trend-builder");
    const cases: [Form, string][] = [
      [{ ...MEETINGS_AND_CALLS, ...HOW, filter_field_1: "duration", filter_value_1: "x".repeat(201) }, "A filter's value is at most 200 characters"],
      [{ ...MEETINGS_AND_CALLS, ...HOW, types: Array.from({ length: 13 }, (_, n) => `TYPE_${n}`) }, "At most 12 event types for one trend"],
      [{ ...MEETINGS_AND_CALLS, ...HOW, ...Object.fromEntries(Array.from({ length: 6 }, (_, n) => [[`filter_field_${n + 1}`, "duration"], [`filter_value_${n + 1}`, "5"]]).flat()) }, "At most five filters"],
      [{ ...MEETINGS_AND_CALLS, ...HOW, weeks: "105" }, "The period is a whole number of weeks from 1 to 104"],
      [{ ...MEETINGS_AND_CALLS, ...HOW, title: "" }, "Give the trend a title"],
    ];
    for (const [form, said] of cases) {
      const res = await p.post({ action: "preview", ...form });
      expect(res.status, said).toBe(400);
      expect(mainOf(res.text), said).toContain('class="govuk-error-summary"');
      expect(words(res.text), said).toContain(said);
    }
    expect(writesOf(p)).toEqual([]);
  });

  it("TB22: the route's refusal is the error summary in the page's words, never the Conduit's raw", async () => {
    const p = await as("trend-refuser");
    const res = await p.post({ action: "preview", title: "Tolls", source: "events", types: "PAID_TOLL", measure: "count", interval: "week", weeks: "8", group_by: "" });
    expect(res.status).toBe(422);
    expect(words(res.text)).toContain("This trend cannot be counted as it stands.");
    expect(res.text).not.toContain("trend_refused");
    expect(res.text).not.toContain("Cases drawer");
  });

  it("TB23: a trend past its bound: the limit and the way out, and no figure (rule 2)", async () => {
    const p = await as("trend-limiter");
    const res = await p.post({ action: "preview", title: "Calls by caller", source: "events", types: "CALLED", measure: "count", interval: "week", weeks: "8", group_by: "caller" });
    expect(res.status).toBe(409);
    expect(words(res.text)).toContain("Calls by caller would draw 13 series, more than the 12 a trend can show, so nothing is drawn.");
    expect(words(res.text)).toContain("Choose a shorter period or fewer series.");
    expect(mainOf(res.text)).not.toContain("<svg");
    expect(mainOf(res.text)).not.toContain("<tbody>");
  });

  it("TB24: access control, the options read: each reader is offered what the route sent them, from their own read", async () => {
    for (const reader of ["trend-builder", "trend-secret"]) {
      const p = await as(reader);
      const world = reader === "trend-secret" ? "trends" : "build";
      const sent = (goldenOf(ROUTE, world, reader, "", OPTIONS).body as { event_types: { name: string }[] }).event_types.map((t) => t.name);
      expect(offered((await p.get(`${PAGE}&new=1`)).text, "types"), reader).toEqual(sent);
      expect(p.conduit.calls.filter((c) => c.path === OPTIONS).length, reader).toBe(1);
    }
  });

  it("TB25: access control, the preview: the same definition, each reader the figures the route counted for them", async () => {
    const official = await (await as("trend-builder")).post({ action: "preview", ...MEETINGS_AND_CALLS, ...HOW });
    const secret = await (await as("trend-secret")).post({ action: "preview", ...MEETINGS_AND_CALLS, ...HOW });
    expect(figuresOf(official.text).reduce((a, b) => a + b, 0)).toBe(17);
    expect(figuresOf(secret.text).reduce((a, b) => a + b, 0)).toBe(18);
    expect(words(secret.text)).toContain("Marking: SECRET");
    expect(words(official.text)).not.toContain("SECRET");
  });

  it("TB26: access control: with no level, New trend is the unknown path's page, byte for byte; without run_analysis, the right named", async () => {
    // 0.7.5 batch 4 (REQ-044): the options route asks run_analysis before the case, so its refusal is the right named, never not found.
    const reader = await as("trend-reports-reader");
    const refused = await reader.get(`${PAGE}&new=1`);
    expect(refused.status).toBe(403);
    expect(words(refused.text)).toContain("You need the right “Run analysis” to see and build this case's trends. Ask an administrator to give you the right, then try again.");
    for (const reader of ["trend-outsider"]) {
      const p = await as(reader);
      const nothing = await p.get(NOWHERE);
      const res = await p.get(`${PAGE}&new=1`);
      expect(res.status, reader).toBe(404);
      expect(sameFor(res.text, p.csrf), reader).toBe(sameFor(nothing.text, p.csrf));
    }
  });

  it("TB27: a Viewer's Save trend is refused by the route for the level and said in the page's words; nothing is saved", async () => {
    const p = await as("trend-viewer-2");
    const res = await p.post({ action: "save", title: "Meetings by week", source: "events", types: "MET", measure: "count", interval: "week", weeks: "8", group_by: "" });
    expect(res.status).toBe(403);
    expect(words(res.text)).toContain("Only an editor of this case can save a trend.");
  });

  it("TB28: a preview or a save without the anti-forgery token is refused, and nothing is sent", async () => {
    const p = await as("trend-builder");
    expect((await p.post({ action: "preview", ...MEETINGS_AND_CALLS, ...HOW }, false)).status).toBe(403);
    expect((await p.post({ action: "save", ...MEETINGS_AND_CALLS, ...HOW }, false)).status).toBe(403);
    expect(writesOf(p)).toEqual([]);
  });

  it("TB29: rule 8: no field takes anything but a choice or a literal: the title, the period and a filter's value", async () => {
    const p = await as("trend-builder");
    const allowed = /^(title|weeks|filter_value_[1-5])$/;
    const seen = new Set<string>();
    for (const path of [`${PAGE}&new=1`, STEP2(MEETINGS_AND_CALLS), STEP2({ title: "Alerts by week", source: "alerts" })]) {
      for (const name of typed((await p.get(path)).text)) {
        expect(name, path).toMatch(allowed);
        seen.add(name.replace(/_[1-5]$/, "_n"));
      }
    }
    expect([...seen].sort()).toEqual(["filter_value_n", "title", "weeks"]);
  });

  it("TB30: the row: reports-trends is routed at /reports/trends", () => {
    const row = /\n {2}- id: reports-trends\n((?: {4}.*\n)+)/.exec(read("FUNCTIONS.yaml"))?.[1] ?? "";
    expect(row).toContain('    route: "/reports/trends"\n');
  });

  it("TB31: Next, Preview and Save trend are walked by keyboard, one case each", () => {
    const spec = read("test", "govuk", "keyboard", "trends.spec.ts");
    for (const id of ["TK4", "TK5", "TK6"]) expect(spec).toContain(id);
  });

  it("TB32: with scripts off the builder is plain forms: no script, no handler, no inline style", async () => {
    const p = await as("trend-builder");
    for (const path of [`${PAGE}&new=1`, STEP2(MEETINGS_AND_CALLS)]) {
      const html = strip((await p.get(path)).text);
      expect(html, path).not.toMatch(/<script\b(?![^>]*type="application\/json")/);
      expect(html, path).not.toMatch(/\son[a-z]+\s*=/i);
      expect(html, path).not.toMatch(/\sstyle\s*=/i);
      expect(mainOf(html), path).toMatch(/<form method="(?:get|post)"/);
    }
  });
});
