/**
 * A case's timeline, read-only, on the GOV.UK tree (slice GG3c; ADR-152 decisions 1, 5, 6, 7, 8 and 12; FUNCTIONS row
 * `timeline-playback`; scenario TL of `spec/08_ACCEPTANCE_SCENARIOS.md`, written first).
 * `tests/glass_trees/test_govuk_timeline_scenario.py` holds the scenario and this file in step: each case's id is a row of the scenario.
 *
 * There is no React-first proof (the React timeline is a strip under the canvas, read from its selection and brush): the proof is the
 * real service started for the GOV.UK tree, the real page list, and a fixture Conduit that refuses what the real routes refuse
 * (`timelineConduit.ts`).
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - anything but the case in the filter (`inherited`, `node_ids`), another interval, the total not said                    -> TL1
 *  - one day drawn as one bar, not asked again by the hour                                                                   -> TL2
 *  - a long span cut to its first 400 days, or not asked again more coarsely                                                -> TL3
 *  - a bar or a cell drawn from another row's count, or in another place on the time axis                                  -> TL4
 *  - Sunday first, a share that is not the route's counts', a cell left out                                                  -> TL5
 *  - an inline style, a script, a control, a skipped heading, a table with no caption, a stop out of order                  -> TL6
 *  - a holder dropped, named without its link, or in another order                                                           -> TL7
 *  - an empty chart for a case with no events                                                                                -> TL8
 *  - a refusal told apart, or in other words than an unknown path's                                                          -> TL9
 *  - a missing or wrong field read as empty, an answer of another bucketing drawn                                            -> TL10
 *  - a failed read drawn as an empty timeline, an ended session not said                                                     -> TL11
 *  - an id in the page but in a link's query                                                                                 -> TL12
 *  - a field neither drawn nor named as left out, a left-out field that changes the page                                    -> TL13
 *  - the page in the Default tree, left out of the lists, the case page's link gone, American spelling, a cut in the code   -> TL14
 *  - a read as anyone but the person, the browser's headers sent on, markup drawn as markup                                 -> TL15
 *  - FC6 part 3: Play drawn shown without a script, on a page that offers no week by week, or with other speeds or words     -> TL28
 *  - its end not the window's last day or the count's last day, or taken from an event the reader may not see (rule 3)    -> TL29
 *  - the player inside the part a step swaps, or a page whose views, window, week and body are not inside that part        -> TL30
 *  - a step that follows any link but the server's Next week, swaps the player, or plays past the end; a live line misread -> TL31
 * Every planted fault is the real page (or the real view) with one thing changed, run through the same function that finds nothing in
 * the real one (TL16, rule 15).
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import type * as Real from "@ospreyflow/glass-shared";
import type { Express } from "express";
import { JSDOM } from "jsdom";
import { afterEach, describe, expect, it } from "vitest";

import { firstWeekOf, isPastEnd, nextWeekOf, stepInto, weekSaid, weekStartOf } from "../../modules/timeline/play.js";
import { sharedPackageEntries } from "../../scripts/sharedEntries.mjs";
import { createApp } from "../../server/app.js";
import { PAGES } from "../../server/pageList.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import { caseView } from "../../server/views/casesWords.js";
import { BAR_BASE, CENSUS, PERIODS_A_PAGE, PLOT_LEFT, PLOT_WIDTH, REQUIRED, TALLEST, TIMELINE_WORDS, pageOfPeriods } from "../../server/views/timelineWords.js";
import { RIGHT_NEEDED_WORDS } from "../../server/views/rightNeededWords.js";
import { refusalWords } from "../../server/views/studioWords.js";
import type * as Stub from "../../server/types/glassShared.js";
import { testClock } from "../support/clock.js";
import { FOOTER_HREFS } from "../support/footerStops.js";
import { CASE_FRAME_READS, FRAME_READS } from "../support/frameRead.js";
import { partHrefs } from "../support/caseParts.js";
import { cookieFrom, csrfFromPage, request } from "../support/http.js";
import { generateSecret } from "../support/secret.js";
import { bearer, providerFor } from "../support/studioWorld.js";
import { EVENTS, FIELD_REQUIRED, HISTOGRAM, INTERVAL_REQUIRED, NOT_FOUND_CASE, RIGHT_REFUSAL, UNKNOWN_BEARER, eventOf, eventPageOf, histogramOf, timelineConduit } from "./timelineConduit.js";
import type { Reader, TimelineCase, TimelineConduit, TimelineConduitOptions } from "./timelineConduit.js";
import { closedAddress } from "./pageChecks.js";
import { withoutCaseBar } from "../support/caseBar.js";

// The compiled service is checked against `server/types/glassShared.d.ts`; this holds each declaration the timeline added to the package's
// own type, both ways, so that a shape the package changes and the stub still has as it was fails `npm run typecheck`.
type Conforms<R, S> = R extends S ? true : never;
export const TIMELINE_STUB_CONFORMS_TO_THE_PACKAGE: [
  Conforms<typeof Real.eventsElsewhereParts, typeof Stub.eventsElsewhereParts>,
  Conforms<typeof Stub.eventsElsewhereParts, typeof Real.eventsElsewhereParts>,
  Conforms<Real.EventsElsewhereParts, Stub.EventsElsewhereParts>,
  Conforms<Stub.EventsElsewhereParts, Real.EventsElsewhereParts>,
] = [true, true, true, true];

const PAGES_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const read = (...parts: string[]): string => readFileSync(join(...parts), "utf8");

const PATH = "/cases/timeline";
const NOWHERE = "/nothing-is-served-here";
const pageOf = (caseId: string, view?: string): string => `${PATH}?case=${encodeURIComponent(caseId)}${view === undefined ? "" : `&view=${view}`}`;
const holdersOf = (caseId: string): string => `/v1/investigations/${encodeURIComponent(caseId)}/events/holders`;
const DAY = 86_400;

// ------------------------------------------------------------------------------------------------ the world (synthetic, rule 9)

const conduits: TimelineConduit[] = [];
afterEach(async () => {
  while (conduits.length > 0) await conduits.pop()?.stop();
});

const UNIT = "harbour-unit";
const CASE = "c-harbour";
const CLEARANCE = 2;

/** `n` days from a moment, as ISO. */
const plusDays = (iso: string, n: number, hour = 0): string => new Date(Date.parse(iso) + n * DAY * 1000 + hour * 3_600_000).toISOString();

// Events on 40 days, one to four on each, at hours that put some on a weekend; one event above the reader is never counted (rule 3).
const FORTY: TimelineCase["events"] = [];
for (let d = 0; d < 40; d += 1) for (let k = 0; k <= d % 4; k += 1) FORTY.push({ at: plusDays("2026-03-02T00:00:00Z", d * 3, 8 + k * 5) });
FORTY.push({ at: "2026-03-03T10:00:00Z", marking: 5 });
// Every event on one day, at four hours.
const ONE_DAY: TimelineCase["events"] = ["09:05", "09:40", "10:15", "14:00", "23:59"].map((t) => ({ at: `2026-05-14T${t}:00Z` }));
// One event every fourth day for six years: about 550 days, so asked again by 7 days (about 313 periods).
const SIX_YEARS: TimelineCase["events"] = Array.from({ length: 548 }, (_, i) => ({ at: plusDays("2020-01-01T00:00:00Z", i * 4, 12) }));
// One event a week for 35 years: 1,826 days and as many 7-day periods, about 427 30-day periods, so asked again by 365 days.
const DECADES: TimelineCase["events"] = Array.from({ length: 1826 }, (_, i) => ({ at: plusDays("1990-01-04T00:00:00Z", i * 7, 6) }));

const harbour = (events: TimelineCase["events"], over: Partial<TimelineCase> = {}): TimelineCase => ({
  id: CASE,
  name: "Harbour watch",
  owning_unit: UNIT,
  datasets: ["ds-harbour"],
  events,
  ...over,
});
const CASES_OF = (events: TimelineCase["events"]): TimelineCase[] => [
  harbour(events),
  { id: "c-ferry", name: "Ferry crossings", owning_unit: UNIT, datasets: ["ds-harbour"], events: [{ at: "2026-01-05T10:00:00Z", id: "ev-ferry" }] },
  { id: "c-pier", name: null, owning_unit: UNIT, datasets: ["ds-harbour", "ds-pier"], events: [{ at: "2026-01-06T10:00:00Z" }] },
  { id: "c-quiet", name: "Quiet reader", owning_unit: UNIT, datasets: ["ds-harbour"], events: [] },
  { id: "c-hidden-holder", name: "A case not shared", owning_unit: UNIT, datasets: ["ds-harbour"], events: [{ at: "2026-01-07T10:00:00Z" }] },
  { id: "c-unshared", name: "Unshared", owning_unit: UNIT, datasets: [], events: FORTY },
  { id: "c-away", name: "Away", owning_unit: "other-unit", datasets: [], events: FORTY },
];
const LEVELS: Reader["levels"] = { [CASE]: "viewer", "c-ferry": "editor", "c-pier": "viewer", "c-quiet": "viewer", "c-away": "author" };

interface World {
  app: Express;
  conduit: TimelineConduit;
  /** The fixture's options, read at each request: a test may change a canned answer between reads of one world. */
  fixture: TimelineConduitOptions;
  reader: Reader;
  cookie: string;
  csrf: string;
}

interface WorldOptions extends Partial<Omit<TimelineConduitOptions, "readers">> {
  events?: TimelineCase["events"];
  rights?: string[];
  levels?: Reader["levels"];
  tree?: "govuk";
  conduitUrl?: string;
  /** The reader's clearance (GG3h's TL21: a second reader cleared to see more); the file's own by default. */
  clearance?: number;
}

async function world(options: WorldOptions = {}): Promise<World> {
  const token = bearer();
  const reader: Reader = { token, unit: UNIT, rights: options.rights ?? ["investigate"], levels: options.levels ?? LEVELS, clearance: options.clearance ?? CLEARANCE };
  const { events, rights: _r, levels: _l, tree: _t, conduitUrl: _c, clearance: _k, ...answers } = options;
  const fixture: TimelineConduitOptions = { readers: [reader], cases: options.cases ?? CASES_OF(events ?? FORTY), ...answers };
  const conduit = await timelineConduit(fixture);
  conduits.push(conduit);
  const app = createApp({
    store: new MemorySessionStore({ clock: testClock() }),
    identityProvider: providerFor(token),
    sessionSecret: generateSecret(48),
    pages: PAGES,
    tree: options.tree ?? "govuk",
    forward: { conduitUrl: options.conduitUrl ?? conduit.url, bodyMaxBytes: 1024, uploadMaxBytes: 1024, upstreamTimeoutSeconds: 2 },
  });
  const res = await request(app).get("/session/sign-in");
  if (res.status !== 302) throw new Error(`sign-in answered ${res.status}`);
  const cookie = cookieFrom(res);
  const home = await request(app).get("/").set("Cookie", cookie);
  conduit.calls.splice(0);
  return { app, conduit, fixture, reader, cookie, csrf: csrfFromPage(home.text) };
}

const getAs = (w: World, path: string) => request(w.app).get(path).set("Cookie", w.cookie);
/** FC6 S1: the page's own read of the person's rights, once a render and only where Save as a trend would be drawn (the kinds counted
 * or chosen), before the frame's reads. The frame's own read of the same path is `FRAME_READ`, within `FRAME_READS`. */
const RIGHTS_READ = "GET /v1/me/rights";
const calls = (c: TimelineConduit): string[] => c.calls.map((call) => `${call.method} ${call.url}${call.body === "" ? "" : ` ${call.body}`}`);
const ask = (caseId: string, bucketing: "fixed_interval" | "weekday_hour", interval?: number): string =>
  `POST ${HISTOGRAM} ${JSON.stringify(bucketing === "weekday_hour" ? { filter: { investigation_scope: caseId }, bucketing } : { filter: { investigation_scope: caseId }, bucketing, interval_seconds: interval })}`;
/** FC6 part 4: the kinds' counts, one read a render: the case, and the window and the item when set, in the filter; never the kinds chosen. */
const kindsAsk = (caseId: string, filter: Record<string, unknown> = {}): string =>
  `POST ${HISTOGRAM} ${JSON.stringify({ filter: { investigation_scope: caseId, ...filter }, bucketing: "categorical", field: "edge_type" })}`;

// ------------------------------------------------------------------------------------------------ reading a page

// The case bar is the frame's, as the sign-out is (0.7.5 batch 8): this page's own checks are of its own content.
const strip = (html: string): string => withoutCaseBar(html).replace(/<!--[\s\S]*?-->/g, "");
const attr = (tag: string, name: string): string | undefined => new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1];
const withoutNonce = (html: string): string => html.replace(/nonce="[^"]*"/g, 'nonce="N"');
const unescape = (s: string): string => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&");
const textOf = (html: string): string => unescape(html.replace(/<script\b[\s\S]*?<\/script>/g, " ").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim());
function mainOf(html: string): string {
  const found = /<main\b[^>]*>([\s\S]*?)<\/main>/.exec(strip(html));
  return found ? (found[1] as string) : "";
}
/** The main landmark's words, with the charts left out (their titles are said again by the tables). */
const mainText = (html: string): string => textOf(mainOf(html).replace(/<svg\b[\s\S]*?<\/svg>/g, " "));

interface Stop {
  tag: string;
  href: string | undefined;
  text: string;
}
function focusable(html: string): Stop[] {
  const stops: Stop[] = [];
  // FC6 part 3: the player, hidden until the module shows it, adds no stop with scripts off.
  const shown = strip(html).replace(/<section id="timeline-player"[^>]*\shidden>[\s\S]*?<\/section>/, "");
  for (const m of shown.matchAll(/<(a|button)\b([^>]*)>([\s\S]*?)<\/\1>|<(input|select|textarea)\b([^>]*)>/g)) {
    const tag = (m[1] ?? m[4]) as string;
    const attrs = (m[2] ?? m[5]) as string;
    if (tag === "input" && /\stype="hidden"/.test(attrs)) continue;
    if (tag === "a" && attr(attrs, "href") === undefined) continue;
    const href = attr(attrs, "href");
    stops.push({ tag, href: href === undefined ? undefined : unescape(href), text: textOf(m[3] ?? "") });
  }
  return stops;
}
const headings = (html: string): { level: number; text: string }[] =>
  [...strip(html).matchAll(/<h([1-6])\b([^>]*)>([\s\S]*?)<\/h\1>/g)].map((m) => ({ level: Number(m[1]), text: textOf(m[3] as string) }));

interface Table {
  caption: string;
  columns: string[];
  rows: { head: string; cells: string[] }[];
}
function tablesOf(html: string): Table[] {
  return [...mainOf(html).matchAll(/<table\b[^>]*>([\s\S]*?)<\/table>/g)].map((t) => {
    const inner = t[1] as string;
    const caption = textOf(/<caption\b[^>]*>([\s\S]*?)<\/caption>/.exec(inner)?.[1] ?? "");
    const head = /<thead\b[^>]*>([\s\S]*?)<\/thead>/.exec(inner)?.[1] ?? "";
    const columns = [...head.matchAll(/<th\b[^>]*>([\s\S]*?)<\/th>/g)].map((m) => textOf(m[1] as string));
    const body = /<tbody\b[^>]*>([\s\S]*?)<\/tbody>/.exec(inner)?.[1] ?? "";
    const rows = [...body.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/g)].map((row) => {
      const cells = [...(row[1] as string).matchAll(/<t[hd]\b[^>]*>([\s\S]*?)<\/t[hd]>/g)].map((c) => textOf(c[1] as string));
      return { head: cells[0] ?? "", cells: cells.slice(1) };
    });
    return { caption, columns, rows };
  });
}

interface Rect {
  cls: string;
  x: number;
  y: number;
  width: number;
  height: number;
  title: string;
}
function rectsOf(html: string, cls: string): Rect[] {
  return [...mainOf(html).matchAll(/<rect\b([^>]*)>(?:<title>([\s\S]*?)<\/title><\/rect>)?/g)]
    .filter((m) => (attr(m[1] as string, "class") ?? "").split(" ").includes(cls))
    .map((m) => {
      const a = m[1] as string;
      const n = (name: string): number => Number(attr(a, name));
      return { cls: attr(a, "class") ?? "", x: n("x"), y: n("y"), width: n("width"), height: n("height"), title: unescape(m[2] ?? "") };
    });
}

/** Every fault in a page's structure, in words: the same function reads the real page and each planted one (TL6). */
function structureProblems(html: string): string[] {
  const page = strip(html);
  const found: string[] = [];
  if (!/<html\b[^>]*\slang="en-GB"/.test(page)) found.push('the page is not lang="en-GB"');
  if (!/<title>[^<]+<\/title>/.test(page)) found.push("the page has no title");
  const mains = [...page.matchAll(/<main\b([^>]*)>/g)];
  if (mains.length !== 1) found.push(`the page has ${mains.length} main landmarks, not one`);
  const mainId = attr((mains[0]?.[1] as string | undefined) ?? "", "id");
  const first = focusable(page)[0];
  if (!first || first.href !== `#${mainId}` || !/skip to main content/i.test(first.text)) found.push("the first stop is not the skip link");
  const h = headings(mainOf(page).replace(/<svg\b[\s\S]*?<\/svg>/g, ""));
  if (h.filter((x) => x.level === 1).length !== 1) found.push("the main landmark has not one heading of the first level");
  h.forEach((x, i) => {
    const before = h[i - 1]?.level ?? 0;
    if (x.level > before + 1) found.push(`the heading ${JSON.stringify(x.text)} skips from level ${before} to ${x.level}`);
  });
  for (const t of mainOf(page).matchAll(/<table\b[^>]*>([\s\S]*?)<\/table>/g)) {
    const inner = t[1] as string;
    const caption = /<caption\b[^>]*>([\s\S]*?)<\/caption>/.exec(inner);
    if (!caption || textOf(caption[1] as string) === "") found.push("a table has no caption");
    const head = /<thead\b[^>]*>([\s\S]*?)<\/thead>/.exec(inner);
    const heads = head ? [...(head[1] as string).matchAll(/<th\b([^>]*)>/g)] : [];
    if (heads.length === 0 || heads.some((c) => attr(c[1] as string, "scope") !== "col")) found.push('a table has a column header that is not a th scope="col"');
    for (const row of (/<tbody\b[^>]*>([\s\S]*?)<\/tbody>/.exec(inner)?.[1] ?? "").matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/g)) {
      const firstCell = /<(th|td)\b([^>]*)>/.exec(row[1] as string);
      if (!firstCell || firstCell[1] !== "th" || attr(firstCell[2] as string, "scope") !== "row") found.push('a table row does not start with a th scope="row"');
    }
  }
  for (const svg of mainOf(page).matchAll(/<svg\b([^>]*)>([\s\S]*?)<\/svg>/g)) {
    const attrs = svg[1] as string;
    if (attr(attrs, "role") !== "img") found.push('a chart is not role="img"');
    const named = (attr(attrs, "aria-labelledby") ?? "").split(" ");
    const title = /<title id="([^"]+)">([^<]+)<\/title>/.exec(svg[2] as string);
    const desc = /<desc id="([^"]+)">([^<]+)<\/desc>/.exec(svg[2] as string);
    if (!title || !desc || !named.includes(title[1] as string) || !named.includes(desc[1] as string)) found.push("a chart is not named by its own title and description");
    if (desc && !(desc[2] as string).includes(TIMELINE_WORDS.tableFollows)) found.push("a chart's description does not say a table follows");
    if (/<(foreignObject|image|use|script)\b/.test(svg[2] as string)) found.push("a chart draws with something but rect and text");
  }
  const forms = [...page.matchAll(/<form\b([^>]*)>/g)].map((f) => `${attr(f[1] as string, "method") ?? ""} ${attr(f[1] as string, "action") ?? ""}`);
  // GG3h: the window of dates is the one form the page may hold besides the sign-out, a GET of this page's own path.
  // FC6 part 5: Save as a trend posts to the trends page's own save, for this case alone.
  const trendForm = (f: string): boolean => /^post \/reports\/trends\?case=[^&]+$/.test(f);
  if (forms.some((f) => f !== "post /session/sign-out" && f !== "get /cases/timeline" && !trendForm(f))) found.push(`a form that is not the sign-out, the window, the kinds or Save as a trend: ${forms.join("; ")}`);
  // FC6 part 3: the player's controls are the module's, inside its section, which is hidden until the module shows it.
  const player = /<section id="timeline-player"[^>]*>[\s\S]*?<\/section>/.exec(mainOf(page))?.[0];
  if (player !== undefined && !/^<section id="timeline-player"[^>]*\shidden>/.test(player)) found.push("the player is shown without a script");
  // FC6 part 4: the kinds' form is the second GET of this page's own path, labelled by its heading; no other form or control.
  const outsideWindow = mainOf(page).replace(player ?? "", "").replace(/<form method="get" action="\/cases\/timeline" aria-labelledby="timeline-window-heading"[\s\S]*?<\/form>/, "").replace(/<form method="get" action="\/cases\/timeline" aria-labelledby="timeline-kinds-heading"[\s\S]*?<\/form>/, "").replace(/<form method="post" action="\/reports\/trends\?case=[^"]*"[\s\S]*?<\/form>/, "");
  if (/<(form|button|input|select|textarea)\b/.test(outsideWindow)) found.push("the main landmark holds a control or a form outside the window's, the kinds' and Save as a trend's");
  return found;
}

/** Every thing in a page that needs a script, an inline rule or a tab stop out of order (TL6). */
function scriptsOffProblems(html: string): string[] {
  const page = strip(html);
  const found: string[] = [];
  for (const s of page.matchAll(/<script\b([^>]*)>/g)) if (attr(s[1] as string, "type") !== "application/json") found.push("a script element that is not a data block");
  if (/<[^>]*\son[a-z]+\s*=/i.test(page)) found.push("an event-handler attribute");
  if (/<[^>]*\sstyle\s*=/i.test(page)) found.push("an inline style attribute");
  if (/<style\b/i.test(page)) found.push("a style element");
  if (/<[^>]*javascript:/i.test(page)) found.push("a javascript: address");
  if (/innerHTML/.test(page)) found.push("innerHTML");
  for (const t of page.matchAll(/\stabindex="(-?\d+)"/g)) if (Number(t[1]) > 0) found.push(`a tab stop of ${t[1] as string}`);
  return found;
}

/** What the refusal must be: the unknown path's page, byte for byte but for the script nonce. */
const refusalProblems = (refused: { status: number; text: string }, unknown: { status: number; text: string }): string[] =>
  refused.status === unknown.status && withoutNonce(refused.text) === withoutNonce(unknown.text) ? [] : ["the refusal is not the page of a path nothing serves"];

/** Words the page must never show (TL12): the Conduit's codes, the bucketing names, the unit. */
const NEVER = ["investigation_not_found", "right_required", "investigate", "fixed_interval", "weekday_hour", "interval_seconds", "investigation_scope", UNIT, "has_events", "held_by"];
/** Every id that may be in the page only as a link's `?case=` query: the case's, and each holder's. */
function idProblems(html: string, ids: readonly string[]): string[] {
  const found = NEVER.filter((word) => strip(html).includes(word)).map((word) => `the page shows ${JSON.stringify(word)}`);
  // The case's id in a link's query, and in the window form's and the kinds' form's own `case` field (GG3h; FC6 part 4), which send it as
  // that query does.
  const page = strip(html)
    .replace(/\shref="\/cases(?:\/timeline|\/graph)?\?case=[^"]*"/g, "")
    // FC6 part 5: Save as a trend's form sends the case in its address, as a link's query does.
    .replace(/\saction="\/reports\/trends\?case=[^"]*"/g, "")
    .replace(/<input type="hidden" name="case" value="[^"]+">/g, "");
  for (const id of ids) if (page.includes(id)) found.push(`the page shows the id ${JSON.stringify(id)} outside a link's query`);
  return found;
}

/** What a failed read draws: an alert, and no chart, no table, no bar (TL11). */
function failedProblems(html: string): string[] {
  const found: string[] = [];
  if (!new RegExp(`<p role="alert">${TIMELINE_WORDS.unreadable.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}</p>`).test(mainOf(html).replace(/&#39;/g, "'"))) found.push("the page does not say, as an alert, that the timeline could not be read");
  if (/<(svg|table)\b/.test(mainOf(html))) found.push("a failed read draws a chart or a table");
  return found;
}

// ------------------------------------------------------------------------------------------------ what the page should draw

const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
/** A day as the page says it, written here again from the calendar (not from the page's module): "Monday 2 March 2026". */
const dayWords = (iso: string): string => {
  const at = new Date(iso);
  return `${WEEKDAYS[(at.getUTCDay() + 6) % 7] as string} ${at.getUTCDate()} ${MONTHS[at.getUTCMonth()] as string} ${at.getUTCFullYear()}`;
};
const r2 = (n: number): number => Math.round(n * 100) / 100;

interface Bucket {
  start: string;
  end: string;
  count: number;
}
const bucketsOf = (events: TimelineCase["events"], interval: number): Bucket[] =>
  (histogramOf(events.filter((e) => (e.marking ?? 0) <= CLEARANCE), { bucketing: "fixed_interval", interval_seconds: interval })["buckets"] as Bucket[]);
const countOf = (events: TimelineCase["events"]): number => events.filter((e) => (e.marking ?? 0) <= CLEARANCE).length;

/**
 * Every fault in the count over time as drawn against what the route sent (TL1 to TL4): the rows, the bars and their geometry. R208
 * (TL40): the table pages at 26 rows, so `pages` is each page of it in order (one page, or the html of one); its rows are read across
 * them all, and every page must draw every bar, the same bars.
 */
function densityProblems(pages: string | readonly string[], buckets: readonly Bucket[]): string[] {
  const found: string[] = [];
  const all = typeof pages === "string" ? [pages] : pages;
  const html = all[0] ?? "";
  const tables = all.map((one) => tablesOf(one)[0]);
  const first = tables[0];
  if (!first || tables.some((t) => t === undefined)) return ["a page has no table of the periods"];
  const table = { columns: first.columns, rows: tables.flatMap((t) => t?.rows ?? []) };
  if (JSON.stringify(table.columns) !== JSON.stringify(TIMELINE_WORDS.periodColumns)) found.push(`the columns are ${JSON.stringify(table.columns)}`);
  if (table.rows.length !== buckets.length) found.push(`the table has ${table.rows.length} rows, the route sent ${buckets.length}`);
  const bars = rectsOf(html, "timeline-chart__bar");
  if (bars.length !== buckets.length) found.push(`the chart has ${bars.length} bars, the route sent ${buckets.length}`);
  all.forEach((one, p) => {
    if (JSON.stringify(rectsOf(one, "timeline-chart__bar")) !== JSON.stringify(bars)) found.push(`page ${p + 1} does not draw every bar`);
  });
  const most = Math.max(...buckets.map((b) => b.count));
  const t0 = Date.parse(buckets[0]?.start ?? "");
  const span = Date.parse(buckets[buckets.length - 1]?.end ?? "") - t0;
  buckets.forEach((b, i) => {
    const row = table.rows[i];
    if (row?.cells[0] !== b.count.toLocaleString("en-GB")) found.push(`row ${i} says ${JSON.stringify(row?.cells[0])}, the route ${b.count}`);
    const bar = bars[i];
    if (!bar) return;
    const height = r2((b.count / most) * TALLEST);
    if (bar.height !== height || bar.y !== r2(BAR_BASE - height)) found.push(`bar ${i} is ${bar.height} high at ${bar.y}, not ${height} for its row's ${b.count}`);
    const x = r2(PLOT_LEFT + ((Date.parse(b.start) - t0) / span) * PLOT_WIDTH);
    const width = r2(((Date.parse(b.end) - Date.parse(b.start)) / span) * PLOT_WIDTH);
    if (bar.x !== x || bar.width !== width) found.push(`bar ${i} is at ${bar.x} ${bar.width} wide, not at ${x} ${width} wide for its period`);
    if (row && bar.title !== `${row.head}: ${row.cells[0] as string} ${b.count === 1 ? "event" : "events"}`) found.push(`bar ${i}'s title ${JSON.stringify(bar.title)} is not its row's`);
  });
  return found;
}

/** Each page of the count over time's table, from `path`, following its Next page link (R208: TL40) until there is none. */
async function pagesOf(w: World, path: string): Promise<string[]> {
  const pages: string[] = [];
  let next: string | undefined = path;
  while (next !== undefined && pages.length < 100) {
    const html: string = (await getAs(w, next)).text;
    pages.push(html);
    const nav: string = new RegExp(`<nav aria-label="${TIMELINE_WORDS.periodPages}">([\\s\\S]*?)</nav>`).exec(html)?.[1] ?? "";
    const link: string | undefined = /<a href="([^"]*)">Next page<\/a>/.exec(nav)?.[1];
    next = link === undefined ? undefined : unescape(link);
  }
  return pages;
}

/** The weekday and hour grid, counted here again from the events: `grid[weekday][hour]`, Monday first. */
function gridOf(events: TimelineCase["events"]): number[][] {
  const grid = Array.from({ length: 7 }, () => Array.from({ length: 24 }, () => 0));
  for (const e of events.filter((one) => (one.marking ?? 0) <= CLEARANCE)) {
    const at = new Date(e.at);
    const day = grid[(at.getUTCDay() + 6) % 7] as number[];
    day[at.getUTCHours()] = (day[at.getUTCHours()] ?? 0) + 1;
  }
  return grid;
}

/** Every fault in the weekday and hour grid as drawn against the events (TL4, TL5). */
function gridProblems(html: string, events: TimelineCase["events"]): string[] {
  const found: string[] = [];
  const grid = gridOf(events);
  const total = grid.flat().reduce((a, b) => a + b, 0);
  const most = Math.max(...grid.flat());
  const table = tablesOf(html)[0];
  if (!table) return ["the page has no table of the grid"];
  const hours = Array.from({ length: 24 }, (_, h) => `${String(h).padStart(2, "0")}:00`);
  if (JSON.stringify(table.columns) !== JSON.stringify(["Day", ...hours, "Total", "Share of all events"])) found.push(`the columns are ${JSON.stringify(table.columns)}`);
  if (JSON.stringify(table.rows.map((r) => r.head)) !== JSON.stringify(WEEKDAYS)) found.push(`the rows are ${JSON.stringify(table.rows.map((r) => r.head))}, not Monday first`);
  let shares = 0;
  grid.forEach((counts, d) => {
    const row = table.rows[d];
    const day = counts.reduce((a, b) => a + b, 0);
    if (JSON.stringify(row?.cells.slice(0, 24)) !== JSON.stringify(counts.map(String))) found.push(`${WEEKDAYS[d] as string}'s hours are not its counts`);
    if (row?.cells[24] !== String(day)) found.push(`${WEEKDAYS[d] as string}'s total is ${JSON.stringify(row?.cells[24])}, not ${day}`);
    const share = Math.round((day / total) * 100);
    if (row?.cells[25] !== `${share}%`) found.push(`${WEEKDAYS[d] as string}'s share is ${JSON.stringify(row?.cells[25])}, not ${share}%`);
    shares += share;
  });
  if (Math.abs(shares - 100) > 3) found.push(`the shares sum to ${shares}`);
  const cells = rectsOf(html, "timeline-grid__cell");
  if (cells.length !== 168) found.push(`the grid has ${cells.length} cells, not 168`);
  cells.forEach((cell, i) => {
    const count = (grid[Math.floor(i / 24)] as number[])[i % 24] as number;
    const step = count === 0 ? 0 : Math.ceil((count / most) * 5);
    if (!cell.cls.split(" ").includes(`timeline-grid__cell--${step}`)) found.push(`cell ${i} is ${JSON.stringify(cell.cls)}, not step ${step} for its ${count}`);
    if (!cell.title.endsWith(`: ${count} ${count === 1 ? "event" : "events"}`)) found.push(`cell ${i}'s title ${JSON.stringify(cell.title)} is not its count`);
  });
  return found;
}

// ------------------------------------------------------------------------------------------------ the census (TL13)

type Census = Record<keyof typeof CENSUS, { drawn: readonly string[]; left: readonly string[] }>;
const CENSUS_LIMIT_MS = 60_000;

/** A change of each field, on a real answer: the page must change for a drawn one and not for a left-out one. */
const CHANGES: Record<string, (body: Record<string, unknown>) => void> = {
  "Histogram.bucketing": (b) => void (b["bucketing"] = "categorical"),
  "Histogram.buckets": (b) => void (b["buckets"] = (b["buckets"] as unknown[]).slice(1)),
  "Histogram.total": (b) => void (b["total"] = (b["total"] as number) + 1),
  "HistogramBucket.start": (b) => void ((b["buckets"] as Record<string, unknown>[])[0]!["start"] = "1999-01-01T00:00:00Z"),
  "HistogramBucket.end": (b) => void ((b["buckets"] as Record<string, unknown>[])[0]!["end"] = "2099-01-01T00:00:00Z"),
  "HistogramBucket.weekday": (b) => void ((b["buckets"] as Record<string, unknown>[])[0]!["weekday"] = 6),
  "HistogramBucket.hour": (b) => void ((b["buckets"] as Record<string, unknown>[])[0]!["hour"] = 23),
  "HistogramBucket.label": (b) => (b["buckets"] as Record<string, unknown>[]).forEach((one) => void (one["label"] = "a label")),
  "HistogramBucket.count": (b) => {
    const first = (b["buckets"] as Record<string, unknown>[])[0]!;
    first["count"] = (first["count"] as number) + 1;
    b["total"] = (b["total"] as number) + 1;
  },
  "CaseEvents.has_events": (b) => void (b["has_events"] = true),
  "CaseEvents.held_by": (b) => void (b["held_by"] = (b["held_by"] as unknown[]).slice(1)),
  "CaseEventHolder.investigation_id": (b) => void ((b["held_by"] as Record<string, unknown>[])[0]!["investigation_id"] = "c-other"),
  "CaseEventHolder.name": (b) => void ((b["held_by"] as Record<string, unknown>[])[0]!["name"] = "Another name"),
  // FC6 part 2: the List view's page of events and the chosen event (one event, so both reads take the same answer).
  "CaseEventPage.total": (b) => void (b["total"] = (b["total"] as number) + 1),
  "CaseEventPage.events": (b) => void (b["events"] = []),
  "CaseEventRow.event_id": (b) => void ((b["events"] as Record<string, unknown>[])[0]!["event_id"] = "ev-another"),
  "CaseEventRow.edge_type": (b) => void ((b["events"] as Record<string, unknown>[])[0]!["edge_type"] = "VISITED"),
  "CaseEventRow.occurred_at": (b) => void ((b["events"] as Record<string, unknown>[])[0]!["occurred_at"] = "1999-01-01T00:00:00Z"),
  "CaseEventRow.source": (b) => void ((b["events"] as Record<string, unknown>[])[0]!["source"] = { id: "n-else", label: "Someone else" }),
  "CaseEventRow.target": (b) => void ((b["events"] as Record<string, unknown>[])[0]!["target"] = { id: "n-elsewhere", label: "Somewhere else" }),
  "CaseEventEnd.id": (b) => void (((b["events"] as Record<string, unknown>[])[0]!["source"] as Record<string, unknown>)["id"] = "n-another"),
  "CaseEventEnd.label": (b) => void (((b["events"] as Record<string, unknown>[])[0]!["source"] as Record<string, unknown>)["label"] = "Another name"),
};

/** Which page a field is seen on: the grid for a weekday or an hour, the holders' sentence for theirs, the count over time otherwise. */
interface CensusWorlds {
  counts: World;
  holders: World;
}

async function pagesFor(worlds: CensusWorlds, field: string, change?: (body: Record<string, unknown>) => void): Promise<string> {
  const [model] = field.split(".");
  const real = (body: Record<string, unknown>): Record<string, unknown> => {
    const copy = JSON.parse(JSON.stringify(body)) as Record<string, unknown>;
    change?.(copy);
    return copy;
  };
  if (model === "CaseEvents" || model === "CaseEventHolder") {
    const body = { has_events: false, held_by: [{ investigation_id: "c-ferry", name: "Ferry crossings" }, { investigation_id: "c-pier", name: null }] };
    worlds.holders.fixture.holders_answer = { status: 200, body: real(body) };
    return (await getAs(worlds.holders, pageOf(CASE))).text;
  }
  if (model === "CaseEventPage" || model === "CaseEventRow" || model === "CaseEventEnd") {
    // One event of the case's hundred, chosen on the List view: its row, the count said, and its panel with each item's address.
    const body = eventPageOf(FORTY.map(eventOf).filter((e) => e.marking <= CLEARANCE), 0, 1);
    worlds.counts.fixture.events_answer = () => ({ status: 200, body: real(body) });
    return (await getAs(worlds.counts, `${pageOf(CASE, "list")}&event=ev-0099`)).text;
  }
  const week = field === "HistogramBucket.weekday" || field === "HistogramBucket.hour";
  // FC6 part 4: a bucket's label is drawn by the kinds' counts (`categorical`), so it is tried there; every other field on the count or
  // the grid, the kinds' read then answered as the fixture answers it.
  const kinds = field === "HistogramBucket.label";
  const seen = FORTY.filter((e) => (e.marking ?? 0) <= CLEARANCE).map(eventOf);
  const body = histogramOf(seen, kinds ? { bucketing: "categorical" } : week ? { bucketing: "weekday_hour" } : { bucketing: "fixed_interval", interval_seconds: DAY });
  worlds.counts.fixture.histogram_answer = (_n, asked) => ((asked["bucketing"] === "categorical") === kinds ? { status: 200, body: real(body) } : undefined);
  return (await getAs(worlds.counts, pageOf(CASE, week ? "week" : undefined))).text;
}

async function censusProblems(census: Census): Promise<string[]> {
  const found: string[] = [];
  const worlds: CensusWorlds = { counts: await world(), holders: await world({ events: [] }) };
  for (const [model, { drawn, left }] of Object.entries(census)) {
    for (const field of [...drawn, ...left]) {
      const name = `${model}.${field}`;
      const change = CHANGES[name];
      if (!change) {
        found.push(`${name} has no change to try`);
        continue;
      }
      // The main landmark: what the page draws from the answer (the layout around it carries each session's own token).
      const same = mainOf(await pagesFor(worlds, name)) === mainOf(await pagesFor(worlds, name, change));
      if (drawn.includes(field) && same) found.push(`${name} is drawn but changes nothing`);
      if (left.includes(field) && !same) found.push(`${name} is left out but changes the page`);
    }
  }
  return found;
}

// ------------------------------------------------------------------------------------------------ the source checks (TL14)

const AMERICAN = /\b(color|center|organization|behavior|analyze|favorite|gray|canceled|license[ds]?)\b/;
const withoutComments = (text: string): string => text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1").replace(/\{#[\s\S]*?#\}/g, "");
const sourcesOfThePage = (): { name: string; text: string }[] =>
  ["server/timeline.ts", "server/views/timelineWords.ts", "views/timeline.njk"].map((name) => ({ name, text: read(PAGES_DIR, name) }));
/**
 * The page's code chooses nothing of what is drawn: no filter, sort, slice or cut, in the module, its words or its template. The one
 * cut the specification allows (R208: TL40) is the table's page of the periods, `pageOfPeriods` in the words, whose pages together are
 * every row (TL40 proves it); its body alone is passed over, and a cut anywhere else is still found (TL16's plants).
 */
const PAGE_OF_PERIODS = /export function pageOfPeriods\b[\s\S]*?\n\}\n/;
function choosingProblems(sources: readonly { name: string; text: string }[]): string[] {
  const found: string[] = [];
  for (const s of sources) {
    const code = withoutComments(s.name === "server/views/timelineWords.ts" ? s.text.replace(PAGE_OF_PERIODS, "") : s.text);
    for (const m of code.matchAll(/\.(filter|sort|slice|splice|toSorted)\(|\|\s*(sort|truncate|first|last|batch|slice)\b/g)) found.push(`${s.name} chooses what is drawn: ${m[0]}`);
  }
  return found;
}

// ------------------------------------------------------------------------------------------------ the cases

describe("a case's timeline, on the GOV.UK tree (scenario TL)", () => {
  it("TL1: by the day, the case alone in the filter (the kinds' counts by their own read, the case alone too); the total said; one row and one bar a day that holds events, and the empty days said", async () => {
    const w = await world();
    const res = await getAs(w, pageOf(CASE));
    expect(res.status).toBe(200);
    expect(calls(w.conduit)).toEqual([ask(CASE, "fixed_interval", DAY), kindsAsk(CASE), RIGHTS_READ, ...FRAME_READS]);
    const body = JSON.parse(w.conduit.calls[0]?.body ?? "{}") as { filter: Record<string, unknown> };
    expect(Object.keys(body.filter)).toEqual(["investigation_scope"]);
    // FC6 part 4: nothing chosen, nothing narrowed: no `edge_types` or `node_ids` in either read.
    const counts = JSON.parse(w.conduit.calls[1]?.body ?? "{}") as { filter: Record<string, unknown>; bucketing: string; field: string };
    expect([Object.keys(counts.filter), counts.bucketing, counts.field]).toEqual([["investigation_scope"], "categorical", "edge_type"]);
    const buckets = bucketsOf(FORTY, DAY);
    expect(buckets).toHaveLength(40);
    // R208 (TL40): 40 rows, across the table's two pages.
    const pages = await pagesOf(w, pageOf(CASE));
    expect(pages).toHaveLength(2);
    expect(densityProblems(pages, buckets)).toEqual([]);
    expect(pages.flatMap((one) => tablesOf(one)[0]?.rows ?? []).map((r) => r.head)).toEqual(buckets.map((b) => dayWords(b.start)));
    expect(mainText(res.text)).toContain("Counted by the day.");
    expect(mainText(res.text)).toContain(`${countOf(FORTY)} events in all.`);
    expect(mainText(res.text)).toContain("Periods with no events are not listed.");
    expect(mainText(res.text)).toContain("Times are in UTC.");
    expect(headings(mainOf(res.text))[0]).toEqual({ level: 1, text: "The case's timeline" });
  });

  it("TL2: every event on one day is asked again by the hour, and drawn by the hour", async () => {
    const w = await world({ events: ONE_DAY });
    const res = await getAs(w, pageOf(CASE));
    expect(calls(w.conduit)).toEqual([ask(CASE, "fixed_interval", DAY), ask(CASE, "fixed_interval", 3600), kindsAsk(CASE), RIGHTS_READ, ...FRAME_READS]);
    const buckets = bucketsOf(ONE_DAY, 3600);
    expect(buckets.length).toBeLessThanOrEqual(24);
    expect(densityProblems(res.text, buckets)).toEqual([]);
    expect(tablesOf(res.text)[0]?.rows.map((r) => r.head)).toEqual([
      "Thursday 14 May 2026, 09:00 to 10:00",
      "Thursday 14 May 2026, 10:00 to 11:00",
      "Thursday 14 May 2026, 14:00 to 15:00",
      "Thursday 14 May 2026, 23:00 to 00:00",
    ]);
    expect(mainText(res.text)).toContain("Counted by the hour.");
    expect(mainText(res.text)).not.toContain("Counted by the day.");
  });

  it("TL3: a span over 400 days is asked again by 7 days, then by 30 and by 365, nothing cut and the total the same", async () => {
    const six = await world({ events: SIX_YEARS });
    const res = await getAs(six, pageOf(CASE));
    expect(calls(six.conduit)).toEqual([ask(CASE, "fixed_interval", DAY), ask(CASE, "fixed_interval", 7 * DAY), kindsAsk(CASE), RIGHTS_READ, ...FRAME_READS]);
    const weeks = bucketsOf(SIX_YEARS, 7 * DAY);
    expect(bucketsOf(SIX_YEARS, DAY).length).toBeGreaterThan(400);
    expect(weeks.length).toBeLessThanOrEqual(400);
    expect(densityProblems(await pagesOf(six, pageOf(CASE)), weeks)).toEqual([]);
    // Epoch-aligned weeks start on a Thursday: the first period's start is said, and each row its own start and end.
    expect(mainText(res.text)).toContain("Counted in 7-day periods, from Thursday 26 December 2019.");
    expect(tablesOf(res.text)[0]?.rows[0]?.head).toBe("Thursday 26 December 2019 to Wednesday 1 January 2020");
    expect(mainText(res.text)).toContain(`${SIX_YEARS.length} events in all.`);

    const decades = await world({ events: DECADES });
    const long = await getAs(decades, pageOf(CASE));
    expect(calls(decades.conduit)).toEqual([...[1, 7, 30, 365].map((n) => ask(CASE, "fixed_interval", n * DAY)), kindsAsk(CASE), RIGHTS_READ, ...FRAME_READS]);
    expect(bucketsOf(DECADES, 30 * DAY).length).toBeGreaterThan(400);
    const longPages = await pagesOf(decades, pageOf(CASE));
    expect(densityProblems(longPages, bucketsOf(DECADES, 365 * DAY))).toEqual([]);
    expect(mainText(long.text)).toMatch(/Counted in 365-day periods, from [A-Z][a-z]+day \d+ [A-Z][a-z]+ \d{4}\./);
    expect(mainText(long.text)).toContain(`${DECADES.length.toLocaleString("en-GB")} events in all.`);
    const sum = longPages.flatMap((one) => tablesOf(one)[0]?.rows ?? []).reduce((n, r) => n + Number((r.cells[0] ?? "").replace(/,/g, "")), 0);
    expect(sum).toBe(DECADES.length);
  });

  it("TL4: each bar is its row's count in its period's place, and each grid cell's class its count's step", async () => {
    const w = await world();
    expect(densityProblems(await pagesOf(w, pageOf(CASE)), bucketsOf(FORTY, DAY))).toEqual([]);
    expect(gridProblems((await getAs(w, pageOf(CASE, "week"))).text, FORTY)).toEqual([]);
  });

  it("TL5: by weekday and hour, one read; seven rows Monday first, 24 hours, each day's total and share; the grid of 168 cells", async () => {
    const w = await world();
    const res = await getAs(w, pageOf(CASE, "week"));
    expect(res.status).toBe(200);
    expect(calls(w.conduit)).toEqual([ask(CASE, "weekday_hour"), kindsAsk(CASE), RIGHTS_READ, ...FRAME_READS]);
    expect(gridProblems(res.text, FORTY)).toEqual([]);
    expect(mainText(res.text)).toContain("Times are in UTC.");
    expect(tablesOf(res.text)[0]?.caption).toBe("Events by weekday and hour, in UTC");
    // `view=time` is the count over time, as no view is.
    w.conduit.calls.splice(0);
    await getAs(w, pageOf(CASE, "time"));
    expect(calls(w.conduit)).toEqual([ask(CASE, "fixed_interval", DAY), kindsAsk(CASE), RIGHTS_READ, ...FRAME_READS]);
  });

  it("TL6: whole in structure, no inline style, no script but the data block, its stops in order on both views", async () => {
    const w = await world();
    for (const view of [undefined, "week"]) {
      const res = await getAs(w, pageOf(CASE, view));
      expect(structureProblems(res.text), view).toEqual([]);
      expect(scriptsOffProblems(res.text), view).toEqual([]);
      const other = view === "week" ? { href: pageOf(CASE, "time"), text: "Over time" } : { href: pageOf(CASE, "week"), text: "By weekday and hour" };
      // GG3h's window form comes after the views' links: its two date boxes and Show, in that order. FC6: List is the third view; on the
      // count over time, Show one week at a time follows the forms. FC6 part 4: the kinds' form follows the window's: a box (FORTY's one
      // kind, Called) and Show these kinds.
      const weekByWeek = view === "week" ? [] : [`${pageOf(CASE, "time")}&from=2026-03-02&to=2026-03-08`];
      // FC6 part 5 and S1: Save as a trend's form is drawn only for a holder of run_analysis, and this file's reader's rights are not
      // read here (the fixture serves them only where a test asks: TL36 to TL38), so no form and no stop; the walks hold the right.
      const trend: string[] = [];
      // R208 (TL40): FORTY's 40 periods page at 26, so the count over time's table is followed by its Next page.
      const periodPages = view === "week" ? [] : [`${pageOf(CASE, "time")}&page=2`];
      expect(focusable(res.text).map((s) => unescape(s.href ?? s.text))).toEqual(["#main", "/", "/account", "Sign out", other.href, pageOf(CASE, "list"), "", "", "Show", "", "Show these kinds", ...weekByWeek, ...periodPages, ...trend, `/cases?case=${CASE}`, "/", ...FOOTER_HREFS]);
      expect(focusable(res.text)[4]?.text).toBe(other.text);
    }
  });

  it("TL7: no events of its own: the holders asked once, each named a link to its case, in the route's order", async () => {
    const w = await world({ events: [] });
    const res = await getAs(w, pageOf(CASE));
    expect(calls(w.conduit)).toEqual([ask(CASE, "fixed_interval", DAY), `GET ${holdersOf(CASE)}`, ...FRAME_READS]);
    const sentence = /<p>(This case holds no events of its own[\s\S]*?)<\/p>/.exec(mainOf(res.text))?.[1] ?? "";
    expect(unescape(sentence.replace(/<[^>]+>/g, ""))).toBe(
      "This case holds no events of its own: events stay with the case they were loaded into. The events of the datasets it reads are in Ferry crossings and an untitled case.",
    );
    expect([...sentence.matchAll(/<a href="([^"]+)">([^<]+)<\/a>/g)].map((m) => [unescape(m[1] as string), m[2]])).toEqual([
      ["/cases/graph?case=c-ferry", "Ferry crossings"],
      ["/cases/graph?case=c-pier", "an untitled case"],
    ]);
    expect(rectsOf(res.text, "timeline-chart__bar")).toEqual([]);
    expect(tablesOf(res.text)).toEqual([]);
    // The same for the grid.
    w.conduit.calls.splice(0);
    const week = await getAs(w, pageOf(CASE, "week"));
    expect(calls(w.conduit)).toEqual([ask(CASE, "weekday_hour"), `GET ${holdersOf(CASE)}`, ...FRAME_READS]);
    expect(mainText(week.text)).toContain("are in Ferry crossings and an untitled case");
  });

  it("TL8: no events and no holder: the case has no dated events, with no chart and no table", async () => {
    const w = await world({ events: [], cases: [harbour([]), { id: "c-ferry", name: "Ferry", owning_unit: UNIT, datasets: [], events: FORTY }] });
    const res = await getAs(w, pageOf(CASE));
    expect(calls(w.conduit)).toEqual([ask(CASE, "fixed_interval", DAY), `GET ${holdersOf(CASE)}`, ...FRAME_READS]);
    expect(mainText(res.text)).toContain("This case has no dated events.");
    expect(mainOf(res.text)).not.toMatch(/<(svg|table)\b/);
    expect(mainText(res.text)).not.toContain("Periods with no events");
    // A holders' answer that says the case does hold events (none dated): the same sentence.
    const odd = await world({ events: [], holders_answer: { status: 200, body: { has_events: true, held_by: [] } } });
    expect(mainText((await getAs(odd, pageOf(CASE))).text)).toContain("This case has no dated events.");
  });

  it("TL9: no level, another unit, no such case: the very page of a path nothing serves (no right: the right in words), after one call; a bad query asks nothing", async () => {
    const w = await world();
    const unknown = await getAs(w, NOWHERE);
    expect(unknown.status).toBe(404);
    for (const caseId of ["c-unshared", "c-away", "c-no-such-case"]) {
      for (const view of [undefined, "week"]) {
        w.conduit.calls.splice(0);
        const res = await getAs(w, pageOf(caseId, view));
        expect(refusalProblems(res, unknown), `${caseId} ${view}`).toEqual([]);
        expect(calls(w.conduit), caseId).toEqual([view === "week" ? ask(caseId, "weekday_hour") : ask(caseId, "fixed_interval", DAY)]);
      }
    }
    // No right: since 0.7.5 (REQ-044, slice T1) the route's 403 right_required says the right in words (a 403), never "Page not found";
    // it is true of the person whatever the case, so it says nothing of the case. timeline-ux.test.ts TX3 holds the words.
    const unrighted = await world({ rights: [] });
    const noRight = await getAs(unrighted, pageOf(CASE));
    expect(noRight.status).toBe(403);
    expect(mainText(noRight.text)).toContain(RIGHT_NEEDED_WORDS.happened("investigate", TIMELINE_WORDS.rightDoing));
    expect(mainText(noRight.text)).not.toContain("Page not found");
    expect(noRight.text).not.toContain("right_required");
    // The holders' own refusal is the same page.
    const holders = await world({ events: [], holders_answer: { status: 404, body: NOT_FOUND_CASE } });
    expect(refusalProblems(await getAs(holders, pageOf(CASE)), await getAs(holders, NOWHERE))).toEqual([]);
    const queries = ["", "?case=", `?case=${CASE}&case=c-ferry`, "?case=.", "?case=..", "?case=%2E%2E", `?case=${CASE}&view=month`, `?case=${CASE}&view=`, `?case=${CASE}&view=week&view=time`, `?view=week`];
    for (const query of queries) {
      w.conduit.calls.splice(0);
      const res = await getAs(w, `${PATH}${query}`);
      expect(refusalProblems(res, unknown), query).toEqual([]);
      expect(calls(w.conduit), query).toEqual([]);
    }
  });

  it("TL10: a body missing any field the models send, of the wrong shape, of another bucketing, out of order or mis-totalled is could not be read", async () => {
    const day = histogramOf(FORTY.filter((e) => (e.marking ?? 0) <= CLEARANCE), { bucketing: "fixed_interval", interval_seconds: DAY });
    const week = histogramOf(FORTY.filter((e) => (e.marking ?? 0) <= CLEARANCE), { bucketing: "weekday_hour" });
    const holders = { has_events: false, held_by: [{ investigation_id: "c-ferry", name: "Ferry crossings" }] };
    const copy = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;
    const bodies: [string, string | undefined, Record<string, unknown>, "histogram" | "holders"][] = [];
    for (const field of REQUIRED.Histogram) {
      const b = copy(day);
      delete b[field];
      bodies.push([`Histogram.${field}`, undefined, b, "histogram"]);
    }
    for (const field of REQUIRED.HistogramBucket) {
      for (const [view, source] of [[undefined, day], ["week", week]] as const) {
        const b = copy(source);
        delete (b["buckets"] as Record<string, unknown>[])[0]![field];
        bodies.push([`HistogramBucket.${field} ${view ?? "time"}`, view, b, "histogram"]);
      }
    }
    for (const field of REQUIRED.CaseEvents) {
      const b = copy(holders) as Record<string, unknown>;
      delete b[field];
      bodies.push([`CaseEvents.${field}`, undefined, b, "holders"]);
    }
    for (const field of REQUIRED.CaseEventHolder) {
      const b = copy(holders) as Record<string, unknown>;
      delete (b["held_by"] as Record<string, unknown>[])[0]![field];
      bodies.push([`CaseEventHolder.${field}`, undefined, b, "holders"]);
    }
    const wrong = (change: (b: Record<string, unknown>) => void, source = day): Record<string, unknown> => {
      const b = copy(source);
      change(b);
      return b;
    };
    bodies.push(["another bucketing", undefined, wrong((b) => void (b["bucketing"] = "weekday_hour")), "histogram"]);
    bodies.push(["the grid's answer for the count over time", undefined, copy(week), "histogram"]);
    bodies.push(["a count as text", undefined, wrong((b) => void ((b["buckets"] as Record<string, unknown>[])[0]!["count"] = "3")), "histogram"]);
    bodies.push(["a start that is not a time", undefined, wrong((b) => void ((b["buckets"] as Record<string, unknown>[])[0]!["start"] = "soon")), "histogram"]);
    bodies.push(["periods out of order", undefined, wrong((b) => void (b["buckets"] as unknown[]).reverse()), "histogram"]);
    bodies.push(["a total not the buckets' sum", undefined, wrong((b) => void (b["total"] = (b["total"] as number) + 1)), "histogram"]);
    bodies.push(["a weekday of 7", "week", wrong((b) => void ((b["buckets"] as Record<string, unknown>[])[0]!["weekday"] = 7), week), "histogram"]);
    bodies.push(["a cell twice", "week", wrong((b) => void (b["buckets"] as unknown[]).push((b["buckets"] as unknown[])[0]), week), "histogram"]);
    bodies.push(["held_by not a list", undefined, { has_events: false, held_by: "c-ferry" }, "holders"]);
    const counts = await world();
    const holding = await world({ events: [] });
    for (const [label, view, body, route] of bodies) {
      const w = route === "holders" ? holding : counts;
      if (route === "holders") w.fixture.holders_answer = { status: 200, body };
      else w.fixture.histogram_answer = () => ({ status: 200, body });
      const res = await getAs(w, pageOf(CASE, view));
      expect(res.status, label).toBe(502);
      expect(failedProblems(res.text), label).toEqual([]);
    }
  }, CENSUS_LIMIT_MS);

  it("TL11: a failed read draws nothing of the timeline (502); an ended session says to sign in again (401)", async () => {
    const failures: WorldOptions[] = [
      { histogram_answer: () => ({ status: 500, body: {} }) },
      { histogram_answer: () => ({ status: 429, body: { detail: "slow down" } }) },
      { histogram_answer: () => ({ status: 422, body: { detail: [] } }) },
      { histogram_answer: () => ({ status: 200, body: "not json" }) },
      // The first read answers; the second, by the hour, fails: nothing is drawn of either.
      { events: ONE_DAY, histogram_answer: (n) => (n === 1 ? { status: 500, body: {} } : undefined) },
      { no_answer: "histogram" },
      { events: [], holders_answer: { status: 500, body: {} } },
      { events: [], no_answer: "holders" },
    ];
    for (const options of failures) {
      const w = await world(options);
      const res = await getAs(w, pageOf(CASE));
      expect(res.status, JSON.stringify(options)).toBe(502);
      expect(failedProblems(res.text)).toEqual([]);
    }
    const closed = await world({ conduitUrl: await closedAddress() });
    expect(failedProblems((await getAs(closed, pageOf(CASE))).text)).toEqual([]);
    const ended = await world({ histogram_answer: () => ({ status: 401, body: { detail: "Not authenticated" } }) });
    const res = await getAs(ended, pageOf(CASE));
    expect(res.status).toBe(401);
    expect(mainText(res.text)).toContain(refusalWords(401, undefined, ""));
    expect(mainOf(res.text)).not.toMatch(/<(svg|table)\b/);
  });

  it("TL12: no id is in the page but the case's and a holder's, each only in a link's query", async () => {
    const w = await world();
    for (const view of [undefined, "week"]) expect(idProblems((await getAs(w, pageOf(CASE, view))).text, [CASE, "c-ferry", "c-pier"])).toEqual([]);
    const none = await world({ events: [] });
    expect(idProblems((await getAs(none, pageOf(CASE))).text, [CASE, "c-ferry", "c-pier"])).toEqual([]);
    // FC6: an event's id and its items' ids only in a link's query, on the List view, a week and a chosen event.
    const ids = [CASE, "ev-0099", "ev-0098", "n-from-99", "n-to-99"];
    for (const path of [pageOf(CASE, "list"), `${pageOf(CASE, "list")}&event=ev-0099`, `${pageOf(CASE)}&from=2026-06-22&to=2026-06-28&event=ev-0099`]) {
      expect(idProblems((await getAs(w, path)).text, ids), path).toEqual([]);
    }
  });

  it("TL13: every field of the four models is drawn or named as left out; a drawn field changes the page and a left-out one does not", async () => {
    expect(await censusProblems(CENSUS)).toEqual([]);
  }, CENSUS_LIMIT_MS);

  it("TL14: the GOV.UK tree serves the page; the lists and the case page name it; its words are British", async () => {
    const page = PAGES.find((p) => p.path === PATH);
    expect(page?.id).toBe("timeline-playback");
    expect(page?.trees).toEqual(["govuk"]);
    expect(page?.methods).toEqual(["GET"]);
    expect(read(PAGES_DIR, "tree-govuk", "routes.yaml")).toMatch(/^ {2}- \/cases\/timeline$/m);
    // The page's module imports the shared package's sentence parts, so the build bundles it with the package's own source.
    expect(sharedPackageEntries(join(PAGES_DIR, "server"))).toContain(join(PAGES_DIR, "server", "timeline.ts"));
    // GR1a's case page links to it, by the case page's own view and template.
    const view = caseView(
      CASE,
      { id: CASE, name: "Harbour watch", created_at: "2026-10-02T09:05:00Z", created_by: "acct", owning_unit: UNIT, domains: [], datasets: [] },
      { priority: "", requirements: [] },
      [],
      [{ id: CASE, name: "Harbour watch", created_at: "2026-10-02T09:05:00Z", created_by: "acct", domains: [], tab_hidden: false, datasets: [], dataset_ids: [], level: "viewer" }],
    );
    expect(view?.timeline).toBe(pageOf(CASE));
    // Slice C1: the case page's link is drawn from its list of the pages a case has, not typed into its template.
    expect(partHrefs(CASE, PAGES)).toContain(pageOf(CASE));
    const g = await world();
    for (const method of ["post", "put", "patch", "delete"] as const) {
      const r = await request(g.app)[method](pageOf(CASE)).set("Cookie", g.cookie).set("X-CSRF-Token", g.csrf).type("form").send({ _csrf: g.csrf });
      expect(r.status, method).toBe(404);
    }
    expect(calls(g.conduit)).toEqual([]);
    const sources = sourcesOfThePage();
    for (const s of sources) expect([...withoutComments(s.text).matchAll(new RegExp(AMERICAN.source, "gi"))].map((m) => m[0]), s.name).toEqual([]);
    expect(choosingProblems(sources)).toEqual([]);
  });

  it("TL15: each read as the person with nothing of the browser's; no sign-in asks nothing; markup drawn as text", async () => {
    const w = await world({ events: [] , cases: [harbour([]), { id: "c-ferry", name: "<b>Ferry</b> & <script>x()</script>", owning_unit: UNIT, datasets: ["ds-harbour"], events: FORTY }] });
    const res = await getAs(w, pageOf(CASE)).set("Origin", "http://example.invalid").set("Referer", "http://example.invalid/x").set("X-Forwarded-For", "203.0.113.9");
    expect(w.conduit.calls).toHaveLength(2 + FRAME_READS.length);
    for (const call of w.conduit.calls) {
      expect(call.headers["authorization"]).toBe(`Bearer ${w.reader.token}`);
      for (const header of ["cookie", "origin", "referer", "x-csrf-token", "x-forwarded-for"]) expect(call.headers[header], header).toBeUndefined();
    }
    expect(mainOf(res.text)).toContain("&lt;b&gt;Ferry&lt;/b&gt; &amp; &lt;script&gt;x()&lt;/script&gt;");
    expect(scriptsOffProblems(res.text)).toEqual([]);
    w.conduit.calls.splice(0);
    const unsigned = await request(w.app).get(pageOf(CASE));
    expect(unsigned.status).toBe(302);
    expect(unsigned.headers["location"]).toBe("/session/sign-in");
    expect(calls(w.conduit)).toEqual([]);
  });

  describe("TL16: each check is red against the real page with one thing changed", () => {
    it("TL16: the reads' check fails for inherited or node_ids sent, another interval, the daily answer drawn as one bar, the first 400 days", async () => {
      const real = [ask(CASE, "fixed_interval", DAY)];
      const sentWith = (extra: Record<string, unknown>): string =>
        `POST ${HISTOGRAM} ${JSON.stringify({ filter: { investigation_scope: CASE, ...extra }, bucketing: "fixed_interval", interval_seconds: DAY })}`;
      expect(real).not.toEqual([sentWith({ inherited: { datasets: ["ds-harbour"] } })]);
      expect(real).not.toEqual([sentWith({ node_ids: ["n-1"] })]);
      expect(real).not.toEqual([ask(CASE, "fixed_interval", 3600)]);
      // The daily answer of one day drawn as one bar: one row, not the hours.
      const w = await world({ events: ONE_DAY });
      const page = (await getAs(w, pageOf(CASE))).text;
      const oneBar = page.replace(/<tbody\b[^>]*>[\s\S]*?<\/tbody>/, `<tbody><tr><th scope="row">Thursday 14 May 2026</th><td>5</td></tr></tbody>`);
      expect(densityProblems(oneBar, bucketsOf(ONE_DAY, 3600))).not.toEqual([]);
      // The first 400 days drawn: a page-side cut of the daily answer.
      const six = await world({ events: SIX_YEARS });
      const weeks = await pagesOf(six, pageOf(CASE));
      expect(densityProblems(weeks, bucketsOf(SIX_YEARS, 7 * DAY))).toEqual([]);
      const firstDays = bucketsOf(SIX_YEARS, DAY).slice(0, 400);
      expect(densityProblems(weeks, firstDays)).not.toEqual([]);
    });

    it("TL16: the bars' check fails for a bar from another row's count, a bar out of place; the grid's for Sunday first and a cell's step", async () => {
      const w = await world();
      const pages = await pagesOf(w, pageOf(CASE));
      const real = pages[0] as string;
      const rest = pages.slice(1);
      const buckets = bucketsOf(FORTY, DAY);
      expect(densityProblems(pages, buckets)).toEqual([]);
      const bars = [...real.matchAll(/<rect class="timeline-chart__bar"[^>]*>/g)].map((m) => m[0]);
      const h = (tag: string): string => /height="[^"]*"/.exec(tag)?.[0] ?? "";
      const tallest = bars.find((b) => h(b) === `height="${TALLEST}"`) as string;
      const shorter = bars.find((b) => h(b) !== h(tallest)) as string;
      // The same bar changed on every page, so it is the geometry's check that fails, not every page's sameness (R208).
      expect(densityProblems(pages.map((one) => one.replace(shorter, shorter.replace(h(shorter), h(tallest)))), buckets)).not.toEqual([]);
      const x = (tag: string): string => /\sx="[^"]*"/.exec(tag)?.[0] ?? "";
      expect(densityProblems(pages.map((one) => one.replace(bars[1] as string, (bars[1] as string).replace(x(bars[1] as string), x(bars[2] as string)))), buckets)).not.toEqual([]);
      // R208 (TL40): a page that leaves a bar out, the others whole, is found too.
      expect(densityProblems([real, ...rest.map((one) => one.replace(bars[0] as string, ""))], buckets)).not.toEqual([]);
      const week = (await getAs(w, pageOf(CASE, "week"))).text;
      expect(gridProblems(week, FORTY)).toEqual([]);
      // The table component's own markup (0.7.5 batch 3, slice T1): a row's classes and its first cell's.
      const rows = [...week.matchAll(/<tr\b[^>]*>\s*<th scope="row"[^>]*>(Monday|Sunday)<\/th>[\s\S]*?<\/tr>/g)].map((m) => m[0]);
      const sundayFirst = week.replace(rows[0] as string, "@@").replace(rows[1] as string, rows[0] as string).replace("@@", rows[1] as string);
      expect(sundayFirst).not.toBe(week);
      expect(gridProblems(sundayFirst, FORTY)).not.toEqual([]);
      const cell = /timeline-grid__cell--([1-5])/.exec(week) as RegExpExecArray;
      expect(gridProblems(week.replace(cell[0], `timeline-grid__cell--${cell[1] === "5" ? "4" : "5"}`), FORTY)).not.toEqual([]);
    });

    it("TL16: structure and scripts off fail for a style attribute, a script, innerHTML, a control, a chart unnamed or with no table said", async () => {
      const w = await world();
      const real = (await getAs(w, pageOf(CASE))).text;
      expect(scriptsOffProblems(real)).toEqual([]);
      const bar = /<rect class="timeline-chart__bar"[^>]*>/.exec(real)?.[0] as string;
      expect(scriptsOffProblems(real.replace(bar, bar.replace(/height="[^"]*"/, 'style="height: 40px"')))).not.toEqual([]);
      expect(scriptsOffProblems(real.replace("</main>", '<script src="/x.js"></script></main>'))).not.toEqual([]);
      expect(scriptsOffProblems(real.replace("</main>", "<p data-x=\"innerHTML\"></p></main>"))).not.toEqual([]);
      expect(structureProblems(real)).toEqual([]);
      expect(structureProblems(real.replace("</h1>", '</h1><form method="post" action="/x"><button>Go</button></form>'))).not.toEqual([]);
      expect(structureProblems(real.replace(' role="img"', ""))).not.toEqual([]);
      expect(structureProblems(real.replace(TIMELINE_WORDS.tableFollows, ""))).not.toEqual([]);
      expect(structureProblems(real.replace(/<caption[^>]*>[^<]*<\/caption>/, ""))).not.toEqual([]);
      expect(structureProblems(real.replace("</h1>", "</h1><h3>Skipped</h3>"))).not.toEqual([]);
      // FC6 part 3: the player shown without a script, and one of its controls moved out of it.
      expect(real).toContain('<section id="timeline-player" aria-labelledby="timeline-player-heading" hidden>');
      expect(structureProblems(real.replace('<section id="timeline-player" aria-labelledby="timeline-player-heading" hidden>', '<section id="timeline-player" aria-labelledby="timeline-player-heading">'))).not.toEqual([]);
      expect(structureProblems(real.replace('<div data-part="stepped">', '<div data-part="stepped"><button type="button">Play</button>'))).not.toEqual([]);
      // A link taken out of the tab order.
      const stops = focusable(real.replace('<a href="/cases?case=', '<span data-href="/cases?case=')).map((s) => s.href);
      expect(stops).not.toContain(`/cases?case=${CASE}`);
    });

    it("TL16: the holders' sentence fails for a holder dropped or named without its link; the empty case for an empty chart", async () => {
      const w = await world({ events: [] });
      const real = (await getAs(w, pageOf(CASE))).text;
      const links = (html: string): string[][] => [...mainOf(html).matchAll(/<a href="(\/cases\/graph\?case=c-(?!harbour)[^"]+)">([^<]+)<\/a>/g)].map((m) => [unescape(m[1] as string), m[2] as string]);
      // Each holder opens its case, so its graph (R54).
      const expected = [["/cases/graph?case=c-ferry", "Ferry crossings"], ["/cases/graph?case=c-pier", "an untitled case"]];
      expect(links(real)).toEqual(expected);
      expect(links(real.replace(/ and <a href="\/cases\/graph\?case=c-pier">an untitled case<\/a>/, ""))).not.toEqual(expected);
      expect(links(real.replace('<a href="/cases/graph?case=c-ferry">Ferry crossings</a>', "Ferry crossings"))).not.toEqual(expected);
      const none = await world({ events: [], holders_answer: { status: 200, body: { has_events: false, held_by: [] } } });
      const empty = (await getAs(none, pageOf(CASE))).text;
      expect(mainOf(empty)).not.toMatch(/<(svg|table)\b/);
      expect(mainOf(empty.replace("</h1>", '</h1><svg role="img"></svg><table></table>'))).toMatch(/<(svg|table)\b/);
    });

    it("TL16: the refusal's check fails for its own words and the 403 passed through; the failure's for an empty timeline; ids for one printed", async () => {
      const w = await world();
      const unknown = await getAs(w, NOWHERE);
      const refused = await getAs(w, pageOf("c-away"));
      expect(refusalProblems(refused, unknown)).toEqual([]);
      expect(refusalProblems({ status: 404, text: refused.text.replace("If you typed the web address, check it is correct.", "You may not see this case.") }, unknown)).not.toEqual([]);
      expect(refusalProblems({ status: 403, text: refused.text }, unknown)).not.toEqual([]);
      const failedWorld = await world({ histogram_answer: () => ({ status: 500, body: {} }) });
      const failed = (await getAs(failedWorld, pageOf(CASE))).text;
      expect(failedProblems(failed)).toEqual([]);
      expect(failedProblems(failed.replace('<p role="alert">', "<p>"))).not.toEqual([]);
      expect(failedProblems(failed.replace("</h1>", '</h1><table class="table"></table>'))).not.toEqual([]);
      const real = (await getAs(w, pageOf(CASE))).text;
      expect(idProblems(real, [CASE])).toEqual([]);
      expect(idProblems(real.replace("</h1>", `</h1><p>${CASE}</p>`), [CASE])).not.toEqual([]);
      expect(idProblems(real.replace("</h1>", "</h1><p>investigation_not_found</p>"), [CASE])).not.toEqual([]);
      expect(idProblems(real.replace("</h1>", `</h1><a href="/x?id=${CASE}">x</a>`), [CASE])).not.toEqual([]);
    });

    it("TL16: the census fails for a left-out field claimed as drawn, and a drawn field claimed as left out", async () => {
      const moved = (model: keyof typeof CENSUS, field: string, to: "drawn" | "left"): Census => {
        const { drawn: d, left: l } = CENSUS[model];
        const without = (list: readonly string[]): string[] => list.filter((f) => f !== field);
        return { ...CENSUS, [model]: to === "drawn" ? { drawn: [...d, field], left: without(l) } : { drawn: without(d), left: [...l, field] } };
      };
      const only = (census: Census, model: keyof typeof CENSUS): Census => ({ [model]: census[model] }) as Census;
      // FC6 part 4: no field is left out now. A drawn field claimed as left out is red; and a drawn one whose change touches nothing the
      // page draws (the label tried with a change that leaves it as it was) is red as drawn but changing nothing.
      expect(await censusProblems(only(moved("HistogramBucket", "label", "left"), "HistogramBucket"))).toEqual(["HistogramBucket.label is left out but changes the page"]);
      const tried = CHANGES["HistogramBucket.label"] as (body: Record<string, unknown>) => void;
      CHANGES["HistogramBucket.label"] = () => undefined;
      try {
        expect(await censusProblems(only(CENSUS, "HistogramBucket"))).toEqual(["HistogramBucket.label is drawn but changes nothing"]);
      } finally {
        CHANGES["HistogramBucket.label"] = tried;
      }
      expect(await censusProblems(only(moved("HistogramBucket", "count", "left"), "HistogramBucket"))).toEqual(["HistogramBucket.count is left out but changes the page"]);
      expect(await censusProblems(only(moved("CaseEventHolder", "name", "left"), "CaseEventHolder"))).toEqual(["CaseEventHolder.name is left out but changes the page"]);
    }, CENSUS_LIMIT_MS);

    it("TL16: the source checks fail for a filter, a sort or a cut in the page's code", () => {
      const sources = sourcesOfThePage();
      expect(choosingProblems(sources)).toEqual([]);
      const planted = (name: string, change: (text: string) => string): { name: string; text: string }[] => sources.map((s) => (s.name === name ? { ...s, text: change(s.text) } : s));
      expect(choosingProblems(planted("server/views/timelineWords.ts", (t) => `${t}\nconst x = [].slice(0, 400);\n`))).not.toEqual([]);
      expect(choosingProblems(planted("server/timeline.ts", (t) => `${t}\nconst y = [].filter(Boolean);\n`))).not.toEqual([]);
      expect(choosingProblems(planted("views/timeline.njk", (t) => t.replace("in body.rows %}", "in body.rows | first %}")))).not.toEqual([]);
      // R208: the pass over `pageOfPeriods` covers its body alone; a cut in another function of the words is still found.
      expect(choosingProblems(planted("server/views/timelineWords.ts", (t) => t.replace("export function densityBody(", "const cut = [].slice(0, 26);\nexport function densityBody(")))).not.toEqual([]);
    });

    it("TL16: the fixture Conduit refuses what the real routes refuse, in their order, and sends only the periods that hold events", async () => {
      const w = await world({ rights: [] });
      const post = async (body: unknown, headers: Record<string, string> = {}, method = "POST"): Promise<{ status: number; body: unknown }> => {
        const res = await fetch(`${w.conduit.url}${HISTOGRAM}`, { method, headers: { "Content-Type": "application/json", ...headers }, ...(method === "GET" ? {} : { body: JSON.stringify(body) }) });
        return { status: res.status, body: await res.json() };
      };
      const as = { Authorization: `Bearer ${w.reader.token}` };
      const good = { filter: { investigation_scope: CASE }, bucketing: "fixed_interval", interval_seconds: DAY };
      expect(await post(good)).toEqual({ status: 401, body: { detail: "Not authenticated" } });
      expect(await post(good, { Authorization: "Bearer someone-else" })).toEqual({ status: 401, body: { detail: UNKNOWN_BEARER } });
      expect(await post(good, as, "GET")).toEqual({ status: 405, body: { detail: "Method Not Allowed" } });
      // The right before the body and the case's gate.
      expect(await post({ filter: { investigation_scope: "c-no-such-case" } , bucketing: "fixed_interval" }, as)).toEqual({ status: 403, body: RIGHT_REFUSAL });
      const w2 = await world();
      const as2 = { Authorization: `Bearer ${w2.reader.token}` };
      const post2 = async (body: unknown): Promise<{ status: number; body: unknown }> => {
        const res = await fetch(`${w2.conduit.url}${HISTOGRAM}`, { method: "POST", headers: { "Content-Type": "application/json", ...as2 }, body: JSON.stringify(body) });
        return { status: res.status, body: await res.json() };
      };
      // The body before the case's gate: fixed_interval without interval_seconds is 422 even for a case the reader may not see.
      const unbucketed = await post2({ filter: { investigation_scope: "c-away" }, bucketing: "fixed_interval" });
      expect(unbucketed.status).toBe(422);
      expect(JSON.stringify(unbucketed.body)).toContain(INTERVAL_REQUIRED);
      // FC6 part 4: categorical without its field is 422 the same way; by edge_type, one bucket a kind, label alone set, in label order.
      const unfielded = await post2({ filter: { investigation_scope: "c-away" }, bucketing: "categorical" });
      expect(unfielded.status).toBe(422);
      expect(JSON.stringify(unfielded.body)).toContain(FIELD_REQUIRED);
      const mixed = await world({ cases: CASES_OF(FORTY).map((c) => (c.id === CASE ? harbour([{ at: "2026-03-02T09:00:00Z", edge_type: "VISITED" }, { at: "2026-03-03T09:00:00Z", edge_type: "CALLED" }, { at: "2026-03-04T09:00:00Z", edge_type: "CALLED" }, { at: "2026-03-05T09:00:00Z", edge_type: "SEIZED", marking: 5 }]) : c)) });
      const byKind = await fetch(`${mixed.conduit.url}${HISTOGRAM}`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${mixed.reader.token}` }, body: JSON.stringify({ filter: { investigation_scope: CASE }, bucketing: "categorical", field: "edge_type" }) });
      expect(await byKind.json()).toEqual({ bucketing: "categorical", total: 3, buckets: [{ start: null, end: null, weekday: null, hour: null, label: "CALLED", count: 2 }, { start: null, end: null, weekday: null, hour: null, label: "VISITED", count: 1 }] });
      for (const caseId of ["c-unshared", "c-away", "c-no-such-case"]) expect(await post2({ ...good, filter: { investigation_scope: caseId } }), caseId).toEqual({ status: 404, body: NOT_FOUND_CASE });
      // Only periods that hold an event, in order, with the total their sum; the event above the reader not counted.
      const sent = (await post2(good)).body as { buckets: { count: number; start: string }[]; total: number };
      expect(sent.buckets).toHaveLength(40);
      expect(sent.buckets.every((b) => b.count > 0)).toBe(true);
      expect(sent.buckets.map((b) => b.start)).toEqual([...sent.buckets.map((b) => b.start)].sort());
      expect(sent.total).toBe(countOf(FORTY));
      expect(Object.keys(sent.buckets[0] as object).sort()).toEqual([...REQUIRED.HistogramBucket].sort());
      // An inherited sent is discarded: the case's own events alone.
      const inherited = (await post2({ ...good, filter: { investigation_scope: CASE, inherited: { datasets: ["ds-harbour"] } } })).body as { total: number };
      expect(inherited.total).toBe(countOf(FORTY));
      // The holders: GET alone, the case's gate.
      const holders = async (caseId: string, method = "GET"): Promise<number> => (await fetch(`${w2.conduit.url}${holdersOf(caseId)}`, { method, headers: as2 })).status;
      expect(await holders(CASE, "POST")).toBe(405);
      expect(await holders("c-away")).toBe(404);
      expect(await holders(CASE)).toBe(200);
    });
  });
});

// ------------------------------------------------------------------------------------------------ a window of dates (GG3h)

describe("a window of dates on the timeline (slice GG3h)", () => {
  const WINDOW = { valid_from: "2026-03-03T00:00:00Z", valid_to: "2026-03-10T00:00:00Z" };
  const windowed = (caseId: string, view?: string): string => `${pageOf(caseId, view)}&from=2026-03-03&to=2026-03-09`;
  const filters = (c: TimelineConduit): unknown[] => c.calls.filter((call) => call.url === HISTOGRAM).map((call) => (JSON.parse(call.body) as { filter: unknown }).filter);

  it("TL17: from 3 to 9 March, each read's filter is the case and the window, its end the 10th's start, and the page says it", async () => {
    const w = await world();
    const res = await getAs(w, windowed(CASE));
    expect(res.status).toBe(200);
    const sent = filters(w.conduit);
    expect(sent.length).toBeGreaterThan(0);
    for (const filter of sent) expect(filter).toEqual({ investigation_scope: CASE, window: WINDOW });
    expect(mainText(res.text)).toContain("From 3 March 2026 to 9 March 2026");
    // The 5th (two events) and the 8th (three) are in the window; the 3rd's event above the reader is not counted (rule 3).
    expect(mainText(res.text)).toContain("5 events in all.");
    expect(structureProblems(res.text)).toEqual([]);
    expect(res.text).toContain('<form method="get" action="/cases/timeline"');
    expect(res.text).toContain('value="2026-03-03"');
  });

  it("TL18: the weekday grid sends the same window in its one read, and each view's link keeps the window", async () => {
    const w = await world();
    const res = await getAs(w, windowed(CASE, "week"));
    expect(res.status).toBe(200);
    // The grid's one read, then the kinds' counts (FC6 part 4), each with the window.
    expect(filters(w.conduit)).toEqual([{ investigation_scope: CASE, window: WINDOW }, { investigation_scope: CASE, window: WINDOW }]);
    expect(res.text).toContain(`href="/cases/timeline?case=${CASE}&amp;view=time&amp;from=2026-03-03&amp;to=2026-03-09"`);
    expect(res.text).toContain('name="view" value="week"');
  });

  it("TL19: a reversed window, a date that is not one, one end alone or a date given twice is said, and nothing is asked", async () => {
    const w = await world();
    const cases: [string, string][] = [
      [`${pageOf(CASE)}&from=2026-03-09&to=2026-03-03`, TIMELINE_WORDS.windowReversed],
      [`${pageOf(CASE)}&from=2026-02-30&to=2026-03-03`, TIMELINE_WORDS.windowBadDate],
      [`${pageOf(CASE)}&from=3%20March&to=2026-03-03`, TIMELINE_WORDS.windowBadDate],
      [`${pageOf(CASE)}&from=2026-03-03`, TIMELINE_WORDS.windowOneEnd],
      [`${pageOf(CASE)}&from=2026-03-03&from=2026-03-04&to=2026-03-09`, TIMELINE_WORDS.windowBadDate],
    ];
    for (const [path, said] of cases) {
      const res = await getAs(w, path);
      expect(res.status, path).toBe(400);
      expect(mainText(res.text), path).toContain(said);
      // The summary is in a block that takes the focus as the page arrives (0.7.5 batch 3, slice T1: the pack's summary moves it only
      // with its script).
      expect(res.text).toMatch(/<div tabindex="-1" autofocus data-part="window-problem">\s*<div class="govuk-error-summary"/);
      expect(res.text).not.toContain("<svg");
    }
    expect(w.conduit.calls).toEqual([]);
  });

  it("TL20: Show the whole case sends no window key at all; Light these dates links to the live graph with the window", async () => {
    const w = await world();
    const res = await getAs(w, windowed(CASE));
    expect(res.text).toContain(`<a href="/cases/timeline?case=${CASE}&amp;view=time">${TIMELINE_WORDS.windowWhole}</a>`);
    expect(res.text).toContain(`<a href="/cases/graph?case=${CASE}&amp;from=2026-03-03&amp;to=2026-03-09">${TIMELINE_WORDS.windowLight}</a>`);
    const whole = await world();
    await getAs(whole, pageOf(CASE));
    for (const filter of filters(whole.conduit)) expect(Object.keys(filter as object)).toEqual(["investigation_scope"]);
  });

  it("TL21: with a window, a case the reader may not open is the one 404, and two readers are each counted their own events", async () => {
    const w = await world();
    const refused = await getAs(w, windowed("c-away-unit"));
    expect(refused.status).toBe(404);
    const higher = await world({ clearance: 5 });
    const theirs = await getAs(higher, windowed(CASE));
    // The event of the 3rd, marked 5, is counted for the reader cleared to see it alone.
    expect(mainText(theirs.text)).toContain("6 events in all.");
    expect(mainText((await getAs(w, windowed(CASE))).text)).toContain("5 events in all.");
  });
});

// ------------------------------------------------------------------------------------------------ FC6 part 2: the list, the week, an event

describe("the list, this week and choosing an event (FC6 part 2; R100; the final prototype's timeline screen)", () => {
  /** The events a reader of `clearance` is listed, as the route sends them: the event and both its ends readable (rule 3). */
  const listedOf = (events: TimelineCase["events"], clearance = CLEARANCE) =>
    events.map(eventOf).filter((e) => e.marking <= clearance && (e.source.marking ?? 0) <= clearance && (e.target.marking ?? 0) <= clearance);
  type Sent = { total: number; events: { event_id: string; edge_type: string; occurred_at: string; source: { id: string; label: string }; target: { id: string; label: string } }[] };
  const page = (events: TimelineCase["events"], offset = 0, limit = 50, clearance = CLEARANCE): Sent => eventPageOf(listedOf(events, clearance), offset, limit) as unknown as Sent;
  /** When an event happened, as the page says it, written here from the calendar: "Monday 2 March 2026, 08:00". */
  const whenWords = (iso: string): string => `${dayWords(iso)}, ${iso.slice(11, 16)}`;
  const listAsk = (filter: Record<string, unknown>, offset = 0, limit = 50): string => `POST ${EVENTS} ${JSON.stringify({ filter: { investigation_scope: CASE, ...filter }, offset, limit })}`;
  const eventCalls = (c: TimelineConduit): string[] => calls(c).filter((call) => call.startsWith(`POST ${EVENTS} `));
  /** The rows of the main landmark's table captioned `caption`, each its cells' words. */
  const rowsOf = (html: string, caption: string): string[][] => {
    const table = [...mainOf(html).matchAll(/<table\b[\s\S]*?<\/table>/g)].map((m) => m[0]).find((t) => textOf(t).includes(caption));
    if (table === undefined) return [];
    return [...table.matchAll(/<tr\b[\s\S]*?<\/tr>/g)].map((r) => [...r[0].matchAll(/<t[hd]\b[^>]*>([\s\S]*?)<\/t[hd]>/g)].map((c) => textOf(c[1] as string)));
  };
  /** The address of the main landmark's link whose words are `text`, unescaped; `undefined` when there is none. */
  const linkTo = (html: string, text: string): string | undefined => {
    for (const m of mainOf(html).matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/g)) if (textOf(m[2] as string) === text) return unescape(attr(m[1] as string, "href") ?? "");
    return undefined;
  };
  const week = (from: string, to: string, view = "time"): string => `${pageOf(CASE, view)}&from=${from}&to=${to}`;
  // An event of the case whose far end is above the reader (rule 3): never listed, counted or chosen for them.
  const HIDDEN_END: TimelineCase["events"] = [
    { at: "2026-03-04T09:00:00Z", id: "ev-seen", source: { id: "n-vance", label: "Vance, Ryan" }, target: { id: "n-number", label: "07700 900418" } },
    { at: "2026-03-05T21:10:00Z", id: "ev-hidden-end", source: { id: "n-vance", label: "Vance, Ryan" }, target: { id: "n-secret", label: "A secret item", marking: 5 } },
  ];
  const withHiddenEnd = (): TimelineCase[] => CASES_OF(FORTY).map((c) => (c.id === CASE ? harbour([...FORTY, ...HIDDEN_END]) : c));

  it("TL22: the List view: one read of the case's events, 50 to a page, newest first as sent, the total always said, Previous and Next", async () => {
    const w = await world();
    const first = await getAs(w, pageOf(CASE, "list"));
    expect(first.status).toBe(200);
    expect(calls(w.conduit)).toEqual([listAsk({}), kindsAsk(CASE), RIGHTS_READ, ...FRAME_READS]);
    const sent = page(FORTY);
    expect(sent.total).toBe(100);
    const rows = rowsOf(first.text, "Events, newest first");
    expect(rows[0]).toEqual(["When (UTC)", "Kind", "What happened"]);
    expect(rows.slice(1)).toEqual(sent.events.map((e) => [whenWords(e.occurred_at), "Called", `${e.source.label} to ${e.target.label}`]));
    expect(mainText(first.text)).toContain("Showing 1 to 50 of 100 events.");
    expect(linkTo(first.text, "Next page")).toBe(`/cases/timeline?case=${CASE}&view=list&page=2`);
    expect(linkTo(first.text, "Previous page")).toBeUndefined();
    // Each event's words choose it, on the same page.
    const newest = sent.events[0] as Sent["events"][number];
    expect(linkTo(first.text, `${newest.source.label} to ${newest.target.label}`)).toBe(`/cases/timeline?case=${CASE}&view=list&event=${newest.event_id}`);
    // The three views, the current one not a link.
    expect(linkTo(first.text, "Over time")).toBe(`/cases/timeline?case=${CASE}&view=time`);
    expect(linkTo(first.text, "By weekday and hour")).toBe(`/cases/timeline?case=${CASE}&view=week`);
    expect(mainOf(first.text)).toContain('<strong aria-current="page">List</strong>');
    expect(structureProblems(first.text)).toEqual([]);
    w.conduit.calls.splice(0);
    const second = await getAs(w, `${pageOf(CASE, "list")}&page=2`);
    expect(calls(w.conduit)).toEqual([listAsk({}, 50), kindsAsk(CASE), RIGHTS_READ, ...FRAME_READS]);
    expect(rowsOf(second.text, "Events, newest first").slice(1)).toEqual(page(FORTY, 50).events.map((e) => [whenWords(e.occurred_at), "Called", `${e.source.label} to ${e.target.label}`]));
    expect(mainText(second.text)).toContain("Showing 51 to 100 of 100 events.");
    expect(linkTo(second.text, "Previous page")).toBe(`/cases/timeline?case=${CASE}&view=list&page=1`);
    expect(linkTo(second.text, "Next page")).toBeUndefined();
    // With a window, the read's filter carries it and every link keeps it.
    w.conduit.calls.splice(0);
    const windowed = await getAs(w, `${pageOf(CASE, "list")}&from=2026-03-03&to=2026-03-09`);
    expect(calls(w.conduit)).toEqual([listAsk({ window: { valid_from: "2026-03-03T00:00:00Z", valid_to: "2026-03-10T00:00:00Z" } }), kindsAsk(CASE, { window: { valid_from: "2026-03-03T00:00:00Z", valid_to: "2026-03-10T00:00:00Z" } }), RIGHTS_READ, ...FRAME_READS]);
    expect(mainText(windowed.text)).toContain("Showing 1 to 5 of 5 events.");
    expect(linkTo(windowed.text, "Over time")).toBe(`/cases/timeline?case=${CASE}&view=time&from=2026-03-03&to=2026-03-09`);
    expect(linkTo((await getAs(w, pageOf(CASE))).text, "List")).toBe(`/cases/timeline?case=${CASE}&view=list`);
    // No events: said, with no table.
    const none = await world({ events: [] });
    const empty = await getAs(none, pageOf(CASE, "list"));
    expect(mainText(empty.text)).toContain(TIMELINE_WORDS.noEvents);
    expect(mainOf(empty.text)).not.toContain("<table");
  });

  it("TL23: a week: N events this week or Nothing happened this week, listed; Previous week and Next week step the window by 7 days", async () => {
    const w = await world();
    const res = await getAs(w, week("2026-03-02", "2026-03-08"));
    expect(res.status).toBe(200);
    expect(eventCalls(w.conduit)).toEqual([listAsk({ window: { valid_from: "2026-03-02T00:00:00Z", valid_to: "2026-03-09T00:00:00Z" } })]);
    const inWeek = page(FORTY.filter((e) => e.at >= "2026-03-02" && e.at < "2026-03-09"));
    expect(inWeek.total).toBe(6);
    expect(mainText(res.text)).toContain("6 events this week");
    for (const e of inWeek.events) expect(mainText(res.text)).toContain(`${whenWords(e.occurred_at)} · Called: ${e.source.label} to ${e.target.label}`);
    expect(linkTo(res.text, "Previous week")).toBe(`/cases/timeline?case=${CASE}&view=time&from=2026-02-23&to=2026-03-01`);
    expect(linkTo(res.text, "Next week")).toBe(`/cases/timeline?case=${CASE}&view=time&from=2026-03-09&to=2026-03-15`);
    // Every view steps the same way, keeping its own view.
    expect(linkTo((await getAs(w, week("2026-03-02", "2026-03-08", "list"))).text, "Next week")).toBe(`/cases/timeline?case=${CASE}&view=list&from=2026-03-09&to=2026-03-15`);
    // A week with nothing in it.
    const quiet = await getAs(w, week("2026-01-05", "2026-01-11"));
    expect(mainText(quiet.text)).toContain("Nothing happened this week");
    expect(mainText(quiet.text)).not.toMatch(/\d+ events? this week/);
    // A window that is not a week is not said as one; its first day starts the week by week.
    const longer = await getAs(w, week("2026-03-02", "2026-03-20"));
    expect(mainText(longer.text)).not.toMatch(/this week/);
    expect(linkTo(longer.text, "Show one week at a time")).toBe(`/cases/timeline?case=${CASE}&view=time&from=2026-03-02&to=2026-03-08`);
    // With no window, the count over time starts the week by week at its first period's day.
    expect(linkTo((await getAs(w, pageOf(CASE))).text, "Show one week at a time")).toBe(`/cases/timeline?case=${CASE}&view=time&from=2026-03-02&to=2026-03-08`);
    // More than a page in a week: the total said, the first 50 listed, and the list view named for the rest (rule 2).
    const BUSY: TimelineCase["events"] = Array.from({ length: 60 }, (_, i) => ({ at: plusDays("2026-03-02T00:00:00Z", i % 7, i % 24) }));
    const busy = await world({ events: BUSY });
    const full = await getAs(busy, week("2026-03-02", "2026-03-08"));
    expect(mainText(full.text)).toContain("60 events this week");
    expect(mainText(full.text)).toContain("Showing 1 to 50 of 60 events.");
    expect(linkTo(full.text, "Next page")).toBe(`/cases/timeline?case=${CASE}&view=list&from=2026-03-02&to=2026-03-08&page=2`);
  });

  it("TL24: choosing an event: one read of it by its id; its kind, when, items each a link to the graph, and Show on the graph with both", async () => {
    const w = await world();
    const chosen = page(FORTY).events[3] as Sent["events"][number];
    const res = await getAs(w, `${pageOf(CASE, "list")}&event=${chosen.event_id}`);
    expect(res.status).toBe(200);
    expect(eventCalls(w.conduit)).toContain(listAsk({ event_ids: [chosen.event_id] }, 0, 1));
    const panel = /<section\b[^>]*aria-labelledby="event-heading"[^>]*>([\s\S]*?)<\/section>/.exec(mainOf(res.text))?.[1] ?? "";
    expect(textOf(panel)).toContain(`${chosen.source.label} to ${chosen.target.label}`);
    expect(textOf(panel)).toContain(`Called · ${whenWords(chosen.occurred_at)}`);
    expect(linkTo(res.text, chosen.source.label)).toBe(`/cases/graph?case=${CASE}&node=${chosen.source.id}`);
    expect(linkTo(res.text, chosen.target.label)).toBe(`/cases/graph?case=${CASE}&node=${chosen.target.id}`);
    expect(linkTo(res.text, "Show on the graph")).toBe(`/cases/graph?case=${CASE}&choose=${chosen.source.id}&choose=${chosen.target.id}`);
    expect(structureProblems(res.text)).toEqual([]);
    // Named as the reader reads them.
    const named = await world({ events: HIDDEN_END });
    const seen = await getAs(named, `${pageOf(CASE, "list")}&event=ev-seen`);
    expect(linkTo(seen.text, "Vance, Ryan")).toBe(`/cases/graph?case=${CASE}&node=n-vance`);
    expect(linkTo(seen.text, "07700 900418")).toBe(`/cases/graph?case=${CASE}&node=n-number`);
  });

  it("TL25: an event not shown to the reader is the one 404, after its one read; a bad event or page asks nothing", async () => {
    const w = await world({ cases: withHiddenEnd() });
    const unknown = await getAs(w, NOWHERE);
    // No such event; one above the reader (FORTY's 101st, marked 5); one with an end above them; another case's.
    for (const id of ["ev-9999", "ev-0100", "ev-hidden-end", "ev-ferry"]) {
      w.conduit.calls.splice(0);
      const res = await getAs(w, `${pageOf(CASE, "list")}&event=${id}`);
      expect(refusalProblems(res, unknown), id).toEqual([]);
      expect(eventCalls(w.conduit), id).toEqual([listAsk({ event_ids: [id] }, 0, 1)]);
      expect(res.text).not.toContain("A secret item");
    }
    // A page past the last is the same page, after the list's one read.
    w.conduit.calls.splice(0);
    expect(refusalProblems(await getAs(w, `${pageOf(CASE, "list")}&page=4`), unknown)).toEqual([]);
    expect(calls(w.conduit)).toEqual([listAsk({}, 150)]);
    const queries = ["&event=", "&event=a&event=b", "&event=.", "&page=0", "&page=x", "&page=1.5", "&page=", "&page=1&page=2", "&view=time"];
    for (const query of queries) {
      w.conduit.calls.splice(0);
      const res = await getAs(w, `${pageOf(CASE, "list")}${query}`);
      expect(refusalProblems(res, unknown), query).toEqual([]);
      expect(calls(w.conduit), query).toEqual([]);
    }
  });

  it("TL26: the strict reader of CaseEventPage: a body missing a field, of the wrong shape or mis-totalled, or a failed read, is could not be read", async () => {
    const good = page(FORTY);
    const one = good.events[0] as unknown as Record<string, unknown>;
    const without = (o: object, field: string): Record<string, unknown> => Object.fromEntries(Object.entries(o).filter(([k]) => k !== field));
    const bodies: unknown[] = [
      ...REQUIRED.CaseEventPage.map((field) => without(good, field)),
      ...REQUIRED.CaseEventRow.map((field) => ({ ...good, events: [without(one, field)] })),
      ...REQUIRED.CaseEventEnd.map((field) => ({ ...good, events: [{ ...one, source: without(one["source"] as object, field) }] })),
      { ...good, total: 3 },
      { ...good, events: [...good.events, one] },
      { ...good, events: [{ ...one, occurred_at: "not a time" }] },
      { ...good, events: [{ ...one, target: "Number 1" }] },
      { ...good, events: [{ ...one, edge_type: 7 }] },
    ];
    expect(bodies.length).toBeGreaterThan(10);
    for (const body of bodies) {
      const w = await world({ events_answer: () => ({ status: 200, body }) });
      const res = await getAs(w, pageOf(CASE, "list"));
      expect(res.status, JSON.stringify(body).slice(0, 160)).toBe(502);
      expect(failedProblems(res.text)).toEqual([]);
    }
    // The route's own fail-closed 500 (an end the graph did not give), any other failure, and no answer: on the list, an event and a week.
    const failures: WorldOptions[] = [
      { events_answer: () => ({ status: 500, body: { detail: "The case's events could not be read just now." } }) },
      { events_answer: () => ({ status: 422, body: { detail: [] } }) },
      { no_answer: "events" },
    ];
    for (const options of failures) {
      const w = await world(options);
      for (const path of [pageOf(CASE, "list"), `${pageOf(CASE, "list")}&event=ev-0003`, week("2026-03-02", "2026-03-08")]) {
        const res = await getAs(w, path);
        expect(res.status, path).toBe(502);
        expect(failedProblems(res.text), path).toEqual([]);
      }
    }
    const ended = await world({ events_answer: () => ({ status: 401, body: { detail: "Not authenticated" } }) });
    expect((await getAs(ended, pageOf(CASE, "list"))).status).toBe(401);
  });

  it("TL27: access control (rule 4): each reader is listed their own events; an event with an end above them is neither listed nor counted", async () => {
    const low = await world({ cases: withHiddenEnd() });
    const high = await world({ clearance: 5, cases: withHiddenEnd() });
    expect(mainText((await getAs(low, pageOf(CASE, "list"))).text)).toContain("Showing 1 to 50 of 101 events.");
    expect(mainText((await getAs(high, pageOf(CASE, "list"))).text)).toContain("Showing 1 to 50 of 103 events.");
    const lowWeek = await getAs(low, week("2026-03-02", "2026-03-08"));
    expect(mainText(lowWeek.text)).toContain("7 events this week");
    expect(mainText(lowWeek.text)).not.toContain("A secret item");
    expect(mainText((await getAs(high, week("2026-03-02", "2026-03-08"))).text)).toContain("9 events this week");
    // A case the reader may not open: the list, an event and a week are the one 404.
    const unknown = await getAs(low, NOWHERE);
    for (const path of [pageOf("c-unshared", "list"), `${pageOf("c-away", "list")}&event=ev-0003`, `${pageOf("c-no-such-case")}&from=2026-03-02&to=2026-03-08`]) {
      expect(refusalProblems(await getAs(low, path), unknown), path).toEqual([]);
    }
  });
});

describe("Play and Speed, week by week, with scripts on (FC6 part 3; R100; the final prototype's timeline screen)", () => {
  const week = (from: string, to: string, view = "time"): string => `${pageOf(CASE, view)}&from=${from}&to=${to}`;
  /** The player's section, as drawn, or `undefined`. */
  const playerOf = (html: string): string | undefined => /<section id="timeline-player"[\s\S]*?<\/section>/.exec(mainOf(html))?.[0];
  /** The page's data block, read. */
  const dataOf = (html: string): Record<string, unknown> => JSON.parse(/<script type="application\/json" id="page-data"[^>]*>([\s\S]*?)<\/script>/.exec(html)?.[1] ?? "{}") as Record<string, unknown>;
  const docOf = (html: string): Document => new JSDOM(html).window.document;

  it("TL28: a page that offers week by week draws the player hidden, Play, Speed as three radios at the prototype's speeds, and an empty live line", async () => {
    const w = await world();
    for (const path of [pageOf(CASE), pageOf(CASE, "time"), week("2026-03-02", "2026-03-20"), week("2026-03-02", "2026-03-20", "list"), week("2026-03-02", "2026-03-20", "week")]) {
      const html = (await getAs(w, path)).text;
      const player = playerOf(html) ?? "";
      expect(player, path).toMatch(/^<section id="timeline-player" aria-labelledby="timeline-player-heading" hidden>/);
      const doc = docOf(html);
      const section = doc.getElementById("timeline-player") as HTMLElement;
      expect(section.querySelector("h2")?.textContent).toBe("Play week by week");
      const play = section.querySelector("button[data-timeline=play]");
      expect(play?.textContent?.trim()).toBe("Play");
      expect(play?.getAttribute("type")).toBe("button");
      expect(play?.getAttribute("aria-pressed")).toBe("false");
      expect(section.querySelector("legend")?.textContent?.trim()).toBe("Speed");
      const radios = [...section.querySelectorAll<HTMLInputElement>("input[type=radio][name=timeline_speed]")];
      expect(radios.map((r) => [r.value, r.checked, section.querySelector(`label[for="${r.id}"]`)?.textContent?.trim()])).toEqual([
        ["2000", false, "Slow: a week every 2 seconds"],
        ["1000", true, "Normal: a week a second"],
        ["400", false, "Fast: a week every 0.4 seconds"],
      ]);
      const said = section.querySelector("#timeline-player-said");
      expect(said?.getAttribute("aria-live")).toBe("polite");
      expect(said?.textContent).toBe("");
      // The player comes after the title and the UTC line, before the views: never inside the part a step swaps.
      expect(doc.querySelector("[data-part=stepped] #timeline-player")).toBeNull();
      // Its words, for the module's live line, are the data block's; nothing else of the page's is.
      expect((dataOf(html)["play"] as Record<string, unknown>)["words"]).toEqual({
        play: "Play",
        stop: "Stop",
        playing: "Playing",
        stopped: "Stopped",
        finished: "Played to the last week",
        failed: "The next week could not be shown, so play has stopped.",
      });
    }
    // No week by week to play: a week (its own Previous week and Next week are the way), the grid or the list of the whole case, a case
    // with no events, a wrong window.
    const none = await world({ events: [] });
    for (const [x, path] of [[w, week("2026-03-02", "2026-03-08")], [w, pageOf(CASE, "week")], [w, pageOf(CASE, "list")], [none, pageOf(CASE)], [w, week("2026-03-09", "2026-03-02")]] as const) {
      const html = (await getAs(x, path)).text;
      expect(playerOf(html), path).toBeUndefined();
      expect(dataOf(html)["play"], path).toBeUndefined();
    }
  });

  it("TL29: Play starts at the first week the page offers and ends with the window's last day, or with the count's last day", async () => {
    const w = await world();
    // The whole case: FORTY's first day is 2 March and its last 27 June (the 40th day, three days apart). The first week is the page's
    // own Show one week at a time; the data block holds the end alone, and no address (TL12).
    const whole = (await getAs(w, pageOf(CASE))).text;
    expect(firstWeekOf(docOf(whole))).toBe(`${pageOf(CASE, "time")}&from=2026-03-02&to=2026-03-08`);
    expect(Object.keys(dataOf(whole)["play"] as object)).toEqual(["end", "words"]);
    expect((dataOf(whole)["play"] as Record<string, unknown>)["end"]).toBe("2026-06-27");
    // A window: its own first and last days, whatever the events in it.
    const windowed = (await getAs(w, week("2026-03-04", "2026-03-20", "list"))).text;
    expect(firstWeekOf(docOf(windowed))).toBe(`${pageOf(CASE, "list")}&from=2026-03-04&to=2026-03-10`);
    expect((dataOf(windowed)["play"] as Record<string, unknown>)["end"]).toBe("2026-03-20");
    // Access control (rule 3): an event above the reader, after their last, moves nobody's end but the reader who may see it.
    const later: TimelineCase["events"] = [...FORTY, { at: "2026-09-01T10:00:00Z", marking: 5 }];
    const cases = (): TimelineCase[] => CASES_OF(FORTY).map((c) => (c.id === CASE ? harbour(later) : c));
    const low = await world({ cases: cases() });
    const high = await world({ cases: cases(), clearance: 5 });
    expect((dataOf((await getAs(low, pageOf(CASE))).text)["play"] as Record<string, unknown>)["end"]).toBe("2026-06-27");
    expect((dataOf((await getAs(high, pageOf(CASE))).text)["play"] as Record<string, unknown>)["end"]).toBe("2026-09-01");
    // Nothing more is asked for it: the count's own read.
    low.conduit.calls.splice(0);
    await getAs(low, pageOf(CASE));
    expect(calls(low.conduit)).toEqual([ask(CASE, "fixed_interval", DAY), kindsAsk(CASE), RIGHTS_READ, ...FRAME_READS]);
  });

  it("TL30: the part a step swaps holds the views, the window, the week, the chosen event and the body, on every page, and never the player", async () => {
    const w = await world();
    for (const path of [pageOf(CASE), week("2026-03-02", "2026-03-08"), week("2026-03-02", "2026-03-08", "list"), `${week("2026-03-02", "2026-03-08")}&event=ev-0003`]) {
      const doc = docOf((await getAs(w, path)).text);
      const stepped = doc.querySelectorAll("main [data-part=stepped]");
      expect(stepped.length, path).toBe(1);
      const part = stepped[0] as Element;
      expect(part.querySelector("nav[aria-label='Show the timeline']"), path).not.toBeNull();
      expect(part.querySelector("form[action='/cases/timeline']"), path).not.toBeNull();
      expect(part.querySelector("table"), path).not.toBeNull();
      expect(part.querySelector("#timeline-player"), path).toBeNull();
      // The ways back stay outside it, as do the title and the UTC line.
      expect(part.textContent, path).not.toContain("Back to the case");
      expect(part.querySelector("h1"), path).toBeNull();
    }
    const weekDoc = docOf((await getAs(w, week("2026-03-02", "2026-03-08"))).text);
    expect(weekDoc.querySelector("[data-part=stepped] #week-heading")?.textContent).toBe("6 events this week");
    expect(weekDoc.querySelector("[data-part=stepped] a[data-week=next]")?.getAttribute("href")).toBe(`${pageOf(CASE, "time")}&from=2026-03-09&to=2026-03-15`);
    expect(weekDoc.querySelector("[data-part=stepped] a[data-week=previous]")?.getAttribute("href")).toBe(`${pageOf(CASE, "time")}&from=2026-02-23&to=2026-03-01`);
  });

  it("TL31: a step follows the week's own Next week link, swaps the stepped part alone, stops after the end, and says the week in the live line", async () => {
    const w = await world();
    const overview = docOf((await getAs(w, pageOf(CASE))).text);
    const player = overview.getElementById("timeline-player");
    const first = docOf((await getAs(w, week("2026-03-02", "2026-03-08"))).text);
    // The first step's address is the page's own Show one week at a time; each later one is the shown week's Next week.
    expect(firstWeekOf(overview)).toBe(`${pageOf(CASE, "time")}&from=2026-03-02&to=2026-03-08`);
    expect(firstWeekOf(first)).toBeUndefined();
    expect(nextWeekOf(first)).toBe(`${pageOf(CASE, "time")}&from=2026-03-09&to=2026-03-15`);
    expect(nextWeekOf(overview)).toBeUndefined();
    expect(weekStartOf(`${pageOf(CASE, "time")}&from=2026-03-09&to=2026-03-15`)).toBe("2026-03-09");
    expect(weekStartOf(pageOf(CASE))).toBeUndefined();
    // Past the end only when the week starts after the end's day.
    expect(isPastEnd("2026-06-22", "2026-06-27")).toBe(false);
    expect(isPastEnd("2026-06-27", "2026-06-27")).toBe(false);
    expect(isPastEnd("2026-06-29", "2026-06-27")).toBe(true);
    // The swap: the fetched page's stepped part in place of the shown one's, adopted as nodes; the player is the same node, untouched.
    expect(stepInto(overview, first)).toBe(true);
    expect(overview.getElementById("timeline-player")).toBe(player);
    expect(overview.querySelector("[data-part=stepped] #week-heading")?.textContent).toBe("6 events this week");
    expect(overview.querySelectorAll("[data-part=stepped]").length).toBe(1);
    // A page with no stepped part (a refusal, the page of a path nothing serves) is not swapped in.
    expect(stepInto(overview, docOf((await getAs(w, NOWHERE)).text))).toBe(false);
    expect(overview.querySelector("[data-part=stepped] #week-heading")?.textContent).toBe("6 events this week");
    // The live line: the state, the week as the page says it, and its count.
    expect(weekSaid(overview, "Playing")).toBe("Playing · From 2 March 2026 to 8 March 2026 · 6 events this week");
  });
});

describe("kinds of event and an item (FC6 part 4; R100; the final prototype's timeline screen)", () => {
  // Three kinds the reader may see (two calls, a meeting, a visit), a call with an end above them and a seizure marked above them: neither
  // counted, listed, nor a kind of theirs (rule 3, in the adapter's query).
  const VANCE = { id: "n-vance", label: "Vance, Ryan" };
  const PRYCE = { id: "n-pryce", label: "Pryce, Jamie" };
  const NUMBER = { id: "n-number", label: "07700 900418" };
  const KINDED: TimelineCase["events"] = [
    { at: "2026-03-02T09:00:00Z", id: "ev-call-1", edge_type: "CALLED", source: VANCE, target: NUMBER },
    { at: "2026-03-03T10:00:00Z", id: "ev-call-2", edge_type: "CALLED", source: PRYCE, target: NUMBER },
    { at: "2026-03-04T11:00:00Z", id: "ev-met", edge_type: "MET", source: VANCE, target: PRYCE },
    { at: "2026-03-05T12:00:00Z", id: "ev-visit", edge_type: "VISITED", source: PRYCE, target: { id: "n-gate", label: "Gate lodge" } },
    { at: "2026-03-06T13:00:00Z", id: "ev-hidden-end", edge_type: "CALLED", source: VANCE, target: { id: "n-secret", label: "A secret item", marking: 5 } },
    { at: "2026-03-07T14:00:00Z", id: "ev-seized", edge_type: "SEIZED", marking: 5, source: VANCE, target: NUMBER },
  ];
  const kinded = async (): Promise<World> => world({ cases: CASES_OF(FORTY).map((c) => (c.id === CASE ? harbour(KINDED) : c)) });
  const sentFilter = (extra: Record<string, unknown>) => ({ investigation_scope: CASE, ...extra });
  const histogramAsk = (extra: Record<string, unknown>, bucketing = "fixed_interval", interval = DAY): string =>
    `POST ${HISTOGRAM} ${JSON.stringify(bucketing === "weekday_hour" ? { filter: sentFilter(extra), bucketing } : { filter: sentFilter(extra), bucketing, interval_seconds: interval })}`;
  const eventsAsk = (extra: Record<string, unknown>, offset = 0, limit = 50): string => `POST ${EVENTS} ${JSON.stringify({ filter: sentFilter(extra), offset, limit })}`;
  /** Each box of the kinds' form: its value, its label's words and whether it is ticked, in the page's order. */
  const boxesOf = (html: string): [string, string, boolean][] => {
    const form = /<form\b[^>]*aria-labelledby="timeline-kinds-heading"[\s\S]*?<\/form>/.exec(mainOf(html))?.[0] ?? "";
    return [...form.matchAll(/<input\b([^>]*)\stype="checkbox"([^>]*)>\s*<label\b[^>]*>([\s\S]*?)<\/label>/g)].map((m) => {
      const attrs = `${m[1] as string} ${m[2] as string}`;
      return [unescape(attr(attrs, "value") ?? ""), textOf(m[3] as string), /\schecked\b/.test(attrs)];
    });
  };
  /** The hidden fields of the form labelled by `heading`, as `name=value`. */
  const hiddenOf = (html: string, heading: string): string[] => {
    const form = new RegExp(`<form\\b[^>]*aria-labelledby="${heading}"[\\s\\S]*?<\\/form>`).exec(mainOf(html))?.[0] ?? "";
    return [...form.matchAll(/<input type="hidden" name="([^"]+)" value="([^"]*)">/g)].map((m) => `${m[1] as string}=${unescape(m[2] as string)}`);
  };
  const linkTo = (html: string, text: string): string | undefined => {
    for (const m of mainOf(html).matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/g)) if (textOf(m[2] as string) === text) return unescape(attr(m[1] as string, "href") ?? "");
    return undefined;
  };
  const docOf = (html: string): Document => new JSDOM(html).window.document;

  it("TL32: the kinds of event, each a box with its count from one categorical read; the kinds chosen are sent in every read, and the counts are not narrowed by them", async () => {
    const w = await kinded();
    const all = await getAs(w, pageOf(CASE));
    expect(all.status).toBe(200);
    expect(calls(w.conduit)).toEqual([ask(CASE, "fixed_interval", DAY), kindsAsk(CASE), RIGHTS_READ, ...FRAME_READS]);
    // In the route's order (`GROUP BY label ORDER BY label`), every box ticked when none is chosen; nothing of what is above the reader.
    expect(boxesOf(all.text)).toEqual([["CALLED", "Called (2)", true], ["MET", "Met (1)", true], ["VISITED", "Visited (1)", true]]);
    expect(all.text).not.toMatch(/SEIZED|Seized|A secret item/);
    expect(hiddenOf(all.text, "timeline-kinds-heading")).toEqual([`case=${CASE}`, "view=time", "choose=kinds"]);
    expect(linkTo(all.text, "Show every kind")).toBeUndefined();
    expect(structureProblems(all.text)).toEqual([]);
    // Two kinds chosen: every read of the body is narrowed to them, the counts' read is not, and the boxes say which.
    w.conduit.calls.splice(0);
    const two = await getAs(w, `${pageOf(CASE)}&kind=MET&kind=VISITED`);
    expect(calls(w.conduit)).toEqual([histogramAsk({ edge_types: ["MET", "VISITED"] }), kindsAsk(CASE), RIGHTS_READ, ...FRAME_READS]);
    expect(boxesOf(two.text)).toEqual([["CALLED", "Called (2)", false], ["MET", "Met (1)", true], ["VISITED", "Visited (1)", true]]);
    expect(mainText(two.text)).toContain("2 events in all.");
    expect(linkTo(two.text, "Show every kind")).toBe(`/cases/timeline?case=${CASE}&view=time`);
    // The grid, the list and a week send them too.
    for (const [path, sent] of [
      [`${pageOf(CASE, "week")}&kind=MET`, histogramAsk({ edge_types: ["MET"] }, "weekday_hour")],
      [`${pageOf(CASE, "list")}&kind=MET`, eventsAsk({ edge_types: ["MET"] })],
      [`${pageOf(CASE, "time")}&from=2026-03-02&to=2026-03-08&kind=MET`, eventsAsk({ window: { valid_from: "2026-03-02T00:00:00Z", valid_to: "2026-03-09T00:00:00Z" }, edge_types: ["MET"] })],
    ] as const) {
      w.conduit.calls.splice(0);
      expect((await getAs(w, path)).status, path).toBe(200);
      expect(calls(w.conduit), path).toContain(sent);
    }
    // A kind repeated is sent once; a kind the reader has no event of is sent as asked, matches nothing, and is drawn ticked at 0 so it
    // can be unticked (it is the reader's own word, so it tells nothing); no holders are asked for a narrowed view.
    w.conduit.calls.splice(0);
    await getAs(w, `${pageOf(CASE)}&kind=MET&kind=MET`);
    expect(calls(w.conduit)[0]).toBe(histogramAsk({ edge_types: ["MET"] }));
    w.conduit.calls.splice(0);
    const none = await getAs(w, `${pageOf(CASE)}&kind=ARRESTED`);
    expect(calls(w.conduit)).toEqual([histogramAsk({ edge_types: ["ARRESTED"] }), kindsAsk(CASE), RIGHTS_READ, ...FRAME_READS]);
    expect(mainText(none.text)).toContain("No events match the kinds and item chosen.");
    expect(boxesOf(none.text)).toEqual([["CALLED", "Called (2)", false], ["MET", "Met (1)", false], ["VISITED", "Visited (1)", false], ["ARRESTED", "Arrested (0)", true]]);
    // A kind empty or a dot segment, or more than twenty: the page of a path nothing serves, and nothing is asked.
    const unknown = await getAs(w, NOWHERE);
    for (const query of ["&kind=", "&kind=.", "&kind=..", Array.from({ length: 21 }, (_, i) => `&kind=K${i}`).join("")]) {
      w.conduit.calls.splice(0);
      const res = await getAs(w, `${pageOf(CASE)}${query}`);
      expect(res.status, query).toBe(404);
      expect(withoutNonce(strip(res.text)), query).toBe(withoutNonce(strip(unknown.text)));
      expect(calls(w.conduit), query).toEqual([]);
    }
    // Review3's M1: the page's own form never leads to that 404. Every box ticked, sent unchanged, is no narrowing: the counts are read
    // first and the page goes to the address with no kind.
    w.conduit.calls.splice(0);
    const unchanged = await getAs(w, `${pageOf(CASE)}&choose=kinds&kind=CALLED&kind=MET&kind=VISITED`);
    expect([unchanged.status, unchanged.headers["location"]]).toEqual([303, `/cases/timeline?case=${CASE}&view=time`]);
    expect(calls(w.conduit)).toEqual([kindsAsk(CASE)]);
    // Some boxes ticked: the counts read once, first, and the view narrowed.
    w.conduit.calls.splice(0);
    const some = await getAs(w, `${pageOf(CASE)}&choose=kinds&kind=MET`);
    expect(some.status).toBe(200);
    // (The one meeting is on one day, so it is asked again by the hour: TL2.)
    expect(calls(w.conduit)).toEqual([kindsAsk(CASE), histogramAsk({ edge_types: ["MET"] }), histogramAsk({ edge_types: ["MET"] }, "fixed_interval", 3600), RIGHTS_READ, ...FRAME_READS]);
    expect(boxesOf(some.text)).toEqual([["CALLED", "Called (2)", false], ["MET", "Met (1)", true], ["VISITED", "Visited (1)", false]]);
    // Twenty-two kinds: the default form, every box ticked (22 of them), draws the page whole, never the 404.
    const many: TimelineCase["events"] = Array.from({ length: 22 }, (_, i) => ({ at: `2026-03-${String(2 + (i % 20)).padStart(2, "0")}T09:00:00Z`, edge_type: `KIND_${String(i).padStart(2, "0")}` }));
    const wide = await world({ cases: CASES_OF(FORTY).map((c) => (c.id === CASE ? harbour(many) : c)) });
    const shown = await getAs(wide, pageOf(CASE));
    const ticked = boxesOf(shown.text);
    expect([ticked.length, ticked.every(([, , on]) => on)]).toEqual([22, true]);
    const everyKind = ticked.map(([value]) => `&kind=${value}`).join("");
    const sent = await getAs(wide, `${pageOf(CASE)}&choose=kinds${everyKind}`);
    expect([sent.status, sent.headers["location"]]).toEqual([303, `/cases/timeline?case=${CASE}&view=time`]);
    expect((await getAs(wide, pageOf(CASE))).status).toBe(200);
    // Twenty-one of them really chosen: said at the form and in the summary, the boxes as chosen, Show every kind; never the 404.
    const most = ticked.map(([value]) => `&kind=${value}`).slice(0, 21).join("");
    wide.conduit.calls.splice(0);
    const over = await getAs(wide, `${pageOf(CASE)}&choose=kinds${most}`);
    expect(over.status).toBe(400);
    expect(mainText(over.text)).toContain("Choose at most twenty kinds, or show every kind");
    expect(over.text).toMatch(/<a href="#timeline-kind">Choose at most twenty kinds, or show every kind<\/a>/);
    expect(boxesOf(over.text).filter(([, , on]) => on)).toHaveLength(21);
    expect(linkTo(over.text, "Show every kind")).toBe(`/cases/timeline?case=${CASE}&view=time`);
    // The counts alone, as the window's own refusal draws no case frame either.
    expect(calls(wide.conduit)).toEqual([kindsAsk(CASE)]);
    // The summary takes the focus as the page arrives, as the window's does (TL19).
    expect(over.text).toMatch(/<div tabindex="-1" autofocus data-part="kinds-problem">\s*<div class="govuk-error-summary"/);
    // A hand-made address of more than twenty, with no form behind it, keeps the 404 above; a `choose` of anything else is that 404.
    for (const query of ["&choose=other&kind=MET", "&choose=kinds&choose=kinds&kind=MET"]) {
      w.conduit.calls.splice(0);
      expect((await getAs(w, `${pageOf(CASE)}${query}`)).status, query).toBe(404);
      expect(calls(w.conduit), query).toEqual([]);
    }
  });

  it("TL33: an item: one read of its events first, the one 404 for an item not shown; its name said, every read narrowed to it, and a chosen event's items each offer it", async () => {
    const w = await kinded();
    const res = await getAs(w, `${pageOf(CASE)}&item=n-pryce`);
    expect(res.status).toBe(200);
    expect(calls(w.conduit)).toEqual([eventsAsk({ node_ids: ["n-pryce"] }, 0, 1), histogramAsk({ node_ids: ["n-pryce"] }), kindsAsk(CASE, { node_ids: ["n-pryce"] }), RIGHTS_READ, ...FRAME_READS]);
    expect(mainText(res.text)).toContain("Only events with Pryce, Jamie");
    expect(mainText(res.text)).toContain("3 events in all.");
    expect(boxesOf(res.text)).toEqual([["CALLED", "Called (1)", true], ["MET", "Met (1)", true], ["VISITED", "Visited (1)", true]]);
    expect(linkTo(res.text, "Show events with any item")).toBe(`/cases/timeline?case=${CASE}&view=time`);
    expect(hiddenOf(res.text, "timeline-kinds-heading")).toEqual([`case=${CASE}`, "view=time", "item=n-pryce", "choose=kinds"]);
    expect(structureProblems(res.text)).toEqual([]);
    // An item unknown, one above the reader, one in no event the reader may see, another case's: the one 404, after that one read.
    const unknown = await getAs(w, NOWHERE);
    for (const id of ["n-nobody", "n-secret", "n-from-0"]) {
      w.conduit.calls.splice(0);
      const refused = await getAs(w, `${pageOf(CASE)}&item=${id}`);
      expect(refused.status, id).toBe(404);
      expect(withoutNonce(strip(refused.text)), id).toBe(withoutNonce(strip(unknown.text)));
      expect(calls(w.conduit).filter((c) => !(FRAME_READS as readonly string[]).includes(c)), id).toEqual([eventsAsk({ node_ids: [id] }, 0, 1)]);
      expect(refused.text, id).not.toContain("A secret item");
    }
    for (const query of ["&item=", "&item=.", "&item=a&item=b"]) {
      w.conduit.calls.splice(0);
      expect((await getAs(w, `${pageOf(CASE)}${query}`)).status, query).toBe(404);
      expect(calls(w.conduit), query).toEqual([]);
    }
    // A chosen event's items: each offers its own events, keeping the view, the window and the kinds.
    // Review3's S2: an event the route gives for the item that names it at neither end (a node a successor replaced) is said as the item
    // chosen, never "could not be read".
    const odd = { total: 1, events: [{ event_id: "ev-x", edge_type: "MET", occurred_at: "2026-03-04T11:00:00Z", source: VANCE, target: PRYCE }] };
    const replaced = await world({ cases: CASES_OF(FORTY).map((c) => (c.id === CASE ? harbour(KINDED) : c)), events_answer: (n) => (n === 0 ? { status: 200, body: odd } : undefined) });
    const said = await getAs(replaced, `${pageOf(CASE)}&item=n-old-vance`);
    expect(said.status).toBe(200);
    expect(mainText(said.text)).toContain("Only events with the item chosen");
    const chosen = (await getAs(w, `${pageOf(CASE, "list")}&kind=MET&event=ev-met`)).text;
    expect(linkTo(chosen, "Only events with Vance, Ryan")).toBe(`/cases/timeline?case=${CASE}&view=list&kind=MET&item=n-vance`);
    expect(linkTo(chosen, "Only events with Pryce, Jamie")).toBe(`/cases/timeline?case=${CASE}&view=list&kind=MET&item=n-pryce`);
  });

  it("TL34: the kinds and the item ride every link the page draws, so the views, the window, the weeks and Play keep them", async () => {
    const w = await kinded();
    const keep = "&kind=MET&item=n-vance";
    const windowed = (await getAs(w, `${pageOf(CASE)}&from=2026-03-02&to=2026-03-20${keep}`)).text;
    expect(linkTo(windowed, "By weekday and hour")).toBe(`/cases/timeline?case=${CASE}&view=week&from=2026-03-02&to=2026-03-20${keep}`);
    expect(linkTo(windowed, "List")).toBe(`/cases/timeline?case=${CASE}&view=list&from=2026-03-02&to=2026-03-20${keep}`);
    expect(linkTo(windowed, "Show the whole case")).toBe(`/cases/timeline?case=${CASE}&view=time${keep}`);
    expect(linkTo(windowed, "Show every kind")).toBe(`/cases/timeline?case=${CASE}&view=time&from=2026-03-02&to=2026-03-20&item=n-vance`);
    expect(linkTo(windowed, "Show events with any item")).toBe(`/cases/timeline?case=${CASE}&view=time&from=2026-03-02&to=2026-03-20&kind=MET`);
    expect(hiddenOf(windowed, "timeline-window-heading")).toEqual([`case=${CASE}`, "view=time", "kind=MET", "item=n-vance"]);
    expect(hiddenOf(windowed, "timeline-kinds-heading")).toEqual([`case=${CASE}`, "view=time", "from=2026-03-02", "to=2026-03-20", "item=n-vance", "choose=kinds"]);
    // Play starts at the page's own first week, which keeps them, and each week's Next week keeps them (Play follows those alone).
    expect(firstWeekOf(docOf(windowed))).toBe(`${pageOf(CASE, "time")}&from=2026-03-02&to=2026-03-08${keep}`);
    const first = (await getAs(w, `${pageOf(CASE, "time")}&from=2026-03-02&to=2026-03-08${keep}`)).text;
    expect(nextWeekOf(docOf(first))).toBe(`${pageOf(CASE, "time")}&from=2026-03-09&to=2026-03-15${keep}`);
    expect(linkTo(first, "Previous week")).toBe(`${pageOf(CASE, "time")}&from=2026-02-23&to=2026-03-01${keep}`);
    expect(mainText(first)).toContain("1 event this week");
    expect(linkTo(first, "Vance, Ryan to Pryce, Jamie")).toBe(`${pageOf(CASE, "time")}&from=2026-03-02&to=2026-03-08${keep}&event=ev-met`);
  });

  it("TL35: the strict reader of the kinds' counts: another bucketing, a label missing or not text, a period's field set, or a total not its buckets' sum is could not be read", async () => {
    const good = { bucketing: "categorical", buckets: [{ start: null, end: null, weekday: null, hour: null, label: "CALLED", count: 2 }], total: 2 };
    const bucket = good.buckets[0] as Record<string, unknown>;
    const bad: Record<string, unknown>[] = [
      { ...good, bucketing: "fixed_interval" },
      { ...good, buckets: [{ ...bucket, label: null }] },
      { ...good, buckets: [{ ...bucket, label: 7 }] },
      { ...good, buckets: [Object.fromEntries(Object.entries(bucket).filter(([k]) => k !== "label"))] },
      { ...good, buckets: [{ ...bucket, start: "2026-03-02T00:00:00Z" }] },
      { ...good, total: 3 },
      { ...good, buckets: [{ ...bucket, count: -1 }] },
    ];
    for (const body of bad) {
      const w = await world({ cases: CASES_OF(FORTY), histogram_answer: (n) => (n === 1 ? { status: 200, body } : undefined) });
      const res = await getAs(w, pageOf(CASE));
      expect(res.status, JSON.stringify(body)).toBe(502);
      expect(mainText(res.text), JSON.stringify(body)).toContain(TIMELINE_WORDS.unreadable);
      expect(tablesOf(res.text), JSON.stringify(body)).toEqual([]);
    }
    const ok = await world({ cases: CASES_OF(FORTY), histogram_answer: (n) => (n === 1 ? { status: 200, body: good } : undefined) });
    expect((await getAs(ok, pageOf(CASE))).status).toBe(200);
  });
});

describe("save as a trend (FC6 part 5; R135 (a); the final prototype's timeline screen)", () => {
  const formOf = (html: string): string => /<form method="post" action="\/reports\/trends\?case=[^"]*"[\s\S]*?<\/form>/.exec(mainOf(html))?.[0] ?? "";
  /** The save form's hidden fields but the anti-forgery token, as `name=value`, in order. */
  const fieldsOf = (html: string): string[] =>
    [...formOf(html).matchAll(/<input type="hidden" name="([^"]+)" value="([^"]*)">/g)].filter((m) => m[1] !== "_csrf").map((m) => `${m[1] as string}=${unescape(m[2] as string)}`);
  const trendSection = (html: string): string => /<section aria-labelledby="timeline-trend-heading">[\s\S]*?<\/section>/.exec(mainOf(html))?.[0] ?? "";
  const said = (html: string): string => textOf(trendSection(html));
  const KINDED: TimelineCase["events"] = [
    { at: "2026-03-02T09:00:00Z", edge_type: "CALLED", source: { id: "n-vance", label: "Vance, Ryan" }, target: { id: "n-number", label: "07700 900418" } },
    { at: "2026-03-04T11:00:00Z", edge_type: "MET", source: { id: "n-vance", label: "Vance, Ryan" }, target: { id: "n-pryce", label: "Pryce, Jamie" } },
  ];
  /** FC6 S1: the trends page's save asks `run_analysis`, so the form is offered to a holder of it alone, as `GET /v1/me/rights` says. */
  const HOLDER = { status: 200, body: { rights: ["investigate", "run_analysis"] } };

  it("TL36: Save as a trend posts the kinds shown, by week and split by kind, over the window's length counted back from now, said plainly; nothing more is asked", async () => {
    const w = await world({ rights_answer: HOLDER });
    const whole = await getAs(w, pageOf(CASE));
    // FC6 S1: the person's rights, read once by the page for the save, before the frame's own (which then name the case from the case list).
    expect(calls(w.conduit)).toEqual([ask(CASE, "fixed_interval", DAY), kindsAsk(CASE), RIGHTS_READ, ...CASE_FRAME_READS]);
    // FORTY's events run from 2 March to 27 June: 118 days, so 17 weeks.
    expect(formOf(whole.text)).toMatch(new RegExp(`^<form method="post" action="/reports/trends\\?case=${CASE}"`));
    expect(formOf(whole.text)).toMatch(/<input type="hidden" name="_csrf" value="[^"]+">/);
    expect(fieldsOf(whole.text)).toEqual(["action=save", "source=events", "types=CALLED", "measure=count", "interval=week", "weeks=17", "group_by=event_type"]);
    expect(formOf(whole.text)).toMatch(/name="title"[^>]*value="Called by week"/);
    expect(said(whole.text)).toContain("This saves the kinds shown here, Called, counted by week and split by kind, over the last 17 weeks counted back from the day the trend is opened.");
    expect(said(whole.text)).toContain("That is the length of the events shown here, from 2 March 2026 to 27 June 2026: the trend keeps the length, not the dates.");
    expect(structureProblems(whole.text)).toEqual([]);
    // The seam (foundation S2; the owner's ruling of 1 December): the page's own paragraphs are plain, and name no design system's
    // class. The conductor's 00:44 asked for the GOV.UK body class because the styled shots showed them tight against headings: that
    // tightness is the pack's (tokens.css's `p { margin: 0 }` outranks plain.css's `:where(main) :where(p)`, for every page's plain
    // paragraphs), and is on the layout sweep's list (the owner's freeze of 7 December, 10:15), not fixed page by page. (The pack's
    // components still draw their own GOV.UK classes: only the page's paragraphs are held here.)
    expect(mainOf(whole.text)).not.toMatch(/<p\b[^>]*class="[^"]*\bgovuk-body\b/);
    // A window of 2 to 20 March: 19 days, so 3 weeks.
    const windowed = (await getAs(w, `${pageOf(CASE)}&from=2026-03-02&to=2026-03-20`)).text;
    expect(fieldsOf(windowed)).toContain("weeks=3");
    expect(said(windowed)).toContain("over the last 3 weeks counted back from the day the trend is opened.");
    expect(said(windowed)).toContain("That is the length of this window, from 2 March 2026 to 20 March 2026: the trend keeps the length, not the dates.");
    // The window's own length, not its events' span: 1 to 31 March is 31 days (5 weeks), its events 2 to 29 March (4 weeks).
    expect(fieldsOf((await getAs(w, `${pageOf(CASE)}&from=2026-03-01&to=2026-03-31`)).text)).toContain("weeks=5");
    // A week: one week.
    expect(fieldsOf((await getAs(w, `${pageOf(CASE)}&from=2026-03-02&to=2026-03-08`)).text)).toContain("weeks=1");
    // The kinds chosen, and an item: the item is not kept, and the page says so.
    const k = await world({ rights_answer: HOLDER, cases: CASES_OF(FORTY).map((c) => (c.id === CASE ? harbour(KINDED) : c)) });
    const narrowed = (await getAs(k, `${pageOf(CASE)}&from=2026-03-02&to=2026-03-08&kind=MET&item=n-vance`)).text;
    expect(fieldsOf(narrowed)).toEqual(["action=save", "source=events", "types=MET", "measure=count", "interval=week", "weeks=1", "group_by=event_type"]);
    expect(said(narrowed)).toContain("It counts every event of these kinds, not only those with Vance, Ryan: a trend does not keep an item.");
    expect(said(narrowed)).toContain("over the last 1 week counted back");
    // Every kind shown, when none is chosen: both, in the route's order.
    expect(fieldsOf((await getAs(k, pageOf(CASE))).text).filter((f) => f.startsWith("types="))).toEqual(["types=CALLED", "types=MET"]);
    // A span longer than a trend holds: 104 weeks, and said.
    const decades = await world({ rights_answer: HOLDER, events: DECADES });
    const long = (await getAs(decades, pageOf(CASE))).text;
    expect(fieldsOf(long)).toContain("weeks=104");
    expect(said(long)).toContain("A trend counts back at most 104 weeks.");
  });

  it("TL37: where the page has no length to count back over, or more kinds than a trend holds, it says how to save one and draws no form", async () => {
    const w = await world({ rights_answer: HOLDER });
    for (const view of ["week", "list"]) {
      const page = (await getAs(w, pageOf(CASE, view))).text;
      expect(formOf(page), view).toBe("");
      expect(said(page), view).toContain("To save these kinds as a trend, show them over time or in a window of dates: a trend counts back over a length of time.");
    }
    // With a window, the grid and the list have its length.
    expect(fieldsOf((await getAs(w, `${pageOf(CASE, "list")}&from=2026-03-02&to=2026-03-20`)).text)).toContain("weeks=3");
    // Thirteen kinds shown: more than a trend counts.
    const many: TimelineCase["events"] = Array.from({ length: 13 }, (_, i) => ({ at: `2026-03-${String(2 + i).padStart(2, "0")}T09:00:00Z`, edge_type: `KIND_${String(i).padStart(2, "0")}` }));
    const wide = await world({ rights_answer: HOLDER, cases: CASES_OF(FORTY).map((c) => (c.id === CASE ? harbour(many) : c)) });
    const page = (await getAs(wide, pageOf(CASE))).text;
    expect(formOf(page)).toBe("");
    expect(said(page)).toContain("Choose at most twelve kinds to save as a trend: a trend counts at most twelve.");
    // A case with no events offers no trend at all, and its rights are not read for one.
    const none = await world({ rights_answer: HOLDER, events: [] });
    expect(trendSection((await getAs(none, pageOf(CASE))).text)).toBe("");
    expect(calls(none.conduit).filter((c) => c === RIGHTS_READ)).toEqual([RIGHTS_READ]);
    // FC6 S1: a window holding none of the case's events reads the kinds and counts none, so no save is drawn and the page reads no
    // rights for one: the one rights read is the frame's (a plant reading them on every render stayed green on the case above).
    const quiet = await world({ rights_answer: HOLDER });
    const empty = await getAs(quiet, `${pageOf(CASE)}&from=2025-01-06&to=2025-01-12`);
    expect(empty.status).toBe(200);
    expect(calls(quiet.conduit)).toContain(kindsAsk(CASE, { window: { valid_from: "2025-01-06T00:00:00Z", valid_to: "2025-01-13T00:00:00Z" } }));
    expect(trendSection(empty.text)).toBe("");
    expect(calls(quiet.conduit).filter((c) => c === RIGHTS_READ)).toEqual([RIGHTS_READ]);
  });

  it("TL38: a reader without the right to run analysis is told the right in place of the form, before any work; rights that cannot be read offer no save", async () => {
    const said38 = "Save as a trend Saving a trend needs the right to run analysis, which you do not hold.";
    // A reader whose rights are investigate alone (the timeline's own right), as a Viewer of the case.
    const w = await world({ rights_answer: { status: 200, body: { rights: ["investigate"] } } });
    const page = await getAs(w, pageOf(CASE));
    expect(page.status).toBe(200);
    expect(calls(w.conduit)).toEqual([ask(CASE, "fixed_interval", DAY), kindsAsk(CASE), RIGHTS_READ, ...CASE_FRAME_READS]);
    expect(formOf(page.text)).toBe("");
    expect(trendSection(page.text)).not.toMatch(/<input|<button|<form/);
    expect(said(page.text)).toBe(said38);
    expect(structureProblems(page.text)).toEqual([]);
    // The same where the page has no length to count back over: the right, not how to save one.
    for (const view of ["week", "list"]) expect(said((await getAs(w, pageOf(CASE, view))).text), view).toBe(said38);
    // Rights that cannot be read: no form, and no sentence about a right the page does not know is missing.
    expect(trendSection((await getAs(await world(), pageOf(CASE))).text)).toBe("");
    for (const status of [500, 403]) {
      const unread = await world({ rights_answer: { status, body: { detail: "no" } } });
      const shown = await getAs(unread, pageOf(CASE));
      expect(shown.status, String(status)).toBe(200);
      expect(trendSection(shown.text), String(status)).toBe("");
    }
    // A body that is not the route's is not read as rights either.
    const odd = await world({ rights_answer: { status: 200, body: { rights: "run_analysis" } } });
    expect(trendSection((await getAs(odd, pageOf(CASE))).text)).toBe("");
  });

  // R208 (the visual sweep's F06b: HMP's table listed every day with events, 17,333px tall): past 60 periods with events by the day,
  // read again by 7 days, the route's own coarser step; the table pages at 26 rows; every bar on every page.
  it("TL39: more than 60 days with events is asked again by 7 days and said so; 60 stays by the day; nothing cut, the total the same", async () => {
    const seventy: TimelineCase["events"] = Array.from({ length: 70 }, (_, i) => ({ at: plusDays("2026-01-05T00:00:00Z", i, 9) }));
    const w = await world({ events: seventy });
    const res = await getAs(w, pageOf(CASE));
    expect(calls(w.conduit)).toEqual([ask(CASE, "fixed_interval", DAY), ask(CASE, "fixed_interval", 7 * DAY), kindsAsk(CASE), RIGHTS_READ, ...FRAME_READS]);
    expect(mainText(res.text)).toMatch(/Counted in 7-day periods, from [A-Z][a-z]+day \d+ [A-Z][a-z]+ 2026\./);
    expect(mainText(res.text)).toContain("70 events in all.");
    expect(densityProblems(await pagesOf(w, pageOf(CASE)), bucketsOf(seventy, 7 * DAY))).toEqual([]);
    const sixty: TimelineCase["events"] = Array.from({ length: 60 }, (_, i) => ({ at: plusDays("2026-01-05T00:00:00Z", i, 9) }));
    const by = await world({ events: sixty });
    const day = await getAs(by, pageOf(CASE));
    expect(calls(by.conduit)).toEqual([ask(CASE, "fixed_interval", DAY), kindsAsk(CASE), RIGHTS_READ, ...FRAME_READS]);
    expect(mainText(day.text)).toContain("Counted by the day.");
    expect(densityProblems(await pagesOf(by, pageOf(CASE)), bucketsOf(sixty, DAY))).toEqual([]);
  });

  it("TL40: the table pages at 26 rows, each page said, every bar drawn on each; a page past the last or not a whole number is nowhere", async () => {
    const w = await world();
    const unknown = await getAs(w, NOWHERE);
    const first = await getAs(w, pageOf(CASE));
    const second = await getAs(w, `${pageOf(CASE)}&page=2`);
    expect(tablesOf(first.text)[0]?.rows).toHaveLength(26);
    expect(tablesOf(second.text)[0]?.rows).toHaveLength(14);
    expect(mainText(first.text)).toContain("Showing periods 1 to 26 of 40.");
    expect(mainText(second.text)).toContain("Showing periods 27 to 40 of 40.");
    // The total of events is said on every page (rule 2), and every bar is drawn on each.
    expect(mainText(second.text)).toContain(`${countOf(FORTY)} events in all.`);
    expect(rectsOf(second.text, "timeline-chart__bar")).toEqual(rectsOf(first.text, "timeline-chart__bar"));
    const nav = (html: string): string => new RegExp(`<nav aria-label="${TIMELINE_WORDS.periodPages}">([\\s\\S]*?)</nav>`).exec(html)?.[1] ?? "";
    expect(textOf(nav(first.text))).toBe("Next page");
    expect(textOf(nav(second.text))).toBe("Previous page");
    expect(unescape(/href="([^"]*)"/.exec(nav(second.text))?.[1] ?? "")).toBe(`${pageOf(CASE, "time")}&page=1`);
    for (const page of ["3", "0", "1.5", "two"]) expect(refusalProblems(await getAs(w, `${pageOf(CASE)}&page=${page}`), unknown), page).toEqual([]);
    // The grid has no pages.
    expect(refusalProblems(await getAs(w, `${pageOf(CASE, "week")}&page=2`), unknown)).toEqual([]);
    // A chosen kind is kept in the page's links (every fixture event is CALLED, so the 40 days stay).
    const kinded = await getAs(w, `${pageOf(CASE)}&kind=CALLED`);
    expect(unescape(/href="([^"]*)"/.exec(nav(kinded.text))?.[1] ?? "")).toContain("&kind=CALLED&page=2");
    // With 26 or fewer periods there are no pages.
    const one = await world({ events: ONE_DAY });
    const few = (await getAs(one, pageOf(CASE))).text;
    expect(nav(few)).toBe("");
    expect(mainText(few)).not.toContain("Showing periods");
  });

  it("TL40: the one cut, the table's page of the periods, has pages that together are every row, in order, and no page more", () => {
    const rows = Array.from({ length: 53 }, (_, i) => i);
    const pages = Array.from({ length: 3 }, (_, i) => pageOfPeriods(rows, i + 1));
    expect(pages.map((p) => p?.rows.length)).toEqual([PERIODS_A_PAGE, PERIODS_A_PAGE, 1]);
    expect(pages.flatMap((p) => p?.rows ?? [])).toEqual(rows);
    expect(pages.map((p) => [p?.first, p?.last])).toEqual([[1, 26], [27, 52], [53, 53]]);
    expect(pageOfPeriods(rows, 4)).toBeUndefined();
    expect(pageOfPeriods([], 1)).toEqual({ rows: [], first: 0, last: 0, of: 0, pages: 1 });
  });
});
