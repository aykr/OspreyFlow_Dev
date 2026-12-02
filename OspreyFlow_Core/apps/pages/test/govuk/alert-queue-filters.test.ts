/**
 * The alert queue's five filters on the GOV.UK tree (slice RM1f; ADR-133 decision 5; ADR-146 decision 2 and Amendment 1; ADR-152
 * decisions 5, 6 and 12; FUNCTIONS row `alerts-rules-watches`; scenario AQ's rows from AQ12, written first). A GET form above the table in
 * React's words and values (`apps/workspace/src/alerts/AlertQueue.tsx`), each value sent to the queue route as the parameter it already
 * takes; **the page filters nothing itself**: what the route sends is what is drawn. `tests/glass_trees/test_govuk_alert_queue_scenario.py`
 * holds the scenario and this file in step.
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - a filter not sent as its parameter alone, or the rows drawn not the route's for it                        -> AQ12
 *  - the five not sent in one read                                                                            -> AQ13
 *  - "Every kind", "Any", "All, suppressed included" or the active default sent (the route's 422 for kind=all) -> AQ14
 *  - an unknown value in the address sent, or the field not shown at its default                              -> AQ15
 *  - a day count out of range typed in the form sent, or its 422 shown                                        -> AQ16
 *  - an alert one reader may see drawn or counted for another under a filter (rule 3)                         -> AQ17
 *  - "Mine" with nothing held said other than React's empty sentence                                          -> AQ18
 *  - the row not narrowed to the queue, or not routed at /alert-queue                                         -> AQ19
 *  - the keyboard's order, or a need for a script                                                             -> AQ20
 */
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { afterEach, describe, expect, it } from "vitest";

import { PAGES } from "../../server/pageList.js";
import { build } from "../support/build.js";
import { goldenConduit, goldenOf, goldenReaders } from "../support/goldenConduit.js";
import type { GoldenConduit } from "../support/goldenConduit.js";
import { request, signIn } from "../support/http.js";
import { providerFor, textOf } from "../support/studioWorld.js";

const PAGES_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const read = (...parts: string[]): string => readFileSync(join(PAGES_DIR, ...parts), "utf8");

const QUEUE_ROUTE = "alert-queue-route";
const CASE_LIST_ROUTE = "case-list-route";
const READERS = ["filter-official", "filter-secret"] as const;
type Who = (typeof READERS)[number];
const CASE = "case-filters";
const PAGE = `/alert-queue?case=${CASE}`;
const QUEUE = `/v1/investigations/${CASE}/alert-queue`;

/** The rows' words the route sent a reader for a query, as its golden holds them. */
const summariesOf = (reader: Who, query = ""): string[] => (goldenOf(QUEUE_ROUTE, "filters", reader, query).body as { summary: string }[]).map((r) => r.summary);

const stops: (() => Promise<void>)[] = [];
afterEach(async () => {
  while (stops.length > 0) await stops.pop()?.();
});

interface Person {
  conduit: GoldenConduit;
  get(path: string): ReturnType<ReturnType<typeof request>["get"]>;
}

async function as(reader: Who): Promise<Person> {
  const tokens = Object.fromEntries(goldenReaders([QUEUE_ROUTE, CASE_LIST_ROUTE]).map((r) => [r, `tok-${r}-${randomBytes(12).toString("hex")}`]));
  const conduit = await goldenConduit([QUEUE_ROUTE, CASE_LIST_ROUTE], tokens);
  stops.push(() => conduit.stop());
  const built = build({
    pages: PAGES,
    tree: "govuk",
    identityProvider: providerFor(conduit.tokens[reader] as string, `sub-${reader}`),
    forward: { conduitUrl: conduit.url, bodyMaxBytes: 1024 * 1024, uploadMaxBytes: 1024, upstreamTimeoutSeconds: 5 },
    log: () => undefined,
  });
  const signed = await signIn(built.app);
  // The sign-in's own Home render (FRM1: HM1 and the frame) is not the page's: neither its calls nor its misses are a case's.
  conduit.calls.splice(0);
  conduit.misses.splice(0);
  const api = request(built.app);
  return { conduit, get: (path) => api.get(path).set("Cookie", signed.cookie) };
}

const strip = (html: string): string => html.replace(/<!--[\s\S]*?-->/g, "");
const unescaped = (text: string): string => text.replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
const mainOf = (html: string): string => (/<main\b[^>]*>([\s\S]*?)<\/main>/.exec(strip(html))?.[1] as string | undefined) ?? "";
const words = (html: string): string => unescaped(textOf(mainOf(html))).replace(/\s+/g, " ").trim();
/** The alerts drawn: each row's own link, in the order drawn. */
const drawn = (html: string): string[] =>
  [...((/<tbody\b[^>]*>([\s\S]*?)<\/tbody>/.exec(mainOf(html))?.[1] as string | undefined) ?? "").matchAll(/<th scope="row"[^>]*><a [^>]*>([\s\S]*?)<\/a>/g)].map((m) => unescaped(m[1] as string));
/** The queue reads made, each as the query it carried. */
const reads = (p: Person): Record<string, string>[] =>
  p.conduit.calls.filter((c) => c.path === QUEUE).map((c) => Object.fromEntries(new URL(c.url, "http://conduit").searchParams));
/** What each of the form's fields shows: a select's or a radio group's chosen value, the day count's value. */
function shown(html: string): Record<string, string> {
  const main = mainOf(html);
  const out: Record<string, string> = {};
  for (const m of main.matchAll(/<select\b[^>]*name="([^"]+)"[^>]*>([\s\S]*?)<\/select>/g)) {
    out[m[1] as string] = /<option value="([^"]*)" selected>/.exec(m[2] as string)?.[1] ?? "(none chosen)";
  }
  // Batch 4 (0.7.5): the filters are radios (REQ-006): each group's checked value, "(none chosen)" when none is.
  for (const m of main.matchAll(/<input\b[^>]*type="radio"[^>]*>/g)) {
    const name = /\sname="([^"]+)"/.exec(m[0])?.[1] as string;
    if (!(name in out)) out[name] = "(none chosen)";
    if (/\schecked\b/.test(m[0])) out[name] = /\svalue="([^"]*)"/.exec(m[0])?.[1] ?? "";
  }
  const days = /<input\b[^>]*name="older_than_days"[^>]*>/.exec(main)?.[0] ?? "";
  out["older_than_days"] = /\svalue="([^"]*)"/.exec(days)?.[1] ?? "";
  return out;
}

const ALONE: [string, Record<string, string>][] = [
  ["Whose alerts: Mine", { show: "mine" }],
  ["Whose alerts: My teams'", { show: "team" }],
  ["Whose alerts: Unassigned", { show: "unassigned" }],
  ["Older than, in days: 7", { older_than_days: "7" }],
  ["Show which alerts: Closed", { status: "closed" }],
  ["Show which alerts: All", { status: "all" }],
  ["Kind of alert: Hotlists", { kind: "hotlist" }],
  ["Severity: High", { severity: "high" }],
];
const query = (q: Record<string, string>): string => new URLSearchParams(q).toString();

describe("the alert queue's filters on the GOV.UK tree", () => {
  it("AQ12: each filter alone is sent to the route as its parameter alone, and the rows drawn are the ones the route sent for it", async () => {
    for (const [name, q] of ALONE) {
      const p = await as("filter-official");
      const res = await p.get(`${PAGE}&${query(q)}`);
      expect(res.status, name).toBe(200);
      expect(reads(p), name).toEqual([q]);
      expect(drawn(res.text), name).toEqual(summariesOf("filter-official", query(q)));
      expect(shown(res.text), name).toMatchObject(q);
    }
    // The filters tell rows apart: the unfiltered queue is not any of them.
    expect(summariesOf("filter-official")).not.toEqual(summariesOf("filter-official", "show=mine"));
  });

  it("AQ13: all five together are one read with all five", async () => {
    const p = await as("filter-official");
    const five = { show: "mine", older_than_days: "7", status: "all", kind: "typology", severity: "high" };
    const res = await p.get(`${PAGE}&${query(five)}`);
    expect(reads(p)).toEqual([five]);
    expect(drawn(res.text)).toEqual(summariesOf("filter-official", query(five)));
    expect(drawn(res.text)).toEqual(["Money moved on, held by the reader"]);
  });

  it("AQ14: \"Every kind\", \"Any\", \"All, suppressed included\" and \"Open, claimed and closing\" send nothing", async () => {
    const p = await as("filter-official");
    const res = await p.get(`${PAGE}&${query({ show: "all", status: "active", kind: "all", severity: "all", older_than_days: "", from: "form" })}`);
    expect(res.status).toBe(200);
    expect(reads(p)).toEqual([{}]);
    expect(drawn(res.text)).toEqual(summariesOf("filter-official"));
  });

  it("AQ15: an unknown value in the address is the default, and nothing is sent for it", async () => {
    const p = await as("filter-official");
    const res = await p.get(`${PAGE}&${query({ show: "everyone", status: "archived", kind: "rumour", severity: "urgent", older_than_days: "0" })}`);
    expect(res.status).toBe(200);
    expect(reads(p)).toEqual([{}]);
    expect(shown(res.text)).toEqual({ show: "all", status: "active", kind: "all", severity: "all", older_than_days: "" });
    const typed = await as("filter-official");
    const far = await typed.get(`${PAGE}&older_than_days=4000`);
    expect(reads(typed)).toEqual([{}]);
    expect(shown(far.text)["older_than_days"]).toBe("");
  });

  it("AQ16: a day count out of range typed in the form is the error summary, and nothing is asked", async () => {
    for (const typed of ["4000", "0", "two", "1.5"]) {
      const p = await as("filter-official");
      const res = await p.get(`${PAGE}&${query({ older_than_days: typed, from: "form" })}`);
      expect(res.status, typed).toBe(400);
      expect(mainOf(res.text), typed).toContain('class="govuk-error-summary"');
      expect(words(res.text), typed).toContain("Older than, in days, is a whole number from 1 to 3,650");
      expect(p.conduit.calls, typed).toEqual([]);
      expect(res.text, typed).not.toMatch(/less_than_equal|greater_than_equal|422/);
    }
  });

  it("AQ17: access control, the read under each filter: a closed alert only the SECRET reader may see is drawn for them alone, and counted for nobody else", async () => {
    const secret = await as("filter-secret");
    const theirs = await secret.get(`${PAGE}&status=closed`);
    expect(drawn(theirs.text)).toEqual(summariesOf("filter-secret", "status=closed"));
    expect(drawn(theirs.text)).toContain("Money went round through Restricted Holdings");
    const official = await as("filter-official");
    const mine = await official.get(`${PAGE}&status=closed`);
    expect(drawn(mine.text)).toEqual(summariesOf("filter-official", "status=closed"));
    expect(mine.text).not.toContain("Restricted Holdings");
    expect(words(mine.text)).not.toMatch(/\b\d+\s+(?:alerts?|results?|rows?)\b/);
    // Each reader's page is their own read, as themselves: never another reader's answer.
    expect(reads(official)).toEqual([{ status: "closed" }]);
  });

  it("AQ18: access control, \"Mine\" for a reader who holds none: React's empty sentence, and no table", async () => {
    const p = await as("filter-secret");
    const res = await p.get(`${PAGE}&show=mine`);
    expect(summariesOf("filter-secret", "show=mine")).toEqual([]);
    expect(res.status).toBe(200);
    expect(words(res.text)).toContain("No alerts here.");
    expect(mainOf(res.text)).not.toContain("<table");
    expect(shown(res.text)["show"]).toBe("mine");
  });

  it("AQ19: the row is the queue's, narrowed, and routed at /alert-queue", () => {
    const row = /\n {2}- id: alerts-rules-watches\n((?: {4}.*\n)+)/.exec(read("FUNCTIONS.yaml"))?.[1] ?? "";
    expect(row).toContain('    name: "Alerts: the alert queue and its filters"\n');
    expect(row).toContain('    route: "/alert-queue"\n');
  });

  it("AQ20: the keyboard's order and scripts off are walked by their own spec", () => {
    expect(read("test", "govuk", "keyboard", "alert-queue.spec.ts")).toContain("QK5");
    expect(read("test", "govuk", "keyboard", "alert-queue.spec.ts")).toContain("QK6");
  });
});
