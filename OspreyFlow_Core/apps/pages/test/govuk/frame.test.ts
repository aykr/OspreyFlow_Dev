/**
 * The GOV.UK frame from the deployment's settings (slice GF1; ADR-152 decisions 13 and 14, ADR-132 decision 8 and Amendment 7;
 * FUNCTIONS row `govuk-frame`; scenario FR): the service's name in the header, the phase banner, the slim footer with its links, and
 * `/accessibility-statement`, the page the statements' links open. Since 0.7.5 (S3) the frame is the design-system pack's
 * (`packages/themes/govuk/frame.njk`, which `views/layout.njk` extends): the header and the title carry the service's name, else the
 * organisation's, and never the product's, which the footer's About this service page names (REQ-062).
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - "OspreyFlow" in the header or the title, the name not the service's else the organisation's, the title not the service's     -> FR1
 *  - the product's name drawn in an empty header when nothing is set                                                               -> FR2
 *  - no banner at alpha or beta, the banner's own words not in the "Service phase" region                                       -> FR3
 *  - a banner (or an empty region) drawn at live or none                                                                           -> FR4
 *  - the footer missing a part (About this service, which names the product, among them), or the crown, Crown copyright or the
 *    licence line drawn                                                                                                           -> FR5
 *  - a phase outside the four, a banner over 200 characters or with a line break, or an empty name passed through                 -> FR6
 *  - the statements page not holding both statements, `#cookies` not the second section, or not in the route list                -> FR9
 *  - the statements page served before the session                                                                                 -> FR10
 *  - the frame asking the Conduit anything                                                                                         -> FR11
 *  - every page's stops not ending with the footer's links                                                                         -> FR12
 *  - a script, a handler or an inline style in the frame, or a setting printed unescaped                                          -> FR13
 * Every planted fault is the real frame or the real settings with one thing changed, run through the same check (rule 15). The
 * harness's half (the four variables, FR7, and nothing changed with the service off, FR8) is
 * the harness's `tests/harness/test_pages_setting.py`.
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync, cpSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import type { Express } from "express";
import { afterAll, afterEach, describe, expect, it, vi } from "vitest";

import { createApp } from "../../server/app.js";
import type { AppDeps } from "../../server/app.js";
import { loadConfig } from "../../server/config.js";
import type { FrameSettings } from "../../server/config.js";
import type * as Real from "@ospreyflow/glass-shared";

import { buildIdentity } from "../../scripts/identity.mjs";
import { frameView } from "../../server/frame.js";
import type * as Stub from "../../server/types/glassShared.js";
import { PAGES } from "../../server/pageList.js";
import { statementsPage } from "../../server/statements.js";
import { STATEMENTS_WORDS } from "../../server/views/statementsWords.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import { main } from "../../server/start.js";
import type { Running } from "../../server/start.js";
import { captureOutput } from "../support/capture.js";
import { testClock } from "../support/clock.js";
import { fakeConduit } from "../support/fakeConduit.js";
import type { FakeConduit } from "../support/fakeConduit.js";
import { csrfFromPage, cookieFrom, request } from "../support/http.js";
import { FRAME_READS, asLines } from "../support/frameRead.js";
import { generateSecret } from "../support/secret.js";
import { bearer, providerFor, textOf } from "../support/studioWorld.js";

// The compiled service is checked against `server/types/glassShared.d.ts`; this holds GF2's one declaration to the package's own type.
type Conforms<R, S> = R extends S ? true : never;
export const GF2_STUB_CONFORMS: [Conforms<typeof Real.isGovUkHost, typeof Stub.isGovUkHost>] = [true];

const PAGES_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const TREE_GOVUK = join(PAGES_DIR, "tree-govuk");
/** The GOV.UK pack's page frame (0.7.5, S3): `views/layout.njk` extends it, so every GOV.UK page stands in it. */
const PACK_FRAME = join(PAGES_DIR, "..", "..", "packages", "themes", "govuk", "frame.njk");
const read = (...parts: string[]): string => readFileSync(join(...parts), "utf8");

const NAMED: FrameSettings = { organisation: "A department", serviceName: "Test service", phase: "beta", bannerText: "Tell us what you think." };

const running: Running[] = [];
const conduits: FakeConduit[] = [];
const scratch: string[] = [];
afterEach(async () => {
  while (running.length > 0) await running.pop()?.stop();
  while (conduits.length > 0) await conduits.pop()?.stop();
});
afterAll(() => {
  for (const dir of scratch) rmSync(dir, { recursive: true, force: true });
});

interface Person {
  cookie: string;
  csrf: string;
}

async function signIn(target: Express | Running["server"]): Promise<Person> {
  const t = target as Parameters<typeof request>[0];
  const res = await request(t).get("/session/sign-in");
  if (res.status !== 302) throw new Error(`sign-in answered ${res.status}`);
  const cookie = cookieFrom(res);
  const home = await request(t).get("/").set("Cookie", cookie);
  return { cookie, csrf: csrfFromPage(home.text) };
}

/** The real app for a tree, with the real page list and the frame's settings as `start.ts` hands them. */
function appWith(frame: FrameSettings | undefined, over: Partial<AppDeps> = {}): Express {
  return createApp({
    store: new MemorySessionStore({ clock: testClock() }),
    identityProvider: providerFor(bearer()),
    sessionSecret: generateSecret(48),
    pages: PAGES,
    tree: "govuk",
    ...(frame ? { frame } : {}),
    ...over,
  });
}

async function page(app: Express, path: string): Promise<string> {
  const who = await signIn(app);
  const res = await request(app).get(path).set("Cookie", who.cookie);
  if (res.status !== 200) throw new Error(`${path} answered ${res.status}`);
  return res.text;
}

/**
 * The planted frame's folder, while a planted page is drawn. The pack's frame is searched after `views/` and before the tree's own
 * folder (`app.ts`), so the tree's `treeDir` seam cannot reach it: the pack's folders are the real ones with the planted folder first.
 */
const planting = vi.hoisted(() => ({ frameDir: undefined as string | undefined }));
vi.mock("../../server/pack.js", async (importOriginal) => {
  const real = await importOriginal<typeof import("../../server/pack.js")>();
  return {
    ...real,
    packTemplateFolders: (name: Parameters<typeof real.packTemplateFolders>[0]): string[] => [
      ...(planting.frameDir === undefined ? [] : [planting.frameDir]),
      ...real.packTemplateFolders(name),
    ],
  };
});

/** A copy of the pack's frame with one thing changed: the planted fault (rule 15). */
function plantedFrame(change: (text: string) => string): string {
  const dir = mkdtempSync(join(tmpdir(), "gf1-plant-"));
  scratch.push(dir);
  const before = read(PACK_FRAME);
  const after = change(before);
  if (after === before) throw new Error("the plant changed nothing in frame.njk");
  writeFileSync(join(dir, "frame.njk"), after);
  return dir;
}

/** A page drawn in the planted frame: the app is made, and its templates configured, while the planted folder is searched first. */
async function plantedPage(dir: string, frame: FrameSettings | undefined, path = "/help", over: Partial<AppDeps> = {}): Promise<string> {
  planting.frameDir = dir;
  let app: Express;
  try {
    app = appWith(frame, over);
  } finally {
    planting.frameDir = undefined;
  }
  return page(app, path);
}

const strip = (html: string): string => html.replace(/<!--[\s\S]*?-->/g, "");
const headerOf = (html: string): string => /<header\b[^>]*>([\s\S]*?)<\/header>/.exec(strip(html))?.[1] ?? "";
const footerOf = (html: string): string => /<footer\b[^>]*>([\s\S]*?)<\/footer>/.exec(strip(html))?.[1] ?? "";
const bannerOf = (html: string): string | undefined =>
  /<div\b[^>]*role="region"[^>]*aria-label="Service phase"[^>]*>([\s\S]*?)<\/div>/.exec(strip(html))?.[1];
const titleOf = (html: string): string => textOf(/<title>([\s\S]*?)<\/title>/.exec(html)?.[1] ?? "");
const attr = (tag: string, name: string): string | undefined => new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1];

/** Every keyboard stop in document order (links with an address, buttons, inputs), as `help.test.ts` reads them. */
function stops(html: string): string[] {
  const found: string[] = [];
  for (const m of strip(html).matchAll(/<(a|button)\b([^>]*)>([\s\S]*?)<\/\1>|<(input|select|textarea)\b([^>]*)>/g)) {
    const tag = (m[1] ?? m[4]) as string;
    const attrs = (m[2] ?? m[5]) as string;
    if (tag === "input" && /\stype="hidden"/.test(attrs)) continue;
    if (tag === "a" && attr(attrs, "href") === undefined) continue;
    // What a screen reader names it: a part hidden from it (the header's decorative initials box) left out.
    found.push(`${tag}: ${textOf((m[3] ?? "").replace(/<span\b[^>]*aria-hidden="true"[^>]*>[\s\S]*?<\/span>/g, ""))}`);
  }
  return found;
}

/** What the frame draws that it must not: the crown, the GOV.UK logotype, Crown copyright, the licence line (GF2's alone). */
function identityIn(html: string): string[] {
  const seen: string[] = [];
  if (/govuk-header__logotype|govuk-footer__crown|aria-label="GOV\.UK"/.test(html)) seen.push("crown or logotype");
  if (/Crown copyright/i.test(html)) seen.push("Crown copyright");
  if (/Open Government Licence/i.test(html)) seen.push("licence line");
  if (/GDS Transport/i.test(html)) seen.push("GDS Transport");
  return seen;
}

/** The frame's own markup (everything outside `<main>` but the data block) holding a script, a handler or an inline style. */
function frameScripts(html: string): string[] {
  const outside = strip(html)
    .replace(/<main\b[\s\S]*?<\/main>/, "")
    .replace(/<script type="application\/json" id="page-data"[^>]*>[\s\S]*?<\/script>/, "");
  const seen: string[] = [];
  if (/<script\b/.test(outside)) seen.push("script");
  if (/\son[a-z]+=/i.test(outside)) seen.push("handler");
  if (/\sstyle=|<style\b/.test(outside)) seen.push("inline style");
  return seen;
}

// ------------------------------------------------------------------------------------------------ the header

describe("the header's names", () => {
  // The governing prototype (6 December 2026; the adviser's note on the Preview, point 3): with no logo uploaded, the black header
  // draws the organisation's initials in a box beside its name ("PO" beside "Preview organisation"): decorative, so the link's name is
  // still the organisation's. A logo takes its place; no organisation, no box.
  it("FR1b: with no logo, the organisation's initials in a box beside its name, hidden from a screen reader; a logo or no organisation, none", async () => {
    const named = await page(appWith({ organisation: "Preview organisation", serviceName: "OspreyFlow preview", phase: "none" }), "/help");
    const box = /<span class="app-header__initials" aria-hidden="true">([^<]*)<\/span>/.exec(headerOf(named));
    expect(box?.[1]).toBe("PO");
    expect(frameView({ organisation: "Preview organisation", phase: "none" })).toMatchObject({ initials: "PO" });
    expect(frameView({ organisation: "Ministry of Justice", phase: "none" })).toMatchObject({ initials: "MJ" });
    expect(frameView({ organisation: "Harbourside", phase: "none" })).toMatchObject({ initials: "H" });
    expect(frameView({ serviceName: "Test service", phase: "none" })).toMatchObject({ initials: null });
    const none = await page(appWith({ serviceName: "Test service", phase: "none" }), "/help");
    expect(headerOf(none)).not.toContain("app-header__initials");
  });

  it("FR1: the service's name, else the organisation's, never the product's (REQ-062); the title ends with the same name", async () => {
    const html = await page(appWith(NAMED), "/help");
    const header = textOf(headerOf(html));
    expect(header).toContain("Test service");
    expect(header).not.toContain("OspreyFlow");
    expect(titleOf(html)).toBe("Help · Test service");
    // With the organisation alone, its name in both.
    const organisation = await page(appWith({ organisation: "A department", phase: "none" }), "/help");
    expect(textOf(headerOf(organisation))).toContain("A department");
    expect(titleOf(organisation)).toBe("Help · A department");
    // The rule itself, case by case: the header's and the title's name.
    expect(frameView({ organisation: "A department", serviceName: "Test service", phase: "none" })).toMatchObject({ headerName: "Test service", titleName: "Test service" });
    expect(frameView({ organisation: "A department", phase: "none" })).toMatchObject({ headerName: "A department", titleName: "A department" });
    expect(frameView({ phase: "none" })).toMatchObject({ headerName: null, titleName: null });
    // The rule itself, case by case, as `GovukHeader.tsx`'s own test holds React's.
    expect(frameView({ organisation: "A department", serviceName: "Test service", phase: "none" })).toMatchObject({ name: "A department", serviceName: "Test service" });
    expect(frameView({ serviceName: "Test service", phase: "none" })).toMatchObject({ name: "Test service", serviceName: null });
    expect(frameView({ organisation: "A department", phase: "none" })).toMatchObject({ name: "A department", serviceName: null });
    expect(frameView({ organisation: "Same", serviceName: "Same", phase: "none" })).toMatchObject({ name: "Same", serviceName: null });
    // Planted: the old literal name in the service's place.
    const planted = plantedFrame((t) => t.replace("serviceName: frame.headerName", 'serviceName: "OspreyFlow"'));
    expect(textOf(headerOf(await plantedPage(planted, NAMED)))).toContain("OspreyFlow");
    expect(textOf(headerOf(await plantedPage(planted, NAMED)))).not.toContain("Test service");
  });

  it("FR2: with no names set, the header names nothing and the title is the page's alone: never the product's (REQ-062)", async () => {
    const html = await page(appWith(undefined), "/help");
    // The Generic header's home link says Home (FRAME_SKETCH_v3, layer 2: with no organisation and no service named, it still has words),
    // never the product's name; the service navigation names nothing.
    // The service navigation's end holds the frame's Search of your cases (FE1, R96): its words are no name either.
    expect(textOf(headerOf(html)).replace("Sign out", "").replace("Your account", "").replace("Search your cases", "").replaceAll("Search", "").trim()).toBe("Home");
    expect(titleOf(html)).toBe("Help");
    // Planted: the product's name as the fallback, as before 0.7.5.
    const planted = plantedFrame((t) => t.replace("serviceName: frame.headerName", 'serviceName: frame.headerName or "OspreyFlow"'));
    expect(textOf(headerOf(await plantedPage(planted, undefined))).replace("Sign out", "").replace("Your account", "").replace("Search your cases", "").replaceAll("Search", "").trim()).toBe("Home OspreyFlow");
  });

  it("FR1 end to end: the four settings, read by config.ts from the environment, reach the page through start.ts", async () => {
    const captured = captureOutput();
    let result: Running | undefined;
    try {
      result = await main(
        {
          OSPREY_PAGES_PORT: "0",
          OSPREY_PAGES_SESSION_SECRET: generateSecret(48),
          OSPREY_PAGES_TREE: "govuk",
          OSPREY_PAGES_ORGANISATION: "A department",
          OSPREY_PAGES_SERVICE_NAME: "Test service",
          OSPREY_PAGES_PHASE: "alpha",
          OSPREY_PAGES_BANNER_TEXT: "Words of our own.",
        },
        { log: () => undefined, error: () => undefined, exit: () => undefined },
        { store: new MemorySessionStore(), host: "127.0.0.1", assets: null, identityProvider: providerFor(bearer()) },
      );
    } finally {
      captured.restore();
    }
    if (!result) throw new Error("the service did not start");
    running.push(result);
    const who = await signIn(result.server);
    const html = (await request(result.server).get("/help").set("Cookie", who.cookie)).text;
    expect(textOf(headerOf(html))).toContain("Test service");
    expect(titleOf(html)).toBe("Help · Test service");
    // FRAME_SKETCH_v3, layer 4: "This is a new service." under a phase, then the deployment's own words.
    expect(textOf(bannerOf(html) ?? "")).toBe("Alpha This is a new service. Words of our own.");
    expect(textOf(footerOf(html))).toContain("Run by A department");
  });
});

// ------------------------------------------------------------------------------------------------ the phase banner

describe("the phase banner", () => {
  it("FR3: at beta, the tag, This is a new service. and the banner's own words (FRAME_SKETCH_v3), in a region labelled Service phase; at alpha with no words, This is a new service.", async () => {
    expect(textOf(bannerOf(await page(appWith(NAMED), "/help")) ?? "")).toBe("Beta This is a new service. Tell us what you think.");
    expect(textOf(bannerOf(await page(appWith({ phase: "alpha" }), "/help")) ?? "")).toBe("Alpha This is a new service.");
    // Planted: the banner drawn for live as well (its condition taken away).
    const planted = plantedFrame((t) => t.replace("{% if frame.bannerWords %}", "{% if true %}"));
    expect(bannerOf(await plantedPage(planted, { phase: "live" }))).toBeDefined();
  });

  it("FR4: at live or none with no words of its own there is no banner and no empty region; with words, they stand alone (ADR-132 Amendment 7)", async () => {
    for (const phase of ["live", "none"] as const) {
      const html = await page(appWith({ organisation: "A department", phase }), "/help");
      expect(bannerOf(html), phase).toBeUndefined();
      expect(html).not.toContain("Service phase");
      expect(textOf(bannerOf(await page(appWith({ ...NAMED, phase }), "/help")) ?? ""), phase).toBe("Tell us what you think.");
    }
    expect(bannerOf(await page(appWith(undefined), "/help"))).toBeUndefined();
  });
});

// ------------------------------------------------------------------------------------------------ the footer

describe("the footer", () => {
  it("FR5: Run by the organisation, the statements' links, About this service crediting the product; no crown, no Crown copyright and no licence line", async () => {
    const app = appWith(NAMED);
    const html = await page(app, "/help");
    const footer = footerOf(html);
    expect(textOf(footer)).toContain("Run by A department");
    const links = [...footer.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/g)].map((m) => [attr(m[1] as string, "href"), textOf(m[2] as string)]);
    expect(links).toEqual([
      ["/accessibility-statement", "Accessibility statement"],
      ["/accessibility-statement#cookies", "Cookies"],
      ["/about", "About this service"],
    ]);
    // The product is credited in words on the page the footer links to (REQ-062), not in the header or the title.
    expect(textOf(await page(app, "/about"))).toContain("OspreyFlow");
    expect(identityIn(html)).toEqual([]);
    // With no organisation there is no "Run by".
    expect(textOf(footerOf(await page(appWith(undefined), "/help")))).not.toContain("Run by");
    // Planted: the licence line drawn in the plain footer, whatever the switch.
    const planted = plantedFrame((t) =>
      t.replace('<h2 class="govuk-visually-hidden">Support links</h2>', '<h2 class="govuk-visually-hidden">Support links</h2><p>All content is available under the Open Government Licence v3.0</p>'),
    );
    expect(identityIn(await plantedPage(planted, NAMED))).toEqual(["licence line"]);
  });
});

// ------------------------------------------------------------------------------------------------ the settings

describe("config.ts", () => {
  const base = { OSPREY_PAGES_SESSION_SECRET: generateSecret(48) };

  it("FR6: a phase outside the four, a banner over 200 characters or holding a line break, or an empty setting stops the start, in words", () => {
    expect(loadConfig({ ...base }).frame).toEqual({ phase: "none" });
    expect(
      loadConfig({ ...base, OSPREY_PAGES_ORGANISATION: "A department", OSPREY_PAGES_SERVICE_NAME: "Test service", OSPREY_PAGES_PHASE: "beta", OSPREY_PAGES_BANNER_TEXT: "x".repeat(200) }).frame,
    ).toEqual({ organisation: "A department", serviceName: "Test service", phase: "beta", bannerText: "x".repeat(200) });
    expect(() => loadConfig({ ...base, OSPREY_PAGES_PHASE: "gamma" })).toThrow(/OSPREY_PAGES_PHASE must be alpha, beta, live or none/);
    expect(() => loadConfig({ ...base, OSPREY_PAGES_BANNER_TEXT: "x".repeat(201) })).toThrow(/OSPREY_PAGES_BANNER_TEXT must be one line of at most 200 characters/);
    expect(() => loadConfig({ ...base, OSPREY_PAGES_BANNER_TEXT: "one\ntwo" })).toThrow(/one line/);
    expect(() => loadConfig({ ...base, OSPREY_PAGES_BANNER_TEXT: "one\rtwo" })).toThrow(/one line/);
    expect(() => loadConfig({ ...base, OSPREY_PAGES_BANNER_TEXT: "   " })).toThrow(/one line/);
    expect(() => loadConfig({ ...base, OSPREY_PAGES_PHASE: "" })).toThrow(/OSPREY_PAGES_PHASE/);
    expect(() => loadConfig({ ...base, OSPREY_PAGES_ORGANISATION: "" })).toThrow(/OSPREY_PAGES_ORGANISATION must not be empty/);
    expect(() => loadConfig({ ...base, OSPREY_PAGES_SERVICE_NAME: "" })).toThrow(/OSPREY_PAGES_SERVICE_NAME must not be empty/);
    // The refusal names the setting and the rule, never the value.
    try {
      loadConfig({ ...base, OSPREY_PAGES_PHASE: "gamma-ray" });
    } catch (error) {
      expect(String(error)).not.toContain("gamma-ray");
    }
  });
});

// ------------------------------------------------------------------------------------------------ the statements page

describe("the statements page", () => {
  it("FR9: /accessibility-statement holds both statements, the second at #cookies; it is the govuk-frame row's page and in the route list", async () => {
    const html = await page(appWith(NAMED), "/accessibility-statement");
    const main = /<main\b[^>]*>([\s\S]*?)<\/main>/.exec(strip(html))?.[1] ?? "";
    expect(textOf(/<h1\b[^>]*>([\s\S]*?)<\/h1>/.exec(main)?.[1] ?? "")).toBe(STATEMENTS_WORDS.accessibility.heading);
    expect(/<h2\b[^>]*id="cookies"[^>]*>([\s\S]*?)<\/h2>/.exec(main)?.[1]).toBe(STATEMENTS_WORDS.cookies.heading);
    for (const said of [...STATEMENTS_WORDS.accessibility.body, ...STATEMENTS_WORDS.cookies.body]) expect(textOf(main)).toContain(said);
    expect(titleOf(html)).toBe(`${STATEMENTS_WORDS.accessibility.heading} · Test service`);
    expect(statementsPage).toMatchObject({ id: "govuk-frame", path: "/accessibility-statement", methods: ["GET"], trees: ["govuk"] });
    expect(PAGES).toContain(statementsPage);
    expect(read(TREE_GOVUK, "routes.yaml")).toMatch(/^ {2}- \/accessibility-statement$/m);
    // The row's route is this page since GF2, the row's last part (the owner's P7 (a)).
    const row = /^ {2}- id: govuk-frame\n([\s\S]*?)(?=^ {2}- id:|^#)/m.exec(read(PAGES_DIR, "FUNCTIONS.yaml"))?.[1] ?? "";
    expect(row).toMatch(/^ {4}route: "\/accessibility-statement"$/m);
    // Its words are the workspace's two files' headings and words, copied (question 3 (a)): the files as they were when 0.7.5
    // slice D3 deleted the workspace, kept in `test/react-record/`.
    const ws = join(PAGES_DIR, "test", "react-record");
    for (const [file, words] of [["accessibility-statement.html", STATEMENTS_WORDS.accessibility], ["cookies.html", STATEMENTS_WORDS.cookies]] as const) {
      const text = read(ws, file);
      expect(text).toContain(`<h1>${words.heading}</h1>`);
      for (const said of words.body) expect(text).toContain(`<p>${said}</p>`);
    }
    // A method it does not list is a path nothing serves.
    const app = appWith(NAMED);
    const who = await signIn(app);
    const posted = await request(app).post("/accessibility-statement").set("Cookie", who.cookie).set("X-CSRF-Token", who.csrf).type("form").send({ _csrf: who.csrf });
    expect(posted.status).toBe(404);
  });

  it("FR10: access control: unsigned, /accessibility-statement sends the request to sign-in and shows nothing of the page", async () => {
    const unsigned = await request(appWith(NAMED)).get("/accessibility-statement");
    expect(unsigned.status).toBe(302);
    expect(unsigned.headers["location"]).toBe("/session/sign-in");
    expect(unsigned.text).not.toContain(STATEMENTS_WORDS.cookies.heading);
    expect(unsigned.text).not.toContain(STATEMENTS_WORDS.accessibility.body[0]);
  });
});

// ------------------------------------------------------------------------------------------------ what the frame asks and how it is drawn

describe("the frame on every page", () => {
  it("FR11: access control: the frame reads nothing; one render of /help and of the statements page asks the Conduit nothing", async () => {
    const conduit = await fakeConduit([{ token: "unused", rights: [], cases: [] }]);
    conduits.push(conduit);
    const app = appWith(NAMED, { forward: { conduitUrl: conduit.url, bodyMaxBytes: 1024, uploadMaxBytes: 1024, upstreamTimeoutSeconds: 2 } });
    const who = await signIn(app);
    // The sign-in's own home render reads Home's figures (slice HM1): not these pages'.
    conduit.calls.splice(0);
    for (const path of ["/help", "/accessibility-statement"]) {
      const res = await request(app).get(path).set("Cookie", who.cookie);
      expect(res.status, path).toBe(200);
      expect(textOf(headerOf(res.text)), path).toContain("Test service");
    }
    // The frame's settings read nothing and the two pages ask nothing; the one read per render is the places' rights (slice HM2, FR25):
    // each of the two pages.
    expect(asLines(conduit.calls)).toEqual([...FRAME_READS, ...FRAME_READS]);
  });

  it("FR12: every GOV.UK page's stops end with the footer's links, after the page's own", async () => {
    const html = await page(appWith(NAMED), "/help");
    const all = stops(html);
    // FRAME_SKETCH_v3: the Generic header's one link, the organisation's name, to Home; the service navigation, the service's name first
    // (to Home), then at its end the frame's Search (FE1, R96; Help is in no case: the box of Search your cases, and Search), Your account and Sign out.
    expect(all.slice(0, 8)).toEqual(["a: Skip to main content", "a: A department", "a: Test service", "a: Search", "input: ", "button: Search", "a: Your account", "button: Sign out"]);
    expect(all.slice(-3)).toEqual(["a: Accessibility statement", "a: Cookies", "a: About this service"]);
    // The 404 page, which every refused read answers with, ends the same way.
    const app = appWith(NAMED);
    const who = await signIn(app);
    const missing = await request(app).get("/no-such-page").set("Cookie", who.cookie);
    expect(missing.status).toBe(404);
    expect(stops(missing.text).slice(-3)).toEqual(["a: Accessibility statement", "a: Cookies", "a: About this service"]);
  });

  it("FR13: the frame holds no script, handler or inline style, and the settings are printed escaped", async () => {
    const hostile: FrameSettings = { organisation: "<b>A</b> department", serviceName: "<i>Test</i>", phase: "beta", bannerText: "<b>bold</b> words" };
    const html = await page(appWith(hostile), "/help");
    expect(frameScripts(html)).toEqual([]);
    expect(html).not.toMatch(/<b>|<i>/);
    expect(html).toContain("&lt;b&gt;bold&lt;/b&gt; words");
    expect(html).toContain("&lt;b&gt;A&lt;/b&gt; department");
    // Planted: the banner's words handed to the phase banner as markup (its `html`, which GOV.UK Frontend prints unescaped).
    const planted = plantedFrame((t) => t.replace("text: frame.bannerWords,", "html: frame.bannerWords,"));
    expect(await plantedPage(planted, hostile)).toContain("<b>bold</b> words");
    // Planted: a handler in the frame.
    const handler = plantedFrame((t) => t.replace('<footer class="', '<footer onclick="x()" class="'));
    expect(frameScripts(await plantedPage(handler, hostile))).toEqual(["handler"]);
  });
});

// ------------------------------------------------------------------------------------------------ the GOV.UK identity (slice GF2)

/** A switch-on build's identity folder, made by the build's own step (`apps/pages/scripts/identity.mjs`) into a scratch output. */
let identityBuild = "";
function switchOnBuild(): string {
  if (identityBuild === "") {
    const out = mkdtempSync(join(tmpdir(), "gf2-build-"));
    scratch.push(out);
    identityBuild = buildIdentity(out);
  }
  return identityBuild;
}

const OFF_GOVUK: FrameSettings = { ...NAMED, govukIdentity: { publicHost: "pages.example.test" } };
const ON_GOVUK: FrameSettings = { ...NAMED, govukIdentity: { publicHost: "osprey.service.gov.uk" } };

/** Each part of the identity the page holds, by its own markup. */
function identityParts(html: string): string[] {
  const doc = strip(html);
  const seen: string[] = [];
  if (/class="govuk-header__logotype"/.test(doc)) seen.push("logotype");
  if (/class="govuk-crown"|class="govuk-footer__crown"/.test(doc)) seen.push("crown");
  if (/govuk-identity\.css/.test(doc)) seen.push("GDS Transport stylesheet");
  if (/Crown copyright/.test(doc)) seen.push("Crown copyright");
  if (/Open Government Licence/.test(doc)) seen.push("licence line");
  if (/GDS Transport/.test(doc)) seen.push("GDS Transport named");
  return seen;
}

const linkedStylesheets = (html: string): string[] => [...html.matchAll(/<link rel="stylesheet" href="([^"]+)">/g)].map((m) => m[1] as string);

describe("the GOV.UK identity", () => {
  it("FR15: with the switch off, on a gov.uk address or not and on a build holding the identity, nothing of it is drawn and the names are", async () => {
    const html = await page(appWith(NAMED, { identityDir: switchOnBuild() }), "/help");
    expect(identityParts(html)).toEqual([]);
    expect(textOf(headerOf(html))).toContain("Test service");
    // The environment through config.ts: a gov.uk origin and no switch is off.
    const secret = generateSecret(48);
    expect(loadConfig({ OSPREY_PAGES_SESSION_SECRET: secret, OSPREY_PAGES_PUBLIC_ORIGIN: "https://osprey.service.gov.uk" }).frame).toEqual({ phase: "none" });
    for (const off of ["", "0", "false"]) {
      expect(loadConfig({ OSPREY_PAGES_SESSION_SECRET: secret, OSPREY_PAGES_GOVUK_IDENTITY: off }).frame.govukIdentity).toBeUndefined();
    }
    expect(loadConfig({ OSPREY_PAGES_SESSION_SECRET: secret, OSPREY_PAGES_GOVUK_IDENTITY: "1", OSPREY_PAGES_PUBLIC_ORIGIN: "https://osprey.service.gov.uk" }).frame.govukIdentity).toEqual({
      publicHost: "osprey.service.gov.uk",
    });
    expect(() => loadConfig({ OSPREY_PAGES_SESSION_SECRET: secret, OSPREY_PAGES_GOVUK_IDENTITY: "yes please" })).toThrow(/OSPREY_PAGES_GOVUK_IDENTITY must be 1 or true/);
    // Planted: the GOV.UK header (its logotype) drawn whatever the switch.
    const planted = plantedFrame((t) => t.replace("{% if frame.crown %}{{ govukHeader(", "{% if true %}{{ govukHeader("));
    expect(identityParts(await plantedPage(planted, NAMED))).toContain("logotype");
  });

  it("FR16: with the switch on off gov.uk, the service's name and no logotype (REQ-077); no crown, no GDS Transport, no Crown copyright, no licence line", async () => {
    const html = await page(appWith(OFF_GOVUK, { identityDir: switchOnBuild() }), "/help");
    expect(identityParts(html)).toEqual([]);
    expect(textOf(headerOf(html))).toContain("Test service");
    expect(linkedStylesheets(html).some((href) => href.includes("govuk-identity"))).toBe(false);
    // The slim footer, as with the switch off.
    expect(textOf(footerOf(html))).toContain("Run by A department");
    // Planted: the GOV.UK header (the logotype) drawn under the switch rather than on the address.
    const planted = plantedFrame((t) => t.replace("{% if frame.crown %}{{ govukHeader(", "{% if frame.identity %}{{ govukHeader("));
    expect(identityParts(await plantedPage(planted, OFF_GOVUK, "/help", { identityDir: switchOnBuild() }))).toContain("logotype");
  });

  it("FR17: with the switch on and on a gov.uk address, the crown, GDS Transport's stylesheet and faces served, Crown copyright and the licence line", async () => {
    const app = appWith(ON_GOVUK, { identityDir: switchOnBuild() });
    const html = await page(app, "/help");
    expect(identityParts(html)).toEqual(["logotype", "crown", "GDS Transport stylesheet", "Crown copyright", "licence line"]);
    const sheet = linkedStylesheets(html).find((href) => href.includes("govuk-identity")) as string;
    expect(sheet).toMatch(/^\/assets\/pages\/govuk-identity\/[A-Z0-9]{8}\/govuk-identity\.css$/);
    const css = await request(app).get(sheet);
    expect(css.status).toBe(200);
    expect(css.text).toContain('font-family:"GDS Transport"');
    // S4 (0.7.5): the pack's stylesheet names no face; it reads `--pack-font`, which only this stylesheet sets, so the components
    // take the GOV.UK typeface on a gov.uk address with the switch on, and the plain stack everywhere else (REQ-077, REQ-009).
    expect(css.text).toContain(':root{--pack-font:"GDS Transport",arial,sans-serif}');
    // Group 4 FRAME (0.7.5): the page is drawn under the brand block, whose `--ui` is Arial; the identity's stylesheet sets `--ui` too,
    // so the design files' own text takes the same face as the components (one face: R79 point 2).
    expect(css.text).toContain(':root{--ui:"GDS Transport",arial,sans-serif}');
    const faces = [...css.text.matchAll(/url\(([^)]+)\)/g)].map((m) => m[1] as string);
    expect(faces).toHaveLength(4);
    const folder = sheet.slice(0, sheet.lastIndexOf("/") + 1);
    for (const face of faces) {
      const got = await request(app).get(folder + face);
      expect(got.status, face).toBe(200);
      expect(got.headers["content-type"]).toMatch(/^font\/woff2?$/);
    }
    // The footer's stops: the frame's links, then the licence and Crown copyright.
    expect(stops(html).slice(-5)).toEqual(["a: Accessibility statement", "a: Cookies", "a: About this service", "a: Open Government Licence v3.0", "a: © Crown copyright"]);
    // Planted: a switch-on build with a face missing. The stylesheet then asks for a file nothing serves.
    const missing = mkdtempSync(join(tmpdir(), "gf2-noface-"));
    scratch.push(missing);
    cpSync(switchOnBuild(), missing, { recursive: true });
    rmSync(join(missing, "public", sheet.split("/")[4] as string, faces[0] as string));
    expect((await request(appWith(ON_GOVUK, { identityDir: missing })).get(folder + (faces[0] as string))).status).toBe(404);
  });

  it("FR18: the switch off at runtime on a build holding the identity draws nothing and serves none of its files; on with no such build, the start is refused in words", async () => {
    const app = appWith(NAMED, { identityDir: switchOnBuild() });
    expect(identityParts(await page(app, "/help"))).toEqual([]);
    const manifest = JSON.parse(read(switchOnBuild(), "manifest.json")) as { stylesheet: string };
    expect((await request(app).get(`/assets/pages/govuk-identity/${manifest.stylesheet}`)).status).toBe(404);
    // With the switch on the same file is served: the 404 above is the switch, not the path.
    expect((await request(appWith(ON_GOVUK, { identityDir: switchOnBuild() })).get(`/assets/pages/govuk-identity/${manifest.stylesheet}`)).status).toBe(200);
    // On, with a default build (the sources hold no identity folder): the start is refused, in words, and nothing listens.
    const said: string[] = [];
    let exited: number | undefined;
    const result = await main(
      {
        OSPREY_PAGES_PORT: "0",
        OSPREY_PAGES_SESSION_SECRET: generateSecret(48),
        OSPREY_PAGES_TREE: "govuk",
        OSPREY_PAGES_GOVUK_IDENTITY: "1",
        OSPREY_PAGES_PUBLIC_ORIGIN: "https://osprey.service.gov.uk",
      },
      { log: () => undefined, error: (line: string) => said.push(line), exit: (code: number) => void (exited = code) },
      { store: new MemorySessionStore(), host: "127.0.0.1", assets: null, identityProvider: providerFor(bearer()) },
    );
    if (result) running.push(result);
    expect(result).toBeUndefined();
    expect(exited).toBe(1);
    expect(said.join("\n")).toMatch(/OSPREY_PAGES_GOVUK_IDENTITY is on and this build holds none of the GOV.UK identity's files/);
    expect(() => appWith(ON_GOVUK)).toThrow(/switched on and this build holds none of its files/);
  });

  it("FR23: access control: the crown is decided by the service's own origin, never by the request; a forged Host or forwarded host draws no crown", async () => {
    const app = appWith(OFF_GOVUK, { identityDir: switchOnBuild() });
    const who = await signIn(app);
    for (const [name, value] of [
      ["Host", "osprey.service.gov.uk"],
      ["X-Forwarded-Host", "osprey.service.gov.uk"],
      ["Forwarded", "host=osprey.service.gov.uk"],
    ] as const) {
      const res = await request(app).get("/help").set("Cookie", who.cookie).set(name, value);
      expect(res.status, name).toBe(200);
      // Off gov.uk the switch draws no part of the identity (REQ-077): no crown, and no logotype either.
      expect(identityParts(res.text), name).toEqual([]);
    }
    // And the other way: on gov.uk, a forged elsewhere host still draws the crown (the setting decides, not the request).
    const on = appWith(ON_GOVUK, { identityDir: switchOnBuild() });
    const them = await signIn(on);
    const res = await request(on).get("/help").set("Cookie", them.cookie).set("Host", "pages.example.test");
    expect(identityParts(res.text)).toContain("crown");
    // The rule itself is the shared package's (`isGovUkHost`), the one the React frame uses.
    expect(frameView(OFF_GOVUK, "/x.css").crown).toBe(false);
    expect(frameView(ON_GOVUK, "/x.css").crown).toBe(true);
    expect(frameView({ ...NAMED, govukIdentity: { publicHost: "gov.uk.example.test" } }, "/x.css").crown).toBe(false);
    expect(frameView(ON_GOVUK).identity).toBe(false);
  });
});

describe("one tree (0.7.5, slice D4)", () => {
  it("FR14: there is one tree: the Default tree is gone, and a service asked for it refuses to start, in words", () => {
    expect(() => loadConfig({ OSPREY_PAGES_SESSION_SECRET: generateSecret(48), OSPREY_PAGES_TREE: "default" })).toThrow(/the Default tree was removed in 0\.7\.5/);
    expect(loadConfig({ OSPREY_PAGES_SESSION_SECRET: generateSecret(48) }).tree).toBe("govuk");
  });
  it("FR19: there is one tree: the Default tree is gone, and a service asked for it refuses to start, in words", () => {
    expect(() => loadConfig({ OSPREY_PAGES_SESSION_SECRET: generateSecret(48), OSPREY_PAGES_TREE: "default" })).toThrow(/the Default tree was removed in 0\.7\.5/);
    expect(loadConfig({ OSPREY_PAGES_SESSION_SECRET: generateSecret(48) }).tree).toBe("govuk");
  });
});
