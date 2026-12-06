/**
 * The Figures' rule filter, the note when opened from an alert, and the newest open alerts on `/reports` (slice GR3d, build GR3;
 * FUNCTIONS row `reports-figures`, which closes here; scenario AM18 onward).
 *
 * The Conduit is the golden Conduit over the routes a drawn page reads, each written by the real route in process
 * (`tests/glass_trees/page_goldens/`): the report (`report-route`), the person's rights (`me-rights`), the queue's rows
 * (`alert-queue`, the *Alerts* panel's newest alerts, as React's `fetchNewestAlerts` asks it) and the CSV feed (`report-feed`).
 *
 * Which test fails if the invariant is broken (rule 12; the checks' plants are at the end, rule 15):
 *  - the filter sent to the Conduit, rows of another group drawn, a section that cannot be filtered filtered            -> AM18
 *  - a group offered that the reader's own figures do not hold, or drawn when asked by hand                              -> AM19
 *  - the id of the alert echoed unencoded, or a value that is not a plain name put in the way back                       -> AM20
 *  - the newest alerts not the route's, not newest first, more than five, or the five said with no way to the rest      -> AM21
 *  - the queue's refusal said (it tells the reader something is there), or a failed read taking the figures with it    -> AM22
 */
import { afterEach, describe, expect, it } from "vitest";

import { createApp } from "../../server/app.js";
import { PAGES } from "../../server/pageList.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import { testClock } from "../support/clock.js";
import { goldenConduit, goldenOf } from "../support/goldenConduit.js";
import type { GoldenConduit, GoldenReader } from "../support/goldenConduit.js";
import { request, signIn } from "../support/http.js";
import { generateSecret } from "../support/secret.js";
import { bearer, providerFor, textOf } from "../support/studioWorld.js";

const MAIN = "case-wing";
const ROUTES = ["report-route", "report-feed", "me-rights", "alert-queue"];
const READERS: GoldenReader[] = ["official-editor", "secret-editor", "official-viewer", "colleague", "no-right", "outsider", "analyst", "data-engineer"];
const STRUCTURING = "typology:structuring";

const conduits: GoldenConduit[] = [];
afterEach(async () => {
  const misses = conduits.flatMap((c) => c.misses.map((seen) => `${seen.method} ${seen.path}?${seen.query.toString()}`));
  while (conduits.length > 0) await conduits.pop()?.stop();
  expect(misses, "asked of the golden Conduit and answered by no golden").toEqual([]);
});

interface Visit {
  conduit: GoldenConduit;
  token: string;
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
  return { conduit, token, get: (path) => request(app).get(path).set("Cookie", signed.cookie) };
}

const strip = (html: string): string => html.replace(/<!--[\s\S]*?-->/g, "");
const mainOf = (html: string): string => (/<main\b[^>]*>([\s\S]*?)<\/main>/.exec(strip(html))?.[1] as string | undefined) ?? "";
const words = (html: string): string => textOf(mainOf(html)).replace(/&#39;/g, "'").replace(/\s+/g, " ").trim();
const attr = (tag: string, name: string): string | undefined => new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1]?.replace(/&amp;/g, "&");
const DAYS = new Intl.DateTimeFormat("en-GB", { dateStyle: "long", timeZone: "UTC" });

function sectionOf(html: string, heading: string): string {
  return [...mainOf(html).matchAll(/<section\b[^>]*>([\s\S]*?)<\/section>/g)].map((s) => s[1] as string).find((s) => textOf(/<h2\b[^>]*>([\s\S]*?)<\/h2>/.exec(s)?.[1] ?? "") === heading) ?? "";
}
const headingsOf = (html: string): string[] => [...mainOf(html).matchAll(/<h2\b[^>]*>([\s\S]*?)<\/h2>/g)].map((m) => textOf(m[1] as string));
const rowsOf = (fragment: string): string[][] =>
  [...(/<tbody\b[^>]*>([\s\S]*?)<\/tbody>/.exec(fragment)?.[1] ?? "").matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/g)].map((r) => [...(r[1] as string).matchAll(/<(?:th|td)\b[^>]*>([\s\S]*?)<\/(?:th|td)>/g)].map((c) => textOf(c[1] as string)));

/** The filter's choices as `value text`, the chosen one marked. */
function optionsOf(html: string): string[] {
  const select = /<select\b[^>]*name="rule"[^>]*>([\s\S]*?)<\/select>/.exec(mainOf(html))?.[1] ?? "";
  const options = [...select.matchAll(/<option\b([^>]*)>([^<]*)<\/option>/g)].map((m) => `${/\sselected\b/.test(m[1] as string) ? "* " : ""}${attr(m[1] as string, "value") ?? ""} ${m[2] as string}`);
  // 0.7.5 batch 4 (REQ-006): under seven choices the filter is radios, each its input and its label, read the same way.
  const radios = [...mainOf(html).matchAll(/<input\b([^>]*name="rule"[^>]*type="radio"[^>]*)>\s*<label\b[^>]*>([\s\S]*?)<\/label>/g)].map(
    (m) => `${/\schecked\b/.test(m[1] as string) ? "* " : ""}${attr(m[1] as string, "value") ?? ""} ${(m[2] as string).trim().replace(/&amp;/g, "&")}`,
  );
  return [...options, ...radios];
}

/** The newest alerts as `href words · age` (`words words · age` for an alert drawn as words: a reader the alert pages refuse, hold review
 * S3), in the page's order; and the link to the rest. */
function newestOf(html: string): { rows: string[]; rest: string | undefined } {
  const list = /<ul aria-label="Newest alerts"[^>]*>([\s\S]*?)<\/ul>/.exec(mainOf(html))?.[1] ?? "";
  const rows = [...list.matchAll(/<li>\s*(?:<a\b([^>]*)>([^<]*)<\/a>|([^<]*?))\s*<span[^>]*>([^<]*)<\/span>\s*<\/li>/g)].map(
    (m) => `${m[1] === undefined ? "words" : (attr(m[1], "href") ?? "")} ${textOf((m[2] ?? m[3]) as string)} · ${m[4] as string}`,
  );
  const rest = [...mainOf(html).matchAll(/<a\b([^>]*)>([^<]*)<\/a>/g)].find((m) => m[2] === "See every alert in the queue");
  return { rows, rest: rest === undefined ? undefined : attr(rest[1] as string, "href") };
}

interface Queued {
  alert: { id: string; status: string; created_at: string; typology: string | null };
  kind: string;
  summary: string;
}
const TYPOLOGIES: Record<string, string> = { structuring: "Structuring", rapid_movement: "Rapid movement", circular_flow: "Circular flow" };
const GROUPS: Record<string, string> = { hotlist: "Hotlists", monitor: "Monitors" };

/** What the newest few should be, from the queue's own golden, by React's rule (`fetchNewestAlerts`, `AlertsPanel`): still in the queue, newest first, of the group, five. */
/** The goldens' readers hold the queue's read but no Rules and alerts gate: their newest alerts are words (hold review S3). */
function expectedNewest(reader: GoldenReader, group: string | null, now: string): string[] {
  const rows = goldenOf("alert-queue", "main", reader, "").body as Queued[];
  const key = (q: Queued): string => (q.kind === "typology" ? `typology:${q.alert.typology ?? ""}` : `${q.kind === "hotlist" ? "hotlists" : q.kind === "monitor" ? "monitors" : q.kind}:`);
  return rows
    .filter((q) => ["open", "claimed", "closing"].includes(q.alert.status))
    .sort((a, b) => b.alert.created_at.localeCompare(a.alert.created_at))
    .filter((q) => group === null || key(q) === group)
    .slice(0, 5)
    .map((q) => {
      const days = Math.floor((Date.parse(now) - Date.parse(q.alert.created_at)) / 86_400_000);
      const age = days < 1 ? "today" : days === 1 ? "1 day old" : `${days} days old`;
      const name = q.kind === "typology" ? (TYPOLOGIES[q.alert.typology ?? ""] ?? "Alert") : (GROUPS[q.kind] ?? q.kind);
      return `words ${name}: ${q.summary} · ${age}`;
    });
}
const generatedAt = (reader: GoldenReader): string => (goldenOf("report-route", "main", reader, "weeks=12").body as { generated_at: string }).generated_at;

// ------------------------------------------------------------------------------------------------ the filter

describe("the rule filter (the govuk tree)", () => {
  it("AM18: a rule chosen draws the rows of that group alone, and says (every rule) on the sections that cannot be filtered", async () => {
    const v = await visit("official-editor");
    const html = (await v.get(`/reports?case=${MAIN}&rule=${encodeURIComponent(STRUCTURING)}`)).text;
    expect(rowsOf(sectionOf(html, "Raised by rule"))).toEqual([["Structuring", "5"]]);
    expect(rowsOf(sectionOf(html, "Raised each week"))).toEqual([
      [DAYS.format(new Date("2026-11-09")), "3"],
      [DAYS.format(new Date("2026-11-16")), "2"],
    ]);
    expect(rowsOf(sectionOf(html, "Team view")).map((r) => r[0])).toEqual(["Structuring"]);
    expect(rowsOf(sectionOf(html, "Alerts")).map((r) => r[0])).toEqual(["Structuring"]);
    expect(words(html)).toContain("5 alerts raised in the last 12 weeks");
    expect(headingsOf(html)).toContain("Closed by outcome (every rule)");
    expect(headingsOf(html)).toContain("Time to close (every rule)");
    // The hotlist matches are a hotlist group's: not drawn for a typology's rule, as the board does.
    expect(headingsOf(html)).not.toContain("Hotlist matches");
    expect(optionsOf(html)).toEqual([" Every rule", "typology:rapid_movement Rapid movement", "* typology:structuring Structuring", "hotlists: Hotlists"]);
  });

  it("AM18: the filter is a GET form that works with scripts off, the period links keep it, and the route is asked with weeks alone, once", async () => {
    const v = await visit("official-editor");
    const html = (await v.get(`/reports?case=${MAIN}&weeks=12&rule=${encodeURIComponent(STRUCTURING)}`)).text;
    const form = /<form\b([^>]*)>([\s\S]*?)<\/form>/.exec(mainOf(html));
    expect(attr(form?.[1] ?? "", "method")).toBe("get");
    expect(attr(form?.[1] ?? "", "action")).toBe("/reports");
    expect(form?.[2]).toMatch(/<input type="hidden" name="case" value="case-wing">/);
    expect(form?.[2]).toMatch(/<button[^>]*>\s*Show\s*<\/button>/);
    expect(mainOf(html)).toContain(`href="/reports?case=${MAIN}&amp;weeks=4&amp;rule=typology%3Astructuring"`);
    expect(v.conduit.calls.filter((c) => c.path.endsWith("/reports")).map((c) => c.query.toString())).toEqual(["weeks=12"]);
  });

  it("AM18: a group the figures do not hold is Every rule: every row, never a 404", async () => {
    const v = await visit("official-editor");
    const res = await v.get(`/reports?case=${MAIN}&rule=typology%3Anot_a_rule`);
    expect(res.status).toBe(200);
    expect(optionsOf(res.text)[0]).toBe("*  Every rule");
    expect(rowsOf(sectionOf(res.text, "Raised by rule")).length).toBe(3);
  });

  it("AM19: the filter offers the reader's own groups alone (rule 4): a group only the secret reader's figures hold is not offered to the official reader, nor drawn when asked by hand", async () => {
    const official = await visit("official-editor");
    const secret = await visit("secret-editor", official.conduit);
    expect(optionsOf((await secret.get(`/reports?case=${MAIN}`)).text)).toContain("typology:circular_flow Circular flow");
    const offered = (await official.get(`/reports?case=${MAIN}`)).text;
    expect(optionsOf(offered).join()).not.toContain("circular");
    const byHand = (await official.get(`/reports?case=${MAIN}&rule=typology%3Acircular_flow`)).text;
    expect(optionsOf(byHand)[0]).toBe("*  Every rule");
    expect(byHand.toLowerCase()).not.toContain("circular");
  });
});

// ------------------------------------------------------------------------------------------------ opened from an alert

describe("opened from an alert (the govuk tree)", () => {
  it("AM20: with from=<alert>, an inset says so and links back to the alert itself, the id encoded as one piece", async () => {
    const v = await visit("official-editor");
    const html = (await v.get(`/reports?case=${MAIN}&from=a-14&rule=${encodeURIComponent(STRUCTURING)}`)).text;
    const inset = /<div class="govuk-inset-text"[^>]*>([\s\S]*?)<\/div>/.exec(mainOf(html))?.[1] ?? "";
    expect(textOf(inset)).toContain("Opened from an alert");
    expect([...inset.matchAll(/<a\b([^>]*)>([^<]*)<\/a>/g)].map((m) => `${attr(m[1] as string, "href") ?? ""} ${m[2] as string}`)).toEqual(["/alerts?alert=a-14 ← Back to the alert"]);
    // The period links keep where the page was opened from.
    expect(mainOf(html)).toContain("&amp;from=a-14");
  });

  it("AM20: a from that is not a plain name draws no inset and no link, and is not echoed", async () => {
    const v = await visit("official-editor");
    for (const from of ["../x", "a/b", "", "<b>x</b>"]) {
      const html = (await v.get(`/reports?case=${MAIN}&from=${encodeURIComponent(from)}`)).text;
      expect(mainOf(html), from).not.toContain("Opened from an alert");
      expect(mainOf(html), from).not.toContain("Back to the alert");
      expect(mainOf(html), from).not.toContain("from=");
      if (from !== "") expect(html, from).not.toContain(from.replace(/</g, "&lt;"));
    }
  });
});

// ------------------------------------------------------------------------------------------------ the newest alerts

describe("the newest open alerts (the govuk tree)", () => {
  it("AM21: the five newest still in the queue, newest first; for this reader, who holds no gate, words, and no way to the queue (S3)", async () => {
    const v = await visit("secret-editor");
    const html = (await v.get(`/reports?case=${MAIN}`)).text;
    const newest = newestOf(html);
    expect(newest.rows).toEqual(expectedNewest("secret-editor", null, generatedAt("secret-editor")));
    expect(newest.rows.length).toBe(5);
    expect((goldenOf("alert-queue", "main", "secret-editor", "").body as unknown[]).length).toBeGreaterThan(5);
    expect(newest.rest).toBeUndefined();
    // One read of the queue, as the person, with no query: the route's own active alerts.
    expect(v.conduit.calls.filter((c) => c.path.endsWith("/alert-queue")).map((c) => `${c.authorization === `Bearer ${v.token}`} ${c.query.toString()}`)).toEqual(["true "]);
  });

  it("AM21: under a rule, the newest of that group alone", async () => {
    const v = await visit("secret-editor");
    const html = (await v.get(`/reports?case=${MAIN}&rule=${encodeURIComponent(STRUCTURING)}`)).text;
    expect(newestOf(html).rows).toEqual(expectedNewest("secret-editor", STRUCTURING, generatedAt("secret-editor")));
    expect(newestOf(html).rows.every((r) => r.includes(" Structuring: "))).toBe(true);
  });

  it("AM21: the newest are the reader's own (rule 4): an alert only the secret reader may see is not named to the official one", async () => {
    const v = await visit("official-editor");
    const html = (await v.get(`/reports?case=${MAIN}`)).text;
    expect(newestOf(html).rows).toEqual(expectedNewest("official-editor", null, generatedAt("official-editor")));
    expect(html.toLowerCase()).not.toContain("circular");
  });

  it("AM22: a reader the queue's rows are not offered to (403) is drawn no list and no words of it, and the figures whole", async () => {
    expect(goldenOf("alert-queue", "main", "data-engineer", "").status).toBe(403);
    const v = await visit("data-engineer");
    const res = await v.get(`/reports?case=${MAIN}`);
    expect(res.status).toBe(200);
    expect(newestOf(res.text)).toEqual({ rows: [], rest: undefined });
    expect(words(res.text)).not.toMatch(/newest|could not be read|queue_rows/i);
    expect(sectionOf(res.text, "Raised by rule")).not.toBe("");
  });

  it("AM22: a queue that fails says the newest could not be read, and the figures stand", async () => {
    const v = await visit("official-editor");
    v.conduit.failing.add("/alert-queue");
    const res = await v.get(`/reports?case=${MAIN}`);
    expect(res.status).toBe(200);
    expect(words(res.text)).toContain("The newest alerts could not be read just now.");
    expect(newestOf(res.text).rows).toEqual([]);
    expect(sectionOf(res.text, "Raised by rule")).not.toBe("");
  });
});

// ------------------------------------------------------------------------------------------------ the checks can fail (rule 15)

describe("each check of GR3d is red against the real page with one thing changed", () => {
  it("AM21: the newest check is red for six rows, the rows in the route's order, and no link to the rest", async () => {
    const v = await visit("secret-editor");
    const html = (await v.get(`/reports?case=${MAIN}`)).text;
    const expected = expectedNewest("secret-editor", null, generatedAt("secret-editor"));
    const list = /<ul aria-label="Newest alerts"[^>]*>[\s\S]*?<\/ul>/.exec(html)?.[0] as string;
    const first = /<li>[\s\S]*?<\/li>/.exec(list)?.[0] as string;
    expect(newestOf(html.replace(list, list.replace(first, first + first))).rows).not.toEqual(expected);
    expect(newestOf(html.replace(/<a\b[^>]*>See every alert in the queue<\/a>/, "")).rest).toBeUndefined();
    const items = [...list.matchAll(/<li>[\s\S]*?<\/li>/g)].map((m) => m[0]);
    expect(newestOf(html.replace(list, list.replace(items.join("\n"), [...items].reverse().join("\n")))).rows).not.toEqual(expected);
  });

  it("AM19: the offered-groups check is red for a select of every group of the deployment", async () => {
    const v = await visit("official-editor");
    const html = (await v.get(`/reports?case=${MAIN}`)).text;
    // 0.7.5 batch 4: the filter of this page is radios (under seven choices); the plant is one more choice of the same markup.
    const planted = html.replace(/(<div class="govuk-radios__item">)/, '$1<input class="govuk-radios__input" id="planted" name="rule" type="radio" value="typology:circular_flow"> <label class="govuk-label govuk-radios__label" for="planted">Circular flow</label></div><div class="govuk-radios__item">');
    expect(optionsOf(planted).join()).toContain("circular");
  });
});
