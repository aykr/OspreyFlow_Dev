/**
 * The working-set cap's held option never points at a page that is gone (FC1; the owner's R96; the conductor's ruling C-0154, Q1
 * narrowed and Q2 held for the owner). Until the owner rules on Q2, the cap's third option (`save_as_view`, rule 2's "three options")
 * still saves a view, so what it needs stays: the save form the caps link to (the case page's `#saved-views`), `/cases/views` with its
 * POST (the over-cap forms), and the page a saved view opens on. Every way to list or open a saved view elsewhere goes (Q1 (a)).
 *
 * Which test fails if it is broken (rule 12):
 *  - the over-cap form's POST, or the page it sends the reader to, gone                                             -> CL1
 *  - the case page's `#saved-views` anchor, or the save form under it, gone                                         -> CL2
 *  - a cap's link or form pointing anywhere but those two (a link written to a page Q1 took away), or one of the five
 *    callers the review of Q1 lists (the expansion cap, Add many items, Ask's cap, the map's choice, the search's cap) or
 *    the two over-cap forms no longer found, so unchecked                                                           -> CL3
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
import { savedViewConduit } from "./savedViewConduit.js";

const PAGES_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const READER = "acct-reader";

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

/** The cap's links and forms in `files`: each `…#saved-views` href and each form posting to `/cases/views`, by where it points. */
export function capTargets(files: { name: string; text: string }[]): { name: string; points: string }[] {
  const out: { name: string; points: string }[] = [];
  for (const { name, text } of files) {
    for (const m of text.matchAll(/(\{\{ caseHref \}\}|[^\s"'`]*)#saved-views/g)) out.push({ name, points: `${m[1]}#saved-views` });
    for (const m of text.matchAll(/<form\b[^>]*\baction="([^"]*)"/g)) if ((m[1] as string).startsWith("/cases/views")) out.push({ name, points: m[1] as string });
    // The review's S3 (03:46): the case's views as a page of their own (`/cases/views?case=…` with no view) is gone (FC1, C-0154 Q1 (a)), so
    // a link written to it is collected too, and is never live.
    // A comment's line documents an address and draws none: only code and markup are read.
    const drawn = text.split("\n").filter((line) => !/^\s*(\*|\/\/|\/\*|\{#)/.test(line)).join("\n");
    for (const m of drawn.matchAll(/\/cases\/views\?case=(?:\{\{[^}]*\}\}|[^\s"'`])*/g)) if (!/(?:&|&amp;)view=/.test(m[0])) out.push({ name, points: m[0] });
  }
  return out;
}
/** The two live places a cap's held option may point at: the case page's save form, and the saved view page's POST. */
const LIVE = (points: string): boolean =>
  /^(\/cases\?case=\$\{encodeURIComponent\([^)]*\)\}|\$\{caseHref\([^)]*\)\}|\{\{ caseHref \}\}|)#saved-views$/.test(points) || points === "/cases/views";

describe("the working-set cap's held option lands on a live page (FC1, C-0154 Q1 and Q2)", () => {
  it("CL1: the over-cap form's POST to /cases/views is answered with a 303, and the saved view page it sends the reader to is live", async () => {
    const token = bearer();
    // Past the cap of 20 as a whole, with its 5 suppliers under it, so the smaller view the form saves can be opened.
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
    // The graph's over-cap form, as `tree-govuk/live-graph.njk` draws it (`back=graph`).
    const fields = new URLSearchParams([["_csrf", w.csrf], ["case", "c-depot"], ["kind", "nodes"], ["back", "graph"], ["name", "Suppliers"], ["type", "Supplier"]]);
    const saved = await request(w.app).post("/cases/views").set("Cookie", w.cookie).type("form").send(fields.toString());
    expect(saved.status).toBe(303);
    const landed = String(saved.headers["location"]);
    expect(landed).toBe("/cases/views?case=c-depot&view=v-smaller-1");
    // The page at that address, opened against the saved view page's own fixture (the over-cap fixture models the save, not the page's
    // reads): live, the view named.
    const token2 = bearer();
    const views = await savedViewConduit({
      readers: [{ token: token2, id: READER, unit: "u", cases: ["c-depot"], clearance: "OFFICIAL" }],
      cases: [{ id: "c-depot", owning_unit: "u" }],
      views: [{ id: "v-smaller-1", case_id: "c-depot", name: "Suppliers", created_by: READER, created_at: "2026-12-07T03:00:00Z", shared: false, items: [], layout: {} }],
      items: [],
      links: [],
    });
    stops.push(views);
    const v = await signedIn(views.url, token2);
    const page = await request(v.app).get(landed).set("Cookie", v.cookie);
    expect(page.status).toBe(200);
    expect(page.text).toContain("Suppliers");
  });

  it("CL2: the case page answers with its #saved-views anchor, and the save form the caps open is under it", async () => {
    const token = bearer();
    const cases: Case[] = [{ id: "c-harbour", name: "Wharf watch", created_at: "2026-08-01T09:05:00Z", created_by: READER, owning_unit: "u", domains: [], datasets: [], brief: { priority: "", requirements: [] } }];
    const conduit: CasesConduit = await casesConduit(byRole({ readers: [{ token, unit: "u", rights: ["investigate"], levels: { "c-harbour": "editor" }, hidden: [], account: READER }], cases, views: [] }));
    stops.push(conduit);
    const w = await signedIn(conduit.url, token);
    const res = await request(w.app).get("/cases?case=c-harbour").set("Cookie", w.cookie);
    expect(res.status).toBe(200);
    const at = res.text.indexOf('id="saved-views"');
    expect(at).toBeGreaterThan(-1);
    const after = res.text.slice(at);
    expect(after).toMatch(/<form method="post" action="\/cases"[^>]*>[\s\S]*?name="action" value="save"/);
  });

  it("CL3: every cap link and form in the pages' sources points at one of those two live places, and none elsewhere", () => {
    const targets = capTargets(sources());
    // Each of the five callers the review of Q1 lists, and the two over-cap forms, is found, so each is checked (a walk that read nothing
    // would find nothing, and a caller moved where the walk does not read would go unchecked).
    expect(targets.map((t) => t.name)).toEqual(
      expect.arrayContaining([
        "modules/graph/liveExpandUi.ts", // the expansion cap's Save a smaller view…
        "server/addByList.ts", // Add many items' cap
        "server/ask.ts", // Ask's cap
        "views/ask.njk", // Ask's way to the case's views
        "server/caseMap.ts", // the map's choice of a view, when the case has none
        "server/graphSeed.ts", // the search's cap
        "tree-govuk/live-graph.njk", // the graph's over-cap form
        "tree-govuk/saved-view.njk", // the saved view page's over-cap form
      ]),
    );
    expect(targets.filter((t) => !LIVE(t.points))).toEqual([]);
    // The check names a link written to a page that is gone (rule 15: planted in the shape a module writes it).
    expect(capTargets([{ name: "planted.ts", text: "save.href = `/cases/views-list?case=${encodeURIComponent(ctx.caseId)}#saved-views`;" }]).filter((t) => !LIVE(t.points))).toHaveLength(1);
    expect(capTargets([{ name: "planted.njk", text: '<form method="post" action="/cases/views/gone">' }]).filter((t) => !LIVE(t.points))).toHaveLength(1);
    // S3: a link to the gone views list page, as a module and a template write one; a view's own page is not collected.
    expect(capTargets([{ name: "planted.ts", text: "const toViews = `/cases/views?case=${encodeURIComponent(caseId)}`;" }]).filter((t) => !LIVE(t.points))).toHaveLength(1);
    expect(capTargets([{ name: "planted.njk", text: '<a href="/cases/views?case={{ caseId }}">Views</a>' }]).filter((t) => !LIVE(t.points))).toHaveLength(1);
    expect(capTargets([{ name: "kept.ts", text: "const open = `/cases/views?case=${encodeURIComponent(caseId)}&view=${encodeURIComponent(viewId)}`;" }])).toEqual([]);
    expect(capTargets([{ name: "kept.njk", text: '<a href="/cases/views?case={{ caseId }}&amp;view={{ viewId }}">Open</a>' }])).toEqual([]);
  });
});
