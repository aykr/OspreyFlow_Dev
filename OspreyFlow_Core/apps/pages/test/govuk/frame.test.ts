/**
 * The GOV.UK frame from the deployment's settings (slice GF1; ADR-152 decisions 13 and 14, ADR-132 decision 8 and Amendment 7;
 * FUNCTIONS row `govuk-frame`; scenario FR): the organisation's and the service's names in the header, the phase banner, the slim
 * footer with its two links, and `/accessibility-statement`, the page those links open.
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - "OspreyFlow" left literal in the header, the names not drawn by `governmentHeaderNames`' rule, the title not the service's   -> FR1
 *  - an empty header when nothing is set                                                                                           -> FR2
 *  - no banner at alpha or beta, the banner's own words not in the "Service phase" region                                       -> FR3
 *  - a banner (or an empty region) drawn at live or none                                                                           -> FR4
 *  - the footer missing a part, or the crown, Crown copyright or the licence line drawn                                           -> FR5
 *  - a phase outside the four, a banner over 200 characters or with a line break, or an empty name passed through                 -> FR6
 *  - the statements page not holding both statements, `#cookies` not the second section, or not in the route list                -> FR9
 *  - the statements page served before the session                                                                                 -> FR10
 *  - the frame asking the Conduit anything                                                                                         -> FR11
 *  - every page's stops not ending with the footer's two links                                                                     -> FR12
 *  - a script, a handler or an inline style in the frame, or a setting printed unescaped                                          -> FR13
 *  - any of this in the Default tree                                                                                               -> FR14
 * Every planted fault is the real layout or the real settings with one thing changed, run through the same check (rule 15). The
 * harness's half (the four variables, FR7, and nothing changed with the service off, FR8) is
 * `OspreyFlow_Build/tests/harness/test_pages_setting.py`.
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync, cpSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import type { Express } from "express";
import { afterAll, afterEach, describe, expect, it } from "vitest";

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
const TREE_DEFAULT = join(PAGES_DIR, "tree-default");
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

/** A copy of the GOV.UK tree's templates with one file changed: the planted fault (rule 15). */
function plantedTree(file: string, change: (text: string) => string): string {
  const dir = mkdtempSync(join(tmpdir(), "gf1-plant-"));
  scratch.push(dir);
  cpSync(TREE_GOVUK, dir, { recursive: true });
  const before = read(dir, file);
  const after = change(before);
  if (after === before) throw new Error(`the plant changed nothing in ${file}`);
  writeFileSync(join(dir, file), after);
  return dir;
}

/** The app with its template folder swapped for a planted copy: `nunjucks.configure` searches `viewDirs` after the tree's own, so the
 * planted copy is searched first by putting it in the tree's place through the test's own seam. */
async function plantedPage(dir: string, frame: FrameSettings | undefined, path = "/help"): Promise<string> {
  return page(appWith(frame, { treeDir: dir }), path);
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
    found.push(`${tag}: ${textOf(m[3] ?? "")}`);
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
  it("FR1: the organisation's name and then the service's, by governmentHeaderNames' rule, and the title ends with the service's name", async () => {
    const html = await page(appWith(NAMED), "/help");
    const header = textOf(headerOf(html));
    expect(header).toContain("A department");
    expect(header).toContain("Test service");
    expect(header.indexOf("A department")).toBeLessThan(header.indexOf("Test service"));
    expect(header).not.toContain("OspreyFlow");
    expect(titleOf(html)).toBe("Help · Test service");
    // The rule itself, case by case, as `GovukHeader.tsx`'s own test holds React's.
    expect(frameView({ organisation: "A department", serviceName: "Test service", phase: "none" })).toMatchObject({ name: "A department", serviceName: "Test service" });
    expect(frameView({ serviceName: "Test service", phase: "none" })).toMatchObject({ name: "Test service", serviceName: null });
    expect(frameView({ organisation: "A department", phase: "none" })).toMatchObject({ name: "A department", serviceName: null });
    expect(frameView({ organisation: "Same", serviceName: "Same", phase: "none" })).toMatchObject({ name: "Same", serviceName: null });
    // Planted: the layout's old literal name.
    const planted = plantedTree("layout.njk", (t) => t.replace("{{ frame.name }}", "OspreyFlow"));
    expect(textOf(headerOf(await plantedPage(planted, NAMED)))).not.toContain("A department");
  });

  it("FR2: with no names set, the header says OspreyFlow alone and the title ends with it", async () => {
    const html = await page(appWith(undefined), "/help");
    expect(textOf(headerOf(html)).replace("Sign out", "").replace("Your account", "").trim()).toBe("OspreyFlow");
    expect(titleOf(html)).toBe("Help · OspreyFlow");
    // Planted: the name left out, an empty header.
    const planted = plantedTree("layout.njk", (t) => t.replace("{{ frame.name }}", ""));
    expect(textOf(headerOf(await plantedPage(planted, undefined))).replace("Sign out", "").replace("Your account", "").trim()).toBe("");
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
    expect(textOf(headerOf(html))).toContain("A department");
    expect(textOf(bannerOf(html) ?? "")).toBe("Alpha Words of our own.");
    expect(textOf(footerOf(html))).toContain("Run by A department");
  });
});

// ------------------------------------------------------------------------------------------------ the phase banner

describe("the phase banner", () => {
  it("FR3: at beta, the tag and the banner's own words, in a region labelled Service phase; at alpha with no words, This is a new service.", async () => {
    expect(textOf(bannerOf(await page(appWith(NAMED), "/help")) ?? "")).toBe("Beta Tell us what you think.");
    expect(textOf(bannerOf(await page(appWith({ phase: "alpha" }), "/help")) ?? "")).toBe("Alpha This is a new service.");
    // Planted: the banner drawn for live as well (its condition taken away).
    const planted = plantedTree("layout.njk", (t) => t.replace("{% if frame.bannerWords %}", "{% if true %}"));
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
  it("FR5: Run by the organisation, the product credited in words, the two links; no crown, no Crown copyright and no licence line", async () => {
    const html = await page(appWith(NAMED), "/help");
    const footer = footerOf(html);
    expect(textOf(footer)).toContain("Run by A department");
    expect(textOf(footer)).toContain("Built with OspreyFlow, open source.");
    const links = [...footer.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/g)].map((m) => [attr(m[1] as string, "href"), textOf(m[2] as string)]);
    expect(links).toEqual([
      ["/accessibility-statement", "Accessibility statement"],
      ["/accessibility-statement#cookies", "Cookies"],
    ]);
    expect(identityIn(html)).toEqual([]);
    // With no organisation there is no "Run by".
    expect(textOf(footerOf(await page(appWith(undefined), "/help")))).not.toContain("Run by");
    // Planted: the licence line drawn whatever the switch.
    const planted = plantedTree("layout.njk", (t) =>
      t.replace("Built with OspreyFlow, open source.", "Built with OspreyFlow, open source. All content is available under the Open Government Licence v3.0"),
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
    // Its words are the workspace's two files' headings and words, copied (question 3 (a)).
    const ws = join(PAGES_DIR, "..", "workspace", "public");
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
      expect(textOf(headerOf(res.text)), path).toContain("A department");
    }
    // The frame's settings read nothing and the two pages ask nothing; the one read per render is the places' rights (slice HM2, FR25):
    // each of the two pages.
    expect(asLines(conduit.calls)).toEqual([...FRAME_READS, ...FRAME_READS]);
  });

  it("FR12: every GOV.UK page's stops end with the footer's two links, after the page's own", async () => {
    const html = await page(appWith(NAMED), "/help");
    const all = stops(html);
    expect(all.slice(0, 3)).toEqual(["a: Skip to main content", "button: Sign out", "a: Your account"]);
    expect(all.slice(-2)).toEqual(["a: Accessibility statement", "a: Cookies"]);
    // The 404 page, which every refused read answers with, ends the same way.
    const app = appWith(NAMED);
    const who = await signIn(app);
    const missing = await request(app).get("/no-such-page").set("Cookie", who.cookie);
    expect(missing.status).toBe(404);
    expect(stops(missing.text).slice(-2)).toEqual(["a: Accessibility statement", "a: Cookies"]);
  });

  it("FR13: the frame holds no script, handler or inline style, and the settings are printed escaped", async () => {
    const hostile: FrameSettings = { organisation: "<b>A</b> department", serviceName: "<i>Test</i>", phase: "beta", bannerText: "<b>bold</b> words" };
    const html = await page(appWith(hostile), "/help");
    expect(frameScripts(html)).toEqual([]);
    expect(html).not.toMatch(/<b>|<i>/);
    expect(html).toContain("&lt;b&gt;bold&lt;/b&gt; words");
    expect(html).toContain("&lt;b&gt;A&lt;/b&gt; department");
    // Planted: `| safe` on the banner.
    const planted = plantedTree("layout.njk", (t) => t.replace("{{ frame.bannerWords }}", "{{ frame.bannerWords | safe }}"));
    expect(await plantedPage(planted, hostile)).toContain("<b>bold</b> words");
    // Planted: a handler in the frame.
    const handler = plantedTree("layout.njk", (t) => t.replace('<footer class="', '<footer onclick="x()" class="'));
    expect(frameScripts(await plantedPage(handler, hostile))).toEqual(["handler"]);
  });

  it("FR14: the Default tree is unchanged: no banner, no footer and no names from the settings", async () => {
    const app = appWith(NAMED, { tree: "default" });
    const who = await signIn(app);
    const home = await request(app).get("/").set("Cookie", who.cookie);
    expect(home.status).toBe(200);
    for (const said of ["Service phase", "Built with OspreyFlow", "Accessibility statement", "A department", "Test service", "Tell us what you think."]) {
      expect(home.text, said).not.toContain(said);
    }
    expect(read(TREE_DEFAULT, "layout.njk")).not.toMatch(/frame\./);
    const none = await request(appWith(undefined, { tree: "default" })).get("/session/sign-in");
    expect(none.status).toBe(302);
    // The Default tree serves no statements page.
    const asked = await request(app).get("/accessibility-statement").set("Cookie", who.cookie);
    expect(asked.status).toBe(404);
    // Planted: the frame's words drawn in the Default layout.
    const dir = mkdtempSync(join(tmpdir(), "gf1-default-"));
    scratch.push(dir);
    cpSync(TREE_DEFAULT, dir, { recursive: true });
    writeFileSync(join(dir, "layout.njk"), read(dir, "layout.njk").replace("</body>", "<footer>Built with OspreyFlow, open source.</footer></body>"));
    const plantedApp = appWith(NAMED, { tree: "default", treeDir: dir });
    const p = await signIn(plantedApp);
    expect((await request(plantedApp).get("/").set("Cookie", p.cookie)).text).toContain("Built with OspreyFlow");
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

/** A copy of the switch-on build's identity folder with one template changed: the planted fault (rule 15). */
function plantedIdentity(name: string, change: (text: string) => string): string {
  const dir = mkdtempSync(join(tmpdir(), "gf2-plant-"));
  scratch.push(dir);
  cpSync(switchOnBuild(), dir, { recursive: true });
  const path = join(dir, "templates", name);
  const before = read(path);
  const after = change(before);
  if (after === before) throw new Error(`the plant changed nothing in ${name}`);
  writeFileSync(path, after);
  return dir;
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
    expect(textOf(headerOf(html))).toContain("A department");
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
    // Planted: the logotype drawn whatever the switch.
    const planted = plantedTree("layout.njk", (t) =>
      t.replace('<span class="brand-mark__name">', '<svg class="govuk-header__logotype" aria-label="GOV.UK"></svg><span class="brand-mark__name">'),
    );
    expect(identityParts(await plantedPage(planted, NAMED))).toEqual(["logotype"]);
  });

  it("FR16: with the switch on off gov.uk, the logotype and the service's name; no crown, no GDS Transport, no Crown copyright, no licence line", async () => {
    const html = await page(appWith(OFF_GOVUK, { identityDir: switchOnBuild() }), "/help");
    expect(identityParts(html)).toEqual(["logotype"]);
    expect(textOf(headerOf(html))).toContain("Test service");
    expect(linkedStylesheets(html).some((href) => href.includes("govuk-identity"))).toBe(false);
    // The slim footer, as with the switch off.
    expect(textOf(footerOf(html))).toContain("Run by A department · Built with OspreyFlow, open source.");
    // Planted: the crown drawn under the switch rather than on the address.
    const planted = plantedIdentity("identity-header.njk", (t) => t.replace("{% if frame.crown %}<g", "{% if frame.identity %}<g"));
    expect(identityParts(await page(appWith(OFF_GOVUK, { identityDir: planted }), "/help"))).toEqual(["logotype", "crown"]);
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
    const faces = [...css.text.matchAll(/url\(([^)]+)\)/g)].map((m) => m[1] as string);
    expect(faces).toHaveLength(4);
    const folder = sheet.slice(0, sheet.lastIndexOf("/") + 1);
    for (const face of faces) {
      const got = await request(app).get(folder + face);
      expect(got.status, face).toBe(200);
      expect(got.headers["content-type"]).toMatch(/^font\/woff2?$/);
    }
    // The footer's stops: the frame's two links, then the licence and Crown copyright.
    expect(stops(html).slice(-4)).toEqual(["a: Accessibility statement", "a: Cookies", "a: Open Government Licence v3.0", "a: © Crown copyright"]);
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

  it("FR19: under the Default tree the switch means nothing: no identity, whatever the settings and the build", async () => {
    const app = appWith(ON_GOVUK, { tree: "default", identityDir: switchOnBuild() });
    const who = await signIn(app);
    const home = await request(app).get("/").set("Cookie", who.cookie);
    expect(home.status).toBe(200);
    expect(identityParts(home.text)).toEqual([]);
    expect(read(TREE_DEFAULT, "layout.njk")).not.toMatch(/identity|frame\./);
    // Planted: the identity's header included by the Default layout.
    const dir = mkdtempSync(join(tmpdir(), "gf2-default-"));
    scratch.push(dir);
    cpSync(TREE_DEFAULT, dir, { recursive: true });
    cpSync(join(switchOnBuild(), "templates", "identity-header.njk"), join(dir, "identity-header.njk"));
    writeFileSync(join(dir, "layout.njk"), read(dir, "layout.njk").replace("<body>", '<body>{% set frame = { crown: true } %}{% include "identity-header.njk" %}'));
    const plantedApp = appWith(ON_GOVUK, { tree: "default", treeDir: dir });
    const p = await signIn(plantedApp);
    expect(identityParts((await request(plantedApp).get("/").set("Cookie", p.cookie)).text)).toEqual(["logotype", "crown"]);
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
      expect(identityParts(res.text), name).toEqual(["logotype"]);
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
