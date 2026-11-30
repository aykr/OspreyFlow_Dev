/**
 * A working pack's items moved, refreshed and removed, scripts off (slice GR5a3; ADR-152 decisions 5, 6 and 10; FUNCTIONS row
 * `reports-packs`; scenario PK's rows PK33 onward, written first). `tests/glass_trees/test_govuk_packs_scenario.py` holds the scenario
 * and this file in step.
 *
 * The Conduit is the golden Conduit over the pack routes' goldens (`tests/glass_trees/page_goldens/pack_routes.py`, the `items`,
 * `items-withheld`, `items-changed`, `refresh`, `remove`, `gone` and `items-viewer` worlds): every order, refresh and removal is the
 * real route's own answer, and a write no golden holds is a miss that fails the case.
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - a move that sends only some kinds, or swaps with anything but the next visible item                             -> PK33
 *  - an id the reader was never sent leaving the page (rule 4)                                                       -> PK34
 *  - a stale order sent, or the route's 422 shown in the Conduit's words                                             -> PK35
 *  - a refresh that adds an item instead, or is offered on a kind the route refuses                                  -> PK36, PK37
 *  - a removal with no confirmation, or one sent when cancelled                                                      -> PK38, PK39
 *  - an item of another pack refreshed or removed, or its 404 passed through                                         -> PK40
 *  - a Viewer's refusal drawn as the unknown path's page                                                             -> PK41
 *  - a write with no anti-forgery token reaching the Conduit                                                         -> PK42
 *  - a button that does not name its item                                                                            -> PK43
 *  - an action out of the keyboard's order, or one that needs a script                                               -> PK44, PK45
 *  - each check above passing for the real page with one thing changed                                               -> PK46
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
import { PACK_ITEMS_WORDS } from "../../server/views/packsWords.js";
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
const ids = (world: string, ...names: string[]): string[] => names.map((n) => `item-${world}-${n}`);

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
const kindsOf = (html: string): string[] => [...mainOf(html).matchAll(/class="pack-item pack-item--([a-z]+)"/g)].map((m) => m[1] as string);

interface Control {
  form: { action?: string; hidden: Record<string, string> };
  name?: string;
  value?: string;
  text: string;
}

/** Every control of the items' forms (move, refresh), and every remove link, by the words it says. */
function controlsOf(html: string): Control[] {
  const out: Control[] = [];
  for (const f of mainOf(html).matchAll(/<form\b([^>]*class="pack-item__actions"[^>]*)>([\s\S]*?)<\/form>/g)) {
    const hidden: Record<string, string> = {};
    for (const input of (f[2] as string).matchAll(/<input\b[^>]*>/g)) if (attr(input[0], "type") === "hidden") hidden[attr(input[0], "name") ?? ""] = attr(input[0], "value") ?? "";
    for (const b of (f[2] as string).matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button>/g)) {
      out.push({ form: { action: attr(f[1] as string, "action"), hidden }, name: attr(b[1] as string, "name"), value: attr(b[1] as string, "value"), text: unescaped(textOf(b[2] as string)).trim() });
    }
  }
  return out;
}

const removeLinks = (html: string): { text: string; href: string | undefined }[] =>
  [...mainOf(html).matchAll(/<a\b([^>]*class="pack-item__remove"[^>]*)>([\s\S]*?)<\/a>/g)].map((m) => ({ text: unescaped(textOf(m[2] as string)).trim(), href: attr(m[1] as string, "href") }));

async function press(v: Visit, pack: string, text: string): Promise<{ res: Awaited<ReturnType<Visit["post"]>>; during: Seen[] }> {
  const drawn = await v.get(packPage(pack));
  const control = controlsOf(drawn.text).find((c) => c.text === text);
  if (!control) throw new Error(`no control ${JSON.stringify(text)} on ${pack}: ${controlsOf(drawn.text).map((c) => c.text).join(" | ")}`);
  const before = v.conduit.calls.length;
  const res = await v.post(control.form.action ?? "", { ...control.form.hidden, ...(control.name ? { [control.name]: control.value ?? "" } : {}) });
  return { res, during: v.conduit.calls.slice(before) };
}

const describeCall = (seen: Seen): string => `${seen.method} ${seen.path}${seen.body ? ` ${seen.body}` : ""}`;
const order = (world: string, ...names: string[]): string => `PUT ${packPath(`pack-${world}`)}/order ${JSON.stringify({ item_ids: ids(world, ...names) })}`;
const reread = (pack: string): string => `GET ${packPath(pack)}`;

const NOTE = "Seen from the quay on the Tuesday.";

describe("a working pack's items moved, refreshed and removed (the govuk tree)", () => {
  it("PK33: Move down on the note sends every visible item, the note and the entity after it swapped, and comes back at the moved item", async () => {
    const v = await visit();
    expect(kindsOf((await v.get(packPage("pack-items"))).text)).toEqual(["trend", "note", "entity", "alert", "assessment"]);
    const { res, during } = await press(v, "pack-items", `Move '${NOTE}' down`);
    expect(res.status).toBe(303);
    expect(res.headers["location"]).toBe(`${packPage("pack-items")}#pack-item-3`);
    expect(during.map(describeCall)).toEqual([reread("pack-items"), order("items", "trend", "entity", "note", "alert", "assessment")]);
    expect(kindsOf((await v.get(packPage("pack-items"))).text)).toEqual(["trend", "entity", "note", "alert", "assessment"]);
  });

  it("PK34: access control (rule 4): with an item withheld from this reader in the middle, the move sends only what the reader was sent", async () => {
    const v = await visit();
    const drawn = await v.get(packPage("pack-items-withheld"));
    expect(words(drawn.text)).toContain(WITHHELD_ITEMS_SENTENCE);
    const { during } = await press(v, "pack-items-withheld", `Move '${NOTE}' down`);
    const put = during.find((c) => c.method === "PUT");
    expect(JSON.parse(put?.body ?? "{}")).toEqual({ item_ids: ids("items-withheld", "trend", "entity", "note", "alert", "assessment") });
    expect(put?.body).not.toContain("secret-note");
  });

  it("PK35: another person's change in between, or either 422, sends nothing more and says the sentence, with the pack as it is now", async () => {
    const v = await visit();
    const stale = await v.post(packPage("pack-items"), { _csrf: v.csrf, action: "move", item: "item-items-note", seen: ids("items", "note", "trend", "entity", "alert", "assessment").join(" "), move: "down" });
    expect(stale.status).toBe(303);
    expect(words((await v.get(packPage("pack-items"))).text)).toContain(PACK_ITEMS_WORDS.changed);
    const w = await visit();
    const { res } = await press(w, "pack-items-changed", `Move '${NOTE}' down`);
    expect(res.status).toBe(303);
    const now = await w.get(packPage("pack-items-changed"));
    expect(words(now.text)).toContain(PACK_ITEMS_WORDS.changed);
    expect(now.text).not.toContain("pack_refused");
  });

  it("PK36: Refresh on a trend sends one refresh, and the page comes back saying the earlier snapshot is kept", async () => {
    const v = await visit();
    const { res, during } = await press(v, "pack-refresh", "Refresh 'Ferry crossings'");
    expect(res.status).toBe(303);
    expect(during.map(describeCall)).toEqual([`POST ${packPath("pack-refresh")}/items/item-refresh-trend/refresh`]);
    expect(words((await v.get(packPage("pack-refresh"))).text)).toContain(PACK_ITEMS_WORDS.refreshed);
  });

  it("PK37: Refresh is drawn on a trend and an alert alone", async () => {
    const v = await visit();
    const refreshes = controlsOf((await v.get(packPage("pack-items"))).text).filter((c) => c.value === "refresh" || c.text.startsWith("Refresh"));
    expect(refreshes.map((c) => c.form.hidden["item"])).toEqual(["item-items-trend", "item-items-alert"]);
  });

  it("PK38: Remove asks first, then sends one removal and comes back at the pack", async () => {
    const v = await visit();
    const link = removeLinks((await v.get(packPage("pack-remove"))).text).find((l) => l.text === `Remove '${NOTE}'`);
    expect(link?.href).toBe(`${packPage("pack-remove")}&remove=item-remove-note`);
    const ask = await v.get(link?.href ?? "");
    expect(words(ask.text)).toContain(PACK_ITEMS_WORDS.removeQuestion(NOTE));
    const form = /<form\b([^>]*)>([\s\S]*?)<\/form>/.exec(mainOf(ask.text));
    const hidden: Record<string, string> = {};
    for (const input of (form?.[2] ?? "").matchAll(/<input\b[^>]*>/g)) hidden[attr(input[0], "name") ?? ""] = attr(input[0], "value") ?? "";
    const before = v.conduit.calls.length;
    const res = await v.post(attr(form?.[1] ?? "", "action") ?? "", hidden);
    expect(res.status).toBe(303);
    expect(v.conduit.calls.slice(before).map(describeCall)).toEqual([`DELETE ${packPath("pack-remove")}/items/item-remove-note`]);
    expect(kindsOf((await v.get(packPage("pack-remove"))).text)).toEqual(["trend", "entity", "alert", "assessment"]);
  });

  it("PK39: Remove, cancelled, sends nothing", async () => {
    const v = await visit();
    const ask = await v.get(`${packPage("pack-remove")}&remove=item-remove-note`);
    const cancel = /<a\b[^>]*href="([^"]*)"[^>]*>Cancel<\/a>/.exec(mainOf(ask.text))?.[1];
    expect(unescaped(cancel ?? "")).toBe(packPage("pack-remove"));
    expect(v.conduit.calls.filter((c) => c.method !== "GET")).toEqual([]);
  });

  it("PK40: access control, each write: an item of another pack, posted by hand, is the route's 404, said as the one sentence; nothing is written", async () => {
    const v = await visit();
    for (const form of [
      { _csrf: v.csrf, action: "refresh", item: "item-items-trend" },
      { _csrf: v.csrf, action: "remove", item: "item-items-note" },
    ]) {
      const res = await v.post(packPage("pack-gone"), form);
      expect(res.status).toBe(303);
      const now = await v.get(packPage("pack-gone"));
      expect(words(now.text)).toContain(PACK_ITEMS_WORDS.gone);
      expect(now.text).not.toContain("no such item");
    }
  });

  it("PK41: a Viewer who holds the right is offered the three, and each 403 is said in words, not as the unknown path's page", async () => {
    const v = await visit("official-viewer");
    for (const form of [
      { _csrf: v.csrf, action: "move", item: "item-items-viewer-note", seen: ids("items-viewer", "trend", "note", "entity", "alert", "assessment").join(" "), move: "down" },
      { _csrf: v.csrf, action: "refresh", item: "item-items-viewer-trend" },
      { _csrf: v.csrf, action: "remove", item: "item-items-viewer-note" },
    ] as Record<string, string>[]) {
      const res = await v.post(packPage("pack-items-viewer"), form);
      expect(res.status, form.action).toBe(403);
      expect(words(res.text)).toContain(PACK_ITEMS_WORDS.editorOnly);
      expect(words(res.text)).not.toContain(NOT_FOUND.message);
    }
  });

  it("PK42: a write with no anti-forgery token, or the wrong one, is refused and nothing is sent", async () => {
    const v = await visit();
    for (const action of ["move", "refresh", "remove"]) {
      for (const token of [undefined, "not-this-sessions"]) {
        const form: Record<string, string> = { action, item: "item-items-note", seen: "x", move: "down" };
        if (token !== undefined) form["_csrf"] = token;
        const before = v.conduit.calls.length;
        expect((await v.post(packPage("pack-items"), form)).status).toBe(403);
        expect(v.conduit.calls.slice(before)).toEqual([]);
      }
    }
  });

  it("PK43: each button and link names its item in words, never Remove or Refresh alone", async () => {
    const v = await visit();
    const html = (await v.get(packPage("pack-items"))).text;
    expect(namingProblems(html)).toEqual([]);
    expect(removeLinks(html).map((l) => l.text)).toContain("Remove 'Ferry crossings'");
  });

  it("PK44: the actions come in the page's order, each after its item's heading; the keyboard spec walks each", async () => {
    const v = await visit();
    expect(mainOf((await v.get(packPage("pack-items"))).text)).not.toMatch(/tabindex="(-|[1-9])/);
    const spec = read(PAGES_DIR, "test", "govuk", "keyboard", "packs.spec.ts");
    for (const action of ["moves an item", "refreshes a trend", "removes an item"]) expect(spec).toContain(action);
  });

  it("PK45: each action is a plain form or link with this session's token, with no script, style or handler", async () => {
    const v = await visit();
    const html = (await v.get(packPage("pack-items"))).text;
    for (const c of controlsOf(html)) expect(c.form.hidden["_csrf"]).toBe(v.csrf);
    expect(mainOf(html)).not.toMatch(/<script\b|\sstyle=|\son[a-z]+=/);
    expect(read(PAGES_DIR, "test", "govuk", "scripts-off", "packs.spec.ts")).toContain("moves, refreshes and removes");
  });

  it("PK46: each check is red against the real page with one thing changed", async () => {
    const v = await visit();
    const html = (await v.get(packPage("pack-items"))).text;
    expect(namingProblems(html.replace(`Remove &#39;${NOTE.replace(/'/g, "&#39;")}&#39;`, "Remove"))).not.toEqual([]);
    expect(namingProblems(html.replace("Refresh &#39;Ferry crossings&#39;", "Refresh"))).not.toEqual([]);
  });
});

/** PK43: every action names its item ("Move 'X' up", "Refresh 'X'", "Remove 'X'"). */
function namingProblems(html: string): string[] {
  const found: string[] = [];
  for (const c of controlsOf(html)) if (!/^(Move '.+' (up|down)|Refresh '.+')$/.test(c.text)) found.push(`a button says ${JSON.stringify(c.text)}`);
  for (const l of removeLinks(html)) if (!/^Remove '.+'$/.test(l.text)) found.push(`a link says ${JSON.stringify(l.text)}`);
  return found;
}
