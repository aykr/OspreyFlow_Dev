/**
 * The working-set cap's held option never points at a page that is gone (FC1; the owner's R96; the conductor's ruling C-0154, Q1
 * narrowed and Q2 held for the owner). Until the owner rules on Q2, the cap's third option (`save_as_view`, rule 2's "three options")
 * still saves a view, so what it needs stays: the save form the caps link to (the case page's `#saved-views`), `/cases/views` with its
 * POST (the over-cap forms), and the page a saved view opens on. Every way to list or open a saved view elsewhere goes (Q1 (a)).
 *
 * Which test fails if it is broken (rule 12):
 *  - the over-cap form's POST, or the page it sends the reader to, gone        -> CL1 (to come: B1's handover, 7 Dec 03:2x)
 *  - the case page's `#saved-views` anchor, or the save form under it, gone                                         -> CL2
 *  - a cap's link or form pointing anywhere but those two (a link written to a page Q1 took away)                    -> CL3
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
  }
  return out;
}
/** The two live places a cap's held option may point at: the case page's save form, and the saved view page's POST. */
const LIVE = (points: string): boolean =>
  /^(\/cases\?case=\$\{encodeURIComponent\([^)]*\)\}|\$\{caseHref\([^)]*\)\}|\{\{ caseHref \}\}|)#saved-views$/.test(points) || points === "/cases/views";

describe("the working-set cap's held option lands on a live page (FC1, C-0154 Q1 and Q2)", () => {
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
    // The walk found the caps it should (a walk that read nothing would find nothing).
    expect(targets.map((t) => t.name)).toEqual(expect.arrayContaining(["modules/graph/liveExpandUi.ts", "server/graphSeed.ts", "tree-govuk/live-graph.njk"]));
    expect(targets.filter((t) => !LIVE(t.points))).toEqual([]);
    // The check names a link written to a page that is gone (rule 15: planted in the shape a module writes it).
    expect(capTargets([{ name: "planted.ts", text: "save.href = `/cases/views-list?case=${encodeURIComponent(ctx.caseId)}#saved-views`;" }]).filter((t) => !LIVE(t.points))).toHaveLength(1);
    expect(capTargets([{ name: "planted.njk", text: '<form method="post" action="/cases/views/gone">' }]).filter((t) => !LIVE(t.points))).toHaveLength(1);
  });
});
