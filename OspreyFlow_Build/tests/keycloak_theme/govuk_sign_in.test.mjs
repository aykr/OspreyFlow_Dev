// ADR-132 Amendment 2: on the identity provider's sign-in page under the GOV.UK brand, the shared
// light and dark script holds the page light and draws no theme button, and `govuk_chrome.js` adds
// the GOV.UK header, skip link and footer, and names the service in the page title. Without the
// brand, the script behaves as before.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(new URL("../../../OspreyFlow_Core/package.json", import.meta.url));
const { JSDOM } = require("jsdom");
const THEME = readFileSync(new URL("../../../OspreyFlow_Core/harness/theme_cookie.js", import.meta.url), "utf8");
const CHROME = readFileSync(new URL("../../../OspreyFlow_Core/packages/themes/govuk/govuk_chrome.js", import.meta.url), "utf8");

/** A page like Keycloak's sign-in page, with the scripts run in the order the theme loads them. */
function page({ brand, cookie = "ospreyflow_theme=dark", settings, url = "http://id.govuk.ospreyflow.localhost:8081/realms/osprey/" } = {}) {
  const dom = new JSDOM(
    '<!doctype html><html><head><title>Sign in to OspreyFlow</title></head><body><main><form id="kc-form-login"><input name="username"></form></main></body></html>',
    { url, runScripts: "outside-only" },
  );
  dom.window.document.cookie = cookie;
  if (brand) dom.window.eval(`document.documentElement.setAttribute("data-brand", "${brand}");`);
  dom.window.eval(THEME);
  if (settings) {
    dom.window.eval(`window.OSPREY_GOVUK = ${JSON.stringify(settings)};`);
    dom.window.eval(CHROME);
  }
  return dom.window;
}

const SETTINGS = {
  serviceName: "Prison Intelligence",
  organisation: null,
  phase: "beta",
  glassOrigin: "http://govuk.ospreyflow.localhost:8081",
};

test("under GOV.UK the page is light whatever was chosen, with no theme button", () => {
  const win = page({ brand: "govuk" });
  assert.equal(win.document.documentElement.getAttribute("data-theme"), "light");
  assert.equal(win.document.getElementById("osprey-theme-toggle"), null);
  win.ospreyTheme.set("dark");
  assert.equal(win.document.documentElement.getAttribute("data-theme"), "light");
});

test("without a brand the saved choice and the button are as before", () => {
  const win = page({});
  assert.equal(win.document.documentElement.getAttribute("data-theme"), "dark");
  assert.ok(win.document.getElementById("osprey-theme-toggle"));
});

test("the GOV.UK header, skip link and footer are added in reading order", () => {
  const win = page({ brand: "govuk", settings: { ...SETTINGS, govukIdentity: true } });
  // A link's name as a screen reader gets it here: its text, or the label on its logo.
  const nameOf = (a) => a.textContent.trim() || a.querySelector("[aria-label]")?.getAttribute("aria-label") || "";
  const links = [...win.document.querySelectorAll("a[href]")].map((a) => [nameOf(a), a.getAttribute("href")]);
  const names = links.map(([name]) => name);
  assert.equal(names[0], "Skip to main content");
  assert.ok(names[1].includes("GOV.UK"));
  assert.deepEqual(links.find(([n]) => n === "Accessibility statement"), [
    "Accessibility statement",
    SETTINGS.glassOrigin + "/accessibility-statement.html",
  ]);
  assert.ok(names.indexOf("Cookies") > names.indexOf("Accessibility statement"));
  const phase = win.document.querySelector('[aria-label="Service phase"]');
  assert.ok(phase && phase.textContent.includes("Beta"));
});

// N9 (R242 and R246, decision 1), which reverses ADR-132 Amendment 5 (the owner's ruling of 4 November 2026) for the sign-in
// page: the grey service band is back, under the black organisation bar and above the phase banner, as in the prototype's
// `#errors` screen. It names the service as text (the visitor is signed out: there is nothing to link to and no place to go);
// GOV.UK Frontend's own service-navigation component is not used, so no stylesheet of its changes the band's colour. The page
// title still names the service, as the Glass's does.
test("the grey service band names the service, under the header and above the phase banner, and the title names it too", () => {
  const win = page({ brand: "govuk", settings: SETTINGS });
  const doc = win.document;
  const band = doc.querySelector(".osprey-service-band");
  assert.ok(band, "the band is drawn");
  assert.equal(band.textContent.trim(), "Prison Intelligence");
  assert.equal(band.querySelector("a"), null, "text, not a link");
  assert.equal(doc.querySelector(".govuk-service-navigation"), null);
  const header = doc.querySelector(".govuk-header");
  const phase = doc.querySelector('[aria-label="Service phase"]');
  assert.ok(header.compareDocumentPosition(band) & win.Node.DOCUMENT_POSITION_FOLLOWING);
  assert.ok(band.compareDocumentPosition(phase) & win.Node.DOCUMENT_POSITION_FOLLOWING);
  assert.equal(doc.title, "Prison Intelligence \u2013 GOV.UK");
});

test("without a service name there is no band to draw, and the title falls back as the Glass's does", () => {
  const win = page({ brand: "govuk", settings: { ...SETTINGS, serviceName: null, organisation: "Ministry of Examples" } });
  assert.equal(win.document.title, "Ministry of Examples \u2013 GOV.UK");
  assert.equal(win.document.querySelector(".osprey-service-band"), null);
  assert.equal(win.document.querySelector(".govuk-service-navigation"), null);
});

test("a service name in the band is text, never markup", () => {
  const hostile = "<img src=x onerror=alert(1)>";
  const win = page({ brand: "govuk", settings: { ...SETTINGS, serviceName: hostile } });
  assert.equal(win.document.querySelector("img[src=x]"), null);
  assert.equal(win.document.querySelector(".osprey-service-band").textContent.trim(), hostile);
});

// N9: the OFFICIAL strip, the deployment's own marking, above the black bar (the pages frame's first layer).
test("the marking strip is the deployment's marking, a labelled region above the header", () => {
  const win = page({ brand: "govuk", settings: { ...SETTINGS, marking: "OFFICIAL-SENSITIVE" } });
  const doc = win.document;
  const strip = doc.querySelector(".osprey-marking");
  assert.equal(strip.textContent, "OFFICIAL-SENSITIVE");
  assert.equal(strip.getAttribute("role"), "region");
  assert.equal(strip.getAttribute("aria-label"), "Protective marking");
  assert.ok(strip.compareDocumentPosition(doc.querySelector(".govuk-header")) & win.Node.DOCUMENT_POSITION_FOLLOWING);
  const skip = doc.querySelector("a.govuk-skip-link");
  assert.ok(skip.compareDocumentPosition(strip) & win.Node.DOCUMENT_POSITION_FOLLOWING, "the skip link stays first");
});

test("a marking is text, never markup, and none given draws no strip", () => {
  const hostile = "<b>X</b>";
  const win = page({ brand: "govuk", settings: { ...SETTINGS, marking: hostile } });
  assert.equal(win.document.querySelector(".osprey-marking b"), null);
  assert.equal(win.document.querySelector(".osprey-marking").textContent, hostile);
  assert.equal(page({ brand: "govuk", settings: SETTINGS }).document.querySelector(".osprey-marking"), null);
});

// N9: the black bar carries the organisation's initials beside its name, as the pages' frame's does, drawn for a screen reader as nothing.
test("with no GOV.UK identity the black bar draws the organisation's initials, hidden from a screen reader, beside its name", () => {
  const win = page({ brand: "govuk", settings: { ...SETTINGS, organisation: "Ministry of Examples" } });
  const initials = win.document.querySelector(".govuk-header .osprey-header-initials");
  assert.equal(initials.textContent, "ME");
  assert.equal(initials.getAttribute("aria-hidden"), "true");
  assert.ok(win.document.querySelector(".govuk-header").textContent.includes("Ministry of Examples"));
});

test("the skip link's target is the page's main content, focusable", () => {
  const win = page({ brand: "govuk", settings: SETTINGS });
  const skip = win.document.querySelector("a.govuk-skip-link");
  const target = win.document.getElementById(skip.getAttribute("href").slice(1));
  assert.ok(target && target.contains(win.document.getElementById("kc-form-login")));
  assert.equal(target.getAttribute("tabindex"), "-1");
});

test("a service name in the page title is text, never markup", () => {
  const hostile = "<img src=x onerror=alert(1)>";
  const win = page({ brand: "govuk", settings: { ...SETTINGS, serviceName: hostile } });
  assert.equal(win.document.title, `${hostile} \u2013 GOV.UK`);
});

const SIGN_IN = readFileSync(new URL("../../../OspreyFlow_Core/harness/sign_in_form.js", import.meta.url), "utf8");
const LOGIN_FORM = `<form id="kc-form-login" action="/login" method="post">
  <input id="username" name="username" type="text"><input id="password" name="password" type="password">
  <div class="pf-v5-c-login__main-footer-band"><a href="/reset">Forgot password?</a></div>
  <div id="kc-form-buttons"><button id="kc-login" name="login" type="submit">Sign in</button></div>
</form>`;

/** The card script on a sign-in page, with or without the GOV.UK brand, and no mail server. */
function card(brand) {
  const dom = new JSDOM(`<!doctype html><html><body>${LOGIN_FORM}</body></html>`, { runScripts: "outside-only" });
  if (brand) dom.window.eval(`document.documentElement.setAttribute("data-brand", "${brand}");`);
  dom.window.eval('window.OSPREY_RESET_BY_EMAIL = false;\nwindow.OSPREY_SIGN_IN = {"serviceName": "Prison Intelligence", "accountHelp": null, "helpHref": "https://glass.example.test/sign-in-help"};\n' + SIGN_IN);
  dom.window.document.dispatchEvent(new dom.window.Event("DOMContentLoaded"));
  return dom.window.document.body.textContent;
}

// R102 (FC17 part 3, ee9337124): the card's words name no product under either brand.
test("the card's words name no product, under GOV.UK and without it", () => {
  assert.ok(card().includes("I can't sign in") && !card().includes("OspreyFlow"), "the plain card names no product");
  const govuk = card("govuk");
  assert.ok(govuk.includes("I can't sign in"));
  assert.ok(!govuk.includes("OspreyFlow"));
});

// WCAG 3.1.1 Language of Page (A): Keycloak's `keycloak.v2` template writes `lang` on `<html>` only
// when the realm has internationalisation on, which this realm does not, so the sign-in page had
// none (found by the GDS baseline audit's axe scan of the live sign-in page, 1 November 2026).
// The shared script names the page English, as the Glass's own `index.html` does, under both brands;
// a `lang` Keycloak did write is left as it is. Shown red before the script set it.
for (const brand of [undefined, "govuk"]) {
  test(`the sign-in page is marked English (${brand ?? "ospreyflow"} brand)`, () => {
    const win = page({ brand });
    assert.equal(win.document.documentElement.getAttribute("lang"), "en");
  });
}

test("a lang Keycloak wrote is kept", () => {
  const dom = new JSDOM('<!doctype html><html lang="cy"><head></head><body></body></html>', {
    url: "http://id.ospreyflow.localhost/realms/osprey/",
    runScripts: "outside-only",
  });
  dom.window.eval(THEME);
  assert.equal(dom.window.document.documentElement.getAttribute("lang"), "cy");
});

// ADR-132 Amendment 7: the deployment's own banner text on the sign-in page, as in the Glass.
const DISCLAIMER = "Demonstration only: this is not a government service, and all data is synthetic.";

test("the deployment's banner text follows the phase's tag and the service's sentence, as the pages' frame says it", () => {
  const win = page({ brand: "govuk", settings: { ...SETTINGS, bannerText: DISCLAIMER } });
  const phase = win.document.querySelector('[aria-label="Service phase"]');
  assert.ok(phase.textContent.includes("Beta"));
  assert.equal(phase.querySelector(".govuk-phase-banner__text").textContent, `This is a new service. ${DISCLAIMER}`);
});

test("with no phase the banner text is shown alone, as text, never markup", () => {
  const hostile = "<b>Demonstration</b> only";
  const win = page({ brand: "govuk", settings: { ...SETTINGS, phase: "none", bannerText: hostile } });
  const phase = win.document.querySelector('[aria-label="Service phase"]');
  assert.equal(phase.textContent.trim(), hostile);
  assert.equal(phase.querySelector("b"), null);
  assert.equal(phase.querySelector(".govuk-tag"), null);
});

test("with no phase and no banner text there is no banner", () => {
  const win = page({ brand: "govuk", settings: { ...SETTINGS, phase: "none" } });
  assert.equal(win.document.querySelector('[aria-label="Service phase"]'), null);
});


// ADR-132 Amendment 7 (the owner, 13 November 2026): off gov.uk the sign-in page's footer has no crown,
// no Crown copyright and no Open Government Licence line; on gov.uk it is as it was.
test("off gov.uk the footer keeps its words and links and drops everything of the Crown", () => {
  const win = page({ brand: "govuk", settings: { ...SETTINGS, organisation: "Ministry of Examples" } });
  const footer = win.document.querySelector(".govuk-footer");
  assert.equal(footer.querySelector(".govuk-footer__crown"), null);
  assert.equal(footer.querySelector(".govuk-footer__licence-logo"), null);
  assert.ok(!/Crown copyright|Open Government Licence/.test(footer.textContent));
  assert.ok(footer.textContent.includes("Run by Ministry of Examples"));
  assert.ok(footer.textContent.includes("Built with OspreyFlow, open source."));
  assert.ok(footer.querySelector('a[href$="/accessibility-statement.html"]'));
  assert.ok(footer.querySelector('a[href$="/cookies.html"]'));
});

test("on gov.uk the footer is as it was, Crown and all", () => {
  const win = page({ brand: "govuk", settings: { ...SETTINGS, govukIdentity: true }, url: "https://id.prison-intelligence.service.gov.uk/realms/osprey/" });
  const footer = win.document.querySelector(".govuk-footer");
  assert.ok(footer.querySelector(".govuk-footer__crown"));
  assert.ok(/Crown copyright/.test(footer.textContent));
  assert.ok(/Open Government Licence/.test(footer.textContent));
});

// ADR-132 Amendment 8 (the owner, 13 November 2026): off gov.uk the sign-in page's header has no crown,
// as its footer has none (Amendment 7); the GOV.UK word mark stays. On gov.uk it is as it was.
test("off gov.uk the header draws no crown, the word mark kept", () => {
  const win = page({ brand: "govuk", settings: { ...SETTINGS, govukIdentity: true } });
  const logo = win.document.querySelector(".govuk-header__logotype");
  assert.ok(logo);
  assert.equal(logo.querySelector("g"), null);
  assert.ok(logo.querySelector(".govuk-logo-dot"));
  assert.equal(logo.getAttribute("aria-label"), "GOV.UK");
});

test("on gov.uk the header draws the crown", () => {
  const win = page({ brand: "govuk", settings: { ...SETTINGS, govukIdentity: true }, url: "https://id.prison-intelligence.service.gov.uk/realms/osprey/" });
  assert.ok(win.document.querySelector(".govuk-header__logotype g"));
});

// ADR-152 decision 14, invariant I9 (the owner's ruling of 23 November 2026, answer A): the switch is the only thing that turns
// the GOV.UK identity on, so a settings object with no `govukIdentity` key (one written before the switch existed) is OFF.
// It draws no logotype and no crown anywhere, on a gov.uk address too.
for (const url of ["https://id.prison-intelligence.service.gov.uk/realms/osprey/", "http://id.govuk.ospreyflow.localhost:8081/realms/osprey/"]) {
  test(`a settings object with no govukIdentity key draws no crown and no GOV.UK identity (${new URL(url).hostname})`, () => {
    assert.ok(!("govukIdentity" in SETTINGS));
    const win = page({ brand: "govuk", settings: { ...SETTINGS, organisation: "Ministry of Examples" }, url });
    const doc = win.document;
    assert.equal(doc.querySelector(".govuk-header__logotype"), null);
    assert.equal(doc.querySelector(".govuk-header svg"), null);
    assert.equal(doc.querySelector(".govuk-footer__crown"), null);
    assert.equal(doc.querySelector(".govuk-footer__licence-logo"), null);
    assert.ok(!/Crown copyright|Open Government Licence/.test(doc.body.textContent));
    assert.ok(doc.querySelector(".govuk-header").textContent.includes("Ministry of Examples"));
  });
}
