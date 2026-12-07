/**
 * The working-set cap offers no saved view, and no page saves one (the owner's answer of 7 December 2026, R146; R96 whole; the
 * conductor's C-0154 Q2, cut (b)). The cap's typed refusal names two options, narrow it and promote to a batch, so *Save a smaller
 * view* goes from every cap and over-cap page, and the case page's save form, which the caps opened at `#saved-views`, goes with its
 * POST. A slice of a case is kept in a dossier; a way to keep one beyond that is a future feature. The saved view's own page and its
 * link and split forms (`savedView.ts`, `viewResolution.ts`), reachable now from no page, go with FC1-C.
 *
 * Which test fails if it is broken (rule 12):
 *  - the over-cap form's POST to `/cases/views` still saving a view, or answered as anything but a path nothing serves  -> CL1
 *  - the case page still drawing `#saved-views` or a save form, or its save POST still sending `POST …/views`             -> CL2
 *  - any page's source still linking `#saved-views`, saying *Save a smaller view*, posting a form to `/cases/views` (but
 *    the saved view page's own link and split forms, held for FC1-C), or offering `save_as_view`; or the walk reading
 *    none of the places those were, so checking nothing                                                                  -> CL3
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

import { afterEach, describe, expect, it } from "vitest";

import { createApp } from "../../server/app.js";
import { PAGES } from "../../server/pageList.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import { testClock } from "../support/clock.js";
import { cookieFrom, csrfFromPage, request } from "../support/http.js";
import { noSessionEvents } from "../support/noSessionEvents.js";
import { generateSecret } from "../support/secret.js";
import { bearer, providerFor } from "../support/studioWorld.js";
import { byRole, casesConduit } from "./casesConduit.js";
import type { Case, CasesConduit } from "./casesConduit.js";
import { overCapConduit } from "./viewOverCapConduit.js";
import type { OverCapConduit, OverCapItem } from "./viewOverCapConduit.js";

const PAGES_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const READER = "acct-reader";
const NOWHERE = "/nothing-is-served-here";

const stops: { stop(): Promise<void> }[] = [];
afterEach(async () => {
  while (stops.length > 0) await stops.pop()?.stop();
});

async function signedIn(conduitUrl: string, token: string) {
  const app = createApp({
    store: new MemorySessionStore({ clock: testClock() }),
    identityProvider: providerFor(token),
    sessionSecret: generateSecret(48),
    pages: PAGES,
    tree: "govuk",
    sessionEvents: noSessionEvents,
    forward: { conduitUrl, bodyMaxBytes: 4096, uploadMaxBytes: 1024, upstreamTimeoutSeconds: 2 },
  });
  const cookie = cookieFrom(await request(app).get("/session/sign-in"));
  const home = await request(app).get("/").set("Cookie", cookie);
  return { app, cookie, csrf: csrfFromPage(home.text) };
}

const withoutNonce = (html: string): string => html.replace(/nonce="[^"]*"/g, 'nonce="N"');

/** Every source file of the pages server, its modules and its templates, by path relative to the pages folder. */
function sources(): { name: string; text: string }[] {
  const found: { name: string; text: string }[] = [];
  const walk = (dir: string): void => {
    for (const entry of readdirSync(dir)) {
      const path = join(dir, entry);
      if (statSync(path).isDirectory()) walk(path);
      else if (/\.(ts|njk)$/.test(entry) && !/\.(test|spec)\.ts$/.test(entry)) found.push({ name: relative(PAGES_DIR, path), text: readFileSync(path, "utf8") });
    }
  };
  for (const dir of ["server", "modules", "views", "tree-govuk"]) walk(join(PAGES_DIR, dir));
  return found;
}

/** Only code and markup: a comment's line documents what was, and draws nothing. */
const drawn = (text: string): string => text.split("\n").filter((line) => !/^\s*(\*|\/\/|\/\*|\{#)/.test(line)).join("\n");

/** What a page's source still offers of a saved view at the cap: each `#saved-views` link, each *Save a smaller view* in its words,
 * each form posting to `/cases/views` but the saved view page's own resolution forms (held for FC1-C), and each `save_as_view`. */
export function viewOffers(files: { name: string; text: string }[]): { name: string; offers: string }[] {
  const out: { name: string; offers: string }[] = [];
  for (const { name, text } of files) {
    const code = drawn(text);
    for (const m of code.matchAll(/[^\s"'`]*#saved-views/g)) out.push({ name, offers: m[0] });
    for (const m of code.matchAll(/Save a smaller view/g)) out.push({ name, offers: m[0] });
    for (const m of code.matchAll(/<form\b[^>]*\baction="(\/cases\/views[^"]*)"/g)) out.push({ name, offers: `form ${m[1]}` });
    for (const m of code.matchAll(/save_as_view/g)) out.push({ name, offers: m[0] });
  }
  return out;
}

describe("the working-set cap offers no saved view, and no page saves one (R146; C-0154 Q2 (b))", () => {
  it("CL1: the over-cap form's POST to /cases/views is the page of a path nothing serves, and no view is saved", async () => {
    const token = bearer();
    const items: OverCapItem[] = [
      ...Array.from({ length: 5 }, (_, i) => ({ id: `it-s${i}`, type: "Supplier", name: `Supplier ${i}` })),
      ...Array.from({ length: 25 }, (_, i) => ({ id: `it-o${i}`, type: "Order", name: `Order ${i}` })),
    ];
    const fixture: OverCapConduit = await overCapConduit({
      readers: [{ token, id: READER, unit: "u", rights: ["investigate"], cases: ["c-depot"] }],
      cases: [{ id: "c-depot", owning_unit: "u" }],
      views: [{ id: "v-all", case_id: "c-depot", name: "Everything", created_by: READER, shared: false, items: items.map((i) => i.id) }],
      items,
      entityTypes: ["Supplier", "Order"],
      cap: 20,
    });
    stops.push(fixture);
    const w = await signedIn(fixture.url, token);
    const unknown = await request(w.app).get(NOWHERE).set("Cookie", w.cookie);
    fixture.calls.splice(0);
    // The graph's over-cap form as it was drawn (`back=graph`), and the saved view page's (`back=view:<id>`), posted by hand.
    for (const back of ["graph", "view:v-all"]) {
      const fields = new URLSearchParams([["_csrf", w.csrf], ["case", "c-depot"], ["kind", "nodes"], ["back", back], ["name", "Suppliers"], ["type", "Supplier"]]);
      const posted = await request(w.app).post("/cases/views").set("Cookie", w.cookie).type("form").send(fields.toString());
      expect(posted.status, back).toBe(404);
      expect(withoutNonce(posted.text), back).toBe(withoutNonce(unknown.text));
    }
    expect(fixture.calls).toEqual([]);
    expect(fixture.views.map((v) => v.id)).toEqual(["v-all"]);
  });

  it("CL2: the case page draws no #saved-views and no save form, and its save posted by hand is the 404 page with nothing sent", async () => {
    const token = bearer();
    const cases: Case[] = [{ id: "c-harbour", name: "Wharf watch", created_at: "2026-08-01T09:05:00Z", created_by: READER, owning_unit: "u", domains: [], datasets: [], brief: { priority: "", requirements: [] } }];
    const conduit: CasesConduit = await casesConduit(byRole({ readers: [{ token, unit: "u", rights: ["investigate"], levels: { "c-harbour": "editor" }, hidden: [], account: READER }], cases, views: [] }));
    stops.push(conduit);
    const w = await signedIn(conduit.url, token);
    const res = await request(w.app).get("/cases?case=c-harbour").set("Cookie", w.cookie);
    expect(res.status).toBe(200);
    expect(res.text).not.toContain('id="saved-views"');
    expect(res.text).not.toContain('href="#saved-views"');
    expect(res.text).not.toMatch(/name="action" value="save"/);
    expect(res.text).not.toContain("Save a view");
    const unknown = await request(w.app).get(NOWHERE).set("Cookie", w.cookie);
    conduit.calls.splice(0);
    const fields = new URLSearchParams([["_csrf", w.csrf], ["action", "save"], ["case", "c-harbour"], ["name", "Night berths"], ["from-day", "1"], ["from-month", "3"], ["from-year", "2026"]]);
    const posted = await request(w.app).post("/cases").set("Cookie", w.cookie).type("form").send(fields.toString());
    expect(posted.status).toBe(404);
    expect(withoutNonce(posted.text)).toBe(withoutNonce(unknown.text));
    expect(conduit.calls).toEqual([]);
    expect(conduit.views).toEqual([]);
  });

  it("CL3: no page's source offers a saved view at the cap, and the walk reads the places that did", () => {
    const files = sources();
    expect(viewOffers(files)).toEqual([]);
    // The walk reads each place an offer was (rule 12: a walk that read nothing would find nothing).
    expect(files.map((f) => f.name)).toEqual(
      expect.arrayContaining([
        "modules/graph/liveExpandUi.ts", // the expansion cap's Save a smaller view…
        "server/addByList.ts", // Add many items' cap
        "server/ask.ts", // Ask's cap
        "views/ask.njk", // Ask's way to the save form
        "server/graphSeed.ts", // the search's cap
        "server/patterns.ts", // the query builder's cap
        "tree-govuk/live-graph.njk", // the graph's over-cap form
        "tree-govuk/saved-view.njk", // the saved view page's over-cap form
        "views/cases.njk", // the case page, which drew the save form
        "server/views/boardsWords.ts", // the board's option words
        "server/views/savedViewWords.ts", // the saved view page's option words
      ]),
    );
    // Each kind of offer is found, planted in the shape the pages wrote it (rule 15).
    const planted = (name: string, text: string): number => viewOffers([{ name, text }]).length;
    expect(planted("a.ts", "save.href = `/cases?case=${encodeURIComponent(ctx.caseId)}#saved-views`;")).toBe(1);
    expect(planted("a.njk", '<p><a href="{{ caseHref }}#saved-views">{{ words.toSaveForm }}</a></p>')).toBe(1);
    expect(planted("a.ts", '  saveSmaller: "Save a smaller view…",')).toBe(1);
    expect(planted("a.njk", '<form method="post" action="/cases/views" aria-labelledby="live-graph-over-cap-heading">')).toBe(1);
    expect(planted("a.ts", 'export const OPTIONS = ["save_as_view", "filter", "promote_to_batch"] as const;')).toBe(1);
    // The saved view page's resolution forms post to an address the page sets, held for FC1-C, and a comment draws nothing.
    expect(planted("a.njk", '<form method="post" action="{{ view.resolveAction }}" aria-labelledby="resolve-link-heading">')).toBe(0);
    expect(planted("a.ts", " * *Save a smaller view*, the case past the cap, as it was before R146.")).toBe(0);
  });
});
