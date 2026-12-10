/**
 * An alert's own page, read-only, on the GOV.UK tree (slice RM1c; ADR-146 decision 6; ADR-152 decisions 1, 5, 6 and 12; FUNCTIONS row
 * `alert-detail`; scenario AL of `spec/08_ACCEPTANCE_SCENARIOS.md`, directly after Scenario B). `tests/glass_trees/test_govuk_alert_scenario.py`
 * holds the scenario, these case titles, the row, the route list and the keyboard cases in step.
 *
 * The Conduit is the golden Conduit (`test/support/goldenConduit.ts`): every answer is the real route's own, written in process over synthetic
 * worlds (the build record's `tests/glass_trees/page_goldens/alert_address_route.py`, `alert_explain_route.py`, and the queue's and the case
 * list's for AL9), refusals included, and held to the routes by `test_page_goldens.py`. Where a case needs a Conduit that is not the route
 * (failing, or sending a body the route never sends), it says so and sets `conduit.fault`; the body is a golden one with one field changed.
 *
 * The page reads two routes as the person, as React does (`apps/workspace/src/alerts/address.ts`, then `explainAlert`): the address, for the
 * case and the one refusal for a missing alert and a hidden one, and the explanation in that case, for what the address does not carry (the
 * lead's tools, the suppressed mark, *what fired it*).
 */
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { afterEach, describe, expect, it } from "vitest";
import type { Express } from "express";
import { CLOSING_REASONS } from "@ospreyflow/glass-shared";

import type { AlertExplanation } from "../../../../packages/schemas/generated/AlertExplanation.js";
import { PAGES } from "../../server/pageList.js";
import { build } from "../support/build.js";
import { checkPage } from "../kit/pageRules.js";
import { FOOTER_TAB_STOPS } from "../support/footerStops.js";
import { CASE_FRAME_READS, FRAME_READS } from "../support/frameRead.js";
import { PAGES_REPORTS, treeLinks, treeStops } from "../support/placeTree.js";
import { goldenConduit, goldenOf, goldenReaders } from "../support/goldenConduit.js";
import type { GoldenConduit } from "../support/goldenConduit.js";
import { request, signIn } from "../support/http.js";
import type { Signed } from "../support/http.js";
import { providerFor, textOf } from "../support/studioWorld.js";
import { withoutCaseBar } from "../support/caseBar.js";

const PAGES_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const read = (...parts: string[]): string => {
  const file = join(PAGES_DIR, ...parts);
  return existsSync(file) ? readFileSync(file, "utf8") : "";
};

// ------------------------------------------------------------------------------------------------ the world (the routes' goldens)

const ROUTES = ["alert-address-route", "alert-explain-route", "alert-queue-route", "case-list-route", "me-route"];
// Every reader the loaded goldens name gets a bearer of its own (`goldenReaders`).
type Who = "official-analyst" | "secret-analyst" | "harbour-analyst" | "no-right" | "counts-only" | "nobody" | "claimer" | "assigner" | "lead" | "member" | "closer" | "approver";

const CLAIMED = "alert-wing-3";
const CLOSING = "alert-words-7";
const HOTLIST = "alert-wing-2";
const CITING = "alert-wing-1";
const SUPPRESSED = "alert-words-10";
const HIDDEN = "alert-wing-restricted";
const MISSING = "alert-that-is-not-there";

const addressPath = (id: string): string => `/v1/alerts/${id}`;
const pageUrl = (id: string): string => `/alerts?alert=${encodeURIComponent(id)}`;
/** The explanation the case route sent a reader, as the golden holds it. */
function explanationOf(reader: Who, id: string): { path: string; body: AlertExplanation } {
  const address = goldenOf("alert-address-route", "alerts", reader, "", addressPath(id)).body as { investigation_id: string };
  const path = `/v1/investigations/${address.investigation_id}/alert-queue/${id}`;
  return { path, body: goldenOf("alert-explain-route", "alerts", reader, "", path).body as AlertExplanation };
}

const stops: (() => Promise<void>)[] = [];
afterEach(async () => {
  while (stops.length > 0) await stops.pop()?.();
});

interface Person {
  token: string;
  app: Express;
  signed: Signed;
  logs: string[];
  get(path: string): ReturnType<ReturnType<typeof request>["get"]>;
}

async function world(): Promise<{ conduit: GoldenConduit; as(reader: Who, tree?: "govuk"): Promise<Person> }> {
  const conduit = await goldenConduit(ROUTES, Object.fromEntries(goldenReaders(ROUTES).map((r) => [r, `tok-${r}-${randomBytes(12).toString("hex")}`])));
  stops.push(() => conduit.stop());
  return {
    conduit,
    async as(reader, tree = "govuk") {
      const token = conduit.tokens[reader] as string;
      const logs: string[] = [];
      const built = build({
        pages: PAGES,
        tree,
        identityProvider: providerFor(token, `sub-${token}`),
        forward: { conduitUrl: conduit.url, bodyMaxBytes: 1024 * 1024, uploadMaxBytes: 8 * 1024 * 1024, upstreamTimeoutSeconds: 5 },
        log: (message) => logs.push(message),
      });
      const signed = await signIn(built.app);
      // The sign-in's own Home render (FRM1: HM1 and the frame) is not the page's: neither its calls nor its misses are a case's.
      conduit.calls.splice(0);
      conduit.misses.splice(0);
      const api = request(built.app);
      return { token, app: built.app, signed, logs, get: (path) => api.get(path).set("Cookie", signed.cookie) };
    },
  };
}

// ------------------------------------------------------------------------------------------------ reading a page

const strip = (html: string): string => html.replace(/<!--[\s\S]*?-->/g, "");
const attr = (tag: string, name: string): string | undefined => new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1];
const mainOf = (html: string): string => /<main\b[^>]*>([\s\S]*?)<\/main>/.exec(strip(html))?.[1] ?? "";
const sameFor = (html: string, csrf: string): string => html.split(csrf).join("CSRF").replace(/nonce="[^"]*"/g, 'nonce="N"');
const NOWHERE = "/nothing-is-served-here";
const NO_ALERT = "There is no alert at this address that you can see.";

interface Stop {
  tag: string;
  href: string | undefined;
  text: string;
}
function focusable(html: string): Stop[] {
  const found: Stop[] = [];
  for (const m of strip(html).matchAll(/<(a|button)\b([^>]*)>([\s\S]*?)<\/\1>|<(input|select|textarea)\b([^>]*)>/g)) {
    const tag = (m[1] ?? m[4]) as string;
    const attrs = (m[2] ?? m[5]) as string;
    if (tag === "input" && /\stype="hidden"/.test(attrs)) continue;
    if (tag === "a" && attr(attrs, "href") === undefined) continue;
    found.push({ tag, href: attr(attrs, "href")?.replace(/&amp;/g, "&"), text: textOf(m[3] ?? "") });
  }
  return found;
}
const headings = (html: string): { level: number; text: string }[] =>
  [...strip(html).matchAll(/<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1>/g)].map((m) => ({ level: Number(m[1]), text: textOf(m[2] as string) }));
const said = (html: string): string => textOf(mainOf(html)).replace(/\s+/g, " ");

/** Every fault in a page's structure or a need for a script (AL14): the same function reads the real page and each planted one. */
function pageProblems(html: string): string[] {
  const page = strip(html);
  const found: string[] = [];
  if (!/<html\b[^>]*\slang="en-GB"/.test(page)) found.push('the page is not lang="en-GB"');
  if ([...page.matchAll(/<main\b/g)].length !== 1) found.push("the page has not one main landmark");
  const first = focusable(page)[0];
  if (!first || !/skip to main content/i.test(first.text)) found.push("the first stop is not the skip link");
  const h = headings(mainOf(page));
  if (h.filter((x) => x.level === 1).length !== 1) found.push("the main landmark has not one heading of the first level");
  h.forEach((x, i) => {
    if (x.level > (h[i - 1]?.level ?? 0) + 1) found.push(`the heading ${JSON.stringify(x.text)} skips a level`);
  });
  for (const t of mainOf(page).matchAll(/<table\b[^>]*>([\s\S]*?)<\/table>/g)) {
    if (!/<caption\b[^>]*>\s*\S/.test(t[1] as string)) found.push("a table has no caption");
    if ([...(t[1] as string).matchAll(/<th\b([^>]*)>/g)].some((c) => !["col", "row"].includes(attr(c[1] as string, "scope") ?? ""))) found.push("a header cell has no scope");
  }
  for (const s of page.matchAll(/<script\b([^>]*)>/g)) if (attr(s[1] as string, "type") !== "application/json") found.push("a script that is not a data block");
  if (/\son[a-z]+\s*=/i.test(page)) found.push("an event-handler attribute");
  if (/\sstyle\s*=/i.test(page)) found.push("an inline style attribute");
  for (const t of page.matchAll(/\stabindex="(-?\d+)"/g)) if (Number(t[1]) > 0) found.push(`a tab stop of ${t[1] as string}`);
  return found;
}

/** Every id the page must not carry anywhere (text or attribute): the alert's own id is allowed only inside its own links' addresses. */
function idProblems(html: string, ids: string[], own: string): string[] {
  const withoutOwnLinks = strip(html).replace(/href="[^"]*"/g, (href) => href.split(encodeURIComponent(own)).join("").split(own).join(""));
  return ids.filter((id) => id !== "" && withoutOwnLinks.includes(id)).map((id) => `the page carries ${id}`);
}

function formProblems(html: string): string[] {
  const own = new Set(["/session/sign-out", "/alerts"]);
  return [...strip(html).matchAll(/<form\b([^>]*)>/g)].filter((m) => !own.has(attr(m[1] as string, "action") ?? "")).map((m) => `a form: ${m[1] as string}`);
}

/** Every id the explanation holds of what the alert rests on, and the alert's own fields that are ids. */
function idsOf(e: AlertExplanation): string[] {
  const a = e.alert;
  return [
    a.rule_id, a.owner_id, a.dataset_id ?? "", a.alert_node_id ?? "", a.assignee ?? "", a.close_proposed_by ?? "", a.decided_by ?? "",
    a.suppressed_by ?? "", a.team ?? "", a.routed_team ?? "",
    ...(a.referent_node_ids ?? []), ...(a.edge_ids ?? []), ...(a.event_ids ?? []),
    ...(e.nodes ?? []).map((n) => n.id), ...(e.edges ?? []).map((x) => x.id),
    ...(e.transactions ?? []).flatMap((t) => [t.event_id, t.edge_id, t.source_id, t.target_id]),
    ...(e.nodes ?? []).flatMap((n) => n.provenance.sources.map((s) => s.excerpt_hash)),
  ].filter((id) => id !== "");
}

// ------------------------------------------------------------------------------------------------ the cases

describe("an alert's own page (the govuk tree)", () => {
  it("AL1: a claimed alert: the heading, the line, its state naming the holder by name, when, and its words; no holder's id when no name is sent", async () => {
    const { body } = explanationOf("official-analyst", CLAIMED);
    expect(body.assignee_name).toBe("Sam Example");
    const w = await world();
    const p = await w.as("official-analyst");
    const res = await p.get(pageUrl(CLAIMED));
    expect(res.status).toBe(200);
    expect(headings(mainOf(res.text))[0]).toEqual({ level: 1, text: "Rapid movement" });
    const text = said(res.text);
    expect(text).toContain("Rapid movement · Medium severity · The case team");
    expect(text).toContain(body.summary);
    expect(text).toContain("Claimed by Sam Example");
    expect(text).toContain("Raised 19 November 2026, 14:30 UTC");
    // Read as the person, the address first and then the explanation in its case, who they are and what they may do (RM1d1: the forms
    // are drawn by them), and the case's members for the Give to form, which the route refuses a Viewer: GETs and nothing else.
    const calls = w.conduit.calls.map((c) => `${c.method} ${c.path}`);
    expect(calls[0]).toBe(`GET ${addressPath(CLAIMED)}`);
    expect(calls.slice(1).sort()).toEqual([`GET /v1/investigations/case-wing/alert-assignees`, `GET /v1/investigations/case-wing/alert-queue/${CLAIMED}`, "GET /v1/me", "GET /v1/me/rights", ...CASE_FRAME_READS].sort());
    // The case's members are refused a Viewer (403, the route's own): that read is no golden, and the form is not drawn.
    expect(w.conduit.misses.map((m) => m.path)).toEqual(["/v1/investigations/case-wing/alert-assignees"]);
    // A Conduit that is not the route: the same explanation with no name for its holder. The page says "a member", never the id.
    const unnamed = structuredClone(body);
    unnamed.assignee_name = null;
    w.conduit.fault = { path: `/v1/investigations/case-wing/alert-queue/${CLAIMED}`, body: unnamed };
    const plain = await p.get(pageUrl(CLAIMED));
    expect(said(plain.text)).toContain("Claimed by a member");
    expect(idProblems(plain.text, ["sam"], CLAIMED)).toEqual([]);
  });

  it("AL2: a closing alert names who proposed it by name and says it waits for a second person", async () => {
    const { body } = explanationOf("official-analyst", CLOSING);
    expect(body.close_proposed_by_name).toBe("Sam Example");
    const w = await world();
    const res = await (await w.as("official-analyst")).get(pageUrl(CLOSING));
    expect(res.status).toBe(200);
    expect(said(res.text)).toContain(
      "Closing as False positive (Duplicate of an earlier finding), proposed by Sam Example: waiting for a second person to approve it",
    );
    expect(headings(mainOf(res.text))[0]?.text).toBe("Raised by an analyst");
  });

  it("AL3: a hotlist alert's entry is said to the hotlist's owner alone, as the route sends it", async () => {
    expect(explanationOf("official-analyst", HOTLIST).body.hotlist?.identifier).toBe("07700 900123");
    expect(explanationOf("secret-analyst", HOTLIST).body.hotlist).toBeNull();
    const w = await world();
    const owner = await (await w.as("official-analyst")).get(pageUrl(HOTLIST));
    expect(said(owner.text)).toContain("Your hotlist entry 07700 900123, reviewed by 1 February 2027");
    expect(said(owner.text)).toContain("What fired it");
    expect(said(owner.text)).toContain("Avery Lane (Person): doc-1, row 2");
    // The line says who may see it in words, never the unit's id the route sends as its team.
    expect(said(owner.text)).toContain("Hotlist · High severity · Shared with the owner's team");
    const other = await (await w.as("secret-analyst")).get(pageUrl(HOTLIST));
    expect(other.status).toBe(200);
    expect(said(other.text)).not.toContain("Your hotlist entry");
    expect(other.text).not.toContain("07700");
    expect(idProblems(owner.text, ["unit-1"], HOTLIST)).toEqual([]);
  });

  it("AL4: what the alert rests on by name, type and amount, and no id anywhere but the alert's own in its links", async () => {
    const { body } = explanationOf("official-analyst", CITING);
    const w = await world();
    const res = await (await w.as("official-analyst")).get(pageUrl(CITING));
    expect(res.status).toBe(200);
    const text = said(res.text);
    expect(text).toContain("Jordan Reed (Person)");
    expect(text).toContain("Avery Lane (Person)");
    expect(text).toContain("PAID: Jordan Reed to Avery Lane");
    const table = /<table\b[\s\S]*?<\/table>/.exec(mainOf(res.text))?.[0] ?? "";
    expect(textOf(table).replace(/\s+/g, " ")).toContain("18 November 2026, 10:05 UTC Jordan Reed Avery Lane 9,500");
    expect(textOf(table).replace(/\s+/g, " ")).toContain("9,750.5");
    expect(idProblems(res.text, idsOf(body), CITING)).toEqual([]);
    // The alert's stored words name entities by id; the page draws the route's summary, which names them.
    expect(res.text).not.toContain(body.alert.words ?? "no words");
    expect(text).toContain(body.summary);
  });

  it("AL5: /alerts/<id> answers 303 to the alert's page, and asks the Conduit nothing", async () => {
    const w = await world();
    const p = await w.as("official-analyst");
    const res = await p.get(`/alerts/${CLAIMED}`);
    expect(res.status).toBe(303);
    expect(res.headers["location"]).toBe(`/alerts?alert=${CLAIMED}`);
    expect(w.conduit.calls).toEqual([]);
  });

  it("AL6: an address that is not one alert's is the service's 404, and the Conduit is never asked", async () => {
    const w = await world();
    const p = await w.as("official-analyst");
    const nowhere = sameFor((await p.get(NOWHERE)).text, p.signed.csrf);
    for (const path of ["/alerts/../x", "/alerts/a%2F1", "/alerts/a/b", "/alerts/.hidden", "/alerts/a%20b", `/alerts/${"a".repeat(201)}`]) {
      const res = await p.get(path);
      expect(res.status, path).toBe(404);
      expect(sameFor(res.text, p.signed.csrf), path).toBe(nowhere);
    }
    // On the page itself, an id that is not a plain name is the page's one refusal, and no read is made.
    for (const id of ["../x", "a/b", "", ".hidden", "x".repeat(201)]) {
      const res = await p.get(`/alerts?alert=${encodeURIComponent(id)}`);
      expect(res.status, id).toBe(404);
      expect(said(res.text), id).toContain(NO_ALERT);
    }
    expect((await p.get("/alerts")).status).toBe(404);
    expect(w.conduit.calls).toEqual([]);
  });

  it("AL7: access control, the read: a hidden alert, a missing one and another case's are one page, in one set of words, from the route's own answers", async () => {
    const hidden = goldenOf("alert-address-route", "alerts", "secret-analyst", "", addressPath(HIDDEN)).body as { explanation: AlertExplanation };
    const w = await world();
    const p = await w.as("official-analyst");
    const missing = await p.get(pageUrl(MISSING));
    const notSeen = await p.get(pageUrl(HIDDEN));
    for (const res of [missing, notSeen]) {
      expect(res.status).toBe(404);
      expect(said(res.text)).toContain(NO_ALERT);
      expect(focusable(mainOf(res.text)).map((s) => [s.text, s.href])).toContainEqual(["Back to the queue", "/alert-queue"]);
    }
    expect(sameFor(notSeen.text, p.signed.csrf)).toBe(sameFor(missing.text, p.signed.csrf));
    expect(notSeen.text).not.toContain(hidden.explanation.summary);
    expect(notSeen.text).not.toContain("Restricted Holdings");
    const stranger = await w.as("harbour-analyst");
    const theirs = await stranger.get(pageUrl(CLAIMED));
    expect(theirs.status).toBe(404);
    expect(sameFor(theirs.text, stranger.signed.csrf)).toBe(sameFor((await stranger.get(pageUrl(MISSING))).text, stranger.signed.csrf));
    // A refusal is answered from the address alone: the explanation is never asked for an alert the reader may not see.
    expect(w.conduit.calls.filter((c) => c.path.includes("/alert-queue/")).map((c) => c.path)).toEqual([]);
  });

  it("AL8: access control, the place and the right: the person is told what they lack (REQ-044), and nothing of the alert is drawn", async () => {
    // Batch 4 (0.7.5): the place and the right are refused before the alert is read (`services/api/app.py`,
    // `open_alert_at_address`'s dependencies), so naming them says nothing about the alert (rule 3). Before batch 4 this case
    // asserted the not-found page; the F1 look's finding 3 (a refusal shown as "Page not found") replaced that.
    const w = await world();
    for (const who of ["counts-only", "no-right"] as const) {
      const p = await w.as(who);
      const res = await p.get(pageUrl(CLAIMED));
      expect(res.status, who).toBe(403);
      expect(said(res.text), who).not.toContain(NO_ALERT);
      expect(said(res.text), who).toMatch(/Ask an administrator/);
      expect(res.text, who).not.toMatch(/place_required|right_required|read_alert_queue/);
      expect(res.text, who).not.toContain(HIDDEN);
    }
  });

  it("AL9: access control, the queue: each row is a link to its alert's page, and none is there for an alert the queue left out", async () => {
    const rows = goldenOf("alert-queue-route", "wing", "official-analyst", "").body as { alert: { id: string }; summary: string }[];
    const w = await world();
    const res = await (await w.as("official-analyst")).get("/alert-queue?case=case-wing");
    const links = focusable(mainOf(res.text)).filter((s) => s.href?.startsWith("/alerts?"));
    expect(links.map((s) => [s.text, s.href])).toEqual(rows.map((r) => [r.summary, `/alerts?alert=${encodeURIComponent(r.alert.id)}`]));
    expect(res.text).not.toContain(HIDDEN);
  });

  it("AL10: the page's links: back to the queue and, for a typology alert, see the trend; no link to a page not built", async () => {
    const w = await world();
    const p = await w.as("official-analyst");
    const typology = focusable(mainOf((await p.get(pageUrl(CLAIMED))).text)).filter((s) => s.tag === "a").map((s) => [s.text, s.href]);
    // Batch 9: Rules and alerts' tree first, for the alert's case, no leaf current (`b9-tree.test.ts`); then (R52) Show on the
    // graph, in What matched, offered where the alert matched any item to a reader who may investigate.
    const tree = treeLinks("case-wing", null, PAGES_REPORTS).map((l) => [l.text, l.href]);
    expect(typology).toEqual([
      // R109: the alert's case is chosen, so the tree begins with a plain Change case.
      ["Change case", "/alert-queue"],
      ...tree,
      ["Show on the graph", `/alerts?alert=${CLAIMED}&show=graph#what-matched`],
      ["See the trend", `/reports?case=case-wing&rule=${encodeURIComponent("typology:rapid_movement")}&weeks=12&from=${CLAIMED}`],
      ["Back to the queue", "/alert-queue?case=case-wing"],
      ["Back to Home", "/"],
    ]);
    // The links alone (the hotlist alert is open, so RM1d1's Claim is drawn for a holder of the right, as a button).
    const hotlist = focusable(mainOf((await p.get(pageUrl(HOTLIST))).text)).filter((s) => s.tag === "a").map((s) => s.text);
    expect(hotlist).toEqual(["Change case", ...tree.map(([text]) => text), "Show on the graph", "Back to the queue", "Back to Home"]);
    for (const page of [typology.map((t) => t[0]).join(" "), hotlist.join(" ")]) expect(page).not.toMatch(/Open the rule|Open the watch/);
  });

  it("AL11: a read that fails, or a body that is not the route's, says the alert could not be read (502) and draws nothing of it", async () => {
    const { path, body } = explanationOf("official-analyst", CITING);
    const address = goldenOf("alert-address-route", "alerts", "official-analyst", "", addressPath(CITING)).body as Record<string, unknown>;
    const w = await world();
    const p = await w.as("official-analyst");
    const unreadable = async (why: string): Promise<void> => {
      const res = await p.get(pageUrl(CITING));
      expect(res.status, why).toBe(502);
      expect(said(res.text), why).toContain("The alert could not be read. Nothing has changed. Try again in a few minutes.");
      expect(res.text, why).not.toContain(body.summary);
    };
    // Each is a Conduit that is not the route.
    for (const [why, at, status, answer] of [
      ["the address failing", addressPath(CITING), 500, undefined],
      ["the explanation failing", path, 503, undefined],
      ["an address with no case", addressPath(CITING), 200, { ...address, investigation_id: undefined }],
      ["an address whose case is not a plain name", addressPath(CITING), 200, { ...address, investigation_id: "../x" }],
      ["an explanation that is a list", path, 200, [body]],
    ] as const) {
      w.conduit.fault = { path: at, status, ...(answer === undefined ? {} : { body: answer }) };
      await unreadable(why);
    }
    for (const field of ["alert", "summary", "kind", "severity", "audience", "nodes", "edges", "transactions", "alert.status", "alert.created_at"]) {
      const copy = structuredClone(body) as unknown as Record<string, unknown>;
      const parts = field.split(".");
      delete (parts.length === 2 ? (copy[parts[0] as string] as Record<string, unknown>) : copy)[parts[parts.length - 1] as string];
      w.conduit.fault = { path, body: copy };
      await unreadable(`an explanation without ${field}`);
    }
    w.conduit.fault = undefined;
    await w.conduit.stop();
    await unreadable("a Conduit that cannot be reached");
    expect(p.logs.join("\n")).not.toContain(body.summary);
  });

  it("AL12: the census: a field the page does not draw changes nothing on it", async () => {
    const { path, body } = explanationOf("official-analyst", CITING);
    const LEFT_OUT = ["lead"];
    const ALERT_LEFT_OUT = ["owner_id", "mode", "dataset_id", "words", "window", "trigger", "alert_node_id", "decided_by", "decided_at",
      "close_proposed_by", "close_proposed_at", "routed_team", "suppressed_by", "citations", "assignee", "investigation_id", "severity", "team",
      "edge_ids", "event_ids", "referent_node_ids"];
    const w = await world();
    const p = await w.as("official-analyst");
    const page = async (explanation: unknown): Promise<string> => {
      w.conduit.fault = { path, body: explanation };
      const res = await p.get(pageUrl(CITING));
      expect(res.status).toBe(200);
      return sameFor(res.text, p.signed.csrf);
    };
    const real = await page(body);
    for (const key of LEFT_OUT) {
      const copy = structuredClone(body) as unknown as Record<string, unknown>;
      copy[key] = !copy[key];
      expect(await page(copy), `the page draws the explanation's ${key}`).toBe(real);
    }
    for (const key of ALERT_LEFT_OUT) {
      const copy = structuredClone(body);
      (copy.alert as unknown as Record<string, unknown>)[key] = key.endsWith("_ids") || key === "citations" ? [] : null;
      expect(await page(copy), `the page draws the alert's ${key}`).toBe(real);
    }
  });

  it("AL13: a reader who may not work the alert is drawn no form but the sign-out, and a write is POST alone (RM1d1's forms)", async () => {
    const w = await world();
    const p = await w.as("official-analyst");
    const res = await p.get(pageUrl(CLAIMED));
    // Since RM1d1 and RM1d2 the page has work forms for a holder of the right (the route decides the level): each posts to the page
    // with its anti-forgery token, and there is no other.
    const forms = [...strip(withoutCaseBar(res.text)).matchAll(/<form\b([^>]*)>([\s\S]*?)<\/form>/g)];
    expect(forms.every((f) => /action="\/(alerts|session\/sign-out)"/.test(f[1] as string))).toBe(true);
    expect(forms.filter((f) => /action="\/alerts"/.test(f[1] as string)).every((f) => (f[2] as string).includes(`name="_csrf" value="${p.signed.csrf}"`))).toBe(true);
    expect(formProblems(res.text.replace("</main>", '<form method="post" action="/elsewhere"></form></main>'))).not.toEqual([]);
    const before = w.conduit.calls.length;
    for (const method of ["post", "put", "patch", "delete"] as const) {
      // A POST that is not one of the page's forms (no action) is the page's one refusal; the others are a path nothing serves.
      const sent = await request(p.app)[method](pageUrl(CLAIMED)).set("Cookie", p.signed.cookie).set("X-CSRF-Token", p.signed.csrf).type("form").send({ _csrf: p.signed.csrf });
      expect(sent.status, method).toBe(404);
    }
    expect(w.conduit.calls.length).toBe(before);
    expect(w.conduit.calls.every((c) => c.method === "GET")).toBe(true);
  });

  it("AL14: complete with scripts off, the structure of the tree's pages, and the tab stops in the page's order", async () => {
    const w = await world();
    const p = await w.as("official-analyst");
    for (const id of [CLAIMED, CITING, HOTLIST, SUPPRESSED, MISSING]) {
      const res = await p.get(pageUrl(id));
      expect(pageProblems(res.text), id).toEqual([]);
      expect(res.headers["content-security-policy"], id).not.toMatch(/unsafe-inline/);
    }
    const real = (await p.get(pageUrl(CITING))).text;
    expect(focusable(real).filter((s) => s.tag === "a" || s.tag === "button").map((s) => `${s.tag}: ${s.text}`)).toEqual([
      // The frame (FRM1): this reader's two places (HM2), the account link (SI2) and the footer's links, around the page's own.
      "a: Skip to main content", "a: Home", "a: Analyse networks", "a: Rules and alerts", "a: Search", "button: Search", "a: Your account", "button: Sign out",
      // R223 (P2): the alert's case flows through: its place a link in Where you are, and Ask AI.
      "a: Rules and alerts", "a: AI Ask AI about this case",
      // Batch 9: Rules and alerts' tree, beside the alert, for its case; then (R52) Show on the graph, in What matched, before the
      // work forms.
      "a: Change case",
      ...treeStops("case-wing", null, PAGES_REPORTS),
      "a: Show on the graph", "button: Claim", "button: Close the alert", "a: See the trend", "a: Back to the queue", "a: Back to Home", ...FOOTER_TAB_STOPS,
    ]);
    // Each check is red against the real page with one thing changed.
    for (const [label, planted, expected] of [
      ["a second first-level heading", real.replace("</main>", "<h1>Again</h1></main>"), "one heading of the first level"],
      ["a skipped level", real.replace("</main>", "<h4>Deep</h4></main>"), "skips a level"],
      ["a table with no caption", real.replace(/<caption\b[\s\S]*?<\/caption>/, ""), "no caption"],
      ["a script", real.replace("</main>", '<script src="/x.js"></script></main>'), "not a data block"],
      ["an inline style", real.replace("<table", '<table style="width:1px"'), "inline style"],
      ["a tab stop of 2", real.replace("<table", '<table tabindex="2"'), "tab stop of 2"],
    ] as const) {
      expect(pageProblems(planted).join(" | "), label).toContain(expected);
    }
    // The suppressed mark, in the React explanation's words, with the reason the route sends.
    expect(said((await p.get(pageUrl(SUPPRESSED))).text)).toContain("Suppressed until 1 December 2026: reason-marker");
  });

  it("AL15: the route is in the tree's list once, served by the govuk tree alone, and its words are the words file's, in British English", async () => {
    const listed = [...read("tree-govuk", "routes.yaml").matchAll(/^\s+-\s+(\S+)\s*$/gm)].map((m) => m[1]);
    expect(listed.filter((r) => r === "/alerts")).toEqual(["/alerts"]);
    expect(PAGES.filter((page) => page.path === "/alerts").map((page) => [page.id, page.trees, [...page.methods]])).toEqual([["alert-detail", ["govuk"], ["GET", "POST"]]]);
    const { ALERT_WORDS, CLOSING_REASON_WORDS } = await import("../../server/views/alertWords.js");
    // The closing reasons are the shared table's, key by key, so the two trees never name one close in two ways.
    expect(CLOSING_REASON_WORDS).toEqual(CLOSING_REASONS);
    const template = read("tree-govuk", "alert.njk").replace(/\{#[\s\S]*?#\}/g, "");
    expect(template).not.toBe("");
    const leaves: string[] = [];
    const walk = (value: unknown): void => {
      if (typeof value === "string") leaves.push(value);
      else if (value !== null && typeof value === "object") Object.values(value).forEach(walk);
    };
    walk(ALERT_WORDS);
    for (const leaf of leaves.filter((l) => l.length > 6)) expect(template, `the template writes ${leaf} again`).not.toContain(leaf);
    expect(read("server", "views", "alertWords.ts")).not.toMatch(/\b(color|center|organization|behavior|analyze|catalog|gray)\b/i);
  });

  it("B4P4: batch 4 (0.7.5): an alert's own page passes every every-page rule (the kit's checkPage)", async () => {
    const w = await world();
    const res = await (await w.as("official-analyst")).get(pageUrl(CLAIMED));
    expect(res.status).toBe(200);
    await checkPage({ html: res.text, url: pageUrl(CLAIMED) });
  });
});
