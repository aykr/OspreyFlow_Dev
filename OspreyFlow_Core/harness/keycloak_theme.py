"""The sign-in page Keycloak shows, restyled with the OspreyFlow design system.

The launcher and the workspace use `packages/design/tokens.css`; Keycloak's stock sign-in
page is grey, in another typeface, under the realm's name in capitals. This module renders a
Keycloak *login theme* that extends Keycloak's own (`keycloak.v2`, so password reset, error pages
and the rest still exist) and restyles it from the same tokens. Nothing here changes who can sign
in or what they may do: only how the page looks and the words on it.

Like `realm.json` and `litellm.yaml` it is a service's own config that happens to be generated, not
one of `05_DEPLOYMENT.md` §2.1's four artefacts: `harness.apply` writes it beside the compose file
and compose mounts it into Keycloak at `/opt/keycloak/themes/osprey`. It is mounted **beside**
Keycloak's own themes; mounting onto the themes directory itself would hide them.

Pure apart from `read_tokens`, which fails loudly if the design tokens are absent: an unbranded page
that looks as though it worked is worse than a stopped render that says why.
"""

from __future__ import annotations

import html
import json
from collections.abc import Sequence
from pathlib import Path
from typing import TypedDict

from harness import page_addresses
from harness.realm import ACCOUNT_EXISTS_MESSAGE, LOGIN_THEME_NAME, REALM_DISPLAY_NAME
from harness.render import REPO_ROOT, make_shared_folder, write_shared
from harness.theme_script import read_theme_script
from schemas.deployment import AppearanceConfig, OspreyConfig

THEME_NAME = LOGIN_THEME_NAME
#: What the realm calls itself on the sign-in page and in the tab title.
DISPLAY_NAME = REALM_DISPLAY_NAME

#: The Glass's own page that says to ask an administrator, where "I can't sign
#: in" leads when the deployment names no
#: help page and has no mail (N9 decision 2; `apps/pages/server/frontDoor.ts`).
SIGN_IN_HELP_PATH = "/sign-in-help"

THEME_PROPERTIES = "login/theme.properties"
THEME_STYLESHEET = "login/resources/css/osprey.css"
THEME_MESSAGES = "login/messages/messages_en.properties"
#: The light and dark choice (ADR-072): a stylesheet cannot read the cookie the Glass saves it in.
THEME_SCRIPT = "login/resources/js/osprey-theme.js"
#: The handoff's sign-in card behaviour on Keycloak's pages (ADR-115 E2, `sign_in_form.js`).
SIGN_IN_SCRIPT = "login/resources/js/osprey-sign-in.js"
SIGN_IN_SCRIPT_SOURCE = Path(__file__).resolve().parent / "sign_in_form.js"
#: Where Keycloak keeps a gzip copy of each theme file it serves. It lives in the container, so a
#: restart keeps it, and a rewritten theme would be served stale through anything that asks for
#: gzip (the front proxy does); it is cleared before Keycloak restarts (ADR-132 Amendment 2).
KEYCLOAK_GZIP_CACHE = "/opt/keycloak/data/tmp/kc-gzip-cache"


def clear_theme_cache(compose: Sequence[str]) -> list[str]:
    """The command that empties Keycloak's gzip cache of theme files, run before it restarts."""
    return [*compose, "exec", "-T", "keycloak", "rm", "-rf", "--", KEYCLOAK_GZIP_CACHE]


#: The GOV.UK header and footer around Keycloak's page, under the GOV.UK brand (ADR-132 Am. 2).
GOVUK_CHROME_SCRIPT = "login/resources/js/govuk-chrome.js"
#: Moved from `harness/` into the GOV.UK theme's folder, byte for byte (slice SA1; ADR-152
#: Amendment 4: "the sign-in theme's stylesheet and `govuk_chrome.js`" are the theme's).
GOVUK_CHROME_SOURCE = (
    Path(__file__).resolve().parents[1] / "packages" / "themes" / "govuk" / "govuk_chrome.js"
)
#: GOV.UK Frontend's stylesheet, served on the sign-in page's own name by the front proxy from the
#: Glass (`harness.site.render_caddyfile`), so it and its fonts are same-origin.
GOVUK_STYLESHEET_URL = "/assets/govuk/govuk-frontend.css"
#: Where, beside the compose file, the theme is written and where compose mounts it from.
THEME_DIRECTORY = "keycloak-theme"

TOKENS_RELATIVE_PATH = Path("packages") / "design" / "tokens.css"

_PROPERTIES = """\
parent=keycloak.v2
styles=css/osprey.css
scripts=js/osprey-theme.js js/osprey-sign-in.js
"""

#: The header's wordmark. The brand splits the compound on weight alone (Osprey 700, Flow 400), so
#: Keycloak's header message, which it prints unescaped, carries one bold element.
#: One element, because the header is a flex row: bare text beside the `<b>` would be a second flex
#: item with the lockup's gap before it ("Osprey  Flow", seen live at ADR-115 E2).
#: FC17 part 3 (R102; the adviser's answer of 6 December 2026): the wordmark is the picture, hidden
#: from a screen reader, and what is read is the realm's display name, Keycloak's `{0}` in this
#: message, which is the service's name (`realm.realm_display_name`), a later change included.
_WORDMARK_HTML = (
    '<span class="osprey-wordmark"><span aria-hidden="true"><b>Osprey</b>Flow</span>'
    '<span class="osprey-visually-hidden">{0}</span></span>'
)

_INSTRUCTION = (
    "For this service's accounts only. If you sign in through your organisation, reset your "
    "password there instead."
)

#: N9 (R242, R246): what the identity provider's own error page is titled, as the service's own
#: failure page is.
_PROBLEM = "Sorry, there is a problem with the service"

_MESSAGES = f"""\
loginAccountTitle=Sign in
loginTitleHtml={_WORDMARK_HTML}
doLogIn=Continue
usernameOrEmail=Sign-in name
doForgotPassword=I can't sign in
emailForgotTitle=Reset your password
emailInstruction={_INSTRUCTION}
backToLogin=Back to sign in
errorTitle={_PROBLEM}
errorTitleHtml={_PROBLEM}
"""

#: ADR-115 decisions 5 and 6, the handoff's words. Keycloak 26.0.8 says "Invalid username or
#: password." for a wrong password and for a locked account alike, so the lock the realm sets (five
#: failures, 15 minutes, measured) is named here; "reset your password" only where a mail server
#: can send the link. The text is a Java message format: an apostrophe is written twice.
_REFUSED = {
    True: "That sign-in name and password do not match an account. Check for "
    "typos, or reset your password. Five failed attempts lock the account for 15 minutes.",
    False: "That sign-in name and password do not match an account. Check for "
    "typos, or ask your administrator to reset your sign-in. Five failed attempts lock "
    "the account for 15 minutes.",
}
#: ADR-114 Amendment 33, "Step 28 (e)": what a person arriving through the organisation's provider
#: is told when an account already holds their email (`realm.ACCOUNT_EXISTS_MESSAGE`,
#: shown by the first sign-in flow's *Deny Access*). Nothing was made or joined. Under GOV.UK the
#: product's name goes, as on every other line here.
_ACCOUNT_EXISTS = (
    "This email address already belongs to an account, so your organisation account has "
    "not been joined to it. Sign in to that account with its username and password instead, or ask "
    "your administrator."
)
#: Never says whether the account exists; the reset link lives as long as the realm says (1800s).
#: Keycloak does not give the message what was typed, so "what you entered" stands for it.
_SENT = (
    "If an account matches what you entered, a reset link is on its way to the email "
    "address on that account. It expires in 30 minutes. Nothing after five minutes? Check your "
    "junk folder, or ask your administrator to confirm the address on your account."
)

_BRAND_MARK = (
    'url("data:image/svg+xml,'
    "%3Csvg%20xmlns='http://www.w3.org/2000/svg'%20viewBox='0%200%2048%2048'%3E"
    "%3Cpath%20d='M4.9%206.7L6.4%2017.2L23.9%2011.1Z'/%3E"
    "%3Cpath%20d='M6.8%2017.9L24.3%2019.9L24.2%2011.7Z'/%3E"
    "%3Cpath%20d='M6.6%2018.6L8%2029.1L24.2%2020.7Z'/%3E"
    "%3Cpath%20d='M8.4%2030.1L9.4%2041L24.4%2021.2Z'/%3E"
    "%3Cpath%20d='M9.8%2041.2L24.4%2030.2L24.7%2021.5Z'/%3E"
    "%3Cpath%20d='M25.6%2011.9L26.2%2029.2L43.9%2025.7Z'/%3E"
    "%3C/svg%3E"
    '")'
)

#: Rules only: every colour, size and typeface is a token from the file this is appended to (a test
#: forbids a colour literal here). Written against Keycloak 26's PatternFly 5 login markup, and it
#: replaces the stock page's background picture, card, inputs and button.
_RULES = """
/* --- Keycloak sign-in page, restyled from the tokens above. ------------------------------- */
html, body, .login-pf, .login-pf-page, .pf-v5-c-login {
  background-color: var(--surface-app) !important;
  background-image: none !important;
  color: var(--text-primary);
  font-family: var(--ui);
}
/* N9 (R242, R246): the page is a plain column, not a centred card. It starts at the top of the
   page's own
   width (GOV.UK's 960px container, its gutters), and the form is a 640px column inside it,
      left-aligned. */
.pf-v5-c-login {
  display: block;
  min-height: 0;
}
.pf-v5-c-login__container {
  display: block;
  box-sizing: border-box;
  width: 100%;
  max-width: 960px;
  margin-inline: auto;
  padding: var(--sp-32) var(--govuk-gutter, var(--sp-24)) var(--sp-40);
}
/* Keycloak's own sheet puts the header in a second grid column from 1200px up, which left the name
   floating to the right of the card. One column, header first, above the card, a set distance
   away. */
.pf-v5-c-login__header {
  grid-column: 1;
  grid-row: 1;
  margin: 0 0 var(--sp-24);
  padding: 0;
  text-align: left;
}
/* The brand's horizontal lockup (spec/design/OspreyFlow_Brand_Foundations.html): the mark, a gap of
   a third of its width, then the wordmark at the screen-title size, Osprey bold and Flow regular.
   Keycloak 26 prints the header into `#kc-header-wrapper`; the mark is a mask over a block, so its
   colour is a token and it follows light and dark. */
#kc-header-wrapper {
  --lockup-mark: 36px;
  display: flex;
  align-items: center;
  gap: calc(var(--lockup-mark) / 3);
  padding: 0;
  color: var(--text-primary);
  font: 400 var(--fs-23) / var(--lh-23) var(--ui);
  letter-spacing: -0.01em;
  text-align: left;
}
#kc-header-wrapper b { font-weight: 700; }
#kc-header-wrapper::before {
  content: "";
  flex: none;
  display: block;
  width: var(--lockup-mark);
  height: var(--lockup-mark);
  background-color: var(--text-primary);
  -webkit-mask: __MARK__ center / contain no-repeat;
  mask: __MARK__ center / contain no-repeat;
}
.pf-v5-c-login__main {
  max-width: 640px;
  margin: 0;
  background: transparent;
  border: 0;
  border-radius: 0;
  box-shadow: none;
  color: var(--text-primary);
}
.pf-v5-c-login__main-header, .pf-v5-c-login__main-body, .pf-v5-c-login__main-footer {
  background: transparent;
  color: var(--text-primary);
}
.pf-v5-c-login__main-header { padding: 0 0 var(--sp-16); }
.pf-v5-c-login__main-body { padding: 0 0 var(--sp-32); }
.pf-v5-c-title, #kc-page-title, h1 {
  color: var(--text-primary);
  font: 700 var(--fs-23) / var(--lh-23) var(--ui);
}
.pf-v5-c-form { --pf-v5-c-form--GridGap: var(--sp-20); row-gap: var(--sp-20); }
.pf-v5-c-form__label { padding-block-end: var(--sp-8); }
.pf-v5-c-form__label-text, label {
  color: var(--text-secondary);
  font: 600 var(--fs-13) / var(--lh-13) var(--ui);
}
.pf-v5-c-form-control {
  background: var(--surface-raised);
  border: 1px solid var(--border);
  border-radius: var(--r-control);
  color: var(--text-primary);
}
.pf-v5-c-form-control::before, .pf-v5-c-form-control::after { display: none; }
.pf-v5-c-form-control input, .pf-v5-c-form-control select {
  background: transparent;
  color: var(--text-primary);
  font-family: var(--ui);
}
/* One ring. The tokens give every focused element an outline of its own; the input inside the box
   would wear it as a second ring, so it carries none and the box shows a single one. */
.pf-v5-c-form-control input:focus-visible, .pf-v5-c-form-control select:focus-visible {
  outline: none;
}
.pf-v5-c-form-control:focus-within {
  border-color: var(--brass);
  box-shadow: 0 0 0 1px var(--brass);
}
/* The password box and its show button are one control: equal height, no seam, no underline. */
.pf-v5-c-input-group { display: flex; align-items: stretch; }
.pf-v5-c-input-group .pf-v5-c-form-control { flex: 1 1 auto; min-width: 0; }
.pf-v5-c-input-group .pf-v5-c-button {
  background: var(--surface-raised);
  border: 1px solid var(--border);
  border-left: 0;
  border-radius: 0 var(--r-control) var(--r-control) 0;
  color: var(--text-secondary);
}
.pf-v5-c-input-group .pf-v5-c-button::before, .pf-v5-c-input-group .pf-v5-c-button::after {
  display: none;
}
.pf-v5-c-input-group .pf-v5-c-form-control:not(:last-child) {
  border-radius: var(--r-control) 0 0 var(--r-control);
}
/* The action colour is a token (N9): the brass under the OspreyFlow brand,
   GOV.UK's green under GOV.UK's. */
.pf-v5-c-button.pf-m-primary {
  background: var(--action);
  border: 1px solid var(--action);
  border-radius: var(--r-control);
  box-shadow: 0 2px 0 var(--action-shadow);
  color: var(--action-ink);
  font: 600 var(--fs-14) / var(--lh-14) var(--ui);
  padding: var(--sp-12) var(--sp-16);
  transition: background var(--dur-fast) var(--ease);
}
.pf-v5-c-button.pf-m-primary:hover {
  background: var(--action-hover);
  border-color: var(--action-hover);
}
.pf-v5-c-button.pf-m-primary:active { background: var(--action-press); }
#kc-form-buttons { margin-top: var(--sp-8); }
.pf-v5-c-button.pf-m-control, .pf-v5-c-button.pf-m-plain {
  background: transparent;
  border-color: var(--border);
  color: var(--text-secondary);
}
.pf-v5-c-alert {
  background: var(--surface-raised);
  border: 1px solid var(--border);
  color: var(--text-primary);
}
.pf-v5-c-alert.pf-m-danger { border-color: var(--error); }
.pf-v5-c-alert.pf-m-warning { border-color: var(--warning); }
.pf-v5-c-alert.pf-m-success { border-color: var(--success); }
.pf-v5-c-helper-text__item-text, .pf-m-error { color: var(--error); }
.pf-v5-c-login__main-footer-links a, .pf-v5-c-login__main-footer-band a { color: var(--brass); }
a { color: var(--brass); }
a:hover { color: var(--brass-hover); }

/* --- ADR-115 E2: the handoff's sign-in card. ----------------------------------------------- */
.pf-v5-c-login__main-header .pf-v5-c-title, #kc-page-title {
  margin: 0;
  font: 700 var(--fs-23) / var(--lh-23) var(--ui);
}
.pf-v5-c-form-control {
  background: var(--surface-sunken);
  min-height: var(--h-control-32);
}
.pf-v5-c-form-control input {
  font: 400 var(--fs-13) / var(--lh-13) var(--mono); letter-spacing: -0.005em;
}
.pf-v5-c-form-control:has(input[aria-invalid="true"]) { border-color: var(--error); }
/* Auto width (N9): a button the size of its word, not stretched across the column. */
.pf-v5-c-button.pf-m-primary { min-height: var(--h-control-36); width: auto; font-weight: 700; }
.pf-v5-c-button.pf-m-primary.pf-m-block { width: auto; }
.pf-v5-c-form-control, .pf-v5-c-input-group { max-width: 460px; }
/* The reset page's "Back to sign in": the handoff's quiet text button, not PatternFly's outline. */
.pf-v5-c-button.pf-m-secondary {
  align-self: flex-start; width: auto; min-height: 0; padding: 0;
  background: none; border: 0; border-bottom: 1px solid var(--border-strong); border-radius: 0;
  color: var(--text-secondary); font: 400 var(--fs-13) / var(--lh-13) var(--ui);
}
.pf-v5-c-button.pf-m-secondary::after { display: none; }
.pf-v5-c-button.pf-m-secondary:hover { color: var(--brass); border-bottom-color: var(--brass); }
.osprey-lead {
  margin: 0 0 var(--sp-16); color: var(--text-tertiary);
  font: 400 var(--fs-13) / var(--lh-13) var(--ui);
}
/* Keycloak's sheet gives the form `display: grid`, which beats the `hidden` attribute; so does an
   alert's `display: flex` (the refusal
   the card's script lifts into its error summary, N9, leaves the alert in place, hidden). */
#kc-form-login[hidden] { display: none !important; }
.pf-v5-c-alert[hidden], #input-error[hidden] { display: none !important; }
.osprey-field-error {
  display: block; margin-top: var(--sp-6);
  color: var(--error); font: 700 var(--fs-13) / var(--lh-13) var(--ui);
}
/* N9: "I can't sign in", under Continue. A link, in the page's link colour, underlined. */
.osprey-cant-sign-in { margin: var(--sp-16) 0 0; font: 400 var(--fs-13) / var(--lh-13) var(--ui); }
.osprey-cant-sign-in a { border-bottom: 0; text-decoration: underline; text-underline-offset:
  0.15em; }
/* N9: the error summary, at the top of the card: a bordered box in the error colour that the
   script focuses. */
.osprey-error-summary {
  box-sizing: border-box; margin: 0 0 var(--sp-24); padding: var(--sp-16) var(--sp-20);
  border: 5px solid var(--error); color: var(--text-primary);
}
/* PatternFly gives the first child of the card 48px above it (`.pf-v5-c-login__main >
   :first-child`), a band above the summary's heading
   (measured on a real server, N9's live proof): the box has the padding it declares. */
.pf-v5-c-login__main > .osprey-error-summary.osprey-error-summary:first-child {
  padding-block-start: var(--sp-16); }
.osprey-error-summary:focus { outline: var(--focus-width) solid var(--focus); outline-offset: 0; }
.osprey-error-summary h2 {
  margin: 0 0 var(--sp-12); color: var(--text-primary);
  font: 700 var(--fs-19) / var(--lh-19) var(--ui);
}
.osprey-error-summary ul { margin: 0; padding: 0; list-style: none; }
.osprey-error-summary a {
  color: var(--error); font-weight: 700; border-bottom: 0;
  text-decoration: underline; text-underline-offset: 0.15em;
}
.osprey-back {
  width: 100%; min-height: var(--h-control-34); margin-top: var(--sp-16);
  background: var(--surface-raised); border: 1px solid var(--border);
  border-radius: var(--r-control);
  color: var(--text-primary); font: 600 var(--fs-13) / var(--lh-13) var(--ui);
}
/* FC17 part 3: the realm's name beside the wordmark, read and not shown. */
.osprey-visually-hidden {
  position: absolute !important; width: 1px; height: 1px; margin: 0; padding: 0;
  overflow: hidden; clip: rect(0 0 0 0); clip-path: inset(50%); white-space: nowrap; border: 0;
}
"""


def read_tokens(repo_root: Path = REPO_ROOT) -> str:
    """The design tokens as they are on disk. Raises rather than fall back to an unbranded page."""
    path = repo_root / TOKENS_RELATIVE_PATH
    try:
        return path.read_text(encoding="utf-8")
    except OSError as error:
        raise FileNotFoundError(
            f"the design tokens were not found at {path}; the sign-in page cannot be styled "
            "without them, so nothing was rendered"
        ) from error


def _rules() -> str:
    return _RULES.replace("__MARK__", _BRAND_MARK)


def read_sign_in_script() -> str:
    """The card's script as it is on disk. Raises rather than ship a form with no validation."""
    try:
        return SIGN_IN_SCRIPT_SOURCE.read_text(encoding="utf-8")
    except OSError as error:
        raise FileNotFoundError(
            f"the sign-in card's script was not found at {SIGN_IN_SCRIPT_SOURCE}; "
            "nothing was rendered"
        ) from error


#: Under the GOV.UK brand the OspreyFlow mark and wordmark give way to the GOV.UK header the chrome
#: script adds; everything else is re-themed by `tokens.css`'s brand block.
_GOVUK_RULES = """
[data-brand="govuk"] .osprey-wordmark,
[data-brand="govuk"] #kc-header-wrapper::before { display: none; }
[data-brand="govuk"] #kc-header { display: none; }

/* N9: the page is the frame's own, as the pages' frame draws it (the strip, the black bar, the
   grey band and the phase banner
   above; the footer below), so the footer stays at the foot of a short page. */
[data-brand="govuk"] body { display: flex; flex-direction: column; min-height: 100vh; }
[data-brand="govuk"] .pf-v5-c-login { flex: 1 0 auto; }
.osprey-marking {
  box-sizing: border-box; padding: var(--sp-4); background: var(--surface-sunken);
  border-bottom: 1px solid var(--border); color: var(--text-primary);
  font: 700 1rem / 1.25 var(--ui); letter-spacing: 0.5px; text-align: center;
}
.osprey-service-band { background: var(--surface-band); border-bottom: 1px solid var(--border); }
.osprey-service-band__name {
  display: block; padding: var(--sp-12) 0; color: var(--text-primary);
  font: 700 1.1875rem / 1.25 var(--ui);
}
.osprey-header-initials {
  display: inline-block; min-width: 1.5em; margin-inline-end: var(--sp-8); padding: 0 4px;
  border: 2px solid currentColor; font-weight: 700; line-height: 1.25; text-align: center;
}
/* GOV.UK's own look for the form (the Design System's text input, label and button). */
[data-brand="govuk"] .pf-v5-c-form__label-text, [data-brand="govuk"] label {
  color: var(--text-primary); font-weight: 700;
}
[data-brand="govuk"] .pf-v5-c-form-control {
  border: 2px solid var(--text-primary);
}
[data-brand="govuk"] .pf-v5-c-form-control { display: block; box-sizing: border-box; width: 100%;
  max-width: 460px; height: 40px; }
/* N9 live proof: the password's box and its show button are one row, the button at the field's end
   (as the prototype's field is one box, not two stacked),
   with or without an error; the error icon Keycloak puts after the input is not drawn, since the
     summary, the red border and the words say it. */
[data-brand="govuk"] .pf-v5-c-input-group { display: flex; align-items: stretch; width: 100%;
  max-width: 460px; border: 0; padding: 0; }
[data-brand="govuk"] .pf-v5-c-input-group .pf-v5-c-input-group__item.pf-m-fill { flex: 1 1 auto;
  min-width: 0; }
[data-brand="govuk"] .pf-v5-c-input-group .pf-v5-c-form-control { max-width: none; }
[data-brand="govuk"] .pf-v5-c-form-control__utilities { display: none; }
[data-brand="govuk"] .pf-v5-c-form-control input {
  box-sizing: border-box; width: 100%; height: 100%; margin: 0; padding: 0 var(--sp-8); border: 0;
    outline: 0; background: transparent; font-family: var(--ui); letter-spacing: 0;
}
/* The organisation bar the
   pages' frame draws (plain.css, "the Generic header"): black, 40px, the name in white 16px bold.
      */
[data-brand="govuk"] .govuk-header {
  background: var(--text-primary); border-bottom: 0; padding-block: 0;
}
[data-brand="govuk"] .govuk-header__container { border-bottom: 0; padding-block: var(--sp-8); }
[data-brand="govuk"] .govuk-header__organisation-name { font: 700 1rem / 1.5 var(--ui);
  word-spacing: normal; letter-spacing: normal; }
[data-brand="govuk"] .pf-v5-c-form-control:focus-within {
  border-color: var(--focus-ink); outline: var(--focus-width) solid var(--focus);
  box-shadow: inset 0 0 0 2px var(--focus-ink);
}
[data-brand="govuk"] .pf-v5-c-form-control:has(input[aria-invalid="true"]) { border-color:
  var(--error); }
[data-brand="govuk"] .pf-v5-c-button.pf-m-primary {
  border: 0; border-radius: 0; font-weight: 400; min-height: 0; padding: 8px 10px 7px;
}
"""


def read_govuk_chrome_script() -> str:
    """The GOV.UK header and footer script as it is on disk. Raises rather than ship a GOV.UK page
    with no header."""
    try:
        return GOVUK_CHROME_SOURCE.read_text(encoding="utf-8")
    except OSError as error:
        raise FileNotFoundError(
            f"the GOV.UK header and footer script was not found at {GOVUK_CHROME_SOURCE}; "
            "nothing was rendered"
        ) from error


class LoginThemeOptions(TypedDict):
    reset_by_email: bool
    appearance: AppearanceConfig
    glass_origin: str
    account_help: str | None
    marking: str | None


def login_theme_options(config: OspreyConfig) -> LoginThemeOptions:
    """What the theme needs from the deployment besides the tokens (ADR-115 decision 6, ADR-132).
    N9 (R242, R246) adds two: where "I can't sign in" leads when the deployment names a help page
    (`welcome.account_help`), and the protective marking the page's strip says (the same floor the
    Glass's frame draws, `harness.site.marking_floor`)."""
    from harness.site import marking_floor

    return {
        "reset_by_email": config.mail is not None,
        "appearance": config.appearance,
        "glass_origin": page_addresses.client_origin(config),
        "account_help": config.welcome.account_help,
        "marking": marking_floor(config),
    }


def render_login_theme(
    tokens_css: str,
    *,
    reset_by_email: bool = False,
    appearance: AppearanceConfig | None = None,
    glass_origin: str | None = None,
    account_help: str | None = None,
    marking: str | None = None,
) -> dict[str, str]:
    """The theme's files, keyed by path relative to the theme's own directory. `reset_by_email` is
    whether the deployment has a mail server (ADR-115 decision 6). Under `appearance.brand: govuk`
    the page takes the GOV.UK look (ADR-132 Amendment 2); otherwise the files are as they were."""
    govuk = appearance is not None and appearance.brand == "govuk"
    base = _MESSAGES
    if govuk:
        assert appearance is not None
        # Keycloak prints this message unescaped, so the name goes in as escaped text.
        title = html.escape(appearance.service_name or "GOV.UK", quote=False)
        base = base.replace(f"loginTitleHtml={_WORDMARK_HTML}\n", f"loginTitleHtml={title}\n")
    messages = (
        base
        + f"invalidUserMessage={_REFUSED[reset_by_email]}\n"
        + f"emailSentMessage={_SENT}\n"
        + f"{ACCOUNT_EXISTS_MESSAGE}={_ACCOUNT_EXISTS}\n"
    )
    # The page is the service's under either brand (FC17 part 3, R102): the words name no product,
    # and `sign_in_form.js` says the same, matching the reset message's first words.
    messages = messages.replace("'", "''")
    flag = "true" if reset_by_email else "false"
    # N9 decision 2: what the card cannot know for itself, written every time (an absent key is
    # never read as a setting).
    # The service's name is the deployment's (`appearance.service_name`), else the
    # realm's own display name, which the
    # script reads from the header when this is null (so the
    # product's name never appears in a word of ours: R102).
    told = {
        "serviceName": appearance.service_name if appearance is not None else None,
        "accountHelp": account_help,
        "helpHref": (glass_origin.rstrip("/") + SIGN_IN_HELP_PATH) if glass_origin else None,
    }
    files = {
        THEME_PROPERTIES: _PROPERTIES,
        THEME_STYLESHEET: tokens_css + _rules(),
        THEME_MESSAGES: messages,
        THEME_SCRIPT: read_theme_script(),
        SIGN_IN_SCRIPT: (
            f"window.OSPREY_RESET_BY_EMAIL = {flag};\n"
            f"window.OSPREY_SIGN_IN = {json.dumps(told)};\n" + read_sign_in_script()
        ),
    }
    if not govuk:
        return files
    assert appearance is not None
    settings: dict[str, object] = {
        "serviceName": appearance.service_name,
        "organisation": appearance.organisation,
        "phase": appearance.phase,
        "glassOrigin": (glass_origin or "").rstrip("/"),
    }
    if marking is not None:
        # N9: the deployment's own marking, for the strip above the black bar; absent when none is
        # given.
        settings["marking"] = marking
    if appearance.banner_text is not None:
        # ADR-132 Amendment 7; absent when unset, so the theme is byte for byte as it was.
        settings["bannerText"] = appearance.banner_text
    # ADR-152 decision 14, invariant I9: written as true or false every time under the GOV.UK brand,
    # never left out: the sign-in script reads settings with no key as from before the switch.
    settings["govukIdentity"] = bool(appearance.govuk_identity)
    files[THEME_PROPERTIES] = _PROPERTIES.replace(
        "js/osprey-sign-in.js", "js/osprey-sign-in.js js/govuk-chrome.js"
    )
    # An @import is honoured only before every other rule.
    files[THEME_STYLESHEET] = (
        f'@import url("{GOVUK_STYLESHEET_URL}");\n' + files[THEME_STYLESHEET] + _GOVUK_RULES
    )
    # The typeface needs the address as well as the switch (GDS Transport's licence: ADR-152
    # Amendment 2 item 3), and the address is the browser's, so the script decides it;
    # `harness/govuk_chrome.js` and `isGovUkHost` agree.
    identity = (
        'document.documentElement.setAttribute("data-govuk-identity", "on");\n'
        "(function () {\n"
        '  var host = window.location.hostname.toLowerCase().replace(/\\.$/, "");\n'
        '  if (host === "gov.uk" || host.slice(-7) === ".gov.uk") {\n'
        '    document.documentElement.setAttribute("data-govuk-typeface", "on");\n'
        "  }\n"
        "})();\n"
        if appearance.govuk_identity
        else ""
    )
    files[THEME_SCRIPT] = (
        'document.documentElement.setAttribute("data-brand", "govuk");\n'
        + identity
        + files[THEME_SCRIPT]
    )
    files[GOVUK_CHROME_SCRIPT] = (
        f"window.OSPREY_GOVUK = {json.dumps(settings)};\n" + read_govuk_chrome_script()
    )
    return files


def write_login_theme(
    out_dir: Path,
    *,
    tokens_css: str | None = None,
    reset_by_email: bool = False,
    appearance: AppearanceConfig | None = None,
    glass_origin: str | None = None,
    account_help: str | None = None,
    marking: str | None = None,
) -> list[Path]:
    """Writes the theme where compose mounts it: `<out_dir>/keycloak-theme/osprey/`."""
    root = out_dir / THEME_DIRECTORY / THEME_NAME
    written: list[Path] = []
    tokens = read_tokens() if tokens_css is None else tokens_css
    rendered = render_login_theme(
        tokens,
        reset_by_email=reset_by_email,
        appearance=appearance,
        glass_origin=glass_origin,
        account_help=account_help,
        marking=marking,
    )
    for name, content in sorted(rendered.items()):
        target = root / name
        # Keycloak (uid 1000) walks and reads the mounted theme, whatever the installer's umask.
        make_shared_folder(target.parent, under=out_dir)
        write_shared(target, content)
        written.append(target)
    return written
