// ADR-115 E2: the sign-in card's behaviour on Keycloak's own pages (`harness/sign_in_form.js`), run
// in jsdom against the markup Keycloak 26.0.8 rendered when measured: `#kc-form-login` with
// `#username`, `#password` and `#kc-login`; `#kc-reset-password-form` with `#username`. Validation is
// on submit, never on keystroke, in the handoff's own words; a field in error says so to assistive
// technology (`aria-invalid`, `aria-describedby`). The live proof against a real Keycloak is
// `tests/harness/test_sign_in_page_live.py`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(new URL("../../../OspreyFlow_Core/package.json", import.meta.url));
const { JSDOM } = require("jsdom");
const SCRIPT = readFileSync(new URL("../../../OspreyFlow_Core/harness/sign_in_form.js", import.meta.url), "utf8");

const LOGIN = `
<header class="pf-v5-c-login__main-header"><h1 id="kc-page-title">Sign in</h1></header>
<form id="kc-form-login" action="/login" method="post">
  <div class="pf-v5-c-form__group"><label for="username">Email or username</label>
    <span class="pf-v5-c-form-control"><input id="username" name="username" type="text"></span></div>
  <div class="pf-v5-c-form__group"><label for="password">Password</label>
    <div class="pf-v5-c-input-group"><span class="pf-v5-c-form-control"><input id="password" name="password" type="password"></span></div></div>
  __FORGOT__
  <div id="kc-form-buttons"><button id="kc-login" name="login" type="submit">Sign in</button></div>
</form>`;
// Keycloak 26.0.8's login form disables its button as it submits (`onsubmit="login.disabled = true;
// return true;"`, read from a live page): a refused submit must give the button back, or a corrected
// form cannot be sent at all — found by the live test, which timed out on the second click.
const FORGOT = `<div class="pf-v5-c-login__main-footer-band"><a href="/realms/osprey/login-actions/reset-credentials?x=1">Forgot password?</a></div>`;
const RESET = `
<h1 id="kc-page-title">Reset your password</h1>
<form id="kc-reset-password-form" action="/reset" method="post">
  <div class="pf-v5-c-form__group"><label for="username">Email or username</label>
    <span class="pf-v5-c-form-control"><input id="username" name="username" type="text"></span></div>
  <div class="pf-v5-c-form__group"><div class="pf-v5-c-form__actions">
    <button id="kc-form-buttons" type="submit">Submit</button>
    <a class="pf-v5-c-button pf-m-secondary pf-m-block" href="/login">Back to sign in</a></div></div>
</form>
<div id="kc-info" class="login-pf-signup"><div id="kc-info-wrapper">For OspreyFlow accounts only.</div></div>`;

const HELP_HREF = "https://glass.example.test/sign-in-help";
const SIGN_IN = { serviceName: "Prison Intelligence", accountHelp: null, helpHref: HELP_HREF };

function page(body, { resetByEmail = true, keycloakDisables = false, signIn = SIGN_IN, title = "Prison Intelligence" } = {}) {
  const dom = new JSDOM(`<!doctype html><head><title>${title}</title></head><body>${body}</body>`, { runScripts: "outside-only" });
  if (keycloakDisables) {
    // What a browser does with Keycloak's `onsubmit="login.disabled = true; return true;"`: an
    // inline handler, registered at parse, so it runs before this script's. jsdom does not put the
    // form's named controls in an inline handler's scope, so it is modelled here as the same thing.
    const form = dom.window.document.getElementById("kc-form-login");
    form.addEventListener("submit", () => { form.elements.namedItem("login").disabled = true; });
  }
  dom.window.eval(`window.OSPREY_RESET_BY_EMAIL = ${resetByEmail};\nwindow.OSPREY_SIGN_IN = ${JSON.stringify(signIn)};\n` + SCRIPT);
  dom.window.document.dispatchEvent(new dom.window.Event("DOMContentLoaded"));
  return dom.window;
}

function submit(window, values) {
  const doc = window.document;
  for (const [id, value] of Object.entries(values)) doc.getElementById(id).value = value;
  const form = doc.querySelector("form");
  const event = new window.Event("submit", { cancelable: true });
  form.dispatchEvent(event);
  return { sent: !event.defaultPrevented, error: (id) => {
    const field = doc.getElementById(id);
    const describedBy = field.getAttribute("aria-describedby");
    return field.getAttribute("aria-invalid") === "true" ? doc.getElementById(describedBy)?.textContent : null;
  } };
}

test("an empty form says what each field needs, and is not sent", () => {
  const result = submit(page(LOGIN.replace("__FORGOT__", FORGOT)), { username: "  ", password: "" });
  assert.equal(result.sent, false);
  assert.equal(result.error("username"), "Enter your sign-in name");
  assert.equal(result.error("password"), "Enter your password");
});

test("an address that is not one, and a username with a space, are named as such", () => {
  const window = page(LOGIN.replace("__FORGOT__", FORGOT));
  assert.equal(submit(window, { username: "j.okafor@acme", password: "x" }).error("username"),
    "Enter your sign-in name in the correct format, like name@organisation.gov.uk");
  assert.equal(submit(window, { username: "j okafor", password: "x" }).error("username"),
    "Your sign-in name can only use letters, numbers, dots, hyphens and underscores, with no spaces");
});

test("a well-formed address or username and a password are sent, and earlier errors cleared", () => {
  const window = page(LOGIN.replace("__FORGOT__", FORGOT));
  submit(window, { username: "", password: "" });
  for (const username of ["j.okafor", "name@organisation.gov.uk"]) {
    const result = submit(window, { username, password: "correct-horse-1" });
    assert.equal(result.sent, true);
    assert.equal(result.error("username"), null);
    assert.equal(window.document.querySelectorAll(".osprey-field-error").length, 0);
  }
});

test("nothing is said while typing, only on submit", () => {
  const window = page(LOGIN.replace("__FORGOT__", FORGOT));
  const field = window.document.getElementById("username");
  field.value = "j okafor";
  field.dispatchEvent(new window.Event("input"));
  assert.equal(field.getAttribute("aria-invalid"), null);
});

const cantSignIn = (w) => [...w.document.querySelectorAll("a")].find((x) => x.textContent.trim() === "I can't sign in");

test("N9 decision 2: \"I can't sign in\" leads to the deployment's account-help page when one is set", () => {
  const w = page(LOGIN.replace("__FORGOT__", FORGOT), { signIn: { ...SIGN_IN, accountHelp: "https://help.example.test/accounts" } });
  const link = cantSignIn(w);
  assert.equal(link.getAttribute("href"), "https://help.example.test/accounts");
  assert.equal(link.getAttribute("rel"), "noopener noreferrer");
  // The account-help page wins over the identity provider's own reset, with mail or without.
  const none = page(LOGIN.replace("__FORGOT__", ""), { resetByEmail: false, signIn: { ...SIGN_IN, accountHelp: "https://help.example.test/accounts" } });
  assert.equal(cantSignIn(none).getAttribute("href"), "https://help.example.test/accounts");
});

test("N9 decision 2: with no account-help page and mail on, it leads to the password reset, and the old link is gone", () => {
  const w = page(LOGIN.replace("__FORGOT__", FORGOT));
  assert.equal(cantSignIn(w).getAttribute("href"), "/realms/osprey/login-actions/reset-credentials?x=1");
  assert.equal([...w.document.querySelectorAll("a")].filter((x) => /forgot/i.test(x.textContent)).length, 0);
  assert.equal(w.document.querySelectorAll("a[href*='reset-credentials']").length, 1);
});

test("N9 decision 2: with neither, it leads to the short ask-your-administrator page, and says no more than the link", () => {
  const w = page(LOGIN.replace("__FORGOT__", ""), { resetByEmail: false });
  assert.equal(cantSignIn(w).getAttribute("href"), HELP_HREF);
  assert.equal(w.document.querySelector(".osprey-no-reset"), null);
  assert.equal(w.document.querySelector(".osprey-card-foot"), null);
  assert.ok(!w.document.body.textContent.includes("No account yet?"));
  assert.ok(!w.document.body.textContent.includes("Forgot your password?"));
});

test("with no address for that page either, the way out is a sentence, never a dead link", () => {
  const w = page(LOGIN.replace("__FORGOT__", ""), { resetByEmail: false, signIn: { ...SIGN_IN, helpHref: null } });
  assert.equal(cantSignIn(w), undefined);
  assert.ok(w.document.querySelector(".osprey-cant-sign-in").textContent.includes("Ask your administrator"));
});

test("\"I can't sign in\" comes after the Continue button, in the form's own reading order", () => {
  const w = page(LOGIN.replace("__FORGOT__", FORGOT));
  const button = w.document.getElementById("kc-login");
  assert.ok(button.compareDocumentPosition(cantSignIn(w)) & w.Node.DOCUMENT_POSITION_FOLLOWING);
});

test("the name field and the password field are the browser's to help with: autocomplete, no spellcheck, a real password type", () => {
  const w = page(LOGIN.replace("__FORGOT__", FORGOT));
  const name = w.document.getElementById("username");
  const password = w.document.getElementById("password");
  assert.equal(name.getAttribute("autocomplete"), "username");
  assert.equal(name.getAttribute("spellcheck"), "false");
  assert.equal(password.getAttribute("autocomplete"), "current-password");
  assert.equal(password.getAttribute("type"), "password");
});

test("N9: the title names the service, as the prototype's \"Sign in to <service>\"", () => {
  const w = page(LOGIN.replace("__FORGOT__", FORGOT));
  assert.equal(w.document.getElementById("kc-page-title").textContent, "Sign in to Prison Intelligence");
  // With no service name written into the settings, the realm's display name (the header's text) is the service.
  const header = `<div id="kc-header-wrapper"><span class="osprey-wordmark"><span aria-hidden="true"><b>Osprey</b>Flow</span><span class="osprey-visually-hidden">Harbour Watch</span></span></div>`;
  const named = page(header + LOGIN.replace("__FORGOT__", FORGOT), { signIn: { ...SIGN_IN, serviceName: null } });
  assert.equal(named.document.getElementById("kc-page-title").textContent, "Sign in to Harbour Watch");
});

test("N9: no password is masked by style, and the script never changes a field's type", () => {
  assert.ok(!SCRIPT.includes("text-security"));
  const w = page(LOGIN.replace("__FORGOT__", FORGOT));
  assert.equal(w.document.getElementById("password").type, "password");
});

test("the reset page checks the address or username, and its button says what it sends", () => {
  const window = page(RESET);
  assert.equal(window.document.querySelector("#kc-reset-password-form [type=submit]").textContent, "Send reset link");
  const result = submit(window, { username: "" });
  assert.equal(result.sent, false);
  assert.equal(result.error("username"), "Enter your sign-in name or email address.");
  assert.equal(submit(window, { username: "j.okafor" }).sent, true);
});

test("after a reset is sent, the card says to check your email, with a way back to sign in", () => {
  const sent = `<div class="pf-v5-c-alert pf-m-success"><span class="kc-feedback-text">If an account matches what you entered, a reset link is on its way.</span></div>`;
  const window = page(sent + LOGIN.replace("__FORGOT__", FORGOT));
  const doc = window.document;
  assert.equal(doc.getElementById("kc-page-title").textContent, "Check your email");
  assert.equal(doc.getElementById("kc-form-login").hidden, true);
  const back = [...doc.querySelectorAll("button")].find((b) => b.textContent === "Back to sign in");
  back.click();
  assert.equal(doc.getElementById("kc-form-login").hidden, false);
  assert.equal(doc.getElementById("kc-page-title").textContent, "Sign in to Prison Intelligence");
});

test("a refused submit gives Keycloak's button back, so the corrected form can be sent", () => {
  const window = page(LOGIN.replace("__FORGOT__", FORGOT), { keycloakDisables: true });
  submit(window, { username: "", password: "" });
  assert.equal(window.document.getElementById("kc-login").disabled, false);
});

test("a field's error sits directly under the field's own box", () => {
  const window = page(LOGIN.replace("__FORGOT__", ""), { resetByEmail: false });
  submit(window, { username: "j.okafor", password: "" });
  const group = window.document.getElementById("password").closest(".pf-v5-c-form__group");
  const after = [...group.children].map((c) => c.className);
  assert.equal(after.indexOf("osprey-field-error"), after.indexOf("pf-v5-c-input-group") + 1, after.join(" "));
});

test("the reset page's instruction leads the card, under its title, as the handoff has it", () => {
  const doc = page(RESET).document;
  const form = doc.getElementById("kc-reset-password-form");
  const info = doc.getElementById("kc-info");
  assert.equal(info.nextElementSibling, form);
  assert.ok(info.classList.contains("osprey-lead"));
});

// --- N9: the GOV.UK error summary --------------------------------------------------------------------------------
const summaryOf = (w) => w.document.querySelector(".osprey-error-summary");
const summaryLinks = (w) => [...summaryOf(w).querySelectorAll("a")].map((a) => [a.textContent, a.getAttribute("href")]);

test("N9: a refused submit puts an error summary at the top of the card, linked to each field in error", () => {
  const w = page(LOGIN.replace("__FORGOT__", FORGOT));
  submit(w, { username: "", password: "" });
  const summary = summaryOf(w);
  assert.ok(summary, "a summary is drawn");
  assert.equal(summary.querySelector("h2").textContent, "There is a problem");
  assert.deepEqual(summaryLinks(w), [["Enter your sign-in name", "#username"], ["Enter your password", "#password"]]);
  // At the top: before the title's own header, and a live region for a screen reader.
  const header = w.document.querySelector(".pf-v5-c-login__main-header");
  assert.ok(summary.compareDocumentPosition(header) & w.Node.DOCUMENT_POSITION_FOLLOWING);
  assert.equal(summary.getAttribute("role"), "alert");
});

test("N9: focus moves to the summary, so a screen reader says it first", () => {
  const w = page(LOGIN.replace("__FORGOT__", FORGOT));
  submit(w, { username: "", password: "" });
  assert.equal(w.document.activeElement, summaryOf(w));
  assert.equal(summaryOf(w).getAttribute("tabindex"), "-1");
});

test("N9: the page title gets \"Error: \" while there is a summary, and loses it when the form is sent right", () => {
  const w = page(LOGIN.replace("__FORGOT__", FORGOT));
  submit(w, { username: "", password: "" });
  assert.equal(w.document.title, "Error: Prison Intelligence");
  submit(w, { username: "", password: "" });
  assert.equal(w.document.title, "Error: Prison Intelligence", "never twice");
  submit(w, { username: "j.okafor", password: "correct-horse-1" });
  assert.equal(w.document.title, "Prison Intelligence");
  assert.equal(summaryOf(w), null);
});

test("N9: a summary link goes to a field that exists, and each field in error says so to assistive technology", () => {
  const w = page(LOGIN.replace("__FORGOT__", FORGOT));
  submit(w, { username: "", password: "" });
  for (const [, href] of summaryLinks(w)) {
    const field = w.document.querySelector(href);
    assert.ok(field, href);
    assert.equal(field.getAttribute("aria-invalid"), "true");
  }
});

test("N9: the identity provider's own refusal is lifted into the same summary, linked to the name field", () => {
  const refused = `<div class="pf-v5-c-alert pf-m-danger"><span class="pf-v5-screen-reader">Error alert:</span><span class="pf-v5-c-alert__title">That sign-in name and password do not match an account. Check for typos.</span></div>`;
  const w = page(refused + LOGIN.replace("__FORGOT__", FORGOT));
  assert.deepEqual(summaryLinks(w), [["That sign-in name and password do not match an account. Check for typos.", "#username"]]);
  assert.equal(w.document.querySelector(".pf-v5-c-alert").hidden, true);
  assert.equal(w.document.getElementById("username").getAttribute("aria-invalid"), "true");
  assert.equal(w.document.getElementById("password").getAttribute("aria-invalid"), "true");
  assert.equal(w.document.activeElement, summaryOf(w));
  assert.equal(w.document.title, "Error: Prison Intelligence");
});

// Measured on a real Keycloak 26.0 (N9's live proof, 11 December 2026): the refusal is not an alert but the password field's own helper text,
// `#input-error-password`, with the password's box marked `pf-m-error`. A fixture that drew it as an alert, as the first two tests above do, let
// the theme's lift find nothing on the real page for as long as it was the only shape under test (CLAUDE.md rule 15, second worked example).
test("N9: the refusal Keycloak 26.0 really draws (the password's helper text) is lifted into the summary, and its own copy is hidden", () => {
  const said = "That sign-in name and password do not match an account. Check for typos, or ask your administrator to reset your sign-in.";
  const real = `<div class="pf-v5-c-form__helper-text" aria-live="polite"><div class="pf-v5-c-helper-text"><div class="pf-v5-c-helper-text__item pf-m-error" id="input-error-password"><span class="pf-v5-c-helper-text__item-text pf-m-error kc-feedback-text">${said}</span></div></div></div>`;
  const w = page(LOGIN.replace("__FORGOT__", FORGOT).replace("</form>", `${real}</form>`));
  assert.deepEqual(summaryLinks(w), [[said, "#username"]]);
  assert.equal(w.document.getElementById("input-error-password").closest(".pf-v5-c-form__helper-text").hidden, true);
  assert.equal(w.document.getElementById("username").getAttribute("aria-invalid"), "true");
  assert.equal(w.document.getElementById("password").getAttribute("aria-invalid"), "true");
  assert.equal(w.document.title, "Error: Prison Intelligence");
});

test("R263: the reset form names both a sign-in name and an email address when empty; the sign-in form names only the name", () => {
  const reset = page(RESET);
  const sent = submit(reset, { username: "" });
  assert.equal(sent.sent, false);
  assert.deepEqual(summaryLinks(reset), [["Enter your sign-in name or email address.", "#username"]]);
  const signIn = page(LOGIN.replace("__FORGOT__", FORGOT));
  submit(signIn, { username: "", password: "x" });
  assert.deepEqual(summaryLinks(signIn)[0], ["Enter your sign-in name", "#username"]);
});

test("N9: a page with nothing wrong has no summary and an untouched title", () => {
  const w = page(LOGIN.replace("__FORGOT__", FORGOT));
  assert.equal(summaryOf(w), null);
  assert.equal(w.document.title, "Prison Intelligence");
});

test("N9: a success notice (a reset link on its way) is not an error and is not lifted", () => {
  const sent = `<div class="pf-v5-c-alert pf-m-success"><span class="kc-feedback-text">If an account matches what you entered, a reset link is on its way.</span></div>`;
  const w = page(sent + LOGIN.replace("__FORGOT__", FORGOT));
  assert.equal(summaryOf(w), null);
});

test("N9: the identity provider's own error page says to try later and whom to tell", () => {
  const w = page(`<h1 id="kc-page-title">Sorry, there is a problem with the service</h1><div id="kc-error-message"><p class="instruction">Action expired.</p></div>`);
  const lines = [...w.document.querySelectorAll("#kc-error-message p")].map((p) => p.textContent);
  assert.deepEqual(lines, ["Action expired.", "Try again later.", "If it keeps happening, tell an administrator."]);
  assert.equal(w.document.getElementById("kc-page-title").textContent, "Sorry, there is a problem with the service");
});

test("N9 (rule 13): Keycloak's positive tabindex numbers are taken off, so the reading order is the page's own and the link follows the button", () => {
  const numbered = LOGIN.replace("__FORGOT__", FORGOT).replace('id="username"', 'tabindex="2" id="username"').replace('id="password"', 'tabindex="3" id="password"')
    .replace('id="kc-login"', 'tabindex="7" id="kc-login"').replace('<a href="/realms', '<a tabindex="6" href="/realms');
  const w = page(numbered);
  assert.equal(w.document.querySelectorAll("[tabindex]").length, 0);
});

test("N9: a summary link puts the cursor in the field it names", () => {
  const w = page(LOGIN.replace("__FORGOT__", FORGOT));
  submit(w, { username: "", password: "" });
  const link = summaryOf(w).querySelector("a[href='#password']");
  link.dispatchEvent(new w.MouseEvent("click", { bubbles: true, cancelable: true }));
  assert.equal(w.document.activeElement, w.document.getElementById("password"));
});
