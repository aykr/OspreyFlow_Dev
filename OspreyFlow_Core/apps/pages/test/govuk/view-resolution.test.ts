// Two items of a saved view linked as the same, or marked as not the same, with scripts off (slice GG2h3; scenario GV42 to GV47): the
// saved view page's two forms and the page service's own POST, which sends the route as the person and answers 303 back to the view.
// Against the real app, the saved view fixture (`savedViewConduit.ts`) and, in front of it, the reads a form is offered on (the person's
// rights and their case list, as the real routes answer them) and the manual fixture (`manualResolutionConduit.ts`, its bodies the real
// routes'). Synthetic throughout (rule 9): a supplier's contacts.
import { FRAME_READ } from "../support/frameRead.js";
import { createServer, request as forward } from "node:http";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";

import { afterEach, describe, expect, it } from "vitest";

import { createApp } from "../../server/app.js";
import { PAGES } from "../../server/pageList.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import { testClock } from "../support/clock.js";
import { cookieFrom, csrfFromPage, request } from "../support/http.js";
import { noSessionEvents } from "../support/noSessionEvents.js";
import { generateSecret } from "../support/secret.js";
import { bearer, providerFor, textOf } from "../support/studioWorld.js";
import { isManualPath, manualFixture } from "./manualResolutionConduit.js";
import type { ManualWrite } from "./manualResolutionConduit.js";
import { savedViewConduit } from "./savedViewConduit.js";
import type { Item, SavedViewConduit } from "./savedViewConduit.js";

const UNIT = "unit-suppliers";
const CASE = "c-suppliers";
const VIEW = "v-contacts";
const READER = "acct-alex";
/** Ids no word could hold by chance. */
const ID = "itm-8f1c-";
const ITEMS: Item[] = [
  { id: `${ID}dana`, type: "Person", properties: { name: "Dana Whitlock" }, marking: "OFFICIAL" },
  { id: `${ID}dw`, type: "Person", properties: { name: "D. Whitlock" }, marking: "OFFICIAL" },
  { id: `${ID}north`, type: "Organisation", properties: { name: "Northgate Supplies" }, marking: "OFFICIAL" },
];
/** An item of the case that is not in the view. */
const ELSEWHERE: Item = { id: `${ID}else`, type: "Person", properties: { name: "Dara Whitley" }, marking: "OFFICIAL" };
const PATH = `/cases/views?case=${CASE}&view=${VIEW}`;
const RESOLVE = "/cases/views";
const REASON = "Same passport number (synthetic)";

interface World {
  app: ReturnType<typeof createApp>;
  conduit: SavedViewConduit;
  manual: ManualWrite[];
  reads: string[];
  cookie: string;
  csrf: string;
}
const stops: (() => Promise<void>)[] = [];
afterEach(async () => {
  while (stops.length > 0) await stops.pop()?.();
});

async function worldOf(who: { level: "viewer" | "editor"; rights: string[] } = { level: "editor", rights: ["investigate", "resolve_entities"] }): Promise<World> {
  const token = bearer();
  const conduit = await savedViewConduit({
    readers: [{ token, id: READER, unit: UNIT, cases: [CASE], clearance: "OFFICIAL" }],
    cases: [{ id: CASE, owning_unit: UNIT }],
    views: [{ id: VIEW, case_id: CASE, name: "The supplier's contacts", created_by: READER, created_at: "2026-11-20T09:00:00Z", shared: false, items: ITEMS.map((i) => i.id), layout: {} }],
    items: [...ITEMS, ELSEWHERE],
    links: [],
  });
  const reads: string[] = [];
  const manual = manualFixture({ caseId: CASE, readers: [{ token, level: who.level, rights: who.rights }], items: () => [...ITEMS, ELSEWHERE].map((i) => i.id) });
  // In front of the saved view fixture: the person's rights and their case list, as the real routes answer them (`GET /v1/me/rights`'s
  // `rights`, a case list's `id` and `level`), and the manual routes.
  const front: Server = createServer((req, res) => {
    const path = (req.url ?? "").split("?")[0] ?? "";
    const known = req.headers["authorization"] === `Bearer ${token}`;
    const json = (status: number, body: unknown): void => {
      res.writeHead(status, { "Content-Type": "application/json" });
      res.end(JSON.stringify(body));
    };
    if (path === "/v1/me/rights" || path === "/v1/investigations") {
      reads.push(`${req.method} ${path}`);
      if (!known) return json(401, { detail: "Not authenticated" });
      return path === "/v1/me/rights" ? json(200, { rights: who.rights }) : json(200, [{ id: CASE, name: "Supplier contacts", level: who.level, owning_unit: UNIT }]);
    }
    if (isManualPath(decodeURIComponent(path))) {
      const chunks: Buffer[] = [];
      req.on("data", (c: Buffer) => chunks.push(c));
      req.on("end", () => manual.handle(req, res, Buffer.concat(chunks).toString("utf8")));
      return;
    }
    const target = new URL(conduit.url);
    const onward = forward({ host: target.hostname, port: target.port, path: req.url, method: req.method, headers: req.headers }, (answer) => {
      res.writeHead(answer.statusCode ?? 502, answer.headers);
      answer.pipe(res);
    });
    req.pipe(onward);
  });
  await new Promise<void>((resolve) => front.listen(0, "127.0.0.1", resolve));
  stops.push(async () => {
    await new Promise<void>((resolve) => front.close(() => resolve()));
    await conduit.stop();
  });
  const app = createApp({
    store: new MemorySessionStore({ clock: testClock() }),
    identityProvider: providerFor(token),
    sessionSecret: generateSecret(48),
    pages: PAGES,
    tree: "govuk",
    sessionEvents: noSessionEvents,
    forward: { conduitUrl: `http://127.0.0.1:${(front.address() as AddressInfo).port}`, bodyMaxBytes: 4096, uploadMaxBytes: 1024, upstreamTimeoutSeconds: 2 },
  });
  const signed = await request(app).get("/session/sign-in");
  const cookie = cookieFrom(signed);
  const home = await request(app).get("/").set("Cookie", cookie);
  conduit.calls.splice(0);
  reads.splice(0);
  return { app, conduit, manual: manual.calls, reads, cookie, csrf: csrfFromPage(home.text) };
}

const page = (w: World) => request(w.app).get(PATH).set("Cookie", w.cookie);
function post(w: World, fields: [string, string][], withToken = true) {
  return request(w.app).post(RESOLVE).set("Cookie", w.cookie).type("form").send(new URLSearchParams([...(withToken ? [["_csrf", w.csrf] as [string, string]] : []), ...fields]).toString());
}
const form = (kind: string, a: string, b: string, reason: string): [string, string][] => [["case", CASE], ["view", VIEW], ["kind", kind], ["node_a", a], ["node_b", b], ["reason", reason]];
const unescape = (s: string): string => s.replace(/&amp;/g, "&").replace(/&#39;/g, "'").replace(/&quot;/g, '"');
const mainOf = (html: string): string => /<main\b[^>]*>([\s\S]*?)<\/main>/.exec(html)?.[1] ?? "";
const mainText = (html: string): string => unescape(textOf(mainOf(html)));
/** Each select's options: its label, then each option's value and text. */
function selects(html: string): { id: string; options: [string, string][] }[] {
  return [...mainOf(html).matchAll(/<select\b[^>]*id="(resolve-[^"]+)"[^>]*>([\s\S]*?)<\/select>/g)].map(([, id, body]) => ({
    id: id as string,
    options: [...(body as string).matchAll(/<option value="([^"]*)"[^>]*>([^<]*)<\/option>/g)].map(([, v, t]) => [v as string, unescape(t as string)] as [string, string]),
  }));
}

describe("a saved view's Not the same, scripts off (GG2h3; Link as the same moved to the board, FC8 part 2)", () => {
  it("GV42: to a holder of resolve_entities at Editor, Not the same alone, choosing two of the view's own items by name; Link as the same is the board's (FC8 part 2); the rights and the case list read once each", async () => {
    const w = await worldOf();
    const res = await page(w);
    expect(res.status).toBe(200);
    const text = mainText(res.text);
    expect(text).not.toContain("Link two items as the same");
    expect(text).toContain("Mark two items as not the same");
    const found = selects(res.text);
    expect(found.map((s) => s.id)).toEqual(["resolve-split-a", "resolve-split-b"]);
    for (const s of found) expect(s.options).toEqual(ITEMS.map((i) => [i.id, String(i.properties["name"])]));
    // Never an item that is not the view's (Dara Whitley is the case's, not the view's).
    expect(text).not.toContain("Dara Whitley");
    expect(w.reads).toEqual(["GET /v1/me/rights", "GET /v1/investigations", FRAME_READ]);
    expect(res.text).toContain(`name="_csrf" value="${w.csrf}"`);
    expect(res.text).toContain(`action="${RESOLVE}"`);
  });

  it("GV43: a split sent: one POST of exactly the pair and the trimmed reason, as the person; 303 to the view, which says it once", async () => {
    const w = await worldOf();
    const split = await post(w, form("split", `${ID}dana`, `${ID}north`, "  Different firms (synthetic) "));
    expect(split.status).toBe(303);
    expect(split.headers["location"]).toBe(PATH);
    expect(w.manual.map((c) => [c.route, c.body, c.status])).toEqual([["split", { node_a: `${ID}dana`, node_b: `${ID}north`, reason: "Different firms (synthetic)" }, 200]]);
    expect(mainText((await page(w)).text)).toContain("Marked Dana Whitlock and Northgate Supplies as not the same.");
    expect(mainText((await page(w)).text)).not.toContain("Marked Dana Whitlock");
  });

  it("GV44: the same item twice, no reason and a reason past 1,000 characters are said on the view, and nothing is sent", async () => {
    const w = await worldOf();
    for (const [fields, says] of [
      [form("split", `${ID}dana`, `${ID}dana`, REASON), "Choose two different items. Nothing was sent."],
      [form("split", `${ID}dana`, `${ID}dw`, ""), "Say why before marking them as not the same. Nothing was sent."],
      [form("split", `${ID}dana`, `${ID}dw`, "x".repeat(1001)), "Say why in 1,000 characters or fewer. Nothing was sent."],
    ] as const) {
      const res = await post(w, [...fields]);
      expect(res.status).toBe(303);
      const shown = await page(w);
      expect(mainText(shown.text)).toContain(says);
      expect(shown.text).toMatch(/class="govuk-error-summary" role="alert"/);
    }
    expect(w.manual).toEqual([]);
  });

  it("GV45: an item not in the view, a field the form does not make, a kind it does not offer (Link as the same, the board's since FC8 part 2, among them), or no anti-forgery token: nothing is sent", async () => {
    const w = await worldOf();
    const notFound = [
      form("split", `${ID}dana`, `${ID}else`, REASON),
      [...form("split", `${ID}dana`, `${ID}dw`, REASON), ["extra", "1"]] as [string, string][],
      form("merge", `${ID}dana`, `${ID}dw`, REASON),
      form("link", `${ID}dana`, `${ID}dw`, REASON),
      form("split", `${ID}dana`, `${ID}dw`, REASON).map(([k, v]) => [k, k === "view" ? "v-other" : v] as [string, string]),
    ];
    for (const fields of notFound) {
      const res = await post(w, fields);
      expect(res.status, JSON.stringify(fields)).toBe(404);
    }
    const noToken = await post(w, form("split", `${ID}dana`, `${ID}dw`, REASON), false);
    expect(noToken.status).toBe(403);
    expect(w.manual).toEqual([]);
  });

  for (const [who, level, rights, words] of [
    ["a Viewer holding resolve_entities", "viewer", ["investigate", "resolve_entities"], "You need the right to resolve entities, at the Editor level, to do this."],
    ["an Editor without resolve_entities", "editor", ["investigate"], "You need the right to resolve entities, at the Editor level, to do this."],
  ] as const) {
    it("GV46: no form is offered, and a form posted by hand is the route's 403, said in words: " + who, async () => {
      const w = await worldOf({ level, rights: [...rights] });
      const res = await page(w);
      expect(res.status).toBe(200);
      expect(mainText(res.text)).not.toContain("Mark two items as not the same");
      expect(selects(res.text)).toEqual([]);
      const sent = await post(w, form("split", `${ID}dana`, `${ID}dw`, REASON));
      expect(sent.status).toBe(303);
      expect(w.manual.map((c) => c.status)).toEqual([403]);
      expect(mainText((await page(w)).text)).toContain(words);
      // No internal id anywhere a person reads (GG2h3's case 10): only in the choices' values, which the form does not draw for them.
      expect(mainText(res.text)).not.toContain(ID);
    });
  }

  it("GV47: the manual fixture refuses as the routes do: 401, 403 without the right, 403 below Editor, 404 another case, 422 past 1,000 characters, the same item 422, a hidden end 404; an unknown key dropped", async () => {
    const t = "t-editor";
    const calls = (reader: { level?: "viewer" | "editor"; rights: string[]; hidden?: string[] }) =>
      manualFixture({ caseId: CASE, readers: [{ token: t, ...reader }], items: () => ["a", "b", "s"], joined: () => [["a", "b"], ["a", "s"]] });
    const ask = async (fixture: ReturnType<typeof calls>, path: string, body: unknown, auth: string | null = `Bearer ${t}`): Promise<[number, unknown]> => {
      const server = createServer((req, res) => {
        const chunks: Buffer[] = [];
        req.on("data", (c: Buffer) => chunks.push(c));
        req.on("end", () => fixture.handle(req, res, Buffer.concat(chunks).toString("utf8")));
      });
      await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
      try {
        const answer = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}${path}`, { method: "POST", headers: { "Content-Type": "application/json", ...(auth ? { Authorization: auth } : {}) }, body: JSON.stringify(body) });
        return [answer.status, await answer.json()];
      } finally {
        await new Promise<void>((resolve) => server.close(() => resolve()));
      }
    };
    // The split route's refusals; the link route (C-2309: Confirm on a SAME_AS the reader sees, alone) after them.
    const link = `/v1/investigations/${CASE}/resolution/split`;
    const confirm = `/v1/investigations/${CASE}/resolution/link`;
    const pair = { node_a: "a", node_b: "b", reason: "r" };
    const editor = calls({ level: "editor", rights: ["investigate", "resolve_entities"], hidden: ["s"] });
    expect((await ask(editor, link, pair, null))[0]).toBe(401);
    expect(await ask(calls({ level: "editor", rights: ["investigate"] }), link, pair)).toEqual([403, { detail: { error: "right_required", right: "resolve_entities" } }]);
    expect(await ask(calls({ level: "viewer", rights: ["resolve_entities"] }), link, pair)).toEqual([403, { detail: "editor needed" }]);
    expect(await ask(calls({ rights: ["resolve_entities"] }), link, pair)).toEqual([404, { error: "investigation_not_found" }]);
    expect(await ask(editor, `/v1/investigations/c-other/resolution/split`, pair)).toEqual([404, { error: "investigation_not_found" }]);
    // C-2309: a joined pair is confirmed; a pair with no link, and one whose end the reader may not see, answer alike.
    expect((await ask(editor, confirm, pair))[0]).toBe(200);
    const noLink = await ask(calls({ level: "editor", rights: ["investigate", "resolve_entities"] }), confirm, { ...pair, node_a: "b", node_b: "s" });
    const hiddenLink = await ask(editor, confirm, { ...pair, node_b: "s" });
    expect(noLink[0]).toBe(422);
    expect(hiddenLink).toEqual(noLink);
    // A link naming an item not in the case: the real route's answer (its read finds no link), the world's link_not_in_case.
    expect(await ask(editor, confirm, { ...pair, node_b: "nowhere" })).toEqual(noLink);
    const long = await ask(editor, link, { ...pair, reason: "y".repeat(1001) });
    expect(long[0]).toBe(422);
    expect((long[1] as { detail: { input: string; type: string }[] }).detail[0]).toMatchObject({ type: "string_too_long", input: "y".repeat(1001) });
    expect(await ask(editor, link, { ...pair, node_b: "a" })).toEqual([422, { error: "same_node_assertion" }]);
    expect(await ask(editor, link, { ...pair, node_b: "s" })).toEqual([404, { error: "node_not_in_working_set" }]);
    expect(await ask(editor, link, { ...pair, node_b: "nowhere" })).toEqual([404, { error: "node_not_in_working_set" }]);
    expect((await ask(editor, link, { ...pair, extra: 1 }))[0]).toBe(200);
    // Every call recorded with its body, in order.
    expect(editor.calls.map((c) => c.status)).toEqual([401, 404, 200, 422, 422, 422, 422, 404, 404, 200]);
    expect(editor.calls.at(-1)?.body).toEqual({ ...pair, extra: 1 });
  });
});
