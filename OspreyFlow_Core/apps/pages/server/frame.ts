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
 */
import type { FrameSettings } from "./config.js";

/** The product's own name, when the deployment names neither the organisation nor the service. */
export const PRODUCT_NAME = "OspreyFlow";

/** Where the footer's two links go: the statements page and its second section (slice GF1, question 3 (a)). */
export const STATEMENTS_PATH = "/accessibility-statement";
export const COOKIES_ANCHOR = "cookies";

export interface FrameView {
  /** The header's first name: the organisation's, else the service's, else OspreyFlow. */
  name: string;
  /** The service's name after it, when it is set, the organisation is set, and the two differ. */
  serviceName: string | null;
  /** The page title's last part. */
  titleName: string;
  /** "Alpha" or "Beta", or null when there is no banner. */
  phaseTag: "Alpha" | "Beta" | null;
  /** The banner's words, when there is a banner. */
  bannerWords: string | null;
  /** The footer's "Run by …", when the organisation is set. */
  organisation: string | null;
  statementsPath: string;
  cookiesPath: string;
}

export function frameView(settings: FrameSettings = { phase: "none" }): FrameView {
  const organisation = settings.organisation ?? null;
  const service = settings.serviceName ?? null;
  const phaseTag = settings.phase === "alpha" ? "Alpha" : settings.phase === "beta" ? "Beta" : null;
  return {
    name: organisation ?? service ?? PRODUCT_NAME,
    serviceName: organisation !== null && service !== null && service !== organisation ? service : null,
    titleName: service ?? PRODUCT_NAME,
    phaseTag,
    bannerWords: settings.bannerText ?? (phaseTag === null ? null : "This is a new service."),
    organisation,
    statementsPath: STATEMENTS_PATH,
    cookiesPath: `${STATEMENTS_PATH}#${COOKIES_ANCHOR}`,
  };
}
