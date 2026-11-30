// AUTO-GENERATED — do not edit by hand.
// Source: packages/schemas/domain.py, analytics.py, ingest.py, profile.py, model.py and compute.py, via generate_ts.py
/**
 * Default: none. The service's name, in the page title.
 */
export type ServiceName = string | null;
/**
 * Default: none. The organisation in the GOV.UK footer and the page title.
 */
export type Organisation = string | null;
/**
 * Default: none. The phase banner shows at alpha or beta.
 */
export type Phase = "alpha" | "beta" | "live" | "none";
/**
 * Default: none. The banner's own words, in place of "This is a new service.", in the Glass and on the sign-in page: after the phase's tag at alpha or beta, alone at live or none. One line of at most 200 characters (ADR-132 Amendment 7).
 */
export type BannerText = string | null;
/**
 * Default: none. At most 8 links after the places in the GOV.UK header: text 1 to 60 characters, a / path or an https:// address.
 */
export type HeaderLinks = ThemeLink[] | null;
export type Text = string;
export type Href = string;
/**
 * Default: none. At most 8 links in the GOV.UK footer, before the statement links.
 */
export type FooterLinks = ThemeLink[] | null;
/**
 * Default: none. A paragraph under the GOV.UK footer's links: plain text, at most 500 characters.
 */
export type FooterStatement = string | null;
/**
 * Default: none. A sentence under the sign-in form, at the next re-render: plain text, at most 500 characters.
 */
export type SignInSentence = string | null;
/**
 * Default: the service's own page. The footer's accessibility statement link: a / path or an https:// address.
 */
export type AccessibilityStatement = string | null;
/**
 * Default: none (no link). The footer's privacy notice link: a / path or an https:// address.
 */
export type PrivacyNotice = string | null;
/**
 * Default: the service's own page. The footer's cookies link: a / path or an https:// address.
 */
export type Cookies = string | null;
export type Kind = "png" | "svg";
export type Sha256 = string;

/**
 * The appearance file: the Themes keys, whole, and the logo's record when one is set. Never
 * `brand` or `govuk_identity`.
 */
export interface AppearanceHeld {
  service_name?: ServiceName;
  organisation?: Organisation;
  phase?: Phase;
  banner_text?: BannerText;
  header_links?: HeaderLinks;
  footer_links?: FooterLinks;
  footer_statement?: FooterStatement;
  sign_in_sentence?: SignInSentence;
  accessibility_statement?: AccessibilityStatement;
  privacy_notice?: PrivacyNotice;
  cookies?: Cookies;
  logo?: LogoRecord | null;
}
/**
 * One header or footer link: its words and its address. Checked by the list that holds it,
 * which names it by its place.
 */
export interface ThemeLink {
  text: Text;
  href: Href;
}
/**
 * The logo, as the appearance file records it (Amendment 6 point 5): its kind and the SHA-256
 * digest of its bytes, never the bytes, which sit beside the file.
 */
export interface LogoRecord {
  kind: Kind;
  sha256: Sha256;
}
