// N9: the identity provider's sign-in page, rendered with no stack. The theme is the generated one (`harness/keycloak_theme.py`, run in the
// project's own Python), the markup is Keycloak 26.0.8's `keycloak.v2` login page as the card's script was measured against it (see
// `harness/sign_in_form.js`), and the GOV.UK Frontend stylesheet is the build's own (`packages/themes/govuk/signinAssets.mjs`). What is not
// here is Keycloak's own PatternFly sheet, so a capture from this is the theme's layer alone: the live proof against a real identity
// provider (`live_sign_in.test.mjs`) is the one that shows the two together.
//
// Used by `keyboard_sign_in.test.mjs` (rule 13) and by whoever captures the page for a comparison with the prototype.
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const CORE = fileURLToPath(new URL("../../../OspreyFlow_Core/", import.meta.url));
const BUILD = fileURLToPath(new URL("../../", import.meta.url));
const require = createRequire(new URL("../../../OspreyFlow_Core/package.json", import.meta.url));

/** The python that can import the harness: `OSPREY_PYTHON`, else the project's own virtual environment, else `python3`. */
function python() {
  return process.env.OSPREY_PYTHON || join(CORE, ".venv", "bin", "python");
}

const RENDER = `
import json, sys
from harness.keycloak_theme import read_tokens, render_login_theme
from schemas.deployment import AppearanceConfig
brand, mail, help_page = sys.argv[1], sys.argv[2] == "1", sys.argv[3] or None
appearance = AppearanceConfig(brand=brand, service_name="OspreyFlow preview", organisation="Preview organisation", phase="beta", banner_text="Preview: synthetic data only.") if brand == "govuk" else AppearanceConfig(service_name="OspreyFlow preview")
files = render_login_theme(read_tokens(), reset_by_email=mail, appearance=appearance, glass_origin="https://glass.example.test", account_help=help_page, marking="OFFICIAL")
print(json.dumps(files))
`;

/** The generated theme's files for a variant ("govuk" or "ospreyflow"), or null when this machine cannot run the harness. */
export function renderTheme({ brand, mail = false, accountHelp = "" }) {
  const run = spawnSync(python(), ["-c", RENDER, brand, mail ? "1" : "0", accountHelp], {
    cwd: CORE,
    env: { ...process.env, PYTHONPATH: [".", "packages", BUILD].join(":"), PYTHONDONTWRITEBYTECODE: "1" },
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });
  if (run.status !== 0) return null;
  return JSON.parse(run.stdout);
}

/** The GOV.UK Frontend stylesheet as the build writes it for the sign-in page. */
export async function govukStylesheet() {
  const { buildSigninAssets } = await import(new URL("../../../OspreyFlow_Core/packages/themes/govuk/signinAssets.mjs", import.meta.url));
  const out = mkdtempSync(join(tmpdir(), "osprey-signin-assets-"));
  buildSigninAssets(out, {});
  return readFileSync(join(out, "govuk-frontend.css"), "utf8");
}

const PATH = "login/resources/";
const header = (brand) =>
  brand === "govuk"
    ? "OspreyFlow preview"
    : '<span class="osprey-wordmark"><span aria-hidden="true"><b>Osprey</b>Flow</span><span class="osprey-visually-hidden">OspreyFlow preview</span></span>';

const FORGOT = `<div class="pf-v5-c-form__group"><span><a tabindex="6" href="/realms/osprey/login-actions/reset-credentials?client_id=probe">I can't sign in</a></span></div>`;

const REFUSAL = "That sign-in name and password do not match an account. Check for typos, or ask your administrator to reset your sign-in. Five failed attempts lock the account for 15 minutes.";

/** Keycloak 26.0's login page, as measured: the markup the card's script is written against. `state` is "signin"; "refused" (a wrong password as
 *  Keycloak 26.0 really draws it: the password's helper text, measured on a real server by N9's live proof, 11 December 2026); "refused-alert" (the
 *  older alert shape, which the script still lifts); or "error". */
function markup({ brand, mail, state }) {
  const helper =
    state === "refused"
      ? `<div class="pf-v5-c-form__helper-text" aria-live="polite"><div class="pf-v5-c-helper-text"><div class="pf-v5-c-helper-text__item pf-m-error" id="input-error-password"><span class="pf-v5-c-helper-text__item-text pf-m-error kc-feedback-text">${REFUSAL}</span></div></div></div>`
      : "";
  const refused =
    state === "refused-alert"
      ? `<div class="pf-v5-c-alert pf-m-danger pf-m-inline"><span class="pf-v5-screen-reader">Error alert:</span><h4 class="pf-v5-c-alert__title"><span class="kc-feedback-text">${REFUSAL}</span></h4></div>`
      : "";
  const body =
    state === "error"
      ? `<div id="kc-error-message"><p class="instruction">Action expired. Please continue with login now.</p></div>`
      : `${refused}<form id="kc-form-login" class="pf-v5-c-form" action="#" method="post">
  <div class="pf-v5-c-form__group"><div class="pf-v5-c-form__group-label"><label for="username" class="pf-v5-c-form__label"><span class="pf-v5-c-form__label-text">Sign-in name</span></label></div>
    <span class="pf-v5-c-form-control"><input tabindex="2" id="username" name="username" type="text" autofocus autocomplete="username"></span></div>
  <div class="pf-v5-c-form__group"><div class="pf-v5-c-form__group-label"><label for="password" class="pf-v5-c-form__label"><span class="pf-v5-c-form__label-text">Password</span></label></div>
    <div class="pf-v5-c-input-group"><span class="pf-v5-c-form-control"><input tabindex="3" id="password" name="password" type="password" autocomplete="current-password"></span></div>${helper}</div>
  ${mail ? FORGOT.replace("I can't sign in", "Forgot password?") : ""}
  <div id="kc-form-buttons" class="pf-v5-c-form__group pf-m-action"><input tabindex="7" id="kc-login" class="pf-v5-c-button pf-m-primary pf-m-block" name="login" type="submit" value="Continue"></div>
</form>`;
  const title = state === "error" ? "Sorry, there is a problem with the service" : "Sign in";
  return `<div class="pf-v5-c-login"><div class="pf-v5-c-login__container">
<header class="pf-v5-c-login__header"><div id="kc-header" class="pf-v5-c-brand"><div id="kc-header-wrapper" class="pf-v5-c-login__header-wrapper">${header(brand)}</div></div></header>
<main class="pf-v5-c-login__main"><div class="pf-v5-c-login__main-header"><h1 class="pf-v5-c-title pf-m-3xl" id="kc-page-title">${title}</h1></div>
<div class="pf-v5-c-login__main-body">${body}</div></main></div></div>`;
}

/** The page as one document, with the theme's two stylesheets and three scripts in the order Keycloak's theme properties load them. */
export function page({ files, brand, mail = false, state = "signin" }) {
  const scripts = [files[PATH + "js/osprey-theme.js"], files[PATH + "js/osprey-sign-in.js"], files[PATH + "js/govuk-chrome.js"]].filter(Boolean);
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Sign in to OspreyFlow preview</title>
<style>${files[PATH + "css/osprey.css"]}</style></head><body>${markup({ brand, mail, state })}
${scripts.map((s) => `<script>${s.replace(/<\/script>/g, "<\\/script>")}</script>`).join("\n")}</body></html>`;
}

/** Opens a Chromium page on the static document, with the GOV.UK stylesheet served at the address the theme imports it from. */
export async function open(browser, { files, brand, mail, state, viewport = { width: 1440, height: 900 }, css }) {
  const context = await browser.newContext({ viewport, locale: "en-GB" });
  const tab = await context.newPage();
  await tab.route("https://id.example.test/**", async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === "/assets/govuk/govuk-frontend.css") return route.fulfill({ contentType: "text/css", body: css ?? "" });
    if (url.pathname === "/") return route.fulfill({ contentType: "text/html", body: page({ files, brand, mail, state }) });
    return route.fulfill({ contentType: "text/html", body: `<!doctype html><title>${url.pathname}</title><h1>${url.pathname}</h1>` });
  });
  await tab.route(/^https:\/\/(glass|help)\.example\.test\//, (route) =>
    route.fulfill({ contentType: "text/html", body: `<!doctype html><title>glass</title><h1>${new URL(route.request().url()).pathname}</h1>` }),
  );
  // The stylesheet's @import is relative to the page, so the page is served at the same origin as the stylesheet.
  await tab.goto("https://id.example.test/");
  return { context, tab };
}

export async function chromium() {
  return require("playwright").chromium;
}
