/**
 * Data feeds as a GOV.UK page, read-only (slice GR6b, build GR4; ADR-110 decision 9; FUNCTIONS row `reports-data-feeds`; scenario
 * DF): `/reports/data-feeds?case=<id>`, each pipeline feeding the case's data, its schedule in words, its next run and its last run,
 * a run's counts only where the route sent them.
 *
 * The Conduit is the golden Conduit (`support/goldenConduit.ts`) over the routes the page reads, each written by the real route in
 * process (`tests/glass_trees/page_goldens/`): the data feeds (`data-feeds`, over the real handling scheme) and the person's rights
 * (`me-rights`, for the Reports places). `tests/glass_trees/test_govuk_data_feeds_scenario.py` holds this file, scenario DF, the row,
 * the route list and the page list in step.
 *
 * Which test fails if the invariant is broken (rule 12; the plants are at the end, rule 15):
 *  - a feed out of the route's order, or a cell not in React's words                                                    -> DF1
 *  - a flagged feed not said to be stopped                                                                              -> DF2
 *  - no feed drawn as an empty table                                                                                    -> DF3
 *  - a run's counts drawn where the route withheld them, or another reader's                                            -> DF4
 *  - a refusal said in words, or other than a case that is not there                                                    -> DF5
 *  - a body that is not the route's drawn in part                                                                       -> DF6
 *  - a field neither drawn nor named as left out, or an identifier printed                                              -> DF7
 *  - more than one read for the feeds, the page not in the route list or the page list                                  -> DF8
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { afterEach, describe, expect, it } from "vitest";

import { createApp } from "../../server/app.js";
import { PAGES } from "../../server/pageList.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import { testClock } from "../support/clock.js";
import { FRAME_PATHS } from "../support/frameRead.js";
import { goldenConduit, goldenOf } from "../support/goldenConduit.js";
import type { GoldenConduit, GoldenReader } from "../support/goldenConduit.js";
import { request, signIn } from "../support/http.js";
import { generateSecret } from "../support/secret.js";
import { bearer, providerFor, textOf } from "../support/studioWorld.js";

const PAGES_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const CORE = join(PAGES_DIR, "..", "..");
const MAIN = "case-wing";
const MISSING = "case-that-is-not-there";
const PATH = "/reports/data-feeds";
const ROUTES = ["data-feeds", "me-rights"];
const READERS: GoldenReader[] = ["official-editor", "secret-editor", "official-viewer", "colleague", "no-right", "outsider", "analyst", "data-engineer"];

const conduits: GoldenConduit[] = [];
afterEach(async () => {
  const misses = conduits.flatMap((c) => c.misses.map((seen) => `${seen.method} ${seen.path}?${seen.query.toString()}`));
  while (conduits.length > 0) await conduits.pop()?.stop();
  expect(misses, "asked of the golden Conduit and answered by no golden").toEqual([]);
});

interface Visit {
  conduit: GoldenConduit;
  token: string;
  csrf: string;
  get(path: string): ReturnType<ReturnType<typeof request>["get"]>;
}

async function visit(reader: GoldenReader, conduit?: GoldenConduit): Promise<Visit> {
  if (conduit === undefined) {
    conduit = await goldenConduit(ROUTES, Object.fromEntries(READERS.map((r) => [r, bearer()])));
    conduits.push(conduit);
  }
  const token = conduit.tokens[reader] as string;
  const app = createApp({
    store: new MemorySessionStore({ clock: testClock() }),
    identityProvider: providerFor(token),
    sessionSecret: generateSecret(48),
    pages: PAGES,
    tree: "govuk",
    forward: { conduitUrl: conduit.url, bodyMaxBytes: 1024, uploadMaxBytes: 1024, upstreamTimeoutSeconds: 2 },
    log: () => undefined,
  });
  const signed = await signIn(app);
  // The sign-in's own Home render (FRM1: HM1 and the frame) is not the page's: neither its calls nor its misses are a case's.
  conduit.calls.splice(0);
  conduit.misses.splice(0);
  return { conduit, token, csrf: signed.csrf, get: (path) => request(app).get(path).set("Cookie", signed.cookie) };
}

const strip = (html: string): string => html.replace(/<!--[\s\S]*?-->/g, "");
const mainOf = (html: string): string => (/<main\b[^>]*>([\s\S]*?)<\/main>/.exec(strip(html))?.[1] as string | undefined) ?? "";
const words = (html: string): string => textOf(mainOf(html)).replace(/&#39;/g, "'").replace(/\s+/g, " ").trim();

interface Table {
  caption: string;
  heads: string[];
  rows: { head: string; scope: string | undefined; cells: string[] }[];
}

function tableOf(html: string): Table | undefined {
  const inner = /<table\b[^>]*>([\s\S]*?)<\/table>/.exec(mainOf(html))?.[1];
  if (inner === undefined) return undefined;
  return {
    caption: textOf(/<caption\b[^>]*>([\s\S]*?)<\/caption>/.exec(inner)?.[1] ?? ""),
    heads: [...(/<thead\b[^>]*>([\s\S]*?)<\/thead>/.exec(inner)?.[1] ?? "").matchAll(/<th\b[^>]*>([\s\S]*?)<\/th>/g)].map((h) => textOf(h[1] as string)),
    rows: [...(/<tbody\b[^>]*>([\s\S]*?)<\/tbody>/.exec(inner)?.[1] ?? "").matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/g)].map((r) => {
      const cells = [...(r[1] as string).matchAll(/<(th|td)\b([^>]*)>([\s\S]*?)<\/\1>/g)];
      return { head: textOf((cells[0]?.[3] as string | undefined) ?? "").replace(/\s+/g, " ").trim(), scope: /scope="([^"]*)"/.exec(cells[0]?.[2] ?? "")?.[1], cells: cells.slice(1).map((c) => textOf(c[3] as string).replace(/\s+/g, " ").trim()) };
    }),
  };
}

// React's own words (`DataFeedsTab.tsx`, `admin/Schedules.tsx`), written here so the test is not the page's own source.
const WHEN = (iso: string | null | undefined): string => (iso ? new Date(iso).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/London" }) : "—");
const OUTCOME: Record<string, string> = { running: "Running", succeeded: "Succeeded", failed: "Failed", refused: "Refused", blocked: "Blocked", skipped: "Skipped", missed: "Missed" };
const WITHHELD = "some of what it loaded is above your clearance or restricted to another unit";
const STOPPED = "Stopped: the domain model changed since it was published";

interface Run {
  outcome: string;
  withheld: boolean;
  rows_read: number | null;
  nodes_created: number | null;
  nodes_referenced: number | null;
  rows_rejected: number | null;
  rows_held: number | null;
  failure: string | null;
  finished_at: string | null;
}
interface Feed {
  recipe_id: string;
  label: string;
  schedule: string | null;
  next_run: string | null;
  paused: boolean;
  flagged: boolean;
  last_run: Run | null;
}

function runWords(run: Run): string {
  const outcome = OUTCOME[run.outcome] as string;
  if (run.withheld) return `${outcome}: counts withheld — ${WITHHELD}`;
  if (run.rows_read !== null) {
    return `${outcome}: ${run.rows_read} rows read, ${run.nodes_created ?? 0} created, ${run.nodes_referenced ?? 0} referenced, ${run.rows_rejected ?? 0} rejected${run.rows_held ? `, ${run.rows_held} held` : ""}`;
  }
  return run.failure ? `${outcome}: ${run.failure}` : outcome;
}

/** The table the route's feeds should be, in React's words and the route's order. */
const expectedRows = (feeds: Feed[]): Table["rows"] =>
  feeds.map((f) => ({
    head: f.flagged ? `${f.label} ${STOPPED}` : f.label,
    scope: "row",
    cells: [f.schedule ?? "Run by hand", f.paused ? "Paused" : WHEN(f.next_run), f.last_run ? runWords(f.last_run) : "Not run yet", WHEN(f.last_run?.finished_at)],
  }));

const feedsOf = (reader: GoldenReader): Feed[] => goldenOf("data-feeds", "main", reader, "").body as Feed[];
const page = (caseId: string = MAIN): string => `${PATH}?case=${caseId}`;

describe("data feeds (the govuk tree)", () => {
  it("DF1: each feed is a row in the order the route sent, its schedule, next run, last run and when it finished in React's words", async () => {
    const v = await visit("official-editor");
    const res = await v.get(page());
    expect(res.status).toBe(200);
    expect(/<title>Data feeds<\/title>/.test(res.text)).toBe(true);
    expect(words(res.text)).toContain("The pipelines that load into this case's data, and when each last ran. A run's counts are shown only where its source is within your clearance.");
    const table = tableOf(res.text);
    expect(table?.caption).toBe("Data feeds");
    expect(table?.heads).toEqual(["Pipeline", "Runs", "Next run", "Last run", "Finished"]);
    expect(table?.rows).toEqual(expectedRows(feedsOf("official-editor")));
    // The route's own order is not the names': a page that sorted would be red.
    expect(feedsOf("official-editor").map((f) => f.label)).not.toEqual(feedsOf("official-editor").map((f) => f.label).sort());
    expect(table?.rows.map((r) => r.cells[0])).toContain("Run by hand");
    expect(table?.rows.map((r) => r.cells[1])).toContain("Paused");
    expect(table?.rows.map((r) => r.cells[2])).toContain("Not run yet");
  });

  it("DF2: a flagged feed says under its name that it stopped because the domain model changed", async () => {
    const v = await visit("official-editor");
    const flagged = feedsOf("official-editor").find((f) => f.flagged) as Feed;
    const row = tableOf((await v.get(page())).text)?.rows.find((r) => r.head.startsWith(flagged.label));
    expect(row?.head).toBe(`${flagged.label} ${STOPPED}`);
  });

  it("DF3: a reader fed by no pipeline is told so in React's words, and drawn no table", async () => {
    expect(feedsOf("official-viewer")).toEqual([]);
    const v = await visit("official-viewer");
    const res = await v.get(page());
    expect(res.status).toBe(200);
    expect(words(res.text)).toContain("No pipeline loads into this case's data yet.");
    expect(mainOf(res.text)).not.toMatch(/<table/);
  });

  it("DF4: a run's counts are drawn only where the route sent them (rule 3, rule 4): withheld for the official reader, the secret reader's own counts", async () => {
    const official = await visit("official-editor");
    const secret = await visit("secret-editor", official.conduit);
    const label = "Daily intelligence summaries";
    const asOfficial = tableOf((await official.get(page())).text)?.rows.find((r) => r.head === label);
    const asSecret = tableOf((await secret.get(page())).text)?.rows.find((r) => r.head === label);
    expect(asOfficial?.cells[2]).toBe(`Succeeded: counts withheld — ${WITHHELD}`);
    expect(asSecret?.cells[2]).toBe("Succeeded: 40 rows read, 12 created, 3 referenced, 1 rejected, 2 held");
    expect(tableOf((await secret.get(page())).text)?.rows).toEqual(expectedRows(feedsOf("secret-editor")));
    // Each page was asked with its own reader's bearer.
    expect(new Set(official.conduit.calls.filter((c) => c.path.endsWith("/data-feeds")).map((c) => c.authorization))).toEqual(new Set([`Bearer ${official.token}`, `Bearer ${secret.token}`]));
  });

  it("DF5: a reader with no level, a case that is not there and no case are one 404 page, with nothing of the Conduit's; a reader without read_data_feeds is told the right", async () => {
    const editor = await visit("official-editor");
    const noRight = await visit("no-right", editor.conduit);
    const outsider = await visit("outsider", editor.conduit);
    expect(goldenOf("data-feeds", "main", "no-right", "").status).toBe(403);
    // 0.7.5 batch 4 (REQ-044): the route asks the right before the case, so its refusal is true of the person whatever the case, and is
    // said with the right named and to ask an administrator, never as the case not found and never in the Conduit's own words.
    const refused = await noRight.get(page());
    expect(refused.status).toBe(403);
    expect(words(refused.text)).toContain("You need the right “Read data feeds” to see this case's data feeds. Ask an administrator to give you the right, then try again.");
    expect(refused.text).not.toMatch(/right_required|investigation_not_found|read_data_feeds|Forbidden|Not Found|not one you can open/);
    const answers = [await editor.get(page(MISSING)), await outsider.get(page()), await editor.get(PATH)];
    for (const res of answers) {
      expect(res.status).toBe(404);
      expect(words(res.text)).toContain("This case is not one you can open.");
      expect(res.text).not.toMatch(/right_required|investigation_not_found|read_data_feeds|Forbidden|Not Found/);
      expect(res.text).not.toContain(MISSING);
    }
    expect(new Set(answers.map((res) => words(res.text))).size).toBe(1);
    // Catch-up, 29 November 2026: one page byte for byte (but for each session's token and the nonce), not only the main landmark's
    // words, as AM6 holds the Figures' refusals.
    const sameFor = (html: string, csrf: string): string => html.split(csrf).join("CSRF").replace(/nonce="[^"]*"/g, 'nonce="N"');
    const who = [editor, outsider, editor];
    expect(new Set(answers.map((res, i) => sameFor(res.text, (who[i] as Visit).csrf))).size).toBe(1);
  });

  it("DF6: a body that is not the route's is a page of words with 502, never a part of a table", async () => {
    const v = await visit("official-editor");
    const body = feedsOf("official-editor");
    const plants: [string, unknown][] = [
      ["no label", body.map((f, i) => (i === 0 ? { ...f, label: undefined } : f))],
      ["no recipe_id", body.map((f, i) => (i === 0 ? { ...f, recipe_id: undefined } : f))],
      ["an unknown outcome", body.map((f, i) => (i === 0 ? { ...f, last_run: { ...(f.last_run as Run), outcome: "exploded" } } : f))],
      ["not a list", { feeds: body }],
    ];
    for (const [what, sent] of plants) {
      v.conduit.next = { status: 200, body: JSON.stringify(sent) };
      const res = await v.get(page());
      expect(res.status, what).toBe(502);
      expect(words(res.text), what).toContain("The data feeds could not be read just now. Nothing has changed. Try again in a few minutes.");
      expect(mainOf(res.text), what).not.toMatch(/<table/);
    }
  });

  it("DF8: one render is one read of the feeds and one of the person's rights, as the person; the page is in the route list and the page list", async () => {
    const v = await visit("official-editor");
    await v.get(page());
    expect(v.conduit.calls.map((c) => c.path)).toEqual([`/v1/investigations/${MAIN}/data-feeds`, "/v1/me/rights", ...FRAME_PATHS]);
    expect(v.conduit.calls.every((c) => c.authorization === `Bearer ${v.token}`)).toBe(true);
    expect(PAGES.find((p) => p.id === "reports-data-feeds")).toMatchObject({ path: PATH, methods: ["GET"], trees: ["govuk"] });
    expect(readFileSync(join(PAGES_DIR, "tree-govuk", "routes.yaml"), "utf8").match(/^ {2}- \/reports\/data-feeds$/gm)?.length).toBe(1);
  });

  it("DF8: the Reports places are drawn beside it, Data feeds the place the person is on", async () => {
    const v = await visit("official-editor");
    // Batch 9: the Reports places are the last group of Rules and alerts' tree, its list labelled "Reports" (`b9-tree.test.ts`).
    const nav = /<nav\b[^>]*aria-label="Rules and alerts"[^>]*>([\s\S]*?)<\/nav>/.exec(mainOf((await v.get(page())).text))?.[1] ?? "";
    const reports = /<p\b[^>]*id="([^"]+)"[^>]*>Reports<\/p>\s*<ul\b[^>]*aria-labelledby="\1"[^>]*>([\s\S]*?)<\/ul>/.exec(nav)?.[2] ?? "";
    expect([...reports.matchAll(/<(a|strong)\b([^>]*)>([^<]*)<\/\1>/g)].map((m) => `${m[1] === "a" ? (/href="([^"]*)"/.exec(m[2] as string)?.[1] ?? "") : "current"} ${m[3] as string}`)).toEqual([
      `/reports?case=${MAIN} Figures`,
      // GR6a1: the Published place, for the Reports Viewer, once its page is served (it comes before Data feeds, in React's order).
      `/reports/published?case=${MAIN} Published`,
      "current Data feeds",
    ]);
  });

  it("DF8: complete with scripts off: no script but data, no style, no handler, GET alone, and a write is a path nothing serves", async () => {
    const v = await visit("official-editor");
    const res = await v.get(page());
    expect(strip(res.text)).not.toMatch(/<script(?![^>]*type="application\/json")|\sstyle=|<style|\son[a-z]+=/i);
    expect(mainOf(res.text)).not.toMatch(/<(?:form|input|select|button)\b/);
    expect(String(res.headers["content-security-policy"])).not.toContain("unsafe-inline");
  });
});

// ------------------------------------------------------------------------------------------------ the census (DF7)

/** The fields the page leaves out, each named in spec/08's scenario DF (the scenario test holds the two lists in step). */
const LEFT_OUT = ["recipe_id", "run_id", "trigger", "slot", "started_at", "run_as", "edges_created", "load_id", "file", "metering"];

function fieldsOf(iface: string): string[] {
  const text = readFileSync(join(CORE, "packages", "schemas", "generated", "DataFeed.ts"), "utf8");
  const body = new RegExp(`export interface ${iface} \\{([\\s\\S]*?)\\n\\}`).exec(text)?.[1] ?? "";
  return [...body.matchAll(/^ {2}([a-z_]+)\??:/gm)].map((m) => m[1] as string);
}

function changed(value: unknown, field: string): unknown {
  if (typeof value === "number") return value + 7;
  if (typeof value === "boolean") return !value;
  if (field === "outcome") return value === "succeeded" ? "refused" : "succeeded";
  if (field === "trigger") return value === "schedule" ? "manual" : "schedule";
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}T/.test(value)) return new Date(Date.parse(value) + 3 * 86_400_000).toISOString();
  if (typeof value === "string") return `${value}x`;
  if (value === null && field === "metering") return { wall_ms: 1000, rows_read: 1, rows_staged: null, parquet_bytes: null, object_store_bytes: null, graph_writes: 1 };
  return "changed";
}

describe("every field of the route's answer is drawn or named as left out (DF7)", () => {
  it("DF7: the left-out list is fields of the generated types, and holds the identifiers", () => {
    const fields = [...fieldsOf("DataFeed"), ...fieldsOf("ScheduleRunView")];
    expect(fields.length).toBeGreaterThan(20);
    for (const name of LEFT_OUT) expect(fields, name).toContain(name);
    for (const id of ["recipe_id", "run_id", "run_as", "load_id"]) expect(LEFT_OUT).toContain(id);
  });

  for (const [iface, field] of [...fieldsOf("DataFeed").map((f) => ["DataFeed", f]), ...fieldsOf("ScheduleRunView").map((f) => ["ScheduleRunView", f])] as [string, string][]) {
    if (iface === "DataFeed" && field === "last_run") continue;
    const leftOut = LEFT_OUT.includes(field);
    it(`DF7: ${iface}.${field} is ${leftOut ? "left out by the page (named in spec/08)" : "drawn by the page"}`, async () => {
      const v = await visit("official-editor");
      const sample = feedsOf("official-editor");
      v.conduit.next = { status: 200, body: JSON.stringify(sample) };
      const baseline = (await v.get(page())).text;
      const planted = structuredClone(sample) as unknown as Record<string, unknown>[];
      // The first feed (or run) where the field holds something: the paused feed's failure, the daily feed's counts.
      const holder = planted.map((f) => (iface === "DataFeed" ? f : (f["last_run"] as Record<string, unknown> | null))).find((h) => h !== null && h !== undefined && (h[field] !== null || field === "file" || field === "metering"));
      expect(holder, `no sample holds ${field}`).toBeDefined();
      (holder as Record<string, unknown>)[field] = changed((holder as Record<string, unknown>)[field], field);
      v.conduit.next = { status: 200, body: JSON.stringify(planted) };
      const res = await v.get(page());
      expect(res.status).toBe(200);
      // The main landmark of each: the page's own drawing, with no nonce or session token in it.
      const drawn = mainOf(res.text) !== mainOf(baseline);
      expect(drawn, leftOut ? `${field} is named as left out and the page draws it` : `${field} is neither drawn by the page nor named as left out`).toBe(!leftOut);
    });
  }
});

// ------------------------------------------------------------------------------------------------ the checks can fail (rule 15)

describe("each check of GR6b is red against the real page with one thing changed", () => {
  it("DF1: the rows check is red for the rows sorted by name and for a cell not in React's words", async () => {
    const v = await visit("official-editor");
    const real = tableOf((await v.get(page())).text)?.rows ?? [];
    const sorted = [...real].sort((a, b) => a.head.localeCompare(b.head));
    expect(sorted).not.toEqual(expectedRows(feedsOf("official-editor")));
    const reworded = real.map((r) => ({ ...r, cells: r.cells.map((c) => (c === "Run by hand" ? "Manual" : c)) }));
    expect(reworded).not.toEqual(expectedRows(feedsOf("official-editor")));
  });

  it("DF4: the counts check is red for the secret reader's golden served to both", () => {
    expect(expectedRows(feedsOf("secret-editor"))).not.toEqual(expectedRows(feedsOf("official-editor")));
  });
});
