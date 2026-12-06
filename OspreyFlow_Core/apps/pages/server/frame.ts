/**
 * What the GOV.UK tree's frame draws from the deployment's settings (slice GF1; ADR-152 decisions 13 and 14; ADR-132 decision 8
 * and Amendment 7), worked out once when the app is made and handed to every render as `res.locals.frame` by one middleware in
 * `app.ts`, so no page module draws or changes it:
 *
 * - the header's names, by the rule of the React frame's `governmentHeaderNames` (`apps/workspace/src/brand/govuk/GovukHeader.tsx`):
 *   the organisation's name in the logo's place, then the service's name, one name drawn once, and OspreyFlow when neither is set.
 *   No crown and no GOV.UK logotype: those are the identity switch's (slice GF2), on a gov.uk address alone;
 * - the page title's last part, the service's name (ADR-132 Amendment 5: "the service is named in the page title");
 * - the phase banner (`PhaseBanner.tsx`): the tag at alpha or beta with the banner's own words, else "This is a new service.";
 *   at live or none the banner's own words alone when the deployment sets them, and no banner at all when it does not
 *   (ADR-132 Amendment 7, as `deployment.py`'s `banner_text` says: "alone at live or none");
 * - the slim footer's organisation (`GovukFooter.tsx`, off gov.uk and slim).
 *
 * The settings are the same for every reader and every request: the frame reads nothing, and a page's 404 is the same page for
 * everyone (the frame's own access-control case, FR11).
 *
 * The GOV.UK identity (slice GF2; ADR-152 decision 14, invariant I9; ADR-132 decision 9 and Amendment 7) is drawn only when all three
 * hold: the deployment's switch is on (`settings.govukIdentity`), the tree is GOV.UK's, and the build holds the identity's files (a
 * switch-on build, `apps/pages/scripts/identity.mjs`). Then the logotype takes the first name's place; and only on a gov.uk address, decided by
 * the service's own public origin and never by a request's `Host`, the crown, the GOV.UK typeface's stylesheet and the full footer with
 * Crown copyright and the Open Government Licence line.
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { isGovUkHost } from "@ospreyflow/glass-shared";

import { ASSETS_PREFIX } from "./assets.js";
import type { FrameLink, Wider } from "./appearance.js";
import type { FrameSettings } from "./config.js";

/** Where the identity's public files are served (its stylesheet and faces, under a folder named by their content). */
export const IDENTITY_PREFIX = `${ASSETS_PREFIX}/govuk-identity`;

/** What a switch-on build holds, read from its folder. */
export interface IdentityFiles {
  templates: string;
  publicDir: string;
  /** The stylesheet's address. */
  stylesheet: string;
}

/** The identity folder of a build beside the running service (`dist/govuk-identity`), or undefined when the build holds none. */
export function defaultIdentityDir(): string | undefined {
  for (const relative of ["../govuk-identity", "../dist/govuk-identity"]) {
    const dir = fileURLToPath(new URL(relative, import.meta.url));
    if (existsSync(join(dir, "manifest.json"))) return dir;
  }
  return undefined;
}

/** Reads a switch-on build's identity folder. Throws, in words, when there is none: the switch is on and nothing can be drawn. */
export function govukIdentityFiles(dir: string | undefined): IdentityFiles {
  const manifest = dir === undefined ? undefined : join(dir, "manifest.json");
  if (dir === undefined || manifest === undefined || !existsSync(manifest)) {
    throw new Error("the GOV.UK identity is switched on and this build holds none of its files: build with OSPREY_GOVUK_IDENTITY=1");
  }
  const said = JSON.parse(readFileSync(manifest, "utf8")) as { stylesheet?: unknown };
  if (typeof said.stylesheet !== "string" || !/^[A-Z0-9]{8}\/govuk-identity\.css$/.test(said.stylesheet)) {
    throw new Error("the GOV.UK identity's manifest names no stylesheet of the build's own shape");
  }
  return { templates: join(dir, "templates"), publicDir: join(dir, "public"), stylesheet: `${IDENTITY_PREFIX}/${said.stylesheet}` };
}

/** The product's own name, when the deployment names neither the organisation nor the service. */
export const PRODUCT_NAME = "OspreyFlow";

/** Where the footer's two links go: the statements page and its second section (slice GF1, question 3 (a)). */
export const STATEMENTS_PATH = "/accessibility-statement";
export const COOKIES_ANCHOR = "cookies";
/** The About page (REQ-062): the one page that names the product. */
export const ABOUT_PATH = "/about";

export interface FrameView {
  /** The header's first name: the organisation's, else the service's, else OspreyFlow. */
  name: string;
  /** The service's name the pages' words say (B2 FC17; R102): the deployment's service name, else the product's own. */
  service: string;
  /** The service's name after it, when it is set, the organisation is set, and the two differ. */
  serviceName: string | null;
  /** The page title's last part: the service's name, else the organisation's, else none. Never the product's (REQ-062). */
  titleName: string | null;
  /** The name the header shows: the service's, else the organisation's, else none. Never the product's (REQ-062): the product is
   * named on the About page and in the licence notices. */
  headerName: string | null;
  /** The About page, which names the product (REQ-062). */
  aboutHref: string;
  /** "Alpha" or "Beta", or null when there is no banner. */
  phaseTag: "Alpha" | "Beta" | null;
  /** The banner's words, when there is a banner: "This is a new service." under a phase, then the deployment's own (FRAME_SKETCH_v3). */
  bannerWords: string | null;
  /** The footer's "Run by …", when the organisation is set. */
  organisation: string | null;
  /** The organisation's initials, drawn in a box beside its name when no logo is uploaded (the governing prototype of 6 December
   * 2026: "PO" beside "Preview organisation"); decorative. `null` with no organisation. */
  initials: string | null;
  statementsPath: string;
  cookiesPath: string;
  /** The GOV.UK logotype in the first name's place (slice GF2): the switch on, the GOV.UK tree, a switch-on build. */
  identity: boolean;
  /** The crown, the GOV.UK typeface and the full footer: `identity`, and the service's own public origin on gov.uk. */
  crown: boolean;
  /** The name after the logotype when `identity`: the service's, else the organisation's (the logotype is in the first name's place). */
  identityServiceName: string | null;
  /** The deployment's marking (`OSPREY_PAGES_MARKING`, slice SB2): the strip's floor, and all it says on a page with no case data, the
   * 404 page and every refusal. `null` when the setting is left out. */
  markingFloor: string | null;
  /** the GOV.UK typeface's stylesheet, only when `crown`. */
  identityStylesheet: string | null;
  /**
   * The logo's address, `/v1/appearance/logo?v=<its SHA-256>`, when the appearance in force has one (slice AD4c): drawn beside the first
   * name as a decorative image, the digest changing the address whenever the logo changes. Absent: the names only, as GF1 draws them.
   */
  logo?: string;
  /** The wider list (slice AD4e): the header's links after the places, and the footer's links before the statements. */
  headerLinks: readonly FrameLink[];
  footerLinks: readonly FrameLink[];
  /** The footer's statement links: Themes' own where set, else GF1's targets; the privacy notice only when set. */
  accessibilityHref: string;
  cookiesHref: string;
  privacyHref: string | null;
  /** The footer statement, a paragraph under the links, when set. */
  footerStatement: string | null;
}

/** The wider list in the frame (slice AD4e): GF1's frame with Themes' links and words in their places. */
export function withWider(view: FrameView, wider: Wider): FrameView {
  return {
    ...view,
    headerLinks: wider.headerLinks,
    footerLinks: wider.footerLinks,
    accessibilityHref: wider.accessibilityStatement ?? view.accessibilityHref,
    cookiesHref: wider.cookies ?? view.cookiesHref,
    privacyHref: wider.privacyNotice,
    footerStatement: wider.footerStatement,
  };
}

/**
 * `identityStylesheet` is the build's identity stylesheet, given only on the GOV.UK tree and only when the build holds the files
 * (`app.ts`); without it the switch draws nothing, whatever the settings say.
 */
/** Words a name's initials leave out ("Ministry of Justice" is MJ). */
const MINOR_WORDS = new Set(["of", "the", "and", "for", "&"]);

/** The first letters of a name's first two words that count, upper case: "Preview organisation" is PO, "Harbourside" H. */
export function initialsOf(name: string): string {
  return name
    .split(/\s+/)
    .filter((word) => word !== "" && !MINOR_WORDS.has(word.toLowerCase()))
    .slice(0, 2)
    .map((word) => (Array.from(word)[0] ?? "").toLocaleUpperCase("en-GB"))
    .join("");
}

export function frameView(settings: FrameSettings = { phase: "none" }, identityStylesheet?: string): FrameView {
  const identity = settings.govukIdentity !== undefined && identityStylesheet !== undefined;
  const crown = identity && isGovUkHost(settings.govukIdentity?.publicHost ?? "");
  const organisation = settings.organisation ?? null;
  const service = settings.serviceName ?? null;
  const phaseTag = settings.phase === "alpha" ? "Alpha" : settings.phase === "beta" ? "Beta" : null;
  return {
    name: organisation ?? service ?? PRODUCT_NAME,
    service: service ?? PRODUCT_NAME,
    serviceName: organisation !== null && service !== null && service !== organisation ? service : null,
    titleName: service ?? organisation,
    headerName: service ?? organisation,
    aboutHref: ABOUT_PATH,
    phaseTag,
    // The phase banner's words (FRAME_SKETCH_v3, layer 4): "This is a new service." under a phase, then the deployment's own words.
    bannerWords: phaseTag === null ? (settings.bannerText ?? null) : settings.bannerText ? `This is a new service. ${settings.bannerText}` : "This is a new service.",
    organisation,
    initials: organisation === null ? null : initialsOf(organisation),
    statementsPath: STATEMENTS_PATH,
    cookiesPath: `${STATEMENTS_PATH}#${COOKIES_ANCHOR}`,
    identity,
    crown,
    identityServiceName: identity ? (service ?? organisation) : null,
    markingFloor: settings.marking ?? null,
    identityStylesheet: crown ? (identityStylesheet ?? null) : null,
    headerLinks: [],
    footerLinks: [],
    accessibilityHref: STATEMENTS_PATH,
    cookiesHref: `${STATEMENTS_PATH}#${COOKIES_ANCHOR}`,
    privacyHref: null,
    footerStatement: null,
  };
}
