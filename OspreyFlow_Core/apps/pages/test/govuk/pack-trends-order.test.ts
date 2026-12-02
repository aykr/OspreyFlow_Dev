/**
 * Arranging the trends shown together: "Move up" and "Move down" per trend, scripts off, posting the pack's new order to the existing
 * order route (slice GR4b; ADR-152 decisions 5, 6, 10 and 12; FUNCTIONS row `reports-trends-shown-together`, which this slice closes;
 * scenario TS's rows TS16 onward in `spec/08_ACCEPTANCE_SCENARIOS.md`, written first; the owner's (a) of 26 November 2026 on the draft's
 * eight questions). `tests/glass_trees/test_govuk_pack_trends_scenario.py` holds the scenario and this file in step.
 *
 * The Conduit is the golden Conduit (`support/goldenConduit.ts`) over the pack routes' goldens (`pack-routes`, written by the real
 * `read_pack`, `reorder_pack` and `read_published_pack` run in process: `tests/glass_trees/page_goldens/pack_routes.py`). It answers a
 * `PUT` only with the body the real route was sent, and a read after a write with the real route's read after it; anything else is a
 * miss, and a miss fails the case (rule 15: the fixture refuses what the real route was never asked).
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - a move that sends only the trends, moves past a note, or lands anywhere but the moved trend's heading               -> TS16
 *  - an id the reader was never sent leaving the page, or a withheld item said with a place (rule 4)                      -> TS17
 *  - a first "Move up" or last "Move down" drawn, or a forged one sent as a no-op                                         -> TS18
 *  - a stale order sent after another person's change                                                                    -> TS19
 *  - the route's 422 shown in the Conduit's words                                                                         -> TS20
 *  - a Viewer's refusal (403) drawn as the unknown path's page                                                            -> TS21
 *  - a post with no anti-forgery token, or the wrong one, reaching the Conduit                                             -> TS22
 *  - a post naming a pack, case or item the reader cannot see, or a published pack, sent on                                -> TS23
 *  - a form drawn on a published version                                                                                  -> TS24
 *  - two reads or two writes for one move                                                                                 -> TS25
 *  - a failed or ended write said as a move                                                                               -> TS26
 *  - a button that does not name its trend, a style, a script                                                             -> TS27
 *  - a button out of the page's order                                                                                    -> TS28
 *  - a move that needs a script                                                                                          -> TS29
 *  - the store's own 422 said other than the route's                                                                      -> TS30
 *  - the row without its route, or the route written while the forms do not work                                          -> TS31
 *  - each check above passing for the real page with one thing changed, and the golden Conduit answering a write it was never sent -> TS32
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
import { PACK_TRENDS_WORDS } from "../../server/views/packTrendsWords.js";
import { testClock } from "../support/clock.js";
import { goldenConduit, goldenOf } from "../support/goldenConduit.js";
import type { GoldenConduit, GoldenReader, Seen } from "../support/goldenConduit.js";
import { request, signIn } from "../support/http.js";
import { generateSecret } from "../support/secret.js";
import { bearer, providerFor, textOf } from "../support/studioWorld.js";

const PAGES_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const read = (...parts: string[]): string => readFileSync(join(...parts), "utf8");

// ------------------------------------------------------------------------------------------------ the world

const CASE = "case-estuary";
const ROUTE = "pack-routes";
const READERS: GoldenReader[] = ["official-editor", "secret-editor", "official-viewer", "reports-reader", "outsider", "no-right"];
const PACK = { order: "pack-order", withheld: "pack-withheld", changed: "pack-changed", race: "pack-race", viewer: "pack-viewer", published: "pack-published", missing: "pack-that-is-not-there" } as const;
const page = (pack: string): string => `/packs/trends?case=${CASE}&pack=${pack}`;
const readPath = (pack: string): string => `/v1/investigations/${CASE}/packs/${pack}`;
const orderPath = (pack: string): string => `${readPath(pack)}/order`;
const CHANGED = "This pack's order was changed while you had it open. Here it is now.";
const EDITOR_ONLY = "Only an editor of this case can change the order.";

function appFor(conduit: { url: string }, token: string): Express {
  return createApp({
    store: new MemorySessionStore({ clock: testClock() }),
    identityProvider: providerFor(token),
    sessionSecret: generateSecret(48),
    pages: PAGES,
    tree: "govuk",
    forward: { conduitUrl: conduit.url, bodyMaxBytes: 4096, uploadMaxBytes: 1024, upstreamTimeoutSeconds: 2 },
    log: () => undefined,
  });
}

interface Visit {
  conduit: GoldenConduit;
  app: Express;
  cookie: string;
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
    app,
    cookie: signed.cookie,
    csrf: signed.csrf,
    get: (path) => request(app).get(path).set("Cookie", signed.cookie),
    post: (path, form) => request(app).post(path).set("Cookie", signed.cookie).type("form").send(form),
  };
}

// ------------------------------------------------------------------------------------------------ reading a page

const strip = (html: string): string => html.replace(/<!--[\s\S]*?-->/g, "");
const unescaped = (text: string): string => text.replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
const mainOf = (html: string): string => (/<main\b[^>]*>([\s\S]*?)<\/main>/.exec(strip(html))?.[1] as string | undefined) ?? "";
const words = (html: string): string => unescaped(textOf(mainOf(html))).replace(/\s+/g, " ").trim();
const attr = (tag: string, name: string): string | undefined => {
  const found = new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1];
  return found === undefined ? undefined : unescaped(found);
};
const titlesOf = (html: string): string[] => [...mainOf(html).matchAll(/<h2 id="pack-trend-\d+">([\s\S]*?)<\/h2>/g)].map((m) => unescaped(m[1] as string));

interface Form {
  action: string | undefined;
  method: string | undefined;
  hidden: Record<string, string>;
  buttons: { name: string | undefined; value: string | undefined; text: string; tag: string }[];
  html: string;
}

function formsOf(html: string): Form[] {
  return [...mainOf(html).matchAll(/<form\b([^>]*)>([\s\S]*?)<\/form>/g)].map((m) => {
    const inner = m[2] as string;
    const hidden: Record<string, string> = {};
    for (const input of inner.matchAll(/<input\b[^>]*>/g)) {
      if (attr(input[0], "type") === "hidden") hidden[attr(input[0], "name") ?? ""] = attr(input[0], "value") ?? "";
    }
    const buttons = [...inner.matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button>/g)].map((b) => ({
      name: attr(b[1] as string, "name"),
      value: attr(b[1] as string, "value"),
      text: unescaped(textOf(b[2] as string)).replace(/\s+/g, " ").trim(),
      tag: b[0],
    }));
    return { action: attr(m[1] as string, "action"), method: attr(m[1] as string, "method"), hidden, buttons, html: m[0] };
  });
}

/** The button that moves a trend, by the words it says, and the form it is in. */
function moveButton(html: string, title: string, direction: "up" | "down"): { form: Form; button: Form["buttons"][number] } | undefined {
  for (const form of formsOf(html)) {
    const button = form.buttons.find((b) => b.text === `Move '${title}' ${direction}`);
    if (button) return { form, button };
  }
  return undefined;
}

/** Press a move button as a browser with scripts off does: the form's hidden fields and the button's own name and value. */
async function press(v: Visit, pack: string, title: string, direction: "up" | "down"): Promise<{ res: Awaited<ReturnType<Visit["post"]>>; during: Seen[] }> {
  const drawn = await v.get(page(pack));
  expect(drawn.status).toBe(200);
  const found = moveButton(drawn.text, title, direction);
  if (!found) throw new Error(`no button "Move '${title}' ${direction}" on ${pack}`);
  const before = v.conduit.calls.length;
  const res = await v.post(found.form.action ?? "", { ...found.form.hidden, [found.button.name ?? ""]: found.button.value ?? "" });
  return { res, during: v.conduit.calls.slice(before) };
}

const describeCall = (seen: Seen): string => `${seen.method} ${seen.path}${seen.body ? ` ${seen.body}` : ""}`;
const order = (pack: string, ids: string[]): string => `PUT ${orderPath(pack)} ${JSON.stringify({ item_ids: ids })}`;
const reread = (pack: string): string => `GET ${readPath(pack)}`;

/** Every id a write sent that the reader's own read never carried: none may leave the page (rule 4). */
function unsentIds(sent: string[], readBody: unknown): string[] {
  const carried = new Set(((readBody as { items?: { id: string }[] }).items ?? []).map((i) => i.id));
  return sent.filter((id) => !carried.has(id));
}

const O = (name: string): string => `item-order-${name}`;

// ------------------------------------------------------------------------------------------------ the cases

describe("arranging the trends shown together (the govuk tree)", () => {
  it("TS16: Move down sends every visible item in the order seen, the trend swapped with the next trend and the notes in place, then returns to the moved trend", async () => {
    const v = await visit();
    expect(titlesOf((await v.get(page(PACK.order))).text)).toEqual(["Harbour meetings", "Ferry crossings", "Toll payments"]);
    const { res, during } = await press(v, PACK.order, "Harbour meetings", "down");
    expect(res.status).toBe(303);
    expect(res.headers["location"]).toBe(`${page(PACK.order)}#pack-trend-2`);
    expect(during.map(describeCall)).toEqual([reread(PACK.order), order(PACK.order, [O("ferry"), O("note-a"), O("harbour"), O("toll"), O("note-b")])]);
    const after = await v.get(page(PACK.order));
    expect(titlesOf(after.text)).toEqual(["Ferry crossings", "Harbour meetings", "Toll payments"]);
    // And up: toll takes harbour's place, the second move in the same world.
    const up = await press(v, PACK.order, "Toll payments", "up");
    expect(up.res.headers["location"]).toBe(`${page(PACK.order)}#pack-trend-2`);
    expect(up.during.map(describeCall)).toEqual([reread(PACK.order), order(PACK.order, [O("ferry"), O("note-a"), O("toll"), O("harbour"), O("note-b")])]);
    expect(titlesOf((await v.get(page(PACK.order))).text)).toEqual(["Ferry crossings", "Toll payments", "Harbour meetings"]);
  });

  it("TS17: access control (rule 4): a move on a pack with an item withheld between the two trends sends only the items the reader was sent, and the withheld item is said once, with no place", async () => {
    const v = await visit();
    const drawn = await v.get(page(PACK.withheld));
    expect(titlesOf(drawn.text)).toEqual(["Harbour meetings", "Ferry crossings"]);
    expect(words(drawn.text).split(WITHHELD_ITEMS_SENTENCE).length - 1).toBe(1);
    const { res, during } = await press(v, PACK.withheld, "Harbour meetings", "down");
    expect(res.status).toBe(303);
    const put = during.find((c) => c.method === "PUT");
    const sent = (JSON.parse(put?.body ?? "{}") as { item_ids: string[] }).item_ids;
    expect(sent).toEqual(["item-withheld-ferry", "item-withheld-harbour"]);
    expect(unsentIds(sent, goldenOf(ROUTE, "withheld", "official-editor", "").body)).toEqual([]);
    expect(mainOf(drawn.text)).not.toContain("item-withheld-secret-note");
    const after = await v.get(page(PACK.withheld));
    expect(titlesOf(after.text)).toEqual(["Ferry crossings", "Harbour meetings"]);
    expect(words(after.text).split(WITHHELD_ITEMS_SENTENCE).length - 1).toBe(1);
  });

  it("TS18: the first trend has no Move up and the last no Move down; a forged one is refused as the unknown path's page and nothing is sent", async () => {
    const v = await visit();
    const drawn = await v.get(page(PACK.order));
    expect(moveButton(drawn.text, "Harbour meetings", "up")).toBeUndefined();
    expect(moveButton(drawn.text, "Toll payments", "down")).toBeUndefined();
    expect(moveButton(drawn.text, "Harbour meetings", "down")).toBeDefined();
    expect(moveButton(drawn.text, "Ferry crossings", "up")).toBeDefined();
    expect(moveButton(drawn.text, "Ferry crossings", "down")).toBeDefined();
    expect(moveButton(drawn.text, "Toll payments", "up")).toBeDefined();
    const seen = [O("harbour"), O("ferry"), O("toll")].join(" ");
    const before = v.conduit.calls.length;
    const forged = await v.post(page(PACK.order), { _csrf: v.csrf, trend: O("harbour"), seen, move: "up" });
    expect(forged.status).toBe(404);
    expect(words(forged.text)).toContain(NOT_FOUND.message);
    expect(v.conduit.calls.slice(before).map(describeCall)).toEqual([reread(PACK.order)]);
  });

  it("TS19: another person reordered after the page was drawn: nothing is sent, and the page says so with the pack as it is now", async () => {
    const v = await visit();
    // The order the person saw is not the order the pack holds now.
    const stale = [O("ferry"), O("harbour"), O("toll")].join(" ");
    const before = v.conduit.calls.length;
    const res = await v.post(page(PACK.order), { _csrf: v.csrf, trend: O("ferry"), seen: stale, move: "down" });
    expect(res.status).toBe(303);
    expect(res.headers["location"]).toBe(page(PACK.order));
    expect(v.conduit.calls.slice(before).map(describeCall)).toEqual([reread(PACK.order)]);
    const now = await v.get(page(PACK.order));
    expect(words(now.text)).toContain(CHANGED);
    expect(titlesOf(now.text)).toEqual(["Harbour meetings", "Ferry crossings", "Toll payments"]);
    // Said once: the next view does not say it again.
    expect(words((await v.get(page(PACK.order))).text)).not.toContain(CHANGED);
  });

  it("TS20: an item added in between (the route's 422): the same sentence, the pack as it is now, and none of the Conduit's words", async () => {
    const v = await visit();
    const { res, during } = await press(v, PACK.changed, "Harbour meetings", "down");
    expect(during.map(describeCall)).toEqual([reread(PACK.changed), order(PACK.changed, ["item-changed-ferry", "item-changed-harbour"])]);
    expect(res.status).toBe(303);
    expect(res.headers["location"]).toBe(page(PACK.changed));
    const now = await v.get(page(PACK.changed));
    expect(words(now.text)).toContain(CHANGED);
    expect(titlesOf(now.text)).toEqual(["Harbour meetings", "Ferry crossings"]);
    for (const conduitWords of ["pack_refused", "exactly once", "the new order"]) expect(now.text).not.toContain(conduitWords);
  });

  it("TS21: a Viewer of the case who may read the working pack is offered the move, and the route's 403 is said in words, not as the unknown path's page", async () => {
    const v = await visit("official-viewer");
    const { res, during } = await press(v, PACK.viewer, "Harbour meetings", "down");
    expect(during.map(describeCall)).toEqual([reread(PACK.viewer), order(PACK.viewer, ["item-viewer-ferry", "item-viewer-harbour"])]);
    expect(res.status).toBe(403);
    expect(words(res.text)).toContain(EDITOR_ONLY);
    expect(words(res.text)).not.toContain(NOT_FOUND.message);
    expect(res.text).toContain(`href="${page(PACK.viewer).replace(/&/g, "&amp;")}"`);
  });

  it("TS22: a post with no anti-forgery token, or the wrong one, is refused by the page service and nothing is sent", async () => {
    const v = await visit();
    const seen = [O("harbour"), O("ferry"), O("toll")].join(" ");
    const before = v.conduit.calls.length;
    for (const token of [undefined, "not-this-sessions-token"]) {
      const form: Record<string, string> = { trend: O("harbour"), seen, move: "down" };
      if (token !== undefined) form["_csrf"] = token;
      const res = await v.post(page(PACK.order), form);
      expect(res.status).toBe(403);
    }
    expect(v.conduit.calls.slice(before)).toEqual([]);
  });

  it("TS23: a post naming a pack, case or item the reader cannot see gets the unknown path's page, a published pack the right named, and nothing is sent", async () => {
    const seen = [O("harbour"), O("ferry"), O("toll")].join(" ");
    // Catch-up, 29 November 2026: "the unknown path's page" byte for byte (but for the session's token and the nonce), not only a 404.
    const sameFor = (html: string, csrf: string): string => html.split(csrf).join("CSRF").replace(/nonce="[^"]*"/g, 'nonce="N"');
    const isTheUnknownPathsPage = async (who: Visit, refused: { status: number; text: string }): Promise<void> => {
      const nowhere = await who.get("/nothing-is-served-here");
      expect(refused.status).toBe(nowhere.status);
      expect(sameFor(refused.text, who.csrf)).toBe(sameFor(nowhere.text, who.csrf));
    };
    // No level on the case.
    const outsider = await visit("outsider");
    let before = outsider.conduit.calls.length;
    let res = await outsider.post(page(PACK.order), { _csrf: outsider.csrf, trend: O("harbour"), seen, move: "down" });
    expect(res.status).toBe(404);
    expect(outsider.conduit.calls.slice(before).map(describeCall)).toEqual([reread(PACK.order)]);
    await isTheUnknownPathsPage(outsider, res);
    // A pack that is not in the case.
    const editor = await visit();
    before = editor.conduit.calls.length;
    res = await editor.post(page(PACK.missing), { _csrf: editor.csrf, trend: O("harbour"), seen: O("harbour"), move: "down" });
    expect(res.status).toBe(404);
    expect(editor.conduit.calls.slice(before).map(describeCall)).toEqual([reread(PACK.missing)]);
    await isTheUnknownPathsPage(editor, res);
    // An item of another pack, in the order the pack holds.
    before = editor.conduit.calls.length;
    res = await editor.post(page(PACK.order), { _csrf: editor.csrf, trend: "item-withheld-ferry", seen, move: "down" });
    expect(res.status).toBe(404);
    expect(editor.conduit.calls.slice(before).map(describeCall)).toEqual([reread(PACK.order)]);
    await isTheUnknownPathsPage(editor, res);
    // A note, not a trend, of the pack itself.
    before = editor.conduit.calls.length;
    res = await editor.post(page(PACK.order), { _csrf: editor.csrf, trend: O("note-a"), seen, move: "down" });
    expect(res.status).toBe(404);
    expect(editor.conduit.calls.slice(before).map(describeCall)).toEqual([reread(PACK.order)]);
    // An address that is not a plain name asks nothing.
    before = editor.conduit.calls.length;
    res = await editor.post(`/packs/trends?case=${CASE}&pack=..%2Fother`, { _csrf: editor.csrf, trend: O("harbour"), seen, move: "down" });
    expect(res.status).toBe(404);
    expect(editor.conduit.calls.slice(before)).toEqual([]);
    // A published pack, for a reader without the working pack's right: the working pack refused, and nothing more asked. Since 0.7.5
    // batch 4 (REQ-044) the refusal names the right a move needs, never the unknown path's page.
    const reader = await visit("reports-reader");
    before = reader.conduit.calls.length;
    res = await reader.post(page(PACK.published), { _csrf: reader.csrf, trend: "item-published-ferry", seen: "item-published-ferry item-published-harbour", move: "down" });
    expect(res.status).toBe(403);
    expect(words(res.text)).toContain("You need the right “Record assessment” to read this pack.");
    expect(words(res.text)).not.toContain(NOT_FOUND.message);
    expect(reader.conduit.calls.slice(before).map(describeCall)).toEqual([reread(PACK.published)]);
  });

  it("TS24: a published version, read by a reader of reports alone, is drawn as before with no form", async () => {
    const v = await visit("reports-reader");
    const res = await v.get(page(PACK.published));
    expect(res.status).toBe(200);
    expect(titlesOf(res.text)).toEqual(["Ferry crossings", "Harbour meetings"]);
    expect(formsOf(res.text)).toEqual([]);
    expect(words(res.text)).toContain("Published version 1");
  });

  it("TS25: one move is exactly one read again and one write", async () => {
    const v = await visit();
    const { during } = await press(v, PACK.order, "Ferry crossings", "up");
    expect(during.filter((c) => c.method === "GET")).toHaveLength(1);
    expect(during.filter((c) => c.method === "PUT")).toHaveLength(1);
    expect(during).toHaveLength(2);
  });

  it("TS26: a write the Conduit fails, or answers 401, is never said as a move", async () => {
    const failing = await visit();
    failing.conduit.failing.add("/order");
    const failed = await press(failing, PACK.order, "Harbour meetings", "down");
    expect(failed.res.status).toBe(502);
    expect(words(failed.res.text)).toContain(PACK_TRENDS_WORDS.orderFailed);
    expect(failed.res.headers["location"]).toBeUndefined();
    const ended = await visit();
    ended.conduit.next = { status: 401, body: JSON.stringify({ detail: "Not authenticated" }), method: "PUT" };
    const gone = await press(ended, PACK.order, "Harbour meetings", "down");
    expect(gone.res.status).toBe(401);
    expect(gone.res.headers["location"]).toBeUndefined();
    expect(words(gone.res.text)).toMatch(/sign in again/i);
  });

  it("TS27: each button names its trend and its direction in words, and the forms carry no style and no script", async () => {
    const v = await visit();
    const html = (await v.get(page(PACK.order))).text;
    const forms = formsOf(html);
    expect(forms).toHaveLength(3);
    expect(forms.flatMap((f) => f.buttons.map((b) => b.text))).toEqual([
      "Move 'Harbour meetings' down",
      "Move 'Ferry crossings' up",
      "Move 'Ferry crossings' down",
      "Move 'Toll payments' up",
    ]);
    expect(buttonProblems(html)).toEqual([]);
  });

  it("TS28: the buttons come in the page's own order, each after its trend's heading, and none is taken out of the order", async () => {
    const v = await visit();
    const html = mainOf((await v.get(page(PACK.order))).text);
    expect(orderProblems(html)).toEqual([]);
    const spec = read(PAGES_DIR, "test", "govuk", "keyboard", "pack-trends.spec.ts");
    expect(spec).toContain("Move 'Harbour meetings' down");
    expect(spec).toContain("Move 'Toll payments' up");
  });

  it("TS29: the move is a plain form, posted to the page's own address, that works with scripts off", async () => {
    const v = await visit();
    const html = (await v.get(page(PACK.order))).text;
    for (const form of formsOf(html)) {
      expect(form.method).toBe("post");
      expect(form.action).toBe(page(PACK.order));
      expect(form.hidden["_csrf"]).toBe(v.csrf);
      expect(Object.keys(form.hidden).sort()).toEqual(["_csrf", "seen", "trend"]);
    }
    expect(read(PAGES_DIR, "test", "govuk", "scripts-off", "pack-trends.spec.ts")).toContain("Move 'Harbour meetings' down");
  });

  it("TS30: the store's own 422 (the draft changed while it was being reordered) is said as the route's is", async () => {
    const v = await visit();
    const { res, during } = await press(v, PACK.race, "Harbour meetings", "down");
    expect(during.map(describeCall)).toEqual([reread(PACK.race), order(PACK.race, ["item-race-ferry", "item-race-harbour"])]);
    expect(res.status).toBe(303);
    const now = await v.get(page(PACK.race));
    expect(words(now.text)).toContain(CHANGED);
    expect(now.text).not.toContain("pack_refused");
  });

  it("TS31: the row reports-trends-shown-together has its route, /packs/trends, now the function is whole", () => {
    const yaml = read(PAGES_DIR, "FUNCTIONS.yaml");
    const row = /- id: reports-trends-shown-together\n([\s\S]*?)(?=\n {2}- id: |\n*$)/.exec(yaml)?.[1] ?? "";
    expect(row).toMatch(/route: "\/packs\/trends"/);
    expect(row).toMatch(/scenario: "TS1, [^"]*TS32"/);
    expect(read(PAGES_DIR, "tree-govuk", "routes.yaml")).toMatch(/^ {2}- \/packs\/trends$/m);
  });

  it("TS32: each check is red against the real page with one thing changed, and the golden Conduit answers no write it was never sent", async () => {
    const v = await visit();
    const real = (await v.get(page(PACK.order))).text;
    expect(buttonProblems(real)).toEqual([]);
    expect(orderProblems(mainOf(real))).toEqual([]);
    // TS27: a button that says only its direction, a style attribute, a script (each in a move form, where the page draws them).
    // The pack's button (0.7.5 batch 4): its type, value and name, then its classes.
    const move = '<button type="submit" value="down" name="move"';
    expect(real).toContain(move);
    expect(buttonProblems(real.replace("Move &#39;Harbour meetings&#39; down", "Down"))).not.toEqual([]);
    expect(buttonProblems(real.replace(move, move.replace("<button", '<button style="float:left"')))).not.toEqual([]);
    expect(buttonProblems(real.replace(move, `<script>void 0</script>${move}`))).not.toEqual([]);
    // TS28: a button taken out of the order, or put before its trend's heading.
    expect(orderProblems(mainOf(real).replace(move, move.replace("<button", '<button tabindex="-1"')))).not.toEqual([]);
    const firstForm = /<form\b[\s\S]*?<\/form>/.exec(mainOf(real))?.[0] as string;
    expect(orderProblems(firstForm + mainOf(real).replace(firstForm, ""))).not.toEqual([]);
    // TS17: the write's ids checked against the reader's own read, planted with the higher reader's list.
    const secret = goldenOf(ROUTE, "withheld", "secret-editor", "").body as { items: { id: string }[] };
    expect(unsentIds(secret.items.map((i) => i.id), goldenOf(ROUTE, "withheld", "official-editor", "").body)).toEqual(["item-withheld-secret-note"]);
    // The golden Conduit: a write of the trends alone (what a page that sent only trends would send) is a miss, never an answer.
    const token = v.conduit.tokens["official-editor"] as string;
    const trendsOnly = await fetch(`${v.conduit.url}${orderPath(PACK.order)}`, {
      method: "PUT",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ item_ids: [O("ferry"), O("harbour"), O("toll")] }),
    });
    expect(trendsOnly.status).toBe(404);
    expect(v.conduit.misses.map(describeCall)).toEqual([order(PACK.order, [O("ferry"), O("harbour"), O("toll")])]);
    // A read the route was never asked at that point (the second read after the first move, asked before any move) is a miss too.
    const fresh = await goldenConduit(ROUTE, Object.fromEntries(READERS.map((r) => [r, bearer()])));
    goldens.push(fresh);
    const second = await fetch(`${fresh.url}${orderPath(PACK.order)}`, {
      method: "PUT",
      headers: { Authorization: `Bearer ${fresh.tokens["official-editor"] as string}`, "Content-Type": "application/json" },
      body: JSON.stringify({ item_ids: [O("ferry"), O("note-a"), O("toll"), O("harbour"), O("note-b")] }),
    });
    expect(second.status).toBe(404);
    expect(fresh.misses).toHaveLength(1);
    v.conduit.misses.length = 0;
    fresh.misses.length = 0;
  });
});

// ------------------------------------------------------------------------------------------------ the checks the plants go through

/** TS27: every button names a trend in words ("Move 'X' up" or "down"), and no form holds a style or a script. */
function buttonProblems(html: string): string[] {
  const found: string[] = [];
  for (const form of formsOf(html)) {
    if (/\sstyle=/.test(form.html)) found.push("a form holds a style attribute");
    if (/<script\b/.test(form.html)) found.push("a form holds a script");
    if (/\son[a-z]+=/.test(form.html)) found.push("a form holds a handler");
    for (const button of form.buttons) {
      if (!/^Move '.+' (up|down)$/.test(button.text)) found.push(`a button says ${JSON.stringify(button.text)}, not the trend and its direction`);
      if (button.name !== "move" || (button.value !== "up" && button.value !== "down")) found.push(`a button sends ${button.name}=${button.value}`);
    }
  }
  return found;
}

/** TS28: no stop is taken out of the order or put above it, and each trend's buttons follow its own heading. */
function orderProblems(main: string): string[] {
  const found: string[] = [];
  if (/tabindex="(-|[1-9])/.test(main)) found.push("a stop is taken out of the page's order, or put above it");
  let heading = "";
  for (const part of main.matchAll(/<h2 id="pack-trend-\d+">([\s\S]*?)<\/h2>|<button\b[^>]*>([\s\S]*?)<\/button>/g)) {
    if (part[1] !== undefined) {
      heading = unescaped(part[1]);
      continue;
    }
    const said = unescaped(textOf(part[2] as string));
    if (!said.startsWith(`Move '${heading}' `)) found.push(`the button ${JSON.stringify(said)} is not under its trend's heading (${JSON.stringify(heading)})`);
  }
  return found;
}
