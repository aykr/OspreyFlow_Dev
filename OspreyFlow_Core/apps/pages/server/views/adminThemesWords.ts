/**
 * Admin › Themes' words and the view it is drawn from (slice AD4b; ADR-152 Amendment 6, the owner's answers of 29 November 2026; scenario
 * TH's GOV.UK rows). Nothing here is a call or a right. A body that is not the shape the page draws from is not a view (rule 2): the
 * public read's answer is read strictly, key by key, and anything else in it is never drawn. Plain words, British English.
 */

import { SERVICE } from "../serviceName.js";
import { readWider } from "../appearance.js";

export const PHASES = [
  { value: "alpha", label: "Alpha" },
  { value: "beta", label: "Beta" },
  { value: "live", label: "Live" },
  { value: "none", label: "None" },
] as const;

export const ADMIN_THEMES_WORDS = {
  title: "Admin: Themes",
  facts: "Set when the deployment is set up",
  brand: (brand: "ospreyflow" | "govuk"): string =>
    `${brand === "govuk" ? "The look is the GOV.UK theme." : `The look is the ${SERVICE} theme.`} It is changed when the deployment is set up again.`,
  identity: (on: boolean): string =>
    `${on ? "The GOV.UK identity is on." : "The GOV.UK identity is off."} It is changed when the deployment is set up again.`,
  names: "Names and wording",
  organisation: "Organisation",
  organisationHint: "Shown in the footer and the page title. Leave it empty for none.",
  serviceName: "Service name",
  serviceNameHint: "Shown in the header and the page title. Leave it empty for none.",
  phase: "Phase",
  phaseHint: "At alpha or beta the phase banner is shown.",
  banner: "Banner words",
  bannerHint: "One line, in place of “This is a new service.”. You can enter up to 200 characters.",
  // The wider list (slice AD4e).
  headerLinks: "Header links",
  footerLinks: "Footer links",
  linksHint: "Up to 8 links. Leave a pair blank to leave it out. Link text can be up to 60 characters; an address starts with / or https://.",
  linkText: (list: "header" | "footer", n: number): string => `${list === "header" ? "Header" : "Footer"} link ${n}: link text`,
  linkAddress: (list: "header" | "footer", n: number): string => `${list === "header" ? "Header" : "Footer"} link ${n}: address`,
  footerStatement: "Footer statement",
  footerStatementHint: "Shown under the footer's links. Plain text on one line, up to 500 characters.",
  signInSentence: "Sign-in sentence",
  signInSentenceHint: "Shown under the sign-in form after the deployment is next restarted. Plain text on one line, up to 500 characters.",
  statementLinks: "Statement links",
  accessibility: "Accessibility statement",
  privacy: "Privacy notice",
  cookies: "Cookies",
  statementHint: "Leave blank to use the service's own page.",
  privacyHint: "Leave blank for no link.",
  save: "Save",
  signInNote: "The sign-in page shows this after the deployment is next restarted.",
  saved: "Themes saved.",
  // The adviser's answer (b), 6 December 2026 (FC17 part 3): the Conduit holds no right over the sign-in realm, so a new name reaches
  // the sign-in page and the emails when an operator runs the command that writes them from the setting in force.
  signInLater: "The sign-in page and the emails take the new name when an operator runs ospreyflow repair-sign-in.",
  logo: "Logo",
  logoNone: "No logo is set.",
  logoInUse: (kind: "png" | "svg"): string => `${kind === "png" ? "A PNG" : "An SVG"} logo is in use.`,
  logoLimits: "A PNG or an SVG, at most 256 KB and 2,000 by 2,000 pixels.",
  upload: "Upload a logo",
  uploadButton: "Upload",
  chooseFile: "Choose a PNG or an SVG file to upload.",
  logoSet: "The logo is in place.",
  logoNotChanged: "The logo was not changed:",
  notAKind: "The logo must be a PNG (image/png) or an SVG (image/svg+xml).",
  removeLogo: "Remove the logo",
  removeQuestion: "Remove the logo? The header shows the names only.",
  removeConfirm: "Yes, remove it",
  cancel: "Cancel",
  logoRemoved: "The logo is removed.",
  errorTitle: "There is a problem",
  notDone: "Nothing was changed: the Conduit could not be reached. Try again shortly.",
  unreadable: "The appearance could not be read. Try again shortly.",
  backToThemes: "Back to Themes",
} as const;

export interface LinkPair {
  text: string;
  href: string;
}

/** The form's 8 fixed pairs of a link list (slice AD4e): no "Add another" that needs a script. */
export const LINK_PAIRS = 8;

export interface ThemesValues {
  organisation: string;
  service_name: string;
  phase: string;
  banner_text: string;
  /** Always 8 pairs, blank ones `""`. */
  header_links: LinkPair[];
  footer_links: LinkPair[];
  footer_statement: string;
  sign_in_sentence: string;
  accessibility_statement: string;
  privacy_notice: string;
  cookies: string;
}

/** A list padded to the form's 8 pairs. */
export const pairsOf = (links: readonly LinkPair[]): LinkPair[] =>
  Array.from({ length: LINK_PAIRS }, (_, i) => ({ text: links[i]?.text ?? "", href: links[i]?.href ?? "" }));

export interface ThemesView {
  brand: "ospreyflow" | "govuk";
  govukIdentity: boolean;
  values: ThemesValues;
  logo: "png" | "svg" | null;
}

const isText = (v: unknown): v is string | null => v === null || typeof v === "string";
const HEX64 = /^[0-9a-f]{64}$/;

/**
 * `GET /v1/appearance`'s answer as the page draws it, or `undefined` for a body of another shape. The logo's kind is not told by the
 * route, so it is asked of the logo itself only when one is set (`logoKind`).
 */
export function themesView(body: unknown, logoKind: "png" | "svg" | null): ThemesView | undefined {
  if (typeof body !== "object" || body === null || Array.isArray(body)) return undefined;
  const b = body as Record<string, unknown>;
  if (b["brand"] !== "ospreyflow" && b["brand"] !== "govuk") return undefined;
  if (typeof b["govuk_identity"] !== "boolean") return undefined;
  if (!isText(b["service_name"]) || !isText(b["organisation"])) return undefined;
  if (!PHASES.some((p) => p.value === b["phase"])) return undefined;
  if (b["banner_text"] !== undefined && typeof b["banner_text"] !== "string") return undefined;
  const wider = readWider(b);
  if (wider === undefined) return undefined;
  return {
    brand: b["brand"],
    govukIdentity: b["govuk_identity"],
    values: {
      organisation: (b["organisation"] as string | null) ?? "",
      service_name: (b["service_name"] as string | null) ?? "",
      phase: b["phase"] as string,
      banner_text: (b["banner_text"] as string | undefined) ?? "",
      header_links: pairsOf(wider.headerLinks),
      footer_links: pairsOf(wider.footerLinks),
      footer_statement: wider.footerStatement ?? "",
      sign_in_sentence: wider.signInSentence ?? "",
      accessibility_statement: wider.accessibilityStatement ?? "",
      privacy_notice: wider.privacyNotice ?? "",
      cookies: wider.cookies ?? "",
    },
    logo: logoKind,
  };
}

/** Whether the answer says a logo is set: `logo` with the route's one address and a digest. */
export function logoIsSet(body: unknown): boolean | undefined {
  if (typeof body !== "object" || body === null) return undefined;
  const logo = (body as Record<string, unknown>)["logo"];
  if (logo === undefined) return false;
  if (typeof logo !== "object" || logo === null) return undefined;
  const l = logo as Record<string, unknown>;
  return l["address"] === "/v1/appearance/logo" && typeof l["sha256"] === "string" && HEX64.test(l["sha256"]) ? true : undefined;
}

/** A refusal of `PUT /v1/appearance`: its field (when named) and the Conduit's own words, or `undefined` for another shape. */
export function themesRefusalOf(body: unknown): { field: string | null; words: string } | undefined {
  const detail = (body as { detail?: unknown } | null | undefined)?.detail;
  if (typeof detail !== "object" || detail === null) return undefined;
  const d = detail as Record<string, unknown>;
  if (d["error"] !== "appearance_refused" || typeof d["detail"] !== "string") return undefined;
  return { field: typeof d["field"] === "string" ? d["field"] : null, words: d["detail"] };
}

/** A refusal of a logo's write: the Conduit's own words, or `undefined` for another shape. */
export function logoRefusalOf(body: unknown): string | undefined {
  const detail = (body as { detail?: unknown } | null | undefined)?.detail;
  if (typeof detail !== "object" || detail === null) return undefined;
  const d = detail as Record<string, unknown>;
  return d["error"] === "appearance_logo_refused" && typeof d["detail"] === "string" ? d["detail"] : undefined;
}
