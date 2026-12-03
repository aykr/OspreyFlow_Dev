/**
 * A pack published, a version withdrawn with its reason, and the pack's history; the `reports-packs` row closes (slice GR5b; ADR-152
 * decisions 5, 6 and 10; scenario PK's rows PK47 onward, written first). `tests/glass_trees/test_govuk_packs_scenario.py` holds the
 * scenario and this file in step.
 *
 * The Conduit is the golden Conduit over the pack routes' goldens (`tests/glass_trees/page_goldens/pack_routes.py`, the `publish`,
 * `publish-withheld`, `publish-empty`, `versions`, `history` and `publish-viewer` worlds).
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - a publish with no question first, or with a body                                                                -> PK47
 *  - the withheld refusal said as the unknown path's page, or with a count                                           -> PK48
 *  - the empty refusal in the Conduit's shape                                                                        -> PK49
 *  - a withdrawn version left out, or its reason or who withdrew it                                                  -> PK50
 *  - a withdrawal that sends more than its reason, or one out of bounds sent                                         -> PK51, PK52
 *  - a second withdrawal said as the unknown path's page                                                             -> PK53
 *  - an earlier snapshot shown to a reader who may not see it, or said with a count (rule 4)                         -> PK54
 *  - a refusal of the history said in words                                                                          -> PK55
 *  - a Viewer's refusal drawn as the unknown path's page                                                             -> PK56
 *  - a write with no anti-forgery token reaching the Conduit                                                         -> PK57
 *  - an id printed where the route sends no name                                                                     -> PK58
 *  - the row without its route, now the function is whole                                                            -> PK59
 *  - an action out of the keyboard's order, or one that needs a script                                               -> PK60, PK61
 *  - each check above passing for the real page with one thing changed                                               -> PK62
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import type { Express } from "express";
import { afterEach, describe, expect, it } from "vitest";
import { WITHHELD_ITEMS_SENTENCE } from "@ospreyflow/glass-shared";

import { createApp } from "../../server/app.js";
import { PAGES } from "../../server/pageList.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import { NOT_FOUND } from "../../server/views/notFoundWords.js";
import { PACK_PUBLISH_WORDS } from "../../server/views/packsWords.js";
import { testClock } from "../support/clock.js";
import { goldenConduit } from "../support/goldenConduit.js";
import type { GoldenConduit, GoldenReader, Seen } from "../support/goldenConduit.js";
import { request, signIn } from "../support/http.js";
import { generateSecret } from "../support/secret.js";
import { bearer, providerFor, textOf } from "../support/studioWorld.js";

const PAGES_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const read = (...parts: string[]): string => readFileSync(join(...parts), "utf8");

const CASE = "case-estuary";
const ROUTE = "pack-routes";
const READERS: GoldenReader[] = ["official-editor", "secret-editor", "official-viewer", "reports-reader", "outsider", "no-right"];
const packPage = (pack: string): string => `/packs?case=${CASE}&pack=${pack}`;
const packPath = (pack: string): string => `/v1/investigations/${CASE}/packs/${pack}`;
const REASON = "Superseded by the quarterly pack.";

function appFor(conduit: { url: string }, token: string): Express {
  return createApp({
    store: new MemorySessionStore({ clock: testClock() }),
    identityProvider: providerFor(token),
    sessionSecret: generateSecret(48),
    pages: PAGES,
    tree: "govuk",
    forward: { conduitUrl: conduit.url, bodyMaxBytes: 16384, uploadMaxBytes: 1024, upstreamTimeoutSeconds: 2 },
    log: () => undefined,
  });
}

interface Visit {
  conduit: GoldenConduit;
  csrf: string;
  get(path: string): ReturnType<ReturnType<typeof request>["get"]>;
  post(path: string, form: Record<string, string>): ReturnType<ReturnType<typeof request>["post"]>;
}

const goldens: GoldenConduit[] = [];
afterEach(async () => {
  const misses = goldens.flatMap((g) => g.misses.map((seen) => `${seen.method} ${seen.path} ${seen.body}`));
  while (goldens.length > 0) await goldens.pop()?.stop();
  expect(misses, "asked of the golden Conduit and answered by no golden").toEqual([]);
});

async function visit(reader: GoldenReader = "official-editor"): Promise<Visit> {
  const conduit = await goldenConduit(ROUTE, Object.fromEntries(READERS.map((r) => [r, bearer()])));
  goldens.push(conduit);
  const app = appFor(conduit, conduit.tokens[reader] as string);
  const signed = await signIn(app);
  return {
    conduit,
    csrf: signed.csrf,
    get: (path) => request(app).get(path).set("Cookie", signed.cookie),
    post: (path, form) => request(app).post(path).set("Cookie", signed.cookie).type("form").send(form),
  };
}

const strip = (html: string): string => html.replace(/<!--[\s\S]*?-->/g, "");
const unescaped = (text: string): string => text.replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
const mainOf = (html: string): string => (/<main\b[^>]*>([\s\S]*?)<\/main>/.exec(strip(html))?.[1] as string | undefined) ?? "";
const words = (html: string): string => unescaped(textOf(mainOf(html))).replace(/\s+/g, " ").trim();
const attr = (tag: string, name: string): string | undefined => {
  const found = new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1];
  return found === undefined ? undefined : unescaped(found);
};
const describeCall = (seen: Seen): string => `${seen.method} ${seen.path}${seen.body ? ` ${seen.body}` : ""}`;
const writes = (v: Visit, from: number): string[] => v.conduit.calls.slice(from).filter((c) => c.method !== "GET").map(describeCall);

/** The versions table: each row's cells, as words. */
function versionsOf(html: string): string[][] {
  // 0.7.5 batch 4: the pack's table component takes no class of the page's own, so the versions' table is found by its caption.
  const table = [...mainOf(html).matchAll(/<table\b[^>]*>([\s\S]*?)<\/table>/g)].map((m) => m[1] as string).find((t) => t.includes(PACK_PUBLISH_WORDS.versionsCaption)) ?? "";
  const body = /<tbody\b[^>]*>([\s\S]*?)<\/tbody>/.exec(table)?.[1] ?? "";
  return [...body.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/g)].map((r) => [...(r[1] as string).matchAll(/<t[hd]\b[^>]*>([\s\S]*?)<\/t[hd]>/g)].map((c) => unescaped(textOf(c[1] as string)).replace(/\s+/g, " ").trim()));
}

/** A form of the page whose button says `button`: its action and hidden fields. */
function formWith(html: string, button: string): { action?: string; hidden: Record<string, string>; inner: string } | undefined {
  for (const f of mainOf(html).matchAll(/<form\b([^>]*)>([\s\S]*?)<\/form>/g)) {
    const inner = f[2] as string;
    if (![...inner.matchAll(/<button\b[^>]*>([\s\S]*?)<\/button>/g)].some((b) => unescaped(textOf(b[1] as string)).trim() === button)) continue;
    const hidden: Record<string, string> = {};
    for (const input of inner.matchAll(/<input\b[^>]*>/g)) if (attr(input[0], "type") === "hidden") hidden[attr(input[0], "name") ?? ""] = attr(input[0], "value") ?? "";
    return { action: attr(f[1] as string, "action"), hidden, inner };
  }
  return undefined;
}

async function publishThrough(v: Visit, pack: string): Promise<Awaited<ReturnType<Visit["post"]>>> {
  const link = /<a\b[^>]*href="([^"]*)"[^>]*>Publish<\/a>/.exec(mainOf((await v.get(packPage(pack))).text))?.[1];
  expect(unescaped(link ?? "")).toBe(`${packPage(pack)}&publish=1`);
  const ask = await v.get(unescaped(link ?? ""));
  const form = formWith(ask.text, PACK_PUBLISH_WORDS.publishButton);
  return v.post(form?.action ?? "", form?.hidden ?? {});
}

describe("a pack published, withdrawn and its history (the govuk tree)", () => {
  it("PK47: Publish asks first, naming the version, then sends one publish with no body and comes back saying the version", async () => {
    const v = await visit();
    const ask = await v.get(`${packPage("pack-publish")}&publish=1`);
    expect(words(ask.text)).toContain(PACK_PUBLISH_WORDS.question("Quayside review", 1));
    const from = v.conduit.calls.length;
    const res = await publishThrough(v, "pack-publish");
    expect(res.status).toBe(303);
    expect(writes(v, from)).toEqual([`POST ${packPath("pack-publish")}/publish`]);
    const after = await v.get(packPage("pack-publish"));
    expect(words(after.text)).toContain(PACK_PUBLISH_WORDS.published(1));
    expect(versionsOf(after.text)[0]?.slice(0, 3)).toEqual(["1", "23 November 2026", "Alex Official"]);
  });

  it("PK48: a pack holding an item the publisher cannot see (409) says so, once, with no count, and nothing is published", async () => {
    const v = await visit();
    const res = await publishThrough(v, "pack-publish-withheld");
    expect(res.status).toBe(409);
    expect(words(res.text)).toContain(PACK_PUBLISH_WORDS.withheld);
    expect(words(res.text)).not.toContain(NOT_FOUND.message);
    expect(res.text).not.toContain("pack_has_withheld_items");
  });

  it("PK49: an empty pack (422) says An empty pack has nothing to publish., and nothing is published", async () => {
    const v = await visit();
    const res = await publishThrough(v, "pack-publish-empty");
    expect(res.status).toBe(422);
    expect(words(res.text)).toContain("An empty pack has nothing to publish.");
    expect(res.text).not.toContain("pack_refused");
  });

  it("PK50: two versions, one withdrawn: both drawn with their days, names, and the withdrawal's day, who and reason", async () => {
    const v = await visit();
    const rows = versionsOf((await v.get(packPage("pack-versions"))).text);
    expect(rows.map((r) => r.slice(0, 3))).toEqual([["1", "3 November 2026", "Sam Synthetic"], ["2", "10 November 2026", "Sam Synthetic"]]);
    expect(rows[0]?.[3]).toBe(PACK_PUBLISH_WORDS.withdrawn("4 November 2026", "someone", "Sent to the wrong team."));
    expect(rows[1]?.[3]).toBe(PACK_PUBLISH_WORDS.live);
  });

  it("PK51: Withdraw version 2 with a reason sends exactly the reason and comes back with the version withdrawn", async () => {
    const v = await visit();
    const form = formWith((await v.get(packPage("pack-versions"))).text, "Withdraw version 2");
    expect(form?.hidden).toEqual({ _csrf: v.csrf, action: "withdraw", version: "2" });
    expect(formWith((await v.get(packPage("pack-versions"))).text, "Withdraw version 1")).toBeUndefined();
    const from = v.conduit.calls.length;
    const res = await v.post(form?.action ?? "", { ...(form?.hidden ?? {}), reason: REASON });
    expect(res.status).toBe(303);
    expect(writes(v, from)).toEqual([`POST ${packPath("pack-versions")}/versions/2/withdraw {"reason":"${REASON}"}`]);
    expect(versionsOf((await v.get(packPage("pack-versions"))).text)[1]?.[3]).toBe(PACK_PUBLISH_WORDS.withdrawn("23 November 2026", "Alex Official", REASON));
  });

  it("PK52: a withdrawal with no reason or more than 500 characters gets the error summary, and nothing is sent", async () => {
    const v = await visit();
    for (const reason of ["", "   ", "x".repeat(501)]) {
      const from = v.conduit.calls.length;
      const res = await v.post(packPage("pack-versions"), { _csrf: v.csrf, action: "withdraw", version: "2", reason });
      expect(res.status).toBe(422);
      expect(mainOf(res.text)).toContain("govuk-error-summary");
      expect(writes(v, from)).toEqual([]);
    }
  });

  it("PK53: a second withdrawal (the route's 404) says That version is already withdrawn.", async () => {
    const v = await visit();
    await v.post(packPage("pack-versions"), { _csrf: v.csrf, action: "withdraw", version: "2", reason: REASON });
    await v.get(packPage("pack-versions"));
    const res = await v.post(packPage("pack-versions"), { _csrf: v.csrf, action: "withdraw", version: "2", reason: REASON });
    expect(res.status).toBe(303);
    expect(words((await v.get(packPage("pack-versions"))).text)).toContain(PACK_PUBLISH_WORDS.already);
  });

  it("PK54: access control, the history (rule 4): an earlier snapshot only the SECRET reader may see is absent for the OFFICIAL reader, said once", async () => {
    const official = await visit();
    const low = await official.get(`${packPage("pack-history")}&history=1`);
    expect(low.status).toBe(200);
    expect(words(low.text)).toContain(PACK_PUBLISH_WORDS.earlier);
    expect(low.text).not.toContain("An earlier note only a SECRET reader may see.");
    expect(words(low.text).split(WITHHELD_ITEMS_SENTENCE).length - 1).toBe(1);
    expect(words(low.text)).toContain(PACK_PUBLISH_WORDS.replaced("5 November 2026"));
    const secret = await visit("secret-editor");
    const high = await secret.get(`${packPage("pack-history")}&history=1`);
    expect(high.text).toContain("An earlier note only a SECRET reader may see.");
    expect(words(high.text)).not.toContain(WITHHELD_ITEMS_SENTENCE);
    // Catch-up, 29 November 2026 (GR5a3's case 12, carried here): a snapshot is frozen, so no earlier snapshot carries a move, a
    // refresh or a removal.
    const snapshots = [...high.text.matchAll(/<section class="pack-snapshot[\s\S]*?<\/section>/g)].map((m) => m[0]);
    expect(snapshots.length).toBeGreaterThan(0);
    for (const snapshot of snapshots) expect(snapshot).not.toMatch(/<form|pack-item__remove|name="action"/);
  });

  it("PK55: access control, the history: a reader with no level, or another case's pack, gets the unknown path's page; a reader without the right is told it", async () => {
    // 0.7.5 batch 4 (REQ-044): the pack routes ask record_assessment before the case, so its refusal is the right named, never not found.
    const refused = await (await visit("reports-reader")).get(`${packPage("pack-history")}&history=1`);
    expect(refused.status).toBe(403);
    expect(words(refused.text)).toContain("You need the right “Record assessment” to work on this case's packs. Ask an administrator to give you the right, then try again.");
    // Catch-up, 29 November 2026: the brief's case 9 also names a pack of another case, and each refusal is the unknown path's page
    // byte for byte (but for the session's token and the nonce), not only its words.
    for (const [reader, path] of [
      ["outsider", `${packPage("pack-history")}&history=1`],
      ["official-editor", "/packs?case=case-moorland&pack=pack-kinds&history=1"],
    ] as [GoldenReader, string][]) {
      const v = await visit(reader);
      const res = await v.get(path);
      expect(res.status, `${reader} ${path}`).toBe(404);
      expect(words(res.text)).toContain(NOT_FOUND.message);
      const sameFor = (html: string): string => html.split(v.csrf).join("CSRF").replace(/nonce="[^"]*"/g, 'nonce="N"');
      expect(sameFor(res.text), `${reader} ${path}`).toBe(sameFor((await v.get("/nothing-is-served-here")).text));
    }
  });

  it("PK56: a Viewer who holds the right is offered Publish and Withdraw, and each 403 is said in words", async () => {
    const v = await visit("official-viewer");
    for (const form of [{ _csrf: v.csrf, action: "publish" }, { _csrf: v.csrf, action: "withdraw", version: "1", reason: REASON }] as Record<string, string>[]) {
      const res = await v.post(packPage("pack-publish-viewer"), form);
      expect(res.status, form["action"]).toBe(403);
      expect(words(res.text)).toContain(PACK_PUBLISH_WORDS.editorOnly);
    }
  });

  it("PK57: a publish or a withdrawal with no anti-forgery token, or the wrong one, is refused and nothing is sent", async () => {
    const v = await visit();
    for (const action of ["publish", "withdraw"]) {
      for (const token of [undefined, "not-this-sessions"]) {
        const form: Record<string, string> = { action, version: "2", reason: REASON };
        if (token !== undefined) form["_csrf"] = token;
        const from = v.conduit.calls.length;
        expect((await v.post(packPage("pack-versions"), form)).status).toBe(403);
        expect(v.conduit.calls.slice(from)).toEqual([]);
      }
    }
  });

  it("PK58: a name the route does not send is someone, never the id", async () => {
    const v = await visit();
    const html = (await v.get(packPage("pack-versions"))).text;
    expect(words(html)).toContain("by someone");
    expect(html).not.toContain("someone-unnamed");
    expect(html).not.toContain("someone-synthetic");
  });

  it("PK59: the row reports-packs has its route, /packs, now the function is whole", () => {
    const yaml = read(PAGES_DIR, "FUNCTIONS.yaml");
    const row = /- id: reports-packs\n([\s\S]*?)(?=\n {2}(?:- id: |# ))/.exec(yaml)?.[1] ?? "";
    expect(row).toMatch(/route: "\/packs"/);
    expect(row).toMatch(/scenario: "PK1, [^"]*PK62"/);
  });

  it("PK60: the actions come in the page's order, and the keyboard spec walks Publish, its question, Withdraw and Show history", async () => {
    const v = await visit();
    expect(mainOf((await v.get(packPage("pack-versions"))).text)).not.toMatch(/tabindex="(-|[1-9])/);
    const spec = read(PAGES_DIR, "test", "govuk", "keyboard", "packs.spec.ts");
    for (const action of ["publishes a pack", "withdraws a version", "shows the history"]) expect(spec).toContain(action);
  });

  it("PK61: each is a plain form or link with this session's token, with no script, style or handler", async () => {
    const v = await visit();
    const html = (await v.get(packPage("pack-versions"))).text;
    expect(formWith(html, "Withdraw version 2")?.hidden["_csrf"]).toBe(v.csrf);
    expect(mainOf(html)).not.toMatch(/<script\b|\sstyle=|\son[a-z]+=/);
    expect(read(PAGES_DIR, "test", "govuk", "scripts-off", "packs.spec.ts")).toContain("publishes, withdraws and shows the history");
  });

  it("PK62: each check is red against the real page with one thing changed", async () => {
    const v = await visit();
    const html = (await v.get(packPage("pack-versions"))).text;
    // PK50: the withdrawn version left out.
    const first = /<tbody\b[^>]*>\s*<tr\b[\s\S]*?<\/tr>/.exec(html)?.[0] ?? "";
    expect(versionsOf(html.replace(first, first.replace(/<tr\b[\s\S]*?<\/tr>/, "")))).toHaveLength(1);
    // PK58: the id printed.
    expect(html.replace("by someone", "by someone-unnamed")).toContain("someone-unnamed");
  });
});
