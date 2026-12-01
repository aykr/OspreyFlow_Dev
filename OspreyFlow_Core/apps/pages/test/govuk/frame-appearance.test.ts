/**
 * The GOV.UK frame draws the appearance in force (slice AD4c; `06_DECISIONS.md` ADR-152 Amendment 6 points 5 and 7; scenario TH's
 * TH41 to TH50 and scenario FR's FR35): the names, the phase and the banner's words from `GET /v1/appearance`, read on the server with no
 * bearer and kept for at most 30 seconds, else the last good answer, else GF1's settings from the environment; the logo in the header as
 * a decorative image; and the logo's own policy kept through the page service's `/v1` door.
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - the person's bearer, or their cookie, sent to the public read                                  -> TH41
 *  - a frame that differs by reader, or by a change of the reader's rights                         -> TH42
 *  - the environment's names drawn when the route has answered                                      -> TH43
 *  - a kept answer with no end, or a save that waits out the 30 seconds in the saver's own process  -> TH44
 *  - a page drawn empty, or a 502, when the Conduit cannot answer; no log line                      -> TH45
 *  - a hand-edited body drawn: an extra key, a phase outside the four, a banner over 200 characters  -> TH46
 *  - the logo inlined, sized by an attribute or a style, or with a text alternative repeating the name -> TH47
 *  - the logo under the pages' policy, or the Conduit's policy carried on another path              -> TH48
 *  - a setting printed unescaped or evaluated as a template                                        -> TH49
 *  - any of this on the Default tree                                                                -> TH50
 *  - `start.ts` not making the source on the GOV.UK tree                                           -> FR35
 * Since 0.7.5 (S3) the frame is the design-system pack's (`packages/themes/govuk/frame.njk`): the header names the service, else the
 * organisation (the organisation is the footer's Run by), never the product (REQ-062); the places and the wider list's header links are
 * the items of GOV.UK Frontend's service navigation, its nav labelled Places.
 * The fixture Conduit (`adminThemesConduit.ts`) answers the public reads as the real routes do, headers included, and can be made to
 * answer as a hand-edited file would, or not at all (rule 15). Synthetic throughout (rule 9).
 */
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import type { Express } from "express";
import { afterEach, describe, expect, it } from "vitest";

import { createApp } from "../../server/app.js";
import { APPEARANCE_KEPT_MS, APPEARANCE_LOG, appearanceSource, readAppearance } from "../../server/appearance.js";
import type { FrameSettings, PagesTree } from "../../server/config.js";
import type { IdentityProvider } from "../../server/identity.js";
import { PAGES } from "../../server/pageList.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import { main } from "../../server/start.js";
import type { Running } from "../../server/start.js";
import { testClock } from "../support/clock.js";
import type { TestClock } from "../support/clock.js";
import { cookieFrom, csrfFromPage, request } from "../support/http.js";
import { generateSecret } from "../support/secret.js";
import { bearer, textOf } from "../support/studioWorld.js";
import { ADMINISTER_SYSTEM, ANSWERS, LOGO_POLICY, logoFile, themesConduit } from "./adminThemesConduit.js";
import type { Appearance, Canned, Reader, ThemesConduit } from "./adminThemesConduit.js";

const CORE = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "..");
/** GF1's settings, from the environment: what the frame falls back to, and never what it draws while the route answers. */
const ENV: FrameSettings = { organisation: "Environment department", serviceName: "Environment service", phase: "alpha", bannerText: "From the environment." };
const ROUTE: Partial<Appearance> = { organisation: "A department", service_name: "Test service", phase: "beta" };
const PNG = "deliveries-unit.png";

const conduits: ThemesConduit[] = [];
const running: Running[] = [];
afterEach(async () => {
  while (running.length > 0) await running.pop()?.stop();
  while (conduits.length > 0) await conduits.pop()?.stop();
});

interface World {
  app: Express;
  conduit: ThemesConduit;
  clock: TestClock;
  logs: string[];
  readers: Reader[];
}
interface WorldOptions {
  appearance?: Partial<Appearance>;
  logo?: { data: Buffer; type: string };
  answers?: Record<string, Canned>;
  readers?: Reader[];
  env?: FrameSettings;
  tree?: PagesTree;
  /** Where the appearance is asked, when not the fixture's own address (a Conduit that cannot be reached). */
  askAt?: string;
}

/** A provider that signs in each reader in turn, with their own bearer. */
function readersInTurn(readers: Reader[]): IdentityProvider {
  let next = 0;
  return {
    async signIn() {
      const reader = readers[next % readers.length] as Reader;
      next += 1;
      return { subject: `sub-${next}`, displayName: "A reader", accessToken: reader.token, refreshToken: `refresh-${reader.token}`, idpSessionExpiresAt: Date.now() + 3600_000 };
    },
  };
}

async function world(options: WorldOptions = {}): Promise<World> {
  const readers = options.readers ?? [{ token: bearer(), rights: ["investigate"] }];
  const conduit = await themesConduit({
    readers,
    appearance: options.appearance ?? ROUTE,
    ...(options.logo ? { logo: options.logo } : {}),
    ...(options.answers ? { answers: options.answers } : {}),
  });
  conduits.push(conduit);
  const clock = testClock();
  const logs: string[] = [];
  const log = (line: string): void => void logs.push(line);
  const app = createApp({
    store: new MemorySessionStore({ clock }),
    identityProvider: readersInTurn(readers),
    sessionSecret: generateSecret(48),
    pages: PAGES,
    tree: options.tree ?? "govuk",
    frame: options.env ?? ENV,
    clock,
    forward: { conduitUrl: conduit.url, bodyMaxBytes: 1024, uploadMaxBytes: 1024, upstreamTimeoutSeconds: 2 },
    appearance: appearanceSource({ conduitUrl: options.askAt ?? conduit.url, clock, log, askMs: 1000 }),
    log,
  });
  return { app, conduit, clock, logs, readers };
}

async function signIn(app: Express | Running["server"]): Promise<{ cookie: string; csrf: string }> {
  const t = app as Parameters<typeof request>[0];
  const res = await request(t).get("/session/sign-in");
  if (res.status !== 302) throw new Error(`sign-in answered ${res.status}`);
  const cookie = cookieFrom(res);
  const home = await request(t).get("/").set("Cookie", cookie);
  return { cookie, csrf: csrfFromPage(home.text) };
}

const getAs = (app: Express | Running["server"], cookie: string, path = "/help") => request(app as Parameters<typeof request>[0]).get(path).set("Cookie", cookie);

async function closedAddress(): Promise<string> {
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = (server.address() as AddressInfo).port;
  await new Promise<void>((resolve) => server.close(() => resolve()));
  return `http://127.0.0.1:${port}`;
}

const strip = (html: string): string => html.replace(/<!--[\s\S]*?-->/g, "");
const headerOf = (html: string): string => /<header\b[^>]*>([\s\S]*?)<\/header>/.exec(strip(html))?.[1] ?? "";
const footerOf = (html: string): string => /<footer\b[^>]*>([\s\S]*?)<\/footer>/.exec(strip(html))?.[1] ?? "";
const bannerOf = (html: string): string => /<div\b[^>]*aria-label="Service phase"[^>]*>([\s\S]*?)<\/div>/.exec(strip(html))?.[1] ?? "";
const titleOf = (html: string): string => textOf(/<title>([\s\S]*?)<\/title>/.exec(html)?.[1] ?? "");
/** The header's navigation, labelled Places: the places the person's rights open, then the wider list's header links. */
const placesNavOf = (html: string): string => /<nav\b[^>]*\baria-label="Places"[^>]*>([\s\S]*?)<\/nav>/.exec(headerOf(html))?.[1] ?? "";
/** Each link of the Places navigation: its words, its address and its rel. */
const navLinks = (html: string): [string, string | undefined, string | undefined][] =>
  [...placesNavOf(html).matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/g)].map((m) => [
    textOf(m[2] as string),
    /\shref="([^"]*)"/.exec(m[1] as string)?.[1],
    /\srel="([^"]*)"/.exec(m[1] as string)?.[1],
  ]);
/** The parts of the frame the appearance draws: the header without the person's places and account, the banner, the footer, the title. */
const appearanceOf = (html: string): string =>
  [
    headerOf(html)
      .replace(/<nav\b[^>]*\baria-label="Places"[\s\S]*?<\/nav>/, "")
      .replace(/<div class="app-account">[\s\S]*?<\/div>/, ""),
    bannerOf(html),
    footerOf(html),
    titleOf(html),
  ]
    .join("\n")
    .replace(/\s+/g, " ");
const appearanceCalls = (c: ThemesConduit) => c.calls.filter((call) => call.method === "GET" && call.url.split("?")[0] === "/v1/appearance");
const sha = (name: string): string => (ANSWERS[name] as { sha256: string }).sha256;

/** The route's real answer, as the fixture builds it, for a forced body that differs from it in one thing. */
const told = (over: Record<string, unknown> = {}): Record<string, unknown> => ({
  brand: "govuk",
  govuk_identity: false,
  service_name: "Test service",
  organisation: "A department",
  phase: "beta",
  ...over,
});

describe("the GOV.UK frame from the appearance in force (scenario TH, slice AD4c)", () => {
  it("TH41: access control: one render of /help asks GET /v1/appearance once, with no Authorization header and no cookie", async () => {
    const w = await world();
    const who = await signIn(w.app);
    w.conduit.calls.splice(0);
    w.clock.advance(APPEARANCE_KEPT_MS / 1000 + 1);
    expect((await getAs(w.app, who.cookie)).status).toBe(200);
    const asked = appearanceCalls(w.conduit);
    expect(asked).toHaveLength(1);
    for (const header of ["authorization", "cookie", "x-csrf-token", "x-forwarded-for", "origin", "referer"]) expect(asked[0]?.headers[header], header).toBeUndefined();
    // The person's own reads are still made as the person: only the public read goes as nobody.
    const own = w.conduit.calls.filter((call) => call.url.startsWith("/v1/me/rights"));
    expect(own.length).toBeGreaterThan(0);
    for (const call of own) expect(call.headers["authorization"]).toBe(`Bearer ${w.readers[0]?.token}`);
  });

  it("TH42: access control: two readers of different rights, and one reader before and after a change of rights, are drawn the same frame", async () => {
    const low: Reader = { token: bearer(), rights: [] };
    const high: Reader = { token: bearer(), rights: ["investigate", "manage_people", ADMINISTER_SYSTEM] };
    const w = await world({ readers: [low, high] });
    const a = await signIn(w.app);
    const b = await signIn(w.app);
    const first = appearanceOf((await getAs(w.app, a.cookie)).text);
    const second = appearanceOf((await getAs(w.app, b.cookie)).text);
    expect(second).toBe(first);
    expect(first).toContain("Test service");
    low.rights.push("investigate", "manage_people");
    expect(appearanceOf((await getAs(w.app, a.cookie)).text)).toBe(first);
    // One answer for everyone: the readers' renders asked the Conduit once between them, within the 30 seconds.
    expect(appearanceCalls(w.conduit)).toHaveLength(1);
  });

  it("TH43: the route's organisation, service name and phase are drawn (FR1 and FR3 from it); the environment's are not", async () => {
    const w = await world();
    const who = await signIn(w.app);
    const html = (await getAs(w.app, who.cookie)).text;
    // The header names the service (REQ-062); the organisation is the footer's Run by, below.
    expect(textOf(headerOf(html))).toContain("Test service");
    expect(textOf(headerOf(html))).not.toContain("OspreyFlow");
    expect(titleOf(html)).toMatch(/· Test service$/);
    expect(textOf(bannerOf(html))).toContain("Beta");
    expect(textOf(bannerOf(html))).toContain("This is a new service.");
    expect(textOf(footerOf(html))).toContain("Run by A department");
    for (const part of ["Environment department", "Environment service", "Alpha", "From the environment."]) expect(html).not.toContain(part);
  });

  it("TH44: an answer is kept for 30 seconds and no longer; a save in Admin › Themes is drawn on the saver's next page", async () => {
    const admin: Reader = { token: bearer(), rights: [ADMINISTER_SYSTEM] };
    const w = await world({ readers: [admin] });
    const who = await signIn(w.app);
    expect(textOf(headerOf((await getAs(w.app, who.cookie)).text))).toContain("Test service");
    w.conduit.state.appearance.service_name = "Renamed service";
    w.clock.advance(29);
    expect(textOf(headerOf((await getAs(w.app, who.cookie)).text))).toContain("Test service");
    w.clock.advance(2);
    expect(textOf(headerOf((await getAs(w.app, who.cookie)).text))).toContain("Renamed service");
    // The save drops this process's kept answer: no wait for the next page.
    const saved = await request(w.app)
      .post("/admin?section=themes")
      .set("Cookie", who.cookie)
      .type("form")
      .send({ _csrf: who.csrf, action: "save", organisation: "A department", service_name: "Saved service", phase: "beta", banner_text: "" });
    expect(saved.status).toBe(303);
    expect(textOf(headerOf((await getAs(w.app, who.cookie, saved.headers["location"] as string)).text))).toContain("Saved service");
    // A question already asked when the save drops the kept answer does not become the kept answer after it.
    const source = appearanceSource({ conduitUrl: w.conduit.url, clock: w.clock });
    const before = appearanceCalls(w.conduit).length;
    const inFlight = source.current();
    source.forget();
    w.conduit.state.appearance.service_name = "After the save";
    await inFlight;
    expect((await source.current())?.themes.serviceName).toBe("After the save");
    expect(appearanceCalls(w.conduit).length - before).toBe(2);
  });

  it("TH45: with the Conduit unreachable the kept answer is drawn, else GF1's settings; never an empty frame or a 502; one log line each time", async () => {
    const w = await world();
    const who = await signIn(w.app);
    expect(textOf(headerOf((await getAs(w.app, who.cookie)).text))).toContain("Test service");
    w.conduit.answers["GET /v1/appearance"] = { status: 0, body: null };
    w.logs.splice(0);
    w.clock.advance(31);
    const kept = await getAs(w.app, who.cookie);
    expect(kept.status).toBe(200);
    expect(textOf(headerOf(kept.text))).toContain("Test service");
    expect(w.logs.filter((line) => line === APPEARANCE_LOG.unreachable)).toHaveLength(1);
    // A 5xx is the same fallback, said with its status.
    w.conduit.answers["GET /v1/appearance"] = { status: 503, body: { detail: "the appearance settings are not running" } };
    w.clock.advance(31);
    expect(textOf(headerOf((await getAs(w.app, who.cookie)).text))).toContain("Test service");
    expect(w.logs).toContain(APPEARANCE_LOG.status(503));

    // Never a good answer: GF1's settings, from the environment.
    const cold = await world({ askAt: await closedAddress() });
    const someone = await signIn(cold.app);
    const page = await getAs(cold.app, someone.cookie);
    expect(page.status).toBe(200);
    expect(textOf(headerOf(page.text))).toContain("Environment service");
    expect(textOf(footerOf(page.text))).toContain("Run by Environment department");
    expect(textOf(bannerOf(page.text))).toContain("From the environment.");
    expect(cold.logs).toContain(APPEARANCE_LOG.unreachable);
  });

  it("TH46: a body with an extra key, a phase outside the four, a banner over 200 characters or of two lines, or a strange logo is not drawn", async () => {
    const bodies: Record<string, unknown>[] = [
      told({ path: "/run/osprey/appearance-settings/appearance.yaml" }),
      told({ changed_by: "someone" }),
      told({ phase: "gamma" }),
      told({ banner_text: "x".repeat(201) }),
      told({ banner_text: "one\ntwo" }),
      told({ service_name: "" }),
      told({ logo: { address: "https://elsewhere.example/logo.png", sha256: sha(PNG) } }),
      told({ logo: { address: "/v1/appearance/logo", sha256: "not-a-digest" } }),
      (({ brand: _b, ...rest }) => rest)(told()),
    ];
    for (const body of bodies) {
      const w = await world({ answers: { "GET /v1/appearance": { status: 200, body } } });
      const who = await signIn(w.app);
      const html = (await getAs(w.app, who.cookie)).text;
      expect(textOf(headerOf(html)), JSON.stringify(body)).toContain("Environment service");
      expect(html, JSON.stringify(body)).not.toContain("Test service");
      expect(w.logs, JSON.stringify(body)).toContain(APPEARANCE_LOG.invalid);
    }
    // The limits' own edge is drawn: a banner of exactly 200 characters, and a logo the route would tell.
    expect(readAppearance(told({ banner_text: "y".repeat(200) }))?.themes.bannerText).toBe("y".repeat(200));
    expect(readAppearance(told({ logo: { address: "/v1/appearance/logo", sha256: sha(PNG) } }))?.logo).toEqual({ sha256: sha(PNG) });
    // A kept good answer stands when the next is not valid.
    const w = await world();
    const who = await signIn(w.app);
    w.conduit.answers["GET /v1/appearance"] = { status: 200, body: told({ phase: "gamma", service_name: "Gamma service" }) };
    w.clock.advance(31);
    const html = (await getAs(w.app, who.cookie)).text;
    expect(textOf(headerOf(html))).toContain("Test service");
    expect(html).not.toContain("Gamma service");
  });

  it("TH47: a logo set: the header's image with its digest in the address and an empty text alternative, the name beside it as text", async () => {
    const w = await world({ logo: { data: logoFile(PNG), type: "image/png" } });
    const who = await signIn(w.app);
    const header = headerOf((await getAs(w.app, who.cookie)).text);
    const images = [...header.matchAll(/<img\b[^>]*>/g)].map((m) => m[0]);
    expect(images).toEqual([`<img class="app-header__logo" src="/v1/appearance/logo?v=${sha(PNG)}" alt="">`]);
    // The name beside it, as text: the service navigation's service name follows the image.
    expect(header).toMatch(
      /<img class="app-header__logo"[^>]*>\s*<div class="govuk-service-navigation__container">\s*<span class="govuk-service-navigation__service-name">\s*<a href="\/" class="govuk-service-navigation__link">\s*Test service\s*<\/a>/,
    );
    expect(header).not.toMatch(/\sstyle=|\swidth=|\sheight=|<svg\b/);
    // The stylesheet fixes its height (never an attribute).
    expect(readFileSync(join(CORE, "packages", "design", "primitives.css"), "utf8")).toMatch(/\.app-header__logo \{[^}]*height: var\(--sp-32\)/);
    // A new logo is a new address.
    w.conduit.state.logo = { data: logoFile("deliveries-unit.svg"), type: "image/svg+xml", sha256: sha("deliveries-unit.svg") };
    w.clock.advance(31);
    expect(headerOf((await getAs(w.app, who.cookie)).text)).toContain(`src="/v1/appearance/logo?v=${sha("deliveries-unit.svg")}"`);
    // No logo: the names only, as GF1 draws them.
    const bare = await world();
    const someone = await signIn(bare.app);
    expect(headerOf((await getAs(bare.app, someone.cookie)).text)).not.toContain("<img");
  });

  it("TH48: the logo keeps its own policy through the page service; every other /v1 answer keeps the service's", async () => {
    const w = await world({
      logo: { data: logoFile(PNG), type: "image/png" },
      // A policy the Conduit sent on another path is never carried.
      answers: { "GET /v1/appearance": { status: 200, body: told(), headers: { "Content-Security-Policy": "default-src *" } } },
    });
    const who = await signIn(w.app);
    const logo = await getAs(w.app, who.cookie, `/v1/appearance/logo?v=${sha(PNG)}`);
    expect(logo.status).toBe(200);
    expect(logo.headers["content-security-policy"]).toBe(LOGO_POLICY);
    expect(logo.headers["x-content-type-options"]).toBe("nosniff");
    expect(logo.headers["content-type"]).toBe("image/png");
    expect(logo.headers["etag"]).toBe(`"${sha(PNG)}"`);
    const other = await getAs(w.app, who.cookie, "/v1/appearance");
    expect(other.headers["content-security-policy"]).toContain("default-src 'self'");
    expect(other.headers["content-security-policy"]).not.toContain("sandbox");
    expect(other.headers["etag"]).toBeUndefined();
    // Matched on the canonical path alone: another spelling is not the logo.
    const spelled = await getAs(w.app, who.cookie, "/v1/Appearance/logo");
    expect(spelled.headers["content-security-policy"] ?? "").not.toBe(LOGO_POLICY);
    // Before the cutover the workspace's nginx is the door: its /v1 location adds no header and hides none, so the Conduit's pass.
    const nginx = readFileSync(join(CORE, "apps", "workspace", "nginx.conf.template"), "utf8");
    const v1 = /location \/v1\/ \{([\s\S]*?)\n {4}\}/.exec(nginx)?.[1] ?? "";
    expect(v1).toContain("proxy_pass");
    expect(v1).not.toMatch(/^\s*(add_header|proxy_hide_header|more_clear_headers)\b/m);
    expect(nginx).not.toMatch(/^\s{0,4}add_header\b/m);
  });

  it("TH49: every setting is escaped: a service name of markup and a banner of template syntax are printed as text", async () => {
    const w = await world({ appearance: { ...ROUTE, service_name: "<script>x</script>", banner_text: "{{ 7*7 }} {% if 1 %}" } });
    const who = await signIn(w.app);
    const html = (await getAs(w.app, who.cookie)).text;
    expect(html).not.toContain("<script>x</script>");
    expect(headerOf(html)).toContain("&lt;script&gt;x&lt;/script&gt;");
    expect(bannerOf(html)).toContain("{{ 7*7 }} {% if 1 %}");
    expect(bannerOf(html)).not.toContain("49");
  });

  it("TH50: the Default tree is unchanged: no appearance read, no logo", async () => {
    const w = await world({ tree: "default", logo: { data: logoFile(PNG), type: "image/png" } });
    const who = await signIn(w.app);
    expect((await getAs(w.app, who.cookie, "/")).status).toBeLessThan(500);
    expect((await getAs(w.app, who.cookie, "/studio")).status).toBeLessThan(500);
    expect(appearanceCalls(w.conduit)).toEqual([]);
    expect(w.app.locals["appearance"]).toBeUndefined();
    // And `start.ts` makes no source for it.
    const conduit = await themesConduit({ readers: [{ token: bearer(), rights: [] }], appearance: ROUTE });
    conduits.push(conduit);
    const started = await main(
      { OSPREY_PAGES_PORT: "0", OSPREY_PAGES_SESSION_SECRET: generateSecret(48), OSPREY_PAGES_CONDUIT_URL: conduit.url, OSPREY_PAGES_PUBLIC_ORIGIN: "https://pages.example.invalid" },
      { log: () => undefined, error: () => undefined, exit: () => undefined },
      { store: new MemorySessionStore(), host: "127.0.0.1", assets: null, identityProvider: readersInTurn([{ token: bearer(), rights: [] }]) },
    );
    if (started) running.push(started);
    expect(started).toBeDefined();
    const someone = await signIn(started!.server);
    await getAs(started!.server, someone.cookie, "/");
    expect(appearanceCalls(conduit)).toEqual([]);
  });

  it("FR35: the service as it starts on the GOV.UK tree draws the frame from GET /v1/appearance, its own settings the fallback", async () => {
    const reader: Reader = { token: bearer(), rights: ["investigate"] };
    const conduit = await themesConduit({ readers: [reader], appearance: ROUTE });
    conduits.push(conduit);
    const said: string[] = [];
    const started = await main(
      {
        OSPREY_PAGES_PORT: "0",
        OSPREY_PAGES_SESSION_SECRET: generateSecret(48),
        OSPREY_PAGES_TREE: "govuk",
        OSPREY_PAGES_CONDUIT_URL: conduit.url, OSPREY_PAGES_PUBLIC_ORIGIN: "https://pages.example.invalid",
        OSPREY_PAGES_ORGANISATION: "Environment department",
        OSPREY_PAGES_SERVICE_NAME: "Environment service",
      },
      { log: () => undefined, error: (line: string) => said.push(line), exit: () => undefined },
      { store: new MemorySessionStore(), host: "127.0.0.1", assets: null, identityProvider: readersInTurn([reader]) },
    );
    if (started) running.push(started);
    expect(started).toBeDefined();
    const who = await signIn(started!.server);
    const html = (await getAs(started!.server, who.cookie)).text;
    expect(textOf(headerOf(html))).toContain("Test service");
    expect(textOf(footerOf(html))).toContain("Run by A department");
    expect(html).not.toContain("Environment department");
    expect(html).not.toContain("Environment service");
    expect(appearanceCalls(conduit).length).toBeGreaterThan(0);
    for (const call of appearanceCalls(conduit)) expect(call.headers["authorization"]).toBeUndefined();
    // The read answered well: nothing of the fallback is said (the session event's line is another route's, which this fixture does not serve).
    expect(said.filter((line) => line.startsWith("pages: appearance:"))).toEqual([]);
  });

  it("TH61: the wider list drawn: header links after the places, footer links then the statement links in place of GF1's, then the statement", async () => {
    const reader: Reader = { token: bearer(), rights: ["investigate"] };
    const w = await world({
      readers: [reader],
      appearance: {
        ...ROUTE,
        header_links: [{ text: "Help", href: "/help" }, { text: "Department", href: "https://www.example.gov.uk/" }],
        footer_links: [{ text: "Guidance", href: "/help" }, { text: "Department", href: "https://www.example.gov.uk/" }],
        footer_statement: "Orders shown here are synthetic.",
        accessibility_statement: "https://www.example.gov.uk/accessibility",
        privacy_notice: "/help#privacy",
      },
    });
    const who = await signIn(w.app);
    const html = (await getAs(w.app, who.cookie)).text;
    // The header links, after the places the person's rights open, in the same navigation; an `https://` one with its rel.
    expect(navLinks(html)).toEqual([
      ["The Glass", "/cases", undefined],
      ["Help", "/help", undefined],
      ["Department", "https://www.example.gov.uk/", "noopener noreferrer"],
    ]);
    const footer = footerOf(html);
    const links = [...footer.matchAll(/<a\b([^>]*)>([^<]*)<\/a>/g)].map((m) => [m[2], /href="([^"]*)"/.exec(m[1] as string)?.[1]]);
    // A footer link to an `https://` address takes its rel too; the statements' links are the deployment's own and take none.
    expect([...footer.matchAll(/<a\b([^>]*)>([^<]*)<\/a>/g)].filter((m) => /\srel="noopener noreferrer"/.test(m[1] as string)).map((m) => m[2])).toEqual(["Department"]);
    expect(links).toEqual([
      ["Guidance", "/help"],
      ["Department", "https://www.example.gov.uk/"],
      ["Accessibility statement", "https://www.example.gov.uk/accessibility"],
      ["Cookies", "/accessibility-statement#cookies"],
      ["Privacy notice", "/help#privacy"],
      ["About this service", "/about"],
    ]);
    expect(footer).not.toContain('href="/accessibility-statement"');
    expect(footer).toMatch(/<p class="govuk-footer__meta-custom">Orders shown here are synthetic\.<\/p>/);
    expect(html).not.toMatch(/target=/);
    // Unset, GF1's own two targets, no privacy link, and no header link after the places.
    const bare = await world();
    const someone = await signIn(bare.app);
    const plain = footerOf((await getAs(bare.app, someone.cookie)).text);
    expect([...plain.matchAll(/href="([^"]*)"/g)].map((m) => m[1])).toEqual(["/accessibility-statement", "/accessibility-statement#cookies", "/about"]);
    expect(navLinks((await getAs(bare.app, someone.cookie)).text)).toEqual([["The Glass", "/cases", undefined]]);
  });

  it("TH62: a link text of markup in a hand-edited answer is not drawn: the strict reading refuses the body, and the fallback is drawn", async () => {
    for (const over of [
      { header_links: [{ text: "<script>x</script>", href: "/help" }] },
      { footer_links: [{ text: "Help", href: "javascript:alert(1)" }] },
      { footer_links: [{ text: "Help", href: "/help", target: "_blank" }] },
      { footer_statement: "{{ 7*7 }}" },
      { privacy_notice: "//elsewhere.example/" },
      { header_links: Array.from({ length: 9 }, (_, n) => ({ text: `L${n}`, href: "/help" })) },
    ]) {
      const w = await world({ answers: { "GET /v1/appearance": { status: 200, body: told(over) } } });
      const who = await signIn(w.app);
      const html = (await getAs(w.app, who.cookie)).text;
      expect(html, JSON.stringify(over)).not.toContain("<script>x</script>");
      expect(textOf(headerOf(html)), JSON.stringify(over)).toContain("Environment service");
      expect(w.logs, JSON.stringify(over)).toContain(APPEARANCE_LOG.invalid);
    }
    expect(readAppearance(told({ header_links: [{ text: "Help", href: "/help" }] }))?.wider.headerLinks).toEqual([{ text: "Help", href: "/help", outside: false }]);
  });

  it("TH63: every page's stops take the header links after the places and the footer links before the statements", async () => {
    const w = await world({ appearance: { ...ROUTE, header_links: [{ text: "Help", href: "/help" }], footer_links: [{ text: "Guidance", href: "/help" }] } });
    const who = await signIn(w.app);
    const html = strip((await getAs(w.app, who.cookie)).text);
    const stops = [...html.matchAll(/<(a|button)\b[^>]*>([\s\S]*?)<\/\1>/g)].map((m) => textOf(m[2] as string));
    // The service's name links to Home (GOV.UK Frontend's service navigation), before the places.
    expect(stops.slice(0, 6)).toEqual(["Skip to main content", "Test service", "The Glass", "Help", "Sign out", "Your account"]);
    expect(stops.slice(-4)).toEqual(["Guidance", "Accessibility statement", "Cookies", "About this service"]);
  });
});
