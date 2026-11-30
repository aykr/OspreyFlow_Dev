// An entity's own picture and the Icons menu on the live graph, the halves with no browser (slice GG2h1; scenario GW159): the picture
// fixture refuses as the four picture routes do (rule 15's second example), and the page's plain functions read the answers as the page
// says them. Synthetic throughout (rule 9).
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";

import { describe, expect, it } from "vitest";

import { ICON_CHOICES_KEY } from "@ospreyflow/glass-shared";

import { ICON_WORDS, choiceOfValue, iconPickersOf, iconStore, nodeImageOf } from "../../modules/graph/liveIcons.js";
import { PICTURE_WORDS, depictableTypes, depictionsOf, legalBasisOf, pictureCalls, picturesToRead, refusalSaid } from "../../modules/graph/livePictures.js";
import { CEILING_WORDS, LEVEL_TOO_LOW, LIMIT_WORDS, TYPE_WORDS, picturesFixture } from "./picturesConduit.js";
import type { PictureReader, PictureWorld } from "./picturesConduit.js";

const CASE = "c-depots";
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
const PNG_URL = `data:image/png;base64,${PNG.toString("base64")}`;

async function withFixture(readers: PictureReader[], world: PictureWorld, run: (base: string, pushed: unknown[]) => Promise<void>): Promise<ReturnType<typeof picturesFixture>> {
  const pushed: unknown[] = [];
  const fixture = picturesFixture({ caseId: CASE, readers, world, push: (frame) => pushed.push(frame) });
  const server = createServer((req, res) => fixture.handle(req, res));
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    await run(`http://127.0.0.1:${(server.address() as AddressInfo).port}`, pushed);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
  return fixture;
}

const EDITOR: PictureReader = { token: "t-editor", level: "editor", rights: ["investigate", "edit_graph"], clearance: 1 };
const VIEWER: PictureReader = { token: "t-viewer", level: "viewer", rights: ["investigate", "edit_graph"], clearance: 1 };
const NO_RIGHT: PictureReader = { token: "t-noright", level: "editor", rights: ["investigate"], clearance: 1 };
const ELSEWHERE: PictureReader = { token: "t-elsewhere", rights: ["investigate", "edit_graph"], clearance: 1 };
const put = (base: string, token: string | null, query: string, body: Buffer = PNG, caseId = CASE, headers: Record<string, string> = {}) =>
  fetch(`${base}/v1/investigations/${caseId}/nodes/pier/picture?${query}`, { method: "PUT", headers: { ...(token === null ? {} : { Authorization: `Bearer ${token}` }), "Content-Type": "application/octet-stream", ...headers }, body: new Uint8Array(body) });
const Q = "name=pier-office.png&classification=OFFICIAL&legal_basis=Synthetic%20test";

describe("GW159: the picture fixture refuses as the routes do", () => {
  it("GW159: 401, 403 right_required, 403 below Editor, 404 another case, the ceiling and a type before the body, 413 before and during", async () => {
    const world: PictureWorld = { pictures: {}, nodes: ["pier"], maxUploadBytes: 1000 };
    const fixture = await withFixture([EDITOR, VIEWER, NO_RIGHT, ELSEWHERE], world, async (base, pushed) => {
      expect((await put(base, null, Q)).status).toBe(401);
      expect((await put(base, "t-unknown", Q)).status).toBe(401);
      const noRight = await put(base, "t-noright", Q);
      expect([noRight.status, await noRight.json()]).toEqual([403, { detail: { error: "right_required", right: "edit_graph" } }]);
      const viewer = await put(base, "t-viewer", Q);
      expect([viewer.status, await viewer.json()]).toEqual([403, { detail: LEVEL_TOO_LOW }]);
      expect((await put(base, "t-elsewhere", Q)).status).toBe(404);
      expect((await put(base, "t-editor", Q, PNG, "c-other")).status).toBe(404);
      expect((await put(base, "t-editor", "name=pier-office.png&classification=OFFICIAL")).status).toBe(422);
      const svg = await put(base, "t-editor", Q.replace("pier-office.png", "pier-office.svg"));
      expect([svg.status, await svg.json()]).toEqual([415, { detail: TYPE_WORDS }]);
      const ceiling = await put(base, "t-editor", Q.replace("OFFICIAL", "TOP%20SECRET"));
      expect([ceiling.status, ((await ceiling.json()) as { detail: string }).detail]).toEqual([422, CEILING_WORDS]);
      const declared = await put(base, "t-editor", Q, Buffer.alloc(2000, 1));
      expect([declared.status, await declared.json()]).toEqual([413, { detail: LIMIT_WORDS }]);
      // A stream past the limit, with no declared length: read, then refused.
      const streamed = await fetch(`${base}/v1/investigations/${CASE}/nodes/pier/picture?${Q}`, {
        method: "PUT",
        headers: { Authorization: "Bearer t-editor" },
        body: new ReadableStream({ start(c) { c.enqueue(new Uint8Array(800)); c.enqueue(new Uint8Array(800)); c.close(); } }),
        duplex: "half",
      } as RequestInit);
      expect(streamed.status).toBe(413);
      expect(pushed).toEqual([]);
      const ok = await put(base, "t-editor", Q);
      expect(ok.status).toBe(200);
      expect(pushed).toHaveLength(1);
      // The batch read and the file, to a Viewer; a picture above the reader answers as none.
      const batch = await fetch(`${base}/v1/investigations/${CASE}/pictures`, { method: "POST", headers: { Authorization: "Bearer t-viewer", "Content-Type": "application/json" }, body: JSON.stringify({ node_ids: ["pier", "other"] }) });
      expect(((await batch.json()) as { node_id: string }[]).map((p) => p.node_id)).toEqual(["pier"]);
      world.pictures["pier"]?.push({ documentId: "content:secret", marking: 2, bytes: PNG, type: "image/png" });
      const file = await fetch(`${base}/v1/investigations/${CASE}/nodes/pier/picture`, { headers: { Authorization: "Bearer t-viewer" } });
      expect([file.status, file.headers.get("content-type")]).toEqual([200, "image/png"]);
      // A Viewer's DELETE is refused; an Editor's takes away the one they can see.
      expect((await fetch(`${base}/v1/investigations/${CASE}/nodes/pier/picture`, { method: "DELETE", headers: { Authorization: "Bearer t-viewer" } })).status).toBe(403);
      expect((await fetch(`${base}/v1/investigations/${CASE}/nodes/pier/picture`, { method: "DELETE", headers: { Authorization: "Bearer t-editor" } })).status).toBe(200);
      const gone = await fetch(`${base}/v1/investigations/${CASE}/nodes/pier/picture`, { method: "DELETE", headers: { Authorization: "Bearer t-editor" } });
      expect([gone.status, await gone.json()]).toEqual([404, { error: "picture_not_found" }]);
    });
    // Every refusal before the body was answered with no byte of it read (the route reads none first).
    const early = fixture.calls.filter((c) => c.method === "PUT" && ([401, 403, 404, 415, 422].includes(c.status) || (c.status === 413 && c.headers["content-length"] !== undefined)));
    expect(early.length).toBeGreaterThan(8);
    for (const call of early) expect(call.answeredAt).toBe(0);
  });
});

describe("the page's plain functions", () => {
  it("reads what a picture may depict from the ontology's DEPICTS link, and nothing else", () => {
    expect([...depictableTypes({ edge_types: [{ name: "OWNS", to: ["Vessel"] }, { name: "DEPICTS", from: ["Document"], to: ["Depot", "Supplier"] }] })]).toEqual(["Depot", "Supplier"]);
    for (const body of [null, {}, { edge_types: "x" }, { edge_types: [{ name: "OWNS", to: ["Depot"] }] }]) expect(depictableTypes(body).size).toBe(0);
  });

  it("says a refusal in the route's words, and the level in the page's", () => {
    expect(refusalSaid(403, { detail: LEVEL_TOO_LOW })).toBe("You need the Editor level on this case to change its pictures.");
    expect(refusalSaid(403, { detail: { error: "right_required", right: "edit_graph" } })).toBe(PICTURE_WORDS.editor);
    expect(refusalSaid(415, { detail: TYPE_WORDS })).toBe(TYPE_WORDS);
    expect(refusalSaid(413, { detail: LIMIT_WORDS })).toBe(LIMIT_WORDS);
    expect(refusalSaid(422, { error: "above_the_deployments_highest_marking", detail: CEILING_WORDS })).toBe(CEILING_WORDS);
    expect(refusalSaid(404, { error: "node_not_found" })).toBe(PICTURE_WORDS.gone);
    expect(refusalSaid(422, { detail: [{ msg: "Field required" }] })).toBe(PICTURE_WORDS.failed(422));
  });

  it("sends one multipart form, its anti-forgery token first, and no legal basis is no basis", async () => {
    expect(legalBasisOf("   ")).toBeNull();
    expect(legalBasisOf(" Synthetic test ")).toBe("Synthetic test");
    const sent: { url: string; init: RequestInit }[] = [];
    const calls = pictureCalls("c 1", "tok", async (url, init) => {
      sent.push({ url, init });
      return new Response(JSON.stringify({ document_id: "d", deltas: [] }), { status: 200 });
    });
    expect(await calls.set("n/1", new File([PNG], "pier-office.png", { type: "image/png" }), "OFFICIAL", "Synthetic test")).toBeNull();
    expect(sent[0]?.url).toBe("/v1/investigations/c%201/nodes/n%2F1/picture");
    expect(sent[0]?.init.method).toBe("POST");
    const form = sent[0]?.init.body as FormData;
    expect([...form.keys()]).toEqual(["_csrf", "classification", "legal_basis", "file"]);
    expect((form.get("file") as File).name).toBe("pier-office.png");
  });

  it("reads a picture again for an item new to the canvas, or whose DEPICTS links changed", () => {
    const before = depictionsOf([{ id: "d1", type: "DEPICTS", target: "a" }, { id: "k", type: "KNOWS", target: "b" }]);
    const now = depictionsOf([{ id: "d2", type: "DEPICTS", target: "a" }]);
    expect(picturesToRead(["a", "b", "c"], new Set(["a", "b"]), before, now)).toEqual(["a", "c"]);
    expect(picturesToRead(["a", "b"], new Set(["a", "b"]), before, before)).toEqual([]);
  });
});

describe("the Icons menu's store and drawing", () => {
  const memory = (): { getItem(k: string): string | null; setItem(k: string, v: string): void; data: Map<string, string> } => {
    const data = new Map<string, string>();
    return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) };
  };

  it("keeps the choice under the workspace's key, and refuses an SVG picture", () => {
    const storage = memory();
    const store = iconStore(() => storage);
    expect(store.set("Depot", { kind: "glyph", name: "building" })).toBe(true);
    expect(JSON.parse(storage.data.get(ICON_CHOICES_KEY) ?? "{}")).toEqual({ Depot: { kind: "glyph", name: "building" } });
    expect(store.set("Depot", { kind: "image", dataUrl: "data:image/svg+xml,<svg/>" })).toBe(false);
    expect(store.choices()).toEqual({ Depot: { kind: "glyph", name: "building" } });
    // Storage refused: kept for the page only, and said so.
    const refused = iconStore(() => ({ getItem: () => null, setItem: () => { throw new Error("blocked"); } }));
    expect(refused.set("Depot", { kind: "none" })).toBe(false);
    expect(refused.choices()).toEqual({ Depot: { kind: "none" } });
  });

  it("offers each type on the canvas its default, no icon, the drawings, and the reader's picture where there is one", () => {
    const [depot, order] = iconPickersOf(["Order", "Depot", "Order"], { Depot: { kind: "image", dataUrl: PNG_URL } });
    expect(depot?.type).toBe("Depot");
    expect(depot?.chosen).toBe("image");
    expect(depot?.options.slice(0, 2).map((o) => o.label)).toEqual([ICON_WORDS.default, ICON_WORDS.none]);
    expect(depot?.options.at(-1)).toEqual({ value: "image", label: ICON_WORDS.own });
    expect(order?.options.some((o) => o.value === "image")).toBe(false);
    expect(order?.options.find((o) => o.value === "glyph:building")?.label).toBe("building");
    expect(choiceOfValue("glyph:building")).toEqual({ kind: "glyph", name: "building" });
    expect(choiceOfValue("")).toBeNull();
  });

  it("draws the item's own picture before the type's choice, and nothing where neither is", () => {
    const glyph = (name: string, colour: string): string => `glyph:${name}:${colour}`;
    const type = { Depot: { kind: "glyph" as const, name: "building" } };
    expect(nodeImageOf("Depot", PNG_URL, type, "#999999", glyph)).toEqual({ image: PNG_URL, from: "own" });
    expect(nodeImageOf("Depot", undefined, type, "#999999", glyph)).toEqual({ image: "glyph:building:#101314", from: "type" });
    expect(nodeImageOf("Depot", "data:image/svg+xml,<svg/>", {}, "#999999", glyph)).toEqual({ image: "", from: "none" });
    expect(nodeImageOf("Depot", undefined, { Depot: { kind: "none" } }, "#999999", glyph)).toEqual({ image: "", from: "none" });
  });
});
