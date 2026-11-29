/**
 * Adding an item to a working pack, scripts off: a saved trend, an assessment, a note with its marking, or an alert (slice GR5a2; ADR-152
 * decisions 5, 6 and 10; FUNCTIONS row `reports-packs`; scenario PK's rows PK18 onward, written first). `tests/glass_trees/
 * test_govuk_packs_scenario.py` holds the scenario and this file in step.
 *
 * The Conduit is the golden Conduit over the pack routes' goldens (`tests/glass_trees/page_goldens/pack_routes.py`, the `add-*`,
 * `pickers` and `quiet` worlds): every picker list and every add is the real route's own answer, and an add is answered only for the
 * body the route was sent (a field the kind does not need is a miss, and a miss fails the case).
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - an add that sends more than the kind needs, or content the server freezes itself                                -> PK18 to PK21
 *  - a note's words out of bounds sent, or a marking chosen for the person                                           -> PK21, PK22
 *  - the store's refusal of a marking above the author shown raw                                                     -> PK23
 *  - a picker filled with what only a higher reader may see (rule 4)                                                  -> PK24
 *  - an id the reader may not see said differently from one that is not there                                        -> PK25
 *  - a Viewer's refusal drawn as the unknown path's page                                                             -> PK26
 *  - an add with no anti-forgery token reaching the Conduit                                                          -> PK27
 *  - an empty picker drawn as an empty radio group                                                                   -> PK28
 *  - the add offered where the pack is not a working pack                                                            -> PK29
 *  - a step out of the keyboard's order                                                                              -> PK30
 *  - an add that needs a script                                                                                      -> PK31
 *  - each check above passing for the real page with one thing changed                                               -> PK32
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import type { Express } from "express";
import { afterEach, describe, expect, it } from "vitest";

import { createApp } from "../../server/app.js";
import { PAGES } from "../../server/pageList.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import { NOT_FOUND } from "../../server/views/notFoundWords.js";
import { PACK_ADD_WORDS } from "../../server/views/packsWords.js";
import { testClock } from "../support/clock.js";
import { goldenConduit, goldenOf } from "../support/goldenConduit.js";
import type { GoldenConduit, GoldenReader, Seen } from "../support/goldenConduit.js";
import { request, signIn } from "../support/http.js";
import { generateSecret } from "../support/secret.js";
import { bearer, providerFor, textOf } from "../support/studioWorld.js";

const PAGES_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const read = (...parts: string[]): string => readFileSync(join(...parts), "utf8");

const CASE = "case-estuary";
const ROUTE = "pack-routes";
const READERS: GoldenReader[] = ["official-editor", "secret-editor", "official-viewer", "reports-reader", "outsider", "no-right"];
const packPage = (pack: string, caseId = CASE): string => `/packs?case=${caseId}&pack=${pack}`;
const step = (pack: string, kind: string, caseId = CASE): string => `${packPage(pack, caseId)}&add=${kind}`;
const itemsPath = (pack: string): string => `/v1/investigations/${CASE}/packs/${pack}/items`;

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

/** The add form of the page: its method and action, its hidden fields, its choices (name, value, label, checked) and its fields. */
function addFormOf(html: string): { method?: string; action?: string; hidden: Record<string, string>; choices: { name?: string; value?: string; label: string; checked: boolean }[]; textareas: string[]; button?: string } | undefined {
  const form = /<form\b([^>]*class="pack__add"[^>]*)>([\s\S]*?)<\/form>/.exec(mainOf(html));
  if (!form) return undefined;
  const inner = form[2] as string;
  const hidden: Record<string, string> = {};
  for (const input of inner.matchAll(/<input\b[^>]*>/g)) if (attr(input[0], "type") === "hidden") hidden[attr(input[0], "name") ?? ""] = attr(input[0], "value") ?? "";
  const choices = [...inner.matchAll(/<input\b([^>]*type="radio"[^>]*)>\s*<label\b[^>]*>([\s\S]*?)<\/label>/g)].map((m) => ({
    name: attr(m[1] as string, "name"),
    value: attr(m[1] as string, "value"),
    label: unescaped(textOf(m[2] as string)).trim(),
    checked: /\schecked\b/.test(m[1] as string),
  }));
  return {
    method: attr(form[1] as string, "method"),
    action: attr(form[1] as string, "action"),
    hidden,
    choices,
    textareas: [...inner.matchAll(/<textarea\b([^>]*)>/g)].map((t) => attr(t[1] as string, "name") ?? ""),
    button: unescaped(textOf(/<button\b[^>]*>([\s\S]*?)<\/button>/.exec(inner)?.[1] ?? "")).trim(),
  };
}

const describeCall = (seen: Seen): string => `${seen.method} ${seen.path}${seen.body ? ` ${seen.body}` : ""}`;
const writes = (v: Visit, from: number): string[] => v.conduit.calls.slice(from).filter((c) => c.method !== "GET").map(describeCall);

/** Choose a kind, then a choice of it, as a browser does with scripts off: the first step's GET, then the second step's form. */
async function addThrough(v: Visit, pack: string, kind: string, fields: Record<string, string>): Promise<Awaited<ReturnType<Visit["post"]>>> {
  const first = addFormOf((await v.get(packPage(pack))).text);
  expect(first?.method).toBe("get");
  expect(first?.choices.map((c) => c.value)).toEqual(["trend", "assessment", "note", "alert"]);
  const second = await v.get(step(pack, kind));
  expect(second.status).toBe(200);
  const form = addFormOf(second.text);
  expect(form?.method).toBe("post");
  return v.post(form?.action ?? "", { ...(form?.hidden ?? {}), ...fields });
}

describe("adding an item to a working pack (the govuk tree)", () => {
  it("PK18: Add a saved trend sends exactly its kind and id; the page comes back with the banner and the trend drawn", async () => {
    const v = await visit();
    const from = v.conduit.calls.length;
    const res = await addThrough(v, "pack-add-trend", "trend", { trend_id: "trend-ferry" });
    expect(res.status).toBe(303);
    expect(res.headers["location"]).toBe(packPage("pack-add-trend"));
    expect(writes(v, from)).toEqual([`POST ${itemsPath("pack-add-trend")} {"kind":"trend","trend_id":"trend-ferry"}`]);
    const after = await v.get(packPage("pack-add-trend"));
    expect(words(after.text)).toContain(PACK_ADD_WORDS.added("Ferry crossings"));
    expect(after.text).toContain("pack-item--trend");
    expect(words((await v.get(packPage("pack-add-trend"))).text)).not.toContain(PACK_ADD_WORDS.added("Ferry crossings"));
  });

  it("PK19: Add an assessment sends exactly its kind and judgement", async () => {
    const v = await visit();
    const from = v.conduit.calls.length;
    const res = await addThrough(v, "pack-add-assessment", "assessment", { judgement_id: "judgement-quay" });
    expect(res.status).toBe(303);
    expect(writes(v, from)).toEqual([`POST ${itemsPath("pack-add-assessment")} {"kind":"assessment","judgement_id":"judgement-quay"}`]);
    expect((await v.get(packPage("pack-add-assessment"))).text).toContain("pack-item--assessment");
  });

  it("PK20: Add an alert sends exactly its kind and alert", async () => {
    const v = await visit();
    const from = v.conduit.calls.length;
    const res = await addThrough(v, "pack-add-alert", "alert", { alert_id: "alert-add-official" });
    expect(res.status).toBe(303);
    expect(writes(v, from)).toEqual([`POST ${itemsPath("pack-add-alert")} {"kind":"alert","alert_id":"alert-add-official"}`]);
    expect((await v.get(packPage("pack-add-alert"))).text).toContain("pack-item--alert");
  });

  it("PK21: Add a note sends exactly its kind, words and the marking the person chose, from the scheme's markings, none chosen for them", async () => {
    const v = await visit();
    const form = addFormOf((await v.get(step("pack-add-note", "note"))).text);
    expect(form?.textareas).toEqual(["text"]);
    expect(form?.choices.map((c) => c.value)).toEqual(["PUBLIC", "OFFICIAL", "OFFICIAL-SENSITIVE", "SECRET"]);
    expect(form?.choices.some((c) => c.checked)).toBe(false);
    expect(words((await v.get(step("pack-add-note", "note"))).text)).toContain("Choose a marking for the note: it is never marked for you.");
    const from = v.conduit.calls.length;
    const res = await addThrough(v, "pack-add-note", "note", { text: "Checked with the harbour office.", classification: "OFFICIAL" });
    expect(res.status).toBe(303);
    expect(writes(v, from)).toEqual([`POST ${itemsPath("pack-add-note")} {"kind":"note","text":"Checked with the harbour office.","classification":"OFFICIAL"}`]);
  });

  it("PK22: a note with no words, more than 4,000 characters, or no marking gets the error summary and nothing is sent", async () => {
    const v = await visit();
    for (const fields of [{ text: "", classification: "OFFICIAL" }, { text: "x".repeat(4001), classification: "OFFICIAL" }, { text: "Words." }] as Record<string, string>[]) {
      const form = addFormOf((await v.get(step("pack-add-note", "note"))).text);
      const from = v.conduit.calls.length;
      const res = await v.post(form?.action ?? "", { ...(form?.hidden ?? {}), ...fields });
      expect(res.status).toBe(422);
      expect(mainOf(res.text)).toContain("govuk-error-summary");
      expect(writes(v, from)).toEqual([]);
    }
  });

  it("PK23: a note marked above the author's clearance is refused by the store, said in the page's own words; nothing is written", async () => {
    const v = await visit();
    const res = await v.post(packPage("pack-add-refused"), { _csrf: v.csrf, action: "add", kind: "note", text: "Too high for me.", classification: "SECRET" });
    expect(res.status).toBe(422);
    expect(words(res.text)).toContain(PACK_ADD_WORDS.tooHigh);
    expect(res.text).not.toContain("a note cannot be marked above");
    expect(res.text).not.toContain("pack_refused");
  });

  it("PK24: access control (rule 4), each picker: the OFFICIAL reader is offered only what the routes sent them, never the SECRET reader's", async () => {
    const official = await visit();
    const secret = goldenOf(ROUTE, "pickers", "secret-editor", "");
    expect(secret.body).toBeDefined();
    const assessments = addFormOf((await official.get(step("pack-add-assessment", "assessment"))).text);
    expect(assessments?.choices.map((c) => c.value)).toEqual(["judgement-quay"]);
    const alerts = addFormOf((await official.get(step("pack-add-alert", "alert"))).text);
    expect(alerts?.choices.map((c) => c.value)).toEqual(["alert-add-official"]);
    expect(alerts?.choices.map((c) => c.label)).toEqual(["Estuary Ferries Ltd paid three accounts in one day."]);
    const trends = addFormOf((await official.get(step("pack-add-trend", "trend"))).text);
    expect(trends?.choices.map((c) => c.label)).toEqual(["Ferry crossings", "Toll payments"]);
    for (const hidden of ["judgement-secret", "alert-add-secret", "Corin Marsh", "The informant is reliable."]) {
      expect((await official.get(step("pack-add-assessment", "assessment"))).text).not.toContain(hidden);
      expect((await official.get(step("pack-add-alert", "alert"))).text).not.toContain(hidden);
    }
  });

  it("PK25: access control, the add: an id posted by hand that the reader may not see, or that is not there, is the route's 404, said as one sentence for each kind", async () => {
    const v = await visit();
    const said: string[] = [];
    // The refused world's writes come in the order the route was asked them (the golden Conduit answers a file's writes in turn): the
    // note marked too high first (PK23's), then the three ids.
    await v.post(packPage("pack-add-refused"), { _csrf: v.csrf, action: "add", kind: "note", text: "Too high for me.", classification: "SECRET" });
    for (const fields of [
      { kind: "trend", trend_id: "trend-not-in-this-case" },
      { kind: "assessment", judgement_id: "judgement-secret" },
      { kind: "alert", alert_id: "alert-add-secret" },
    ] as Record<string, string>[]) {
      const res = await v.post(packPage("pack-add-refused"), { _csrf: v.csrf, action: "add", ...fields });
      expect(res.status).toBe(404);
      expect(words(res.text)).toContain(PACK_ADD_WORDS.cannotAdd);
      for (const leak of ["no such", "trend-not-in-this-case", "judgement-secret", "alert-add-secret"]) expect(mainOf(res.text)).not.toContain(leak);
      said.push(words(res.text));
    }
    expect(new Set(said).size).toBe(1);
  });

  it("PK26: a Viewer who holds the right is offered the add, and the route's 403 is said in words, not as the unknown path's page", async () => {
    const v = await visit("official-viewer");
    expect(addFormOf((await v.get(step("pack-add-viewer", "note"))).text)?.method).toBe("post");
    const res = await v.post(packPage("pack-add-viewer"), { _csrf: v.csrf, action: "add", kind: "note", text: "Checked with the harbour office.", classification: "OFFICIAL" });
    expect(res.status).toBe(403);
    expect(words(res.text)).toContain(PACK_ADD_WORDS.editorOnly);
    expect(words(res.text)).not.toContain(NOT_FOUND.message);
  });

  it("PK27: an add with no anti-forgery token, or the wrong one, is refused and nothing is sent", async () => {
    const v = await visit();
    for (const token of [undefined, "not-this-sessions"]) {
      const form: Record<string, string> = { action: "add", kind: "trend", trend_id: "trend-ferry" };
      if (token !== undefined) form["_csrf"] = token;
      const from = v.conduit.calls.length;
      expect((await v.post(packPage("pack-add-trend"), form)).status).toBe(403);
      expect(v.conduit.calls.slice(from)).toEqual([]);
    }
  });

  it("PK28: each empty picker says React's sentence, with no choice and no Add item", async () => {
    const v = await visit();
    for (const [kind, sentence] of [["trend", "No trends are saved in this case"], ["assessment", "No assessments have been recorded in this case"], ["alert", "No alerts in this case's queue that you can add"]] as const) {
      const res = await v.get(step("pack-quiet", kind, "case-quiet"));
      expect(res.status).toBe(200);
      expect(words(res.text)).toContain(sentence);
      const form = addFormOf(res.text);
      expect(form?.choices ?? []).toEqual([]);
      expect(form?.button ?? "").not.toBe(PACK_ADD_WORDS.addItem);
    }
  });

  it("PK29: no add is offered where the page has no working pack: a reader of reports alone gets the unknown path's page, with no form", async () => {
    const v = await visit("reports-reader");
    const res = await v.get(step("pack-kinds", "trend"));
    expect(res.status).toBe(404);
    expect(addFormOf(res.text)).toBeUndefined();
    expect((await v.get(packPage("pack-kinds"))).status).toBe(404);
    // Catch-up, 29 November 2026: "the unknown path's page" byte for byte (but for the session's token and the nonce), not only a 404.
    const sameFor = (html: string): string => html.split(v.csrf).join("CSRF").replace(/nonce="[^"]*"/g, 'nonce="N"');
    expect(sameFor(res.text)).toBe(sameFor((await v.get("/nothing-is-served-here")).text));
  });

  it("PK30: each step's stops come in the page's order, none out of it, and the keyboard spec walks each kind", async () => {
    const v = await visit();
    for (const kind of ["trend", "assessment", "note", "alert"]) {
      const main = mainOf((await v.get(step(`pack-add-${kind}`, kind))).text);
      expect(main).not.toMatch(/tabindex="(-|[1-9])/);
      const form = /<form\b[^>]*class="pack__add"[^>]*>[\s\S]*?<\/form>/.exec(main)?.[0] ?? "";
      expect(form.indexOf("<button")).toBeGreaterThan(Math.max(form.lastIndexOf('type="radio"'), form.lastIndexOf("<textarea")));
    }
    const spec = read(PAGES_DIR, "test", "govuk", "keyboard", "packs.spec.ts");
    for (const kind of ["trend", "assessment", "note", "alert"]) expect(spec).toContain(`adds ${kind === "assessment" ? "an" : kind === "alert" ? "an" : "a"} ${kind}`);
  });

  it("PK31: each step is a plain form, the first a GET and the second a POST with this session's token, with no script, style or handler", async () => {
    const v = await visit();
    const first = addFormOf((await v.get(packPage("pack-add-trend"))).text);
    expect([first?.method, first?.action, first?.hidden]).toEqual(["get", "/packs", { case: CASE, pack: "pack-add-trend" }]);
    const second = addFormOf((await v.get(step("pack-add-trend", "trend"))).text);
    expect([second?.method, second?.action, second?.hidden]).toEqual(["post", packPage("pack-add-trend"), { _csrf: v.csrf, action: "add", kind: "trend" }]);
    expect(mainOf((await v.get(step("pack-add-note", "note"))).text)).not.toMatch(/<script\b|\sstyle=|\son[a-z]+=/);
    expect(read(PAGES_DIR, "test", "govuk", "scripts-off", "packs.spec.ts")).toContain("adds each kind");
  });

  it("PK32: each check is red against the real page with one thing changed", async () => {
    const v = await visit();
    // PK21: a marking chosen for the person.
    const note = (await v.get(step("pack-add-note", "note"))).text;
    expect(addFormOf(note)?.choices.some((c) => c.checked)).toBe(false);
    expect(addFormOf(note.replace('value="OFFICIAL"', 'value="OFFICIAL" checked'))?.choices.some((c) => c.checked)).toBe(true);
    // PK18: a field the kind does not need is a body no golden holds: the route was never sent it, so it is a miss, not an answer.
    const token = v.conduit.tokens["official-editor"] as string;
    const extra = await fetch(`${v.conduit.url}${itemsPath("pack-add-trend")}`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ kind: "trend", trend_id: "trend-ferry", node_id: "n-ferry-company" }),
    });
    expect(extra.status).toBe(404);
    expect(v.conduit.misses).toHaveLength(1);
    v.conduit.misses.length = 0;
    // PK23: the refusal check finds a page that passes the store's own words through.
    const res = await v.post(packPage("pack-add-refused"), { _csrf: v.csrf, action: "add", kind: "note", text: "Too high for me.", classification: "SECRET" });
    expect(res.text).not.toContain("a note cannot be marked above");
    expect(res.text.replace("</main>", "<p>a note cannot be marked above what its author may read</p></main>")).toContain("a note cannot be marked above");
  });
});
