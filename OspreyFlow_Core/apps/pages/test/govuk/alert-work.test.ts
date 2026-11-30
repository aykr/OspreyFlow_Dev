/**
 * Working an alert on its GOV.UK page: Claim, Release, and Give to a member of the case or, by the team's lead, of the team (slice RM1d1;
 * ADR-133 stage (a); ADR-146 decision 8 and Amendment 1; scenario AL's rows AL16 to AL25). `tests/glass_trees/test_govuk_alert_scenario.py`
 * holds the rows and these titles in step.
 *
 * The Conduit is the golden Conduit, and every answer is the real routes' own (`page_goldens/alert_work_route.py`): each worker's flow (the
 * page's reads, a write, the reads again) was run through the real claim, release, assign, assignees and alert-teams routes over one store,
 * so the page read after a write is what the write left, and the golden Conduit answers a write only with the body the route was sent.
 */
import { randomBytes } from "node:crypto";

import { afterEach, describe, expect, it } from "vitest";
import type { Express } from "express";

import { PAGES } from "../../server/pageList.js";
import { WORK_WORDS } from "../../server/views/alertWorkWords.js";
import { build } from "../support/build.js";
import { goldenConduit, goldenReaders } from "../support/goldenConduit.js";
import type { GoldenConduit, Seen } from "../support/goldenConduit.js";
import { request, signIn } from "../support/http.js";
import type { Signed } from "../support/http.js";
import { providerFor, textOf } from "../support/studioWorld.js";

const ROUTES = ["alert-address-route", "alert-explain-route", "me-route", "alert-work-route"];
type Who = "official-analyst" | "secret-analyst" | "harbour-analyst" | "no-right" | "counts-only" | "nobody" | "claimer" | "assigner" | "lead" | "member" | "closer" | "approver";

const stops: (() => Promise<void>)[] = [];
afterEach(async () => {
  while (stops.length > 0) await stops.pop()?.();
});

interface Person {
  token: string;
  app: Express;
  signed: Signed;
  get(path: string): ReturnType<ReturnType<typeof request>["get"]>;
  post(form: Record<string, string>, csrf?: boolean): ReturnType<ReturnType<typeof request>["post"]>;
}

async function world(): Promise<{ conduit: GoldenConduit; as(reader: Who): Promise<Person> }> {
  const conduit = await goldenConduit(ROUTES, Object.fromEntries(goldenReaders(ROUTES).map((r) => [r, `tok-${r}-${randomBytes(12).toString("hex")}`])));
  stops.push(() => conduit.stop());
  return {
    conduit,
    async as(reader) {
      const token = conduit.tokens[reader] as string;
      const built = build({
        pages: PAGES,
        tree: "govuk",
        identityProvider: providerFor(token, `sub-${token}`),
        forward: { conduitUrl: conduit.url, bodyMaxBytes: 1024 * 1024, uploadMaxBytes: 8 * 1024 * 1024, upstreamTimeoutSeconds: 5 },
        log: () => undefined,
      });
      const signed = await signIn(built.app);
      // The sign-in's own Home render (FRM1: HM1 and the frame) is not the page's: neither its calls nor its misses are a case's.
      conduit.calls.splice(0);
      conduit.misses.splice(0);
      const api = request(built.app);
      return {
        token,
        app: built.app,
        signed,
        get: (path) => api.get(path).set("Cookie", signed.cookie),
        post: (form, csrf = true) => api.post("/alerts").set("Cookie", signed.cookie).type("form").send(csrf ? { _csrf: signed.csrf, ...form } : form),
      };
    },
  };
}

const strip = (html: string): string => html.replace(/<!--[\s\S]*?-->/g, "");
const mainOf = (html: string): string => /<main\b[^>]*>([\s\S]*?)<\/main>/.exec(strip(html))?.[1] ?? "";
const said = (html: string): string => textOf(mainOf(html)).replace(/\s+/g, " ");
const pageUrl = (id: string): string => `/alerts?alert=${encodeURIComponent(id)}`;
/** The page's forms by their action, and the radios' labels of a Give to. */
const actionsOf = (html: string): string[] => [...strip(html).matchAll(/<input type="hidden" name="action" value="([a-z]+)">/g)].map((m) => m[1] as string);
const radiosOf = (html: string): { value: string; label: string }[] =>
  [...strip(html).matchAll(/<input class="govuk-radios__input" id="([^"]+)" name="assignee" type="radio" value="([^"]*)">\s*<label[^>]*for="\1">([^<]*)<\/label>/g)].map((m) => ({
    value: m[2] as string,
    label: textOf(m[3] as string),
  }));
const writes = (calls: Seen[]): string[] => calls.filter((c) => c.method !== "GET").map((c) => `${c.method} ${c.path.split("/").slice(-1)[0] ?? ""} ${JSON.stringify(c.json ?? null)}`);

/** Follows a write's 303 to the alert's page as the browser would. */
async function follow(p: Person, res: { status: number; headers: Record<string, string> }): Promise<string> {
  expect(res.status).toBe(303);
  return (await p.get(res.headers["location"] as string)).text;
}

describe("working an alert on its page (the govuk tree)", () => {
  it("AL16: an open alert's Claim posts once with no body, and the page read again says it is the reader's, with Release", async () => {
    const w = await world();
    const p = await w.as("claimer");
    const before = await p.get(pageUrl("alert-wing-1"));
    expect(actionsOf(before.text)).toEqual(["claim", "assign", "close"]);
    const after = await follow(p, await p.post({ alert: "alert-wing-1", action: "claim" }));
    expect(writes(w.conduit.calls)).toEqual(["POST claim null"]);
    expect(said(after)).toContain(WORK_WORDS.done.claim);
    expect(said(after)).toContain("Claimed by you");
    // Claimed: no Claim; the holder's own Release; still given on to a member of the case.
    expect(actionsOf(after)).toEqual(["release", "assign", "close"]);
  });

  it("AL17: Release is drawn for the reader's own claim alone, posts once, and the alert is open again", async () => {
    const w = await world();
    const p = await w.as("claimer");
    await p.get(pageUrl("alert-wing-1"));
    await follow(p, await p.post({ alert: "alert-wing-1", action: "claim" }));
    const after = await follow(p, await p.post({ alert: "alert-wing-1", action: "release" }));
    expect(writes(w.conduit.calls)).toEqual(["POST claim null", "POST release null"]);
    expect(said(after)).toContain(WORK_WORDS.done.release);
    expect(actionsOf(after)).toEqual(["claim", "assign", "close"]);
    // Another's claim: no Release, no Claim (the route allows a claim only from open).
    const sams = await p.get(pageUrl("alert-wing-3"));
    expect(said(sams.text)).toContain("Claimed by Sam Example");
    expect(actionsOf(sams.text)).toEqual(["assign", "close"]);
  });

  it("AL18: Give to a member of the case: radios by name from the route's list, and one POST with exactly the assignee", async () => {
    const w = await world();
    const p = await w.as("assigner");
    const page = await p.get(pageUrl("alert-words-1"));
    expect(said(page.text)).toContain(WORK_WORDS.giveToCase);
    // The case's Editors and Authors who are people, by name, in the route's order (RM1d2's two members of the words case among them).
    expect(radiosOf(page.text).map((r) => r.label)).toEqual(["Avi Approver", "Ash Assigner", "Cam Closer", "Sam Example"]);
    // The person's identifier is the radio's value only, never words on the page.
    expect(said(page.text)).not.toMatch(/analyst-assigner|\bsam\b/);
    const refused = await follow(p, await p.post({ alert: "alert-words-1", action: "assign", assignee: "analyst-official" }));
    expect(said(refused)).toContain(WORK_WORDS.problems.notCaseMember);
    const given = await follow(p, await p.post({ alert: "alert-words-1", action: "assign", assignee: "sam" }));
    expect(said(given)).toContain("Given to Sam Example.");
    expect(said(given)).toContain("Claimed by Sam Example");
    expect(writes(w.conduit.calls)).toEqual(['POST assign {"assignee":"analyst-official"}', 'POST assign {"assignee":"sam"}']);
    expect(w.conduit.misses).toEqual([]);
  });

  it("AL19: the team's lead is offered the team's members by name, and gives one of the team's alerts to one", async () => {
    const w = await world();
    const p = await w.as("lead");
    const page = await p.get(pageUrl("alert-wing-team"));
    expect(said(page.text)).toContain(WORK_WORDS.giveToTeam);
    expect(radiosOf(page.text).map((r) => r.label)).toEqual(["Lee Lead", "Morgan Member"]);
    const refused = await follow(p, await p.post({ alert: "alert-wing-team", action: "assign", assignee: "analyst-official" }));
    expect(said(refused)).toContain(WORK_WORDS.problems.notTeamMember);
    const given = await follow(p, await p.post({ alert: "alert-wing-team", action: "assign", assignee: "analyst-member" }));
    expect(said(given)).toContain("Given to Morgan Member.");
  });

  it("AL20: a member of the team who is not its lead is offered no Give to, and one posted by hand is refused in the page's words", async () => {
    const w = await world();
    const p = await w.as("member");
    const page = await p.get(pageUrl("alert-wing-team"));
    expect(actionsOf(page.text)).toEqual(["claim", "close"]);
    const refused = await follow(p, await p.post({ alert: "alert-wing-team", action: "assign", assignee: "analyst-lead" }));
    expect(said(refused)).toContain(WORK_WORDS.problems.notLead);
  });

  it("AL21: someone else acted first (409): the page says so and shows the alert as it is now", async () => {
    const w = await world();
    const p = await w.as("claimer");
    await p.get(pageUrl("alert-wing-1"));
    await follow(p, await p.post({ alert: "alert-wing-1", action: "claim" }));
    await follow(p, await p.post({ alert: "alert-wing-1", action: "release" }));
    const now = await follow(p, await p.post({ alert: "alert-wing-3", action: "claim" }));
    expect(said(now)).toContain(WORK_WORDS.problems.moved);
    expect(said(now)).toContain("Claimed by Sam Example");
  });

  it("AL22: each refusal sentence is the page's own, matched; one it does not know is said in its own words, never passed through", async () => {
    const w = await world();
    const p = await w.as("claimer");
    await p.get(pageUrl("alert-wing-1"));
    await follow(p, await p.post({ alert: "alert-wing-1", action: "claim" }));
    await follow(p, await p.post({ alert: "alert-wing-1", action: "release" }));
    await follow(p, await p.post({ alert: "alert-wing-3", action: "claim" }));
    const audience = await follow(p, await p.post({ alert: "alert-wing-2", action: "assign", assignee: "analyst-lead" }));
    expect(said(audience)).toContain(WORK_WORDS.problems.audience);
    // A Conduit that is not the route: a sentence the page does not know, and the page's own words for it.
    const q = await w.as("assigner");
    w.conduit.fault = { path: "/v1/investigations/case-words/alert-queue/alert-words-1/assign", status: 422, body: { error: "assignment_refused", detail: "A sentence nobody wrote." } };
    const unknown = await follow(q, await q.post({ alert: "alert-words-1", action: "assign", assignee: "sam" }));
    expect(said(unknown)).toContain(WORK_WORDS.problems.refused);
    expect(unknown).not.toContain("A sentence nobody wrote.");
  });

  it("AL23: access control, each write: an alert the reader may not see, or of another case, is the page's one refusal, and nothing is written", async () => {
    const w = await world();
    for (const [who, alert] of [["official-analyst", "alert-wing-restricted"], ["harbour-analyst", "alert-wing-3"], ["official-analyst", "alert-that-is-not-there"]] as const) {
      const p = await w.as(who);
      const res = await p.post({ alert, action: "claim" });
      expect(res.status, `${who} ${alert}`).toBe(404);
      expect(said(res.text)).toContain("There is no alert at this address that you can see.");
      // Catch-up, 29 November 2026: the refused write is the page's one refusal byte for byte (but for the token and the nonce),
      // the page the same person is shown for that alert's address, which AL7 holds to a missing alert's.
      const sameFor = (html: string): string => html.split(p.signed.csrf).join("CSRF").replace(/nonce="[^"]*"/g, 'nonce="N"');
      expect(sameFor(res.text), `${who} ${alert}`).toBe(sameFor((await p.get(`/alerts?alert=${encodeURIComponent(alert)}`)).text));
    }
    expect(writes(w.conduit.calls)).toEqual([]);
  });

  it("AL24: a Viewer of the case who holds the right is refused for the level, in the page's words (403)", async () => {
    const w = await world();
    const p = await w.as("official-analyst");
    const page = await follow(p, await p.post({ alert: "alert-wing-1", action: "claim" }));
    expect(said(page)).toContain(WORK_WORDS.problems.level);
    expect(page).not.toContain("editor access is needed");
  });

  it("AL25: a form the page did not draw, or one without its anti-forgery token, is refused and nothing is sent", async () => {
    const w = await world();
    const p = await w.as("claimer");
    for (const form of [{ alert: "alert-wing-1", action: "dispose" } as Record<string, string>, { alert: "../x", action: "claim" }, { alert: "alert-wing-1", action: "assign", assignee: "a/b" }, { alert: "alert-wing-1", action: "assign" }]) {
      expect((await p.post(form)).status, JSON.stringify(form)).toBe(404);
    }
    const unsigned = await p.post({ alert: "alert-wing-1", action: "claim" }, false);
    expect(unsigned.status).toBe(403);
    expect(w.conduit.calls).toEqual([]);
  });
});
