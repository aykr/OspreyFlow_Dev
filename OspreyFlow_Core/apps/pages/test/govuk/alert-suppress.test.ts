/**
 * *Suppress until…* on an alert's GOV.UK page: the team's lead quiets one of the team's alerts until a day at most 90 days ahead, with a
 * reason (slice RM1e; ADR-146 Amendment 1; scenario AL's rows AL34 to AL38). `tests/glass_trees/test_govuk_alert_scenario.py` holds the rows
 * and these titles in step.
 *
 * The Conduit is the golden Conduit, and every answer is the real route's own (`page_goldens/alert_work_route.py`, the `suppress` worlds: the
 * desk team's lead and a member of it, run through the real suppress route over one store, the clock fixed at 23 November 2026). The page
 * checks only that the date is a real date (the brief's question 1 (a)); "today or later" and "at most 90 days" are the route's, whose clock
 * decides, and its sentences are shown, matched.
 */
import { randomBytes } from "node:crypto";

import { afterEach, describe, expect, it } from "vitest";

import { PAGES } from "../../server/pageList.js";
import { WORK_WORDS } from "../../server/views/alertWorkWords.js";
import { build } from "../support/build.js";
import { goldenConduit, goldenReaders } from "../support/goldenConduit.js";
import type { GoldenConduit, Seen } from "../support/goldenConduit.js";
import { request, signIn } from "../support/http.js";
import { providerFor, textOf } from "../support/studioWorld.js";

const ROUTES = ["alert-address-route", "alert-explain-route", "me-route", "alert-work-route"];

const stops: (() => Promise<void>)[] = [];
afterEach(async () => {
  while (stops.length > 0) await stops.pop()?.();
});

interface Person {
  csrf: string;
  get(path: string): ReturnType<ReturnType<typeof request>["get"]>;
  post(form: Record<string, string>, csrf?: boolean): ReturnType<ReturnType<typeof request>["post"]>;
}

async function world(): Promise<{ conduit: GoldenConduit; as(reader: string): Promise<Person> }> {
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
        csrf: signed.csrf,
        get: (path) => api.get(path).set("Cookie", signed.cookie),
        post: (form, csrf = true) => api.post("/alerts").set("Cookie", signed.cookie).type("form").send(csrf ? { _csrf: signed.csrf, ...form } : form),
      };
    },
  };
}

const strip = (html: string): string => html.replace(/<!--[\s\S]*?-->/g, "");
const mainOf = (html: string): string => /<main\b[^>]*>([\s\S]*?)<\/main>/.exec(strip(html))?.[1] ?? "";
const said = (html: string): string => textOf(mainOf(html)).replace(/\s+/g, " ");
const actionsOf = (html: string): string[] => [...strip(html).matchAll(/<input type="hidden" name="action" value="([a-z-]+)">/g)].map((m) => m[1] as string);
const writes = (calls: Seen[]): string[] => calls.filter((c) => c.method !== "GET").map((c) => `${c.path.split("/").slice(-1)[0] ?? ""} ${JSON.stringify(c.json ?? null)}`);
const ALERT = "alert-desk-1";
const WHY = "Waiting for the bank";
const on = (day: string, month: string, year: string, reason = WHY): Record<string, string> => ({
  alert: ALERT, action: "suppress", "until-day": day, "until-month": month, "until-year": year, reason,
});
async function follow(p: Person, res: { status: number; headers: Record<string, string> }): Promise<string> {
  expect(res.status).toBe(303);
  return (await p.get(res.headers["location"] as string)).text;
}

describe("suppressing an alert on its page (the govuk tree)", () => {
  it("AL34: the team's lead: a GOV.UK date input and why; the route's own refusals for yesterday and 91 days ahead; then one POST with exactly the day and why", async () => {
    const w = await world();
    const p = await w.as("suppressor");
    const page = (await p.get(`/alerts?alert=${ALERT}`)).text;
    expect(actionsOf(page)).toContain("suppress");
    expect(said(page)).toContain(WORK_WORDS.suppressLegend);
    expect(said(page)).toContain(WORK_WORDS.suppressWhy);
    for (const part of ["until-day", "until-month", "until-year"]) expect(page).toMatch(new RegExp(`<input class="govuk-input[^"]*" id="${part}" name="${part}" type="text" inputmode="numeric"`));
    expect(said(await follow(p, await p.post(on("22", "11", "2026"))))).toContain("A suppression ends today or later.");
    expect(said(await follow(p, await p.post(on("22", "2", "2027"))))).toContain("A suppression ends at most 90 days ahead.");
    const done = await follow(p, await p.post(on("7", "12", "2026")));
    expect(said(done)).toContain("Suppressed until 7 December 2026. It stays open.");
    expect(said(done)).toContain("Suppressed until 7 December 2026: Waiting for the bank");
    expect(said(done)).toContain("Open");
    expect(writes(w.conduit.calls)).toEqual([
      `suppress ${JSON.stringify({ until: "2026-11-22", reason: WHY })}`,
      `suppress ${JSON.stringify({ until: "2027-02-22", reason: WHY })}`,
      `suppress ${JSON.stringify({ until: "2026-12-07", reason: WHY })}`,
    ]);
  });

  it("AL35: a member of the team who is not its lead has no form, and one posted by hand is the route's refusal in the page's words", async () => {
    const w = await world();
    const p = await w.as("desk-member");
    expect(actionsOf((await p.get(`/alerts?alert=${ALERT}`)).text)).not.toContain("suppress");
    const refused = await follow(p, await p.post({ ...on("7", "12", "2026", "Not mine to quiet") }));
    expect(said(refused)).toContain("Only the team's lead, or its cover, suppresses one of its alerts.");
  });

  it("AL36: a date that is not one, or no why, is the error summary, and nothing is sent", async () => {
    const w = await world();
    const p = await w.as("suppressor");
    for (const form of [on("31", "2", "2027"), on("aa", "12", "2026"), on("7", "", "2026"), on("7", "12", "26"), on("7", "12", "2026", "  ")]) {
      const res = await p.post(form);
      expect(res.headers["location"], JSON.stringify(form)).toBe(`/alerts?alert=${ALERT}&problem=suppressNeeds`);
    }
    expect(w.conduit.calls).toEqual([]);
  });

  it("AL37: a closed alert of the team has no form, and one posted by hand is the moved-on sentence", async () => {
    const w = await world();
    const p = await w.as("suppressor");
    for (const step of [on("22", "11", "2026"), on("22", "2", "2027"), on("7", "12", "2026")]) await follow(p, await p.post(step));
    const closed = (await p.get("/alerts?alert=alert-desk-closed")).text;
    expect(actionsOf(closed)).not.toContain("suppress");
    const moved = await follow(p, await p.post({ ...on("7", "12", "2026"), alert: "alert-desk-closed" }));
    expect(said(moved)).toContain(WORK_WORDS.problems.moved);
  });

  it("AL38: access control: the lead of another team may not read the alert at all (the page's one refusal), nothing is written; no token, no write", async () => {
    const w = await world();
    const other = await w.as("lead");
    const res = await other.post(on("7", "12", "2026"));
    expect(res.status).toBe(404);
    expect(said(res.text)).toContain("There is no alert at this address that you can see.");
    // Catch-up, 29 November 2026: the refused write is the page's one refusal byte for byte (but for the token and the nonce), the page
    // the same person is shown for the alert's address, which AL7 holds to a missing alert's.
    const sameFor = (html: string): string => html.split(other.csrf).join("CSRF").replace(/nonce="[^"]*"/g, 'nonce="N"');
    expect(sameFor(res.text)).toBe(sameFor((await other.get(`/alerts?alert=${ALERT}`)).text));
    const p = await w.as("suppressor");
    expect((await p.post(on("7", "12", "2026"), false)).status).toBe(403);
    expect(writes(w.conduit.calls)).toEqual([]);
  });
});
