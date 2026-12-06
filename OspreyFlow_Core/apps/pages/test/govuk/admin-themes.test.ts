/**
 * Admin › Themes, a section of the Admin page on the GOV.UK tree (slice AD4b; ADR-152 Amendment 6, the owner's answers of 29 November
 * 2026; scenario TH's GOV.UK rows TH27 to TH40 of `spec/08_ACCEPTANCE_SCENARIOS.md`, written first).
 *
 * The real service for the GOV.UK tree, over a fixture Conduit that refuses what the real routes refuse (`./adminThemesConduit.ts`;
 * a logo's refusals are the real check's, read from the shared table the Python side holds to `checked_logo`).
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - the section drawn for a person without the right because its read is public                         -> TH27
 *  - the section served before the session                                                                  -> TH28
 *  - a write by a person without the right sent, or a file read before the refusal                         -> TH29
 *  - a write the Conduit refused said as saved                                                              -> TH30
 *  - a renamed service left unsaid where the sign-in page and the emails still carry the old name until repair-sign-in -> TH64
 *  - the identity drawn as a control                                                                        -> TH31
 *  - `brand`, `govuk_identity` or `_csrf` sent, or the form passed on                                       -> TH32
 *  - a refusal drawn as a generic failure, or the entry lost                                                -> TH33
 *  - the logo's bytes changed, or kept after the call                                                       -> TH34
 *  - a file the Conduit refuses passed, or the old logo dropped                                             -> TH35
 *  - the logo removed on the first press                                                                    -> TH36
 *  - a form outside the anti-forgery check                                                                  -> TH37
 *  - a script, a handler, an inline style, the SVG inlined, a setting not escaped                           -> TH38
 *  - Themes out of its place in the side navigation, or offered to anyone else                             -> TH40
 *  (TH39 is the keyboard walk, `keyboard/admin-themes.spec.ts`.)
 */
import type { Express } from "express";
import { afterEach, describe, expect, it } from "vitest";

import { createApp } from "../../server/app.js";
import { PAGES } from "../../server/pageList.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import { ADMIN_THEMES_WORDS } from "../../server/views/adminThemesWords.js";
import { testClock } from "../support/clock.js";
import { FRAME_READS } from "../support/frameRead.js";
import { cookieFrom, csrfFromPage, request } from "../support/http.js";
import { generateSecret } from "../support/secret.js";
import { bearer, providerFor, textOf } from "../support/studioWorld.js";
import { rightRefusalProblems } from "../batch5/support/refusal.js";
import { ADMINISTER_SYSTEM, ANSWERS, IDENTITY_WORDS, logoFile, themesConduit, WIDER_TABLE, wideRefusal } from "./adminThemesConduit.js";
import type { ThemesConduit, ThemesConduitOptions } from "./adminThemesConduit.js";
import { choicesOf, errorSummaryOf, fieldError, fieldOf } from "../batch5/support/read.js";
import { readFileSync } from "node:fs";

const SECTION = "/admin?section=themes";
const NOWHERE = "/nothing-is-served-here";

const conduits: ThemesConduit[] = [];
afterEach(async () => {
  while (conduits.length > 0) await conduits.pop()?.stop();
});

interface World {
  app: Express;
  conduit: ThemesConduit;
  cookie: string;
  csrf: string;
  logs: string[];
}

async function world(options: Partial<ThemesConduitOptions> & { rights?: string[] } = {}): Promise<World> {
  const token = bearer();
  const { rights, ...rest } = options;
  const conduit = await themesConduit({ readers: [{ token, rights: rights ?? [ADMINISTER_SYSTEM] }], ...rest });
  conduits.push(conduit);
  const logs: string[] = [];
  const app = createApp({
    store: new MemorySessionStore({ clock: testClock() }),
    identityProvider: providerFor(token),
    sessionSecret: generateSecret(48),
    pages: PAGES,
    tree: "govuk",
    forward: { conduitUrl: conduit.url, bodyMaxBytes: 1024, uploadMaxBytes: 1024, upstreamTimeoutSeconds: 2 },
    log: (line: string) => logs.push(line),
  });
  const cookie = cookieFrom(await request(app).get("/session/sign-in"));
  const home = await request(app).get("/").set("Cookie", cookie);
  conduit.calls.splice(0);
  return { app, conduit, cookie, csrf: csrfFromPage(home.text), logs };
}

const getAs = (w: World, path: string) => request(w.app).get(path).set("Cookie", w.cookie);
const post = (w: World, fields: Record<string, string>, withCsrf = true) =>
  request(w.app).post(SECTION).set("Cookie", w.cookie).type("form").send(withCsrf ? { _csrf: w.csrf, ...fields } : fields);
const upload = (w: World, name: string, data: Buffer, withCsrf = true) => {
  const sent = request(w.app).post(SECTION).set("Cookie", w.cookie);
  if (withCsrf) sent.field("_csrf", w.csrf);
  return sent.field("action", "logo").attach("logo", data, { filename: name, contentType: "application/octet-stream" });
};
const calls = (c: ThemesConduit): string[] => c.calls.map((call) => `${call.method} ${call.url}`);
const writes = (c: ThemesConduit) => c.calls.filter((call) => call.method !== "GET");
const strip = (html: string): string => html.replace(/<!--[\s\S]*?-->/g, "");
const mainOf = (html: string): string => /<main\b[^>]*>([\s\S]*?)<\/main>/.exec(strip(html))?.[1] ?? "";
const steady = (html: string): string => html.replace(/nonce="[^"]*"/g, 'nonce="N"').replace(/(name="csrf-token" content=|name="_csrf" value=)"[^"]*"/g, '$1"T"');
const notFoundProblems = (a: { status: number; text: string }, b: { status: number; text: string }): string[] =>
  a.status === 404 && b.status === 404 && steady(a.text) === steady(b.text) ? [] : [`the answer (${a.status}) is not the page of a path nothing serves`];
const FULL = { action: "save", organisation: "Deliveries unit", service_name: "Order tracking", phase: "live", banner_text: "Orders are synthetic." };

describe("Admin › Themes (the govuk tree)", () => {
  it("TH27: a person without administer_system: the 404 page, and the appearance never asked", async () => {
    const w = await world({ rights: ["manage_people", "manage_models", "manage_geospatial", "read_audit"] });
    expect(notFoundProblems(await getAs(w, SECTION), await getAs(w, NOWHERE))).toEqual([]);
    expect(calls(w.conduit)).toEqual(["GET /v1/me/rights"]);
    // Planted: the check is the very one that tells a drawn section from the unknown path.
    const drawn = await getAs(await world(), SECTION);
    expect(notFoundProblems(drawn, await getAs(w, NOWHERE))).not.toEqual([]);
  });

  it("TH28: no session: the sign-in redirect, and nothing asked", async () => {
    const w = await world();
    const res = await request(w.app).get(SECTION);
    expect(res.status).toBe(302);
    expect(res.headers["location"]).toBe("/session/sign-in");
    const sent = await request(w.app).post(SECTION).type("form").send(FULL);
    expect([302, 403]).toContain(sent.status);
    expect(w.conduit.calls).toEqual([]);
  });

  it("TH29: every write by a person without the right: the 404 page, nothing sent, and no file read", async () => {
    const w = await world({ rights: ["manage_people"] });
    const nowhere = await getAs(w, NOWHERE);
    for (const sent of [
      await post(w, FULL),
      await post(w, { action: "remove-logo", confirm: "yes" }),
      await upload(w, "deliveries-unit.png", logoFile("deliveries-unit.png")),
    ]) {
      expect(notFoundProblems(sent, nowhere)).toEqual([]);
    }
    expect(writes(w.conduit)).toEqual([]);
    expect(calls(w.conduit).every((c) => c === "GET /v1/me/rights")).toBe(true);
  });

  // 0.7.5 batch 5 (slice A11; REQ-044): a refusal for want of a right now names the right (rightRefusalProblems); "the 404 page" in this
  // title stays true only for an item the person may not see, a write the section has not, or a refusal that is not the right's.
  it("TH30: the Conduit decides even so: a holder whose write the Conduit refuses 403 gets the 404 page, and no banner", async () => {
    const refusedAll = { status: 403, body: { detail: { error: "right_required", right: ADMINISTER_SYSTEM } } };
    const w = await world({ answers: { "PUT /v1/appearance": refusedAll, "PUT /v1/appearance/logo": refusedAll, "DELETE /v1/appearance/logo": refusedAll } });
    const nowhere = await getAs(w, NOWHERE);
    expect(rightRefusalProblems(await post(w, FULL), ADMINISTER_SYSTEM)).toEqual([]);
    expect(rightRefusalProblems(await upload(w, "deliveries-unit.png", logoFile("deliveries-unit.png")), ADMINISTER_SYSTEM)).toEqual([]);
    expect(rightRefusalProblems(await post(w, { action: "remove-logo", confirm: "yes" }), ADMINISTER_SYSTEM)).toEqual([]);
    const after = await getAs(w, SECTION);
    expect(textOf(mainOf(after.text))).not.toContain(ADMIN_THEMES_WORDS.saved);
  });

  it("TH31: the two facts in words, the form filled from what is in force, the sign-in sentence, and no logo", async () => {
    const w = await world({ appearance: { govuk_identity: false, banner_text: "Orders are synthetic." } });
    const res = await getAs(w, SECTION);
    expect(res.status).toBe(200);
    const main = mainOf(res.text);
    const text = textOf(main);
    expect(text).toContain("The look is the GOV.UK theme. It is changed when the deployment is set up again.");
    expect(text).toContain("The GOV.UK identity is off. It is changed when the deployment is set up again.");
    expect(text).toContain("The sign-in page shows this after the deployment is next restarted.");
    expect(text).toContain("No logo is set.");
    expect(text).toContain("A PNG or an SVG, at most 256 KB and 2,000 by 2,000 pixels.");
    expect(text).toContain("You can enter up to 200 characters.");
    // 0.7.5 batch 5: the fields are read as facts from the pack's markup (`test/batch5/support/read.ts`).
    expect(fieldOf(main, "organisation")).toMatchObject({ name: "organisation", value: "A UK government department" });
    expect(fieldOf(main, "service_name")).toMatchObject({ name: "service_name", value: "Supplier deliveries" });
    expect(choicesOf(main, "phase").filter((c) => c.checked).map((c) => c.value)).toEqual(["beta"]);
    expect(fieldOf(main, "banner_text")).toMatchObject({ name: "banner_text", value: "Orders are synthetic." });
    // The identity and the brand are words, never a control.
    expect(main).not.toMatch(/name="(brand|govuk_identity)"/);
    expect(calls(w.conduit)).toEqual(["GET /v1/me/rights", "GET /v1/appearance", "GET /v1/me/rights", ...FRAME_READS]);
    // The other brand, the identity on, a logo in use.
    const other = await getAs(await world({ appearance: { brand: "ospreyflow", govuk_identity: true }, logo: { data: logoFile("deliveries-unit.png"), type: "image/png" } }), SECTION);
    const said = textOf(mainOf(other.text));
    expect(said).toContain("The look is the OspreyFlow theme.");
    expect(said).toContain("The GOV.UK identity is on.");
    expect(said).toContain("A PNG logo is in use.");
    expect(mainOf(other.text)).toContain('<img src="/v1/appearance/logo" alt="">');
  });

  it("TH32: Save sends one PUT of exactly the Themes keys (the four, and AD4e's seven), then a 303 and the banner, said once", async () => {
    const w = await world();
    const sent = await post(w, { ...FULL, brand: "ospreyflow", govuk_identity: "true" });
    expect(sent.status).toBe(303);
    expect(sent.headers["location"]).toBe(SECTION);
    const put = writes(w.conduit);
    expect(put.map((c) => `${c.method} ${c.url}`)).toEqual(["PUT /v1/appearance"]);
    expect(JSON.parse(put[0]?.body.toString("utf8") ?? "{}")).toEqual({
      service_name: "Order tracking", organisation: "Deliveries unit", phase: "live", banner_text: "Orders are synthetic.",
      // The wider list (slice AD4e), sent as none when the form leaves it empty.
      header_links: null, footer_links: null, footer_statement: null, sign_in_sentence: null, accessibility_statement: null, privacy_notice: null, cookies: null,
    });
    const after = await getAs(w, SECTION);
    expect(textOf(mainOf(after.text))).toContain(ADMIN_THEMES_WORDS.saved);
    expect(choicesOf(mainOf(after.text), "phase").filter((c) => c.checked).map((c) => c.value)).toEqual(["live"]);
    expect(textOf(mainOf((await getAs(w, SECTION)).text))).not.toContain(ADMIN_THEMES_WORDS.saved);
    // An empty field is sent as none, so the Conduit's default holds.
    const blank = await world();
    await post(blank, { ...FULL, banner_text: "", organisation: "" });
    expect(JSON.parse(writes(blank.conduit)[0]?.body.toString("utf8") ?? "{}")).toEqual({ service_name: "Order tracking", organisation: null, phase: "live", banner_text: null, header_links: null, footer_links: null, footer_statement: null, sign_in_sentence: null, accessibility_statement: null, privacy_notice: null, cookies: null });
  });

  it("TH64: a save that changes the service's name says the sign-in page and the emails take it when an operator runs ospreyflow repair-sign-in; one that keeps the name does not (the adviser's answer (b), FC17 part 3)", async () => {
    const LATER = "The sign-in page and the emails take the new name when an operator runs ospreyflow repair-sign-in.";
    const renamed = await world();
    await post(renamed, { ...FULL, service_name: "Order tracking" });
    const said = textOf(mainOf((await getAs(renamed, SECTION)).text));
    expect(said).toContain(ADMIN_THEMES_WORDS.saved);
    expect(said).toContain(LATER);
    const kept = await world();
    await post(kept, { ...FULL, service_name: "Supplier deliveries" });
    const quiet = textOf(mainOf((await getAs(kept, SECTION)).text));
    expect(quiet).toContain(ADMIN_THEMES_WORDS.saved);
    expect(quiet).not.toContain(LATER);
  });

  it("TH33: a refusal is the error summary with the field's own words on its field, the entry kept", async () => {
    const w = await world();
    for (const [fields, field, words] of [
      [{ ...FULL, banner_text: "x".repeat(201) }, "banner_text", "appearance.banner_text must be one line of at most 200 characters"],
      [{ ...FULL, phase: "gamma" }, "phase", "the phase must be alpha, beta, live or none"],
    ] as const) {
      w.conduit.calls.splice(0);
      const res = await post(w, fields);
      expect(res.status).toBe(422);
      const main = mainOf(res.text);
      expect(errorSummaryOf(main)?.items).toEqual([{ words, href: `#${field}` }]);
      expect(main).toContain(`id="${field}-error"`);
      expect(main).toContain('value="Order tracking"');
      expect(writes(w.conduit).length).toBe(1);
    }
    // The identity's refusal, if the Conduit ever sent it here, is said in its own words.
    const identity = await world({ answers: { "PUT /v1/appearance": { status: 422, body: { detail: { error: "appearance_refused", field: "govuk_identity", detail: IDENTITY_WORDS } } } } });
    expect(textOf(mainOf((await post(identity, FULL)).text))).toContain(IDENTITY_WORDS);
  });

  it("TH34: a PNG upload is one PUT of the bytes exactly with their type, a 303, and the bytes kept nowhere", async () => {
    const w = await world();
    const data = logoFile("deliveries-unit.png");
    expect(data.length).toBe(1024);
    const sent = await upload(w, "deliveries-unit.png", data);
    expect(sent.status).toBe(303);
    const put = writes(w.conduit);
    expect(put.map((c) => `${c.method} ${c.url}`)).toEqual(["PUT /v1/appearance/logo"]);
    expect(put[0]?.headers["content-type"]).toBe("image/png");
    expect(put[0]?.body.equals(data)).toBe(true);
    const after = await getAs(w, SECTION);
    expect(textOf(mainOf(after.text))).toContain(ADMIN_THEMES_WORDS.logoSet);
    expect(textOf(mainOf(after.text))).toContain("A PNG logo is in use.");
    // Nothing of the bytes in a log line or a later call.
    const marker = data.subarray(40, 80).toString("latin1");
    expect(w.logs.join("\n")).not.toContain(marker);
    // Nor in what the session carries to the next page (the banner is fixed words).
    expect(after.text).not.toContain(marker);
    const putAt = w.conduit.calls.findIndex((c) => c.method === "PUT");
    expect(w.conduit.calls.slice(putAt + 1).length).toBeGreaterThan(0);
    expect(w.conduit.calls.slice(putAt + 1).some((c) => c.body.includes(data.subarray(40, 80)))).toBe(false);
    // An SVG goes with its own type.
    const s = await world();
    await upload(s, "deliveries-unit.svg", logoFile("deliveries-unit.svg"));
    expect(writes(s.conduit)[0]?.headers["content-type"]).toBe("image/svg+xml");
  });

  it("TH35: each file the Conduit refuses: its own words, and the old logo still drawn", async () => {
    const old = { data: logoFile("deliveries-unit.svg"), type: "image/svg+xml" };
    for (const name of ["nested-onload.svg", "too-large.png", "gif-named-png.png", "too-wide.png"]) {
      const w = await world({ logo: old });
      const res = await upload(w, name, logoFile(name));
      expect(res.status, name).toBe(ANSWERS[name]?.status);
      const said = textOf(mainOf(res.text));
      expect(said, name).toContain(`${ADMIN_THEMES_WORDS.logoNotChanged} ${ANSWERS[name]?.words}`);
      expect(said, name).toContain("An SVG logo is in use.");
      expect(writes(w.conduit).length, name).toBe(1);
    }
    // A file of another kind by its name: the same words, nothing sent.
    const w = await world();
    const res = await upload(w, "logo.gif", Buffer.from("GIF89a"));
    expect(res.status).toBe(422);
    expect(textOf(mainOf(res.text))).toContain("The logo must be a PNG (image/png) or an SVG (image/svg+xml).");
    expect(writes(w.conduit)).toEqual([]);
  });

  it("TH36: Remove the logo asks first, and the DELETE comes only after Yes, remove it", async () => {
    const w = await world({ logo: { data: logoFile("deliveries-unit.png"), type: "image/png" } });
    const page = await getAs(w, SECTION);
    expect(mainOf(page.text)).toContain('href="/admin?section=themes&amp;action=remove-logo"');
    const question = await getAs(w, SECTION + "&action=remove-logo");
    expect(question.status).toBe(200);
    expect(textOf(mainOf(question.text))).toContain("Remove the logo? The header shows the names only.");
    expect(writes(w.conduit)).toEqual([]);
    const unconfirmed = await post(w, { action: "remove-logo" });
    expect(unconfirmed.status).toBe(404);
    expect(writes(w.conduit)).toEqual([]);
    const sent = await post(w, { action: "remove-logo", confirm: "yes" });
    expect(sent.status).toBe(303);
    expect(writes(w.conduit).map((c) => `${c.method} ${c.url}`)).toEqual(["DELETE /v1/appearance/logo"]);
    expect(textOf(mainOf((await getAs(w, SECTION)).text))).toContain(ADMIN_THEMES_WORDS.logoRemoved);
  });

  it("TH37: no _csrf on each of the three forms: refused before the handler, nothing sent", async () => {
    const w = await world();
    for (const sent of [
      await post(w, FULL, false),
      await post(w, { action: "remove-logo", confirm: "yes" }, false),
      await upload(w, "deliveries-unit.png", logoFile("deliveries-unit.png"), false),
    ]) {
      expect(sent.status).toBe(403);
    }
    expect(w.conduit.calls).toEqual([]);
    // The Admin page takes an upload for Themes alone: a multipart form with no token to any other section (here Maps' prefetch and
    // System's save, which act on their query and fields) is refused before its handler, as a url-encoded one is.
    for (const path of ["/admin?section=maps&prefetch=1", "/admin?section=system"]) {
      const forged = await request(w.app).post(path).set("Cookie", w.cookie).field("action", "owners").field("owners_may_be", "people_only");
      expect(forged.status, path).toBe(403);
    }
    expect(w.conduit.calls).toEqual([]);
  });

  it("TH38: no script, no handler, no inline style; the logo only as an img; every setting escaped", async () => {
    const w = await world({ appearance: { banner_text: "<b>x</b>", service_name: '"><script>alert(1)</script>' }, logo: { data: logoFile("deliveries-unit.svg"), type: "image/svg+xml" } });
    const res = await getAs(w, SECTION);
    const main = mainOf(res.text);
    expect(main).not.toMatch(/<script\b/);
    expect(main).not.toMatch(/\son[a-z]+=/i);
    expect(main).not.toMatch(/\sstyle=/i);
    expect(main).not.toMatch(/<svg\b/);
    expect(main).toContain("&lt;b&gt;x&lt;/b&gt;");
    expect(main).not.toContain("<b>x</b>");
    expect(main).toContain("&lt;script&gt;");
    expect((main.match(/<img\b[^>]*>/g) ?? []).every((img) => img === '<img src="/v1/appearance/logo" alt="">')).toBe(true);
  });

  // 0.7.5 lane B2 (FC13; R101): Places and views is retired; Menu (the People group) replaces it.
  it("TH40: Themes is a card of What people see on the Admin index, for a holder of administer_system alone (the 6 December prototype)", async () => {
    const all = ["administer_system", "manage_geospatial", "manage_models", "operate_schedules"];
    const w = await world({ rights: all });
    const res = await getAs(w, "/admin");
    // The index's cards (the 6 December prototype): Themes is What people see's, after the sections this person's rights offer there.
    const at = res.text.indexOf("<h2>What people see</h2>");
    const next = res.text.indexOf("<h2>", at + 1);
    const seen = at === -1 ? "" : res.text.slice(at, next === -1 ? undefined : next);
    expect([...seen.matchAll(/<h3 class="app-card__title"><a [^>]*>([^<]+)<\/a>/g)].map((m) => m[1]).at(-1)).toBe("Themes");
    expect(seen).toContain('href="/admin?section=themes"');
    const other = await getAs(await world({ rights: ["manage_geospatial", "manage_models"] }), "/admin");
    expect(other.text).not.toContain("section=themes");
  });

  it("TH60: the wider list with scripts off: 8 fixed pairs of link fields each, the two wordings and the three statement links; only filled pairs are sent, in order", async () => {
    const w = await world({
      appearance: { header_links: [{ text: "Help", href: "/help" }], privacy_notice: "https://www.example.gov.uk/privacy" },
    });
    const page = mainOf((await getAs(w, SECTION)).text);
    for (const list of ["header_links", "footer_links"]) {
      for (let n = 1; n <= 8; n += 1) {
        expect(fieldOf(page, `${list}-${n}-text`), `${list} ${n}`).toMatchObject({ name: `${list}-${n}-text`, type: "text" });
        expect(fieldOf(page, `${list}-${n}-href`), `${list} ${n}`).toMatchObject({ name: `${list}-${n}-href`, type: "text" });
      }
      expect(page).not.toContain(`id="${list}-9-text"`);
    }
    // Filled from what is in force, each pair in its place.
    expect(fieldOf(page, "header_links-1-text")?.value).toBe("Help");
    expect(fieldOf(page, "header_links-1-href")?.value).toBe("/help");
    expect(fieldOf(page, "privacy_notice")?.value).toBe("https://www.example.gov.uk/privacy");
    for (const area of ["footer_statement", "sign_in_sentence"]) expect(fieldOf(page, area)).toMatchObject({ name: area, type: "textarea" });
    expect(textOf(page)).toContain(ADMIN_THEMES_WORDS.statementHint);
    expect(textOf(page)).toContain(ADMIN_THEMES_WORDS.privacyHint);
    expect(page).not.toMatch(/<script|\son[a-z]+=/);
    // Pairs 1 and 3 filled, 2 blank: one PUT with two links, in that order.
    w.conduit.calls.splice(0);
    const sent = await post(w, {
      ...FULL,
      "footer_links-1-text": "Deliveries guidance", "footer_links-1-href": "/help",
      "footer_links-2-text": "", "footer_links-2-href": "",
      "footer_links-3-text": "Contact us", "footer_links-3-href": "https://www.example.gov.uk/contact",
      footer_statement: "Orders shown here are synthetic.",
      cookies: "",
    });
    expect(sent.status).toBe(303);
    const put = writes(w.conduit);
    expect(put.map((c) => `${c.method} ${c.url}`)).toEqual(["PUT /v1/appearance"]);
    const body = JSON.parse(put[0]?.body.toString("utf8") ?? "{}") as Record<string, unknown>;
    expect(body["footer_links"]).toEqual([{ text: "Deliveries guidance", href: "/help" }, { text: "Contact us", href: "https://www.example.gov.uk/contact" }]);
    expect(body["header_links"]).toBeNull();
    expect(body["footer_statement"]).toBe("Orders shown here are synthetic.");
    expect(body["cookies"]).toBeNull();
    // A refusal names the pair as the form numbers it: the Conduit counts the second link sent, which is the form's third.
    const bad = await post(w, { ...FULL, "footer_links-1-text": "Help", "footer_links-1-href": "/help", "footer_links-3-text": "Elsewhere", "footer_links-3-href": "javascript:alert(1)" });
    expect(bad.status).toBe(422);
    const said = mainOf(bad.text);
    expect(errorSummaryOf(said)?.items).toEqual([{ words: "Footer link 3: the address must start with / or https://.", href: "#footer_links-3-href" }]);
    expect(fieldOf(said, "footer_links-3-href")?.value).toBe("javascript:alert(1)");
    expect(fieldError(said, "footer_links-3-href")).toBe("Footer link 3: the address must start with / or https://.");
  });

  it("TH60: the fixture Conduit refuses the wider list as the real check does, row by row of the shared table", () => {
    const rows = WIDER_TABLE.length;
    expect(rows).toBeGreaterThan(30);
    for (const row of WIDER_TABLE) expect(wideRefusal({ [row.key]: row.value }), JSON.stringify(row).slice(0, 80)).toEqual({ field: row.key, detail: row.detail });
    expect(readFileSync(new URL("../fixtures/appearance_wider/refusals.json", import.meta.url), "utf8")).toContain("Footer link 3");
    // And a good body passes.
    expect(wideRefusal({ header_links: [{ text: "x".repeat(60), href: "/help" }], privacy_notice: "https://www.example.gov.uk/p" })).toBeUndefined();
  });
});
