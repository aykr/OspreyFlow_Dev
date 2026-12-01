// GOV.UK Frontend's stylesheet, made fit for a page that is not on gov.uk or has the identity switch off (0.7.5, slice D1: moved
// here from the React workspace's asset script, which went with the workspace; the GOV.UK sign-in page's assets use it).

const PREFIX = "url(/assets/";
const REWRITTEN = "url(/assets/govuk/";

/** Rewrite every `url(/assets/` to `url(/assets/govuk/`; returns the CSS and the count rewritten. */
export function rewriteAssetUrls(css) {
  let count = 0;
  const out = css.replace(/url\(\/assets\/(?!govuk\/)/g, () => {
    count += 1;
    return REWRITTEN;
  });
  return { css: out, count };
}

/** Whether the deployment's GOV.UK identity is on for this build: `1` or `true` (any case), nothing else. */
export function identityOn(env) {
  return ["1", "true"].includes(String(env.OSPREY_GOVUK_IDENTITY ?? "").trim().toLowerCase());
}

const FACE_RULE = /@font-face\{[^}]*font-family:GDS Transport[^}]*\}/g;
const FACE_IN_STACK = /(font-family:)GDS Transport,/g;
const CREST_DECLARATION = /(?:-webkit-)?(?:mask-image|background-image):url\(\/assets\/images\/govuk-crest\.svg\);?/g;
/** What must be gone from the stylesheet of a build with the identity off. */
const LEFT_OVER = /GDS Transport|govuk-crest|url\(\/assets\//;

/** The stylesheet for a build with the identity off: GOV.UK Frontend's own, without its `@font-face` rules, without
 * the family in any font stack (the stacks fall back to `arial,sans-serif`) and without the declarations that draw
 * the crest. Returns the CSS and the number of face rules removed (the caller fails if there were none: the package
 * has moved its rules). Everything else is untouched. */
export function withoutGdsTransport(css) {
  let faces = 0;
  const out = css
    .replace(FACE_RULE, () => {
      faces += 1;
      return "";
    })
    .replace(FACE_IN_STACK, "$1")
    .replace(CREST_DECLARATION, "");
  return { css: out, faces };
}

/** The family named at the head of a font stack, as the package writes every one of them. */
const STACK_HEAD = /(font-family:)GDS Transport,/g;

/** For a build with the identity on: the face is named only in the `@font-face` rules and `--govuk-typeface`, never at the
 * head of a stack. Each stack becomes `font-family:var(--govuk-typeface,)arial,sans-serif`: the variable is defined only
 * by `[data-govuk-typeface="on"]` (`packages/design/tokens.css`), which the page carries only with the switch on and on
 * a gov.uk address (GDS Transport's licence, ADR-152 Amendment 2 item 3), so at any other address the package's own
 * components draw in arial, as `--ui` does. Returns the CSS and the number of stacks changed. */
export function gateTypefaceOnTheAddress(css) {
  let stacks = 0;
  const out = css.replace(STACK_HEAD, (_all, head) => {
    stacks += 1;
    return `${head}var(--govuk-typeface,)`;
  });
  return { css: out, stacks };
}

/** Number of `url(/assets/` occurrences that do not begin `url(/assets/govuk/`. */
export function strayCount(css) {
  return css.split(PREFIX).length - 1 - (css.split(REWRITTEN).length - 1);
}

