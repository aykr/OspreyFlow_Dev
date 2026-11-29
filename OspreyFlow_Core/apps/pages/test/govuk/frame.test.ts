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
import { frameView } from "../../server/frame.js";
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
import { generateSecret } from "../support/secret.js";
import { bearer, providerFor, textOf } from "../support/studioWorld.js";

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
    // The row's route stays empty until GF2, the row's last part, writes it.
    const row = /^ {2}- id: govuk-frame\n([\s\S]*?)(?=^ {2}- id:|^#)/m.exec(read(PAGES_DIR, "FUNCTIONS.yaml"))?.[1] ?? "";
    expect(row).toMatch(/^ {4}route: ""$/m);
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
    for (const path of ["/help", "/accessibility-statement"]) {
      const res = await request(app).get(path).set("Cookie", who.cookie);
      expect(res.status, path).toBe(200);
      expect(textOf(headerOf(res.text)), path).toContain("A department");
    }
    expect(conduit.calls).toEqual([]);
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
