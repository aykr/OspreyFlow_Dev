/**
 * Site plans on the GOV.UK tree (slice GG5e1; FUNCTIONS row `site-plans`; scenario MP49 to MP65 of `spec/08`, written first). The browser
 * cases (MP58, MP59) are `site-plans.spec.ts`'s; the keyboard (MP64) is `keyboard/sites.spec.ts`'s.
 *
 * The proof is the real service, the real page list and `sitesConduit.ts`, which refuses as the routes do: `edit_graph` first on every
 * change, the case's Editor level, a picture checked by its own bytes, exactly four points (of any shape: the route checks none), a grid
 * before the points a 422, and a GET of `.../sites` a 405 unless the amendment's route is modelled (`listRoute`).
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - the file sent as JSON, or not at all                               -> MP49
 *  - the right asked after the file is read                             -> MP50
 *  - the 422's detail shown; the cap's bytes held whole                 -> MP51
 *  - the token checked after the file                                   -> MP52
 *  - the points in another order                                        -> MP53
 *  - the image button's 0, 0 over typed pixels                          -> MP54
 *  - a crossed plan sent                                                -> MP55
 *  - the grid offered before the points; the route's 422 shown raw      -> MP56
 *  - an out-of-bounds grid sent                                         -> MP57
 *  - the grid drawn only by the module                                  -> MP60
 *  - a site told apart by its refusal, or kept between readers          -> MP61
 *  - a form offered from the case's level alone                         -> MP62
 *  - a site's id printed                                                -> MP63
 *  - the list said as empty when the route is not there                 -> MP65
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import type { Express } from "express";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";

import { createApp } from "../../server/app.js";
import { PAGES } from "../../server/pageList.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import { planBearing } from "@ospreyflow/glass-shared";

import { CORNERS, SITE_WORDS, bearingSentence } from "../../server/views/sitePlansWords.js";
import { SITE_LIST_WORDS } from "../../server/views/batch6SitesWords.js";
import { ADD_WORDS } from "../../server/views/mapsAndSitesWords.js";
import { testClock } from "../support/clock.js";
import { cookieFrom, csrfFromPage, request } from "../support/http.js";
import { noSessionEvents } from "../support/noSessionEvents.js";
import { generateSecret } from "../support/secret.js";
import { bearer, textOf } from "../support/studioWorld.js";
import { CLASSIFICATIONS, NEEDS_POINTS, NOT_A_PLAN, UNSUPPORTED, pngOf, sitesConduit } from "./sitesConduit.js";
import type { SiteReader, SiteRecord, SitesConduit, SitesConduitOptions } from "./sitesConduit.js";

const PAGES_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const CASE = "c-yard";
const UNIT = "supply-unit";
const MAX = 4096;

const POINTS = [
  { px: 0, py: 0, lon: -0.12, lat: 51.52 },
  { px: 800, py: 0, lon: -0.1, lat: 51.52 },
  { px: 800, py: 600, lon: -0.1, lat: 51.51 },
  { px: 0, py: 600, lon: -0.12, lat: 51.51 },
];
const site = (over: Partial<SiteRecord> = {}): SiteRecord => ({
  id: "site-yard",
  investigation_id: CASE,
  owning_unit: UNIT,
  label: "North yard",
  width: 800,
  height: 600,
  image: pngOf(800, 600),
  control_points: null,
  grid_rows: null,
  grid_cols: null,
  ...over,
});

let assetsDir = "";
const conduits: SitesConduit[] = [];
beforeAll(() => {
  mkdirSync(join(PAGES_DIR, "node_modules", ".cache"), { recursive: true });
  assetsDir = mkdtempSync(join(PAGES_DIR, "node_modules", ".cache", "site-plans-assets-"));
  writeFileSync(join(assetsDir, "site-plan.page-ABCD1234.js"), "export {};\n");
  writeFileSync(join(assetsDir, "pages-ABCD1234.css"), "\n");
});
afterAll(() => {
  if (assetsDir) rmSync(assetsDir, { recursive: true, force: true });
});
afterEach(async () => {
  while (conduits.length > 0) await conduits.pop()?.stop();
});

interface World {
  app: Express;
  conduit: SitesConduit;
  readers: SiteReader[];
  cookies: string[];
  csrf: string[];
}

async function world(options: Omit<Partial<SitesConduitOptions>, "readers"> & { readers?: Array<Partial<SiteReader>> } = {}): Promise<World> {
  const readers: SiteReader[] = (options.readers ?? [{}]).map((over, i) => ({
    token: bearer(),
    id: `acct-${i}`,
    unit: UNIT,
    rights: ["investigate", "add_site_plans", "edit_graph"],
    levels: { [CASE]: "editor" },
    ...over,
  }));
  const { readers: _r, ...rest } = options;
  const conduit = await sitesConduit({ readers, cases: [{ id: CASE, owning_unit: UNIT }, { id: "c-other", owning_unit: UNIT }], sites: [site(), site({ id: "site-elsewhere", owning_unit: "other-unit" }), site({ id: "site-other-case", investigation_id: "c-other" })], ...rest });
  conduits.push(conduit);
  let next = 0;
  const app = createApp({
    store: new MemorySessionStore({ clock: testClock() }),
    identityProvider: {
      async signIn() {
        const reader = readers[next++] as SiteReader;
        return { subject: `sub-${reader.id}`, displayName: "Alex Example", accessToken: reader.token, refreshToken: "not-used", idpSessionExpiresAt: Date.now() + 3_600_000 };
      },
    } as never,
    sessionSecret: generateSecret(48),
    pages: PAGES,
    tree: "govuk",
    sessionEvents: noSessionEvents,
    forward: { conduitUrl: conduit.url, bodyMaxBytes: 1024 * 64, uploadMaxBytes: MAX, upstreamTimeoutSeconds: 2 },
    assets: { dir: assetsDir, manifest: { "pages.css": "pages-ABCD1234.css", "modules/map/site-plan.page.ts": "site-plan.page-ABCD1234.js" } },
  });
  const cookies: string[] = [];
  const csrf: string[] = [];
  for (const _ of readers) {
    const cookie = cookieFrom(await request(app).get("/session/sign-in"));
    cookies.push(cookie);
    csrf.push(csrfFromPage((await request(app).get("/").set("Cookie", cookie)).text));
  }
  conduit.calls.splice(0);
  return { app, conduit, readers, cookies, csrf };
}

const SITE_PATH = `/cases/sites?case=${CASE}&site=site-yard`;
const getAs = (w: World, path: string, who = 0) => request(w.app).get(path).set("Cookie", w.cookies[who] as string);
const postAs = (w: World, pairs: [string, string][], who = 0, token = true) =>
  request(w.app)
    .post("/cases/sites")
    .set("Cookie", w.cookies[who] as string)
    .type("form")
    .send(new URLSearchParams(token ? [["_csrf", w.csrf[who] as string], ...pairs] : pairs).toString());
function upload(w: World, file: Buffer, filename = "yard.png", who = 0, token = true, marking: string | null = "OFFICIAL") {
  let req = request(w.app).post("/cases/sites").set("Cookie", w.cookies[who] as string);
  if (token) req = req.field("_csrf", w.csrf[who] as string);
  req = req.field("case", CASE).field("label", "North yard");
  if (marking !== null) req = req.field("marking", marking);
  return req.attach("image", file, filename);
}
const calls = (c: SitesConduit, prefix = "/v1/investigations"): string[] => c.calls.filter((x) => x.url.startsWith(prefix)).map((x) => `${x.method} ${x.url}`);
const strip = (html: string): string => html.replace(/<!--[\s\S]*?-->/g, "");
const unescape = (s: string): string => s.replace(/&amp;/g, "&").replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">");
const mainText = (html: string): string => unescape(textOf(/<main\b[^>]*>([\s\S]*?)<\/main>/.exec(strip(html))?.[1] ?? ""));

/** Step 3 of Add a site (B2 FE8): three points, each its pixel on the plan and its place on the map, as the form's own fields. */
function pinPairs(action: string, points: readonly { px: number | string; py: number | string; where: string }[], extra: [string, string][] = []): [string, string][] {
  const fields = [1, 2, 3].flatMap((n) => {
    const p = points[n - 1] ?? { px: "", py: "", where: "" };
    return [[`p${n}x`, String(p.px)], [`p${n}y`, String(p.py)], [`p${n}where`, p.where]] as [string, string][];
  });
  return [["case", CASE], ["site", "site-yard"], ["action", action], ...fields, ...extra];
}
const pinned = (p: (typeof POINTS)[number]) => ({ px: p.px, py: p.py, where: `${p.lat}, ${p.lon}` });
/** Three points checked (step 4), then saved: the save's answer. */
async function placeThree(w: World, points: readonly (typeof POINTS)[number][]): Promise<import("supertest").Response> {
  const checked = await postAs(w, pinPairs("pin", points.map(pinned)));
  if (checked.status !== 200) return checked;
  return postAs(w, pinPairs("save", points.map(pinned)));
}

describe("site plans (scenario MP, GG5e1)", () => {
  it("MP49: an 800 by 600 PNG with a name is one multipart post with label and image, then a 303 to the plan's page", async () => {
    const w = await world();
    const res = await upload(w, pngOf(800, 600));
    expect(res.status).toBe(303);
    // B2 FE8: a stored plan opens step 3 of Add a site, pinning it to the map.
    expect(res.headers["location"]).toBe(`/cases/sites?case=${CASE}&site=site-new-1&pin=1`);
    const posts = w.conduit.calls.filter((c) => c.method === "POST" && c.url === `/v1/investigations/${CASE}/sites`);
    expect(posts).toHaveLength(1);
    expect(String(posts[0]?.headers["content-type"])).toMatch(/^multipart\/form-data; boundary=/);
    const body = posts[0]?.body.toString("latin1") ?? "";
    expect(body).toContain('name="label"');
    expect(body).toContain("North yard");
    expect(body).toMatch(/name="marking"\r\n\r\nOFFICIAL\r\n/);
    expect(body).toMatch(/name="image"; filename="[^"]+"/);
    expect(body).not.toContain("_csrf");
  });

  it("MP49: the upload offers the scheme's markings; none chosen, one not in the scheme, or one above the clearance is said in words", async () => {
    const w = await world({ listRoute: true, readers: [{ clearance: "OFFICIAL" }] });
    // The upload is on its own page since 0.7.5 batch 6 (slice S2, `&add=1`), the list's main action.
    const list = await request(w.app).get(`/cases/sites?case=${CASE}&add=1`).set("Cookie", w.cookies[0] as string);
    for (const m of CLASSIFICATIONS) expect(list.text).toContain(`name="marking" type="radio" value="${m}"`);
    const none = await upload(w, pngOf(800, 600), "yard.png", 0, true, null);
    expect(none.status).toBe(422);
    expect(mainText(none.text)).toContain(ADD_WORDS.noMarking);
    const odd = await upload(w, pngOf(800, 600), "yard.png", 0, true, "TOP-HAT");
    expect(odd.status).toBe(422);
    expect(mainText(odd.text)).toContain(ADD_WORDS.noMarking);
    expect(odd.text).not.toContain("choose one of this deployment");
    const high = await upload(w, pngOf(800, 600), "yard.png", 0, true, "SECRET");
    expect(high.status).toBe(409);
    expect(mainText(high.text)).toContain(SITE_WORDS.markingTooHigh);
    expect(high.text).not.toContain("above your own clearance");
    expect(w.conduit.calls.filter((c) => c.method === "POST").length).toBe(2);
  });

  it("MP49: a marking above this deployment's highest (the route's 422 above_the_deployments_highest_marking) is said as a marking refusal, not as a picture's", async () => {
    const w = await world({ deploymentCeiling: "OFFICIAL", readers: [{ clearance: "SECRET" }] });
    const high = await upload(w, pngOf(800, 600), "yard.png", 0, true, "OFFICIAL-SENSITIVE");
    expect(high.status).toBe(422);
    expect(mainText(high.text)).toContain(SITE_WORDS.markingAboveDeployment);
    expect(mainText(high.text)).not.toContain(SITE_WORDS.onlyPicture);
    expect(high.text).not.toContain("so it was not added");
    expect(w.conduit.calls.filter((c) => c.method === "POST").length).toBe(1);
  });

  it("MP49: a marking above this case's ceiling (the route's 409 above_the_ceiling) is said in words; the route's detail never", async () => {
    const w = await world({ cases: [{ id: CASE, owning_unit: UNIT, ceiling: "OFFICIAL" }], readers: [{ clearance: "SECRET" }] });
    const high = await upload(w, pngOf(800, 600), "yard.png", 0, true, "OFFICIAL-SENSITIVE");
    expect(high.status).toBe(409);
    expect(mainText(high.text)).toContain(SITE_WORDS.markingTooHigh);
    expect(high.text).not.toContain("above this case's ceiling");
    expect(w.conduit.calls.filter((c) => c.method === "POST").length).toBe(1);
  });

  it("MP49: a reader whose markings cannot be read is not offered the upload, in words", async () => {
    const w = await world({ listRoute: true, answers: { "GET /v1/handling-scheme": { status: 503, body: {} } } });
    const list = await request(w.app).get(`/cases/sites?case=${CASE}&add=1`).set("Cookie", w.cookies[0] as string);
    expect(mainText(list.text)).toContain(ADD_WORDS.markingsFailed);
    expect(list.text).not.toContain('data-site="upload"');
  });

  it("MP50: a reader without Add site plans who posts a file is refused before any byte of it is read; nothing is sent", async () => {
    // ADR-112 Amendment 11: Edit graph alone no longer adds a site plan.
    const w = await world({ readers: [{ rights: ["investigate", "edit_graph"] }] });
    const res = await upload(w, pngOf(800, 600));
    expect(res.status).toBe(403);
    expect(mainText(res.text)).toContain("You need the right “Add site plans” to add a site plan.");
    expect(calls(w.conduit)).toEqual([]);
    // The right was asked before the file: the one call is the rights read.
    expect(w.conduit.calls.map((c) => `${c.method} ${c.url}`)).toEqual(["GET /v1/me/rights"]);
  });

  it("MP51: a GIF or an SVG is said at the plan's field in the Conduit's words (SITE-STEP2); a file over the cap in the page's", async () => {
    const w = await world();
    for (const [file, name] of [[Buffer.from("GIF89a" + "x".repeat(40)), "yard.gif"], [Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'), "yard.svg"]] as const) {
      const res = await upload(w, file, name);
      expect(res.status, name).toBe(422);
      // ADR-010 Amendment 3 decision 3: `not_a_plan`, at step 2's plan field, the name and marking kept.
      expect(mainText(res.text), name).toContain(NOT_A_PLAN);
      expect(res.text, name).toMatch(/href="#site-image"/);
      expect(res.text).not.toContain(UNSUPPORTED);
    }
    w.conduit.calls.splice(0);
    // ADR-010 Amendment 3 decision 3: a site's plan has the page's own 50 MB cap, not the general upload cap (`MAX` here).
    const big = await upload(w, Buffer.concat([pngOf(800, 600), Buffer.alloc(50 * 1024 * 1024)]));
    expect(big.status).toBe(413);
    expect(mainText(big.text)).toContain(ADD_WORDS.tooLarge);
    expect(calls(w.conduit)).toEqual([]);
  });

  it("MP52: with no anti-forgery token as the first part nothing is read and nothing is sent", async () => {
    const w = await world();
    const res = await upload(w, pngOf(800, 600), "yard.png", 0, false);
    expect(res.status).toBe(403);
    expect(w.conduit.calls).toEqual([]);
  });

  it("MP53: three points, pressed on the picture and placed by the map field, are one PATCH of the picture's four corners, top left first", async () => {
    expect(CORNERS).toEqual(["top-left", "top-right", "bottom-right", "bottom-left"]);
    const w = await world();
    // B2 FE8: each press on the plan places the next point; then each point's place on the map is typed, the fit checked, and saved.
    let points: { px: number | string; py: number | string; where: string }[] = [];
    // (A press at 0, 0 is read as a keyboard's, MP54, so the presses are the top right, bottom right and bottom left corners.)
    const fieldValue = (html: string, field: string): string => new RegExp(`name="${field}"[^>]*value="([^"]*)"`).exec(html)?.[1] ?? "";
    for (const p of POINTS.slice(1, 4)) {
      const pressed = await postAs(w, pinPairs("pin", points, [["pick.x", String(p.px)], ["pick.y", String(p.py)]]));
      expect(pressed.status).toBe(200);
      points = [1, 2, 3].map((n) => ({ px: fieldValue(pressed.text, `p${n}x`), py: fieldValue(pressed.text, `p${n}y`), where: "" }));
    }
    expect(points.map((p) => [p.px, p.py])).toEqual([["800", "0"], ["800", "600"], ["0", "600"]]);
    const res = await placeThree(w, POINTS.slice(1, 4));
    expect(res.status).toBe(303);
    const patches = w.conduit.calls.filter((c) => c.method === "PATCH");
    expect(patches).toHaveLength(1);
    const sent = (JSON.parse(patches[0]?.body.toString() ?? "{}") as { control_points: typeof POINTS }).control_points;
    expect(sent.map((p) => [p.px, p.py])).toEqual(POINTS.map((p) => [p.px, p.py]));
    for (const [i, p] of sent.entries()) {
      expect(p.lat, `corner ${i + 1}`).toBeCloseTo(POINTS[i]?.lat ?? 0, 6);
      expect(p.lon, `corner ${i + 1}`).toBeCloseTo(POINTS[i]?.lon ?? 0, 6);
    }
  });

  it("MP54: typed pixel fields win over the picture button's 0, 0, which a keyboard press or Enter in a field sends", async () => {
    const w = await world();
    // Enter in a field sends the form by its first button, the picture, at 0, 0 and with no action: the typed points are checked.
    const typed = POINTS.slice(0, 3).map(pinned);
    const res = await postAs(w, pinPairs("pin", typed, [["pick.x", "0"], ["pick.y", "0"]]).filter(([k]) => k !== "action"));
    expect(res.status).toBe(200);
    expect(mainText(res.text)).toContain(ADD_WORDS.furthestSays);
    expect(res.text).toMatch(/name="p1x"[^>]*value="0"/);
    expect(res.text).toMatch(/name="p2x"[^>]*value="800"/);
    // A pixel off the picture, and a map position that is not one, are said and the step stays.
    for (const [points, words] of [[[{ ...typed[0], px: 900 }, typed[1], typed[2]], ADD_WORDS.badPixel(1, 800, 600)], [[typed[0], { ...typed[1], where: "north" }, typed[2]], ADD_WORDS.badWhere(2)]] as const) {
      const bad = await postAs(w, pinPairs("pin", points as unknown as typeof typed));
      expect(bad.status).toBe(422);
      expect(mainText(bad.text)).toContain(words);
    }
    expect(w.conduit.calls.filter((c) => c.method === "PATCH")).toEqual([]);
  });

  it("MP55: three points that would draw the plan mirrored, or in a line, are refused in words, and no PATCH is sent", async () => {
    const w = await world();
    const [a, b, c] = POINTS as [(typeof POINTS)[number], (typeof POINTS)[number], (typeof POINTS)[number]];
    const mirrored = [a, { ...b, lat: c.lat, lon: c.lon }, { ...c, lat: b.lat, lon: b.lon }];
    const res = await placeThree(w, mirrored);
    expect(res.status).toBe(422);
    expect(mainText(res.text)).toContain(ADD_WORDS.mirrored);
    const line = await placeThree(w, [a, { px: 400, py: 300, lat: 51.515, lon: -0.11 }, c]);
    expect(line.status).toBe(422);
    expect(mainText(line.text)).toContain(ADD_WORDS.inALine);
    expect(w.conduit.calls.filter((c) => c.method === "PATCH")).toEqual([]);
  });

  it("MP56: a 10 by 10 grid is one POST with rows and cols and the page's sentence; no grid form before the points", async () => {
    const before = await world();
    const page = await getAs(before, SITE_PATH);
    expect(page.text).not.toContain('value="grid"');
    expect(mainText(page.text)).toContain(SITE_WORDS.needsPoints);
    const w = await world({ sites: [site({ control_points: POINTS })] });
    const res = await postAs(w, [["case", CASE], ["site", "site-yard"], ["action", "grid"], ["rows", "10"], ["cols", "10"]]);
    expect(res.status).toBe(303);
    const grids = w.conduit.calls.filter((c) => c.url.endsWith("/grid"));
    expect(grids.map((c) => JSON.parse(c.body.toString()))).toEqual([{ rows: 10, cols: 10 }]);
    expect(mainText((await getAs(w, SITE_PATH)).text)).toContain(SITE_WORDS.gridDrawn);
    // The route's own 422 (no points yet) is the page's words, never its detail.
    const early = await world();
    const refused = await postAs(early, [["case", CASE], ["site", "site-yard"], ["action", "grid"], ["rows", "10"], ["cols", "10"]]);
    expect(mainText(refused.text)).toContain(SITE_WORDS.needsPoints);
    expect(refused.text).not.toContain(NEEDS_POINTS);
  });

  it("MP57: a grid of 0 or 51, or not a whole number, is refused in words and nothing is sent", async () => {
    const w = await world({ sites: [site({ control_points: POINTS })] });
    for (const [rows, cols] of [["0", "10"], ["10", "51"], ["2.5", "10"], ["", "10"]]) {
      const res = await postAs(w, [["case", CASE], ["site", "site-yard"], ["action", "grid"], ["rows", rows as string], ["cols", cols as string]]);
      expect(res.status, `${rows} x ${cols}`).toBe(422);
      expect(mainText(res.text)).toContain(SITE_WORDS.gridBounds);
    }
    expect(w.conduit.calls.filter((c) => c.url.endsWith("/grid"))).toEqual([]);
  });

  it("MP60: scripts off, the picture from the page's own origin, the grid as lines over it, and the table of the four points", async () => {
    const w = await world({ sites: [site({ control_points: POINTS, grid_rows: 4, grid_cols: 5 })] });
    const res = await getAs(w, SITE_PATH);
    expect(res.status).toBe(200);
    expect(res.text).toMatch(/<img [^>]*src="\/v1\/investigations\/c-yard\/sites\/site-yard\/image"/);
    const svg = /<svg[^>]*id="site-plan-grid"[\s\S]*?<\/svg>/.exec(res.text)?.[0] ?? "";
    expect((svg.match(/<line /g) ?? []).length).toBe(4 + 1 + 5 + 1);
    // The pack's table takes no id since 0.7.5 batch 6 (slice S4): a wrapper carries it.
    const rows = [...(/id="site-plan-points"[\s\S]*?<\/table>/.exec(res.text)?.[0] ?? "").matchAll(/<tr\b[^>]*>\s*<th scope="row"[^>]*>([^<]*)<\/th>/g)].map((m) => m[1]);
    expect(rows).toEqual(CORNERS.map((c) => SITE_WORDS.cornerName[c]));
    // The picture is read through the forwarder, as the person.
    const image = await getAs(w, "/v1/investigations/c-yard/sites/site-yard/image");
    expect(image.status).toBe(200);
  });

  it("MP61: another unit's site, another case's, and none are the same 404 page; two readers each get their own reads", async () => {
    const w = await world({ readers: [{}, { unit: "other-unit", levels: {} }] });
    const nowhere = (await getAs(w, "/nothing-is-served-here")).text.replace(/nonce="[^"]*"/g, "");
    for (const path of [`/cases/sites?case=${CASE}&site=site-elsewhere`, `/cases/sites?case=${CASE}&site=site-other-case`, `/cases/sites?case=${CASE}&site=site-none`, `/cases/sites?case=${CASE}&site=..`]) {
      const res = await getAs(w, path);
      expect(res.status, path).toBe(404);
      expect(res.text.replace(/nonce="[^"]*"/g, ""), path).toBe(nowhere);
      expect(res.text).not.toContain("site_not_found");
    }
    const mine = await getAs(w, SITE_PATH, 0);
    const theirs = await getAs(w, SITE_PATH, 1);
    expect(mine.status).toBe(200);
    expect(theirs.status).toBe(404);
  });

  it("MP61: a reader below a site's marking is not shown it: its page and its picture are the same 404 as a site that does not exist", async () => {
    const w = await world({ readers: [{ clearance: "OFFICIAL" }, { clearance: "SECRET" }], sites: [site({ marking: "SECRET" })] });
    const nowhere = (await getAs(w, "/nothing-is-served-here")).text.replace(/nonce="[^"]*"/g, "");
    const below = await getAs(w, SITE_PATH, 0);
    expect(below.status).toBe(404);
    expect(below.text.replace(/nonce="[^"]*"/g, "")).toBe(nowhere);
    expect(below.text).not.toContain("North yard");
    const missing = await getAs(w, "/v1/investigations/c-yard/sites/site-none/image", 0);
    const image = await getAs(w, "/v1/investigations/c-yard/sites/site-yard/image", 0);
    expect(image.status).toBe(404);
    expect(image.status).toBe(missing.status);
    expect(image.text).toBe(missing.text);
    // The reader cleared for it is shown it, so the 404 is the marking's and not the fixture's.
    expect((await getAs(w, SITE_PATH, 1)).status).toBe(200);
    expect((await getAs(w, "/v1/investigations/c-yard/sites/site-yard/image", 1)).status).toBe(200);
  });

  it("MP62: a Viewer sees the plan and no form; Add site plans pins it, Edit graph places its grid", async () => {
    const w = await world({ readers: [{ rights: ["investigate"], levels: { [CASE]: "viewer" } }, {}] });
    const PIN = `${SITE_PATH}&pin=1`;
    const viewer = await getAs(w, SITE_PATH, 0);
    expect(viewer.status).toBe(200);
    expect(viewer.text).not.toContain('method="post" action="/cases/sites"');
    expect(viewer.text).not.toContain(`href="${PIN.replace(/&/g, "&amp;")}"`);
    expect((await getAs(w, PIN, 0)).text).not.toContain('method="post" action="/cases/sites"');
    // B2 FE8: the editor's site page offers Pin it to the map, whose page is the form.
    const editor = await getAs(w, SITE_PATH, 1);
    expect(editor.text).toContain(`href="${PIN.replace(/&/g, "&amp;")}"`);
    expect((await getAs(w, PIN, 1)).text).toContain('method="post" action="/cases/sites"');
    // A reader whose case level is Editor but who lacks Add site plans (Edit graph alone): no Pin it (the right, not the level, decides).
    const levelOnly = await world({ readers: [{ rights: ["investigate", "edit_graph"] }] });
    expect((await getAs(levelOnly, SITE_PATH)).text).not.toContain(`href="${PIN.replace(/&/g, "&amp;")}"`);
    expect((await getAs(levelOnly, PIN)).text).not.toContain('method="post" action="/cases/sites"');
    // ADR-112 Amendment 11: Add site plans without Edit graph pins the plan, and is offered no grid, which writes the graph.
    const pinner = await world({ readers: [{ rights: ["investigate", "add_site_plans"] }], sites: [site({ control_points: POINTS })] });
    expect((await getAs(pinner, SITE_PATH)).text).toContain(`href="${PIN.replace(/&/g, "&amp;")}"`);
    expect((await getAs(pinner, SITE_PATH)).text).not.toContain('name="rows"');
  });

  it("MP63: no site id in the page's text", async () => {
    const w = await world({ sites: [site({ control_points: POINTS, grid_rows: 2, grid_cols: 2 })], listRoute: true });
    for (const path of [SITE_PATH, `/cases/sites?case=${CASE}`]) {
      const res = await getAs(w, path);
      expect(mainText(res.text), path).not.toContain("site-yard");
      expect(mainText(res.text), path).not.toContain("sites/site-yard/image");
    }
  });

  it("MP65: with the amendment's route the case's own sites are listed; without it the page says the list is not available", async () => {
    const without = await world();
    const res = await getAs(without, `/cases/sites?case=${CASE}`);
    expect(res.status).toBe(200);
    expect(mainText(res.text)).toContain(SITE_LIST_WORDS.unavailable);
    expect(mainText(res.text)).not.toContain(SITE_WORDS.noSites);
    const withRoute = await world({ listRoute: true });
    const listed = await getAs(withRoute, `/cases/sites?case=${CASE}`);
    const links = [...listed.text.matchAll(/<a href="(\/cases\/sites\?case=c-yard&amp;site=[^"]+)"[^>]*>([^<]+)<\/a>/g)].map((m) => [unescape(m[1] as string), m[2]]);
    expect(links).toEqual([[`/cases/sites?case=${CASE}&site=site-yard`, "North yard"]]);
    expect(listed.text).not.toContain("site-elsewhere");
    expect(listed.text).not.toContain("site-other-case");
  });

  // ---------------------------------------------------------------------------------------------- GG5e2: rotation and pitch

  it("MP71: planBearing answers 0, 90 and 135 for plans turned so, and east is never west", () => {
    for (const bearing of [0, 90, 135, 200, 315]) expect(planBearing(planAt(bearing)), String(bearing)).toEqual({ bearing });
    // East and west apart: a plan whose top points 90 east is not one that points 270.
    expect(planBearing(planAt(90))).not.toEqual(planBearing(planAt(270)));
  });

  it("MP72: a plan whose points were placed in mirror order is answered mirrored; the page says so and offers no Turn to the plan", async () => {
    const [tl, tr, br, bl] = planAt(135);
    const mirrored = [tr, tl, bl, br] as typeof POINTS;
    expect(planBearing(mirrored)).toBe("mirrored");
    const w = await world({ sites: [site({ control_points: mirrored })] });
    const res = await getAs(w, SITE_PATH);
    expect(mainText(res.text)).toContain(SITE_WORDS.mirrored);
    expect(res.text).not.toContain('data-turn="plan"');
    const fine = await world({ sites: [site({ control_points: planAt(135) })] });
    expect((await getAs(fine, SITE_PATH)).text).toContain('data-turn="plan"');
  });

  it("MP73: with scripts off, the sentence of the plan's bearing, east or west of north", async () => {
    expect(bearingSentence(0)).toBe("The top of this plan points north.");
    expect(bearingSentence(135)).toBe("The top of this plan points 135° east of north.");
    expect(bearingSentence(200)).toBe("The top of this plan points 160° west of north.");
    const w = await world({ sites: [site({ control_points: planAt(135) })] });
    expect(mainText((await getAs(w, SITE_PATH)).text)).toContain("The top of this plan points 135° east of north.");
  });

  it("MP74: a bearing or a pitch in the address that the map cannot show is said in words and ignored", async () => {
    const w = await world({ sites: [site({ control_points: planAt(135) })] });
    for (const extra of ["&bearing=400", "&bearing=-5", "&bearing=x", "&pitch=75", "&pitch=-1"]) {
      const res = await getAs(w, SITE_PATH + extra);
      expect(res.status, extra).toBe(200);
      expect(mainText(res.text), extra).toContain(SITE_WORDS.badTurn);
      const data = JSON.parse(/<script type="application\/json" id="page-data"[^>]*>([\s\S]*?)<\/script>/.exec(res.text)?.[1] ?? "{}") as { turn?: unknown };
      expect(data.turn, extra).toEqual({ bearing: 0, pitch: 0 });
    }
    const kept = await getAs(w, SITE_PATH + "&bearing=345&pitch=30");
    const data = JSON.parse(/<script type="application\/json" id="page-data"[^>]*>([\s\S]*?)<\/script>/.exec(kept.text)?.[1] ?? "{}") as { turn?: unknown };
    expect(data.turn).toEqual({ bearing: 345, pitch: 30 });
    expect(mainText(kept.text)).not.toContain(SITE_WORDS.badTurn);
  });
});

/** A synthetic plan 400 m by 300 m whose top points `bearing` degrees east of north: TL, TR, BR, BL. */
function planAt(bearing: number): typeof POINTS {
  const c = { lat: 51.515, lon: -0.11 };
  const toRad = Math.PI / 180;
  const metre = { lat: 1 / 111_320, lon: 1 / (111_320 * Math.cos(c.lat * toRad)) };
  const up = { e: Math.sin(bearing * toRad), n: Math.cos(bearing * toRad) };
  const across = { e: Math.sin((bearing + 90) * toRad), n: Math.cos((bearing + 90) * toRad) };
  const at = (a: number, u: number, px: number, py: number) => ({ px, py, lon: c.lon + (across.e * a + up.e * u) * metre.lon, lat: c.lat + (across.n * a + up.n * u) * metre.lat });
  return [at(-200, 150, 0, 0), at(200, 150, 800, 0), at(200, -150, 800, 600), at(-200, -150, 0, 600)];
}
