// N9, CLAUDE.md rule 13: the sign-in page's new actions are reachable and work by keyboard alone, in a real browser (Chromium), against the
// generated theme on Keycloak 26.0.8's measured markup (`static_sign_in.mjs`, no stack): Continue, then "I can't sign in", in that order; Enter on
// "I can't sign in" goes where decision 2 says; a refused form's error summary takes focus, and Enter on its link puts the cursor in the field.
// The "Go to Home" link of the pages' own 404 page is the pages' keyboard spec's (`apps/pages/test/govuk/keyboard/error-pages.spec.ts`).
//
// Skips, in words, where the harness cannot be run (no Python that imports it) or no Chromium is installed: a skip is never a pass.
import { test } from "node:test";
import assert from "node:assert/strict";

import { chromium, govukStylesheet, open, renderTheme } from "./static_sign_in.mjs";

const THEMES = {
  govuk: renderTheme({ brand: "govuk" }),
  ospreyflow: renderTheme({ brand: "ospreyflow" }),
  govukWithHelp: renderTheme({ brand: "govuk", accountHelp: "https://help.example.test/accounts" }),
  govukMail: renderTheme({ brand: "govuk", mail: true }),
};
const skip = Object.values(THEMES).some((t) => t === null) && "the harness could not be run here (set OSPREY_PYTHON to a Python that imports it)";

let browser;
async function launch() {
  const { chromium: launcher } = { chromium: await chromium() };
  browser = await launcher.launch();
  return browser;
}

const focusedName = (tab) =>
  tab.evaluate(() => {
    const el = document.activeElement;
    return el ? (el.textContent || el.value || el.id || el.tagName).trim().slice(0, 60) : "";
  });

for (const brand of ["govuk", "ospreyflow"]) {
  test(`${brand}: Tab from Continue reaches "I can't sign in", and Enter goes to the ask-your-administrator page`, { skip }, async () => {
    const b = await launch();
    try {
      const { tab } = await open(b, { files: THEMES[brand], brand, mail: false, state: "signin", css: brand === "govuk" ? await govukStylesheet() : "" });
      await tab.locator("#username").focus();
      await tab.keyboard.press("Tab");
      assert.equal(await tab.evaluate(() => document.activeElement.id), "password");
      await tab.keyboard.press("Tab");
      assert.equal(await focusedName(tab), "Continue");
      await tab.keyboard.press("Tab");
      assert.equal(await focusedName(tab), "I can't sign in", "the link follows the button, not the page's chrome");
      await tab.keyboard.press("Enter");
      await tab.waitForURL("https://glass.example.test/sign-in-help");
    } finally {
      await b.close();
    }
  });
}

test("with a deployment's account-help page, Enter on \"I can't sign in\" opens that page", { skip }, async () => {
  const b = await launch();
  try {
    const { tab } = await open(b, { files: THEMES.govukWithHelp, brand: "govuk", mail: false, state: "signin", css: await govukStylesheet() });
    await tab.locator("#kc-login").focus();
    await tab.keyboard.press("Tab");
    assert.equal(await focusedName(tab), "I can't sign in");
    await tab.keyboard.press("Enter");
    await tab.waitForURL("https://help.example.test/accounts");
  } finally {
    await b.close();
  }
});

test("with mail, Enter on \"I can't sign in\" goes to the identity provider's own password reset", { skip }, async () => {
  const b = await launch();
  try {
    const { tab } = await open(b, { files: THEMES.govukMail, brand: "govuk", mail: true, state: "signin", css: await govukStylesheet() });
    await tab.locator("#kc-login").focus();
    await tab.keyboard.press("Tab");
    assert.equal(await focusedName(tab), "I can't sign in");
    await tab.keyboard.press("Enter");
    await tab.waitForURL(/login-actions\/reset-credentials/);
  } finally {
    await b.close();
  }
});

test("an empty form sent with Enter takes focus to the error summary, and Enter on its link puts the cursor in the field", { skip }, async () => {
  const b = await launch();
  try {
    const { tab } = await open(b, { files: THEMES.govuk, brand: "govuk", mail: false, state: "signin", css: await govukStylesheet() });
    await tab.locator("#username").focus();
    await tab.keyboard.press("Enter");
    assert.equal(await tab.evaluate(() => document.activeElement.className), "osprey-error-summary");
    assert.match(await tab.title(), /^Error: /);
    await tab.keyboard.press("Tab");
    assert.equal(await focusedName(tab), "Enter your sign-in name");
    await tab.keyboard.press("Enter");
    assert.equal(await tab.evaluate(() => document.activeElement.id), "username");
  } finally {
    await b.close();
  }
});
