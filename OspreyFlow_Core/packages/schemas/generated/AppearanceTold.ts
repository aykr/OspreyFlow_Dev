// AUTO-GENERATED — do not edit by hand.
// Source: packages/schemas/domain.py, analytics.py, ingest.py, profile.py, model.py and compute.py, via generate_ts.py
export type Brand = "ospreyflow" | "govuk";
export type GovukIdentity = boolean;
export type ServiceName = string | null;
export type Organisation = string | null;
export type Phase = "alpha" | "beta" | "live" | "none";
export type BannerText = string | null;
export type HeaderLinks = ThemeLink[] | null;
export type Text = string;
export type Href = string;
export type FooterLinks = ThemeLink[] | null;
export type FooterStatement = string | null;
export type SignInSentence = string | null;
export type AccessibilityStatement = string | null;
export type PrivacyNotice = string | null;
export type Cookies = string | null;
export type Address = "/v1/appearance/logo";
export type Sha256 = string;

/**
 * `GET /v1/appearance`'s answer, to everyone, before sign-in as well as after (Amendment 6
 * point 7): the presentational keys only, a fixed list in its test. Never the file's path,
 * whether the file exists, the audit, who changed anything or when. `brand` and `govuk_identity`
 * are `osprey.yaml`'s, told as facts that no change made here moves; `banner_text` is left out
 * when unset, as `AppearanceConfig.told()` leaves it.
 */
export interface AppearanceTold {
  brand: Brand;
  govuk_identity: GovukIdentity;
  service_name: ServiceName;
  organisation: Organisation;
  phase: Phase;
  banner_text?: BannerText;
  header_links?: HeaderLinks;
  footer_links?: FooterLinks;
  footer_statement?: FooterStatement;
  sign_in_sentence?: SignInSentence;
  accessibility_statement?: AccessibilityStatement;
  privacy_notice?: PrivacyNotice;
  cookies?: Cookies;
  logo?: LogoTold | null;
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
 * The logo as the public read tells it: its fixed address and its digest, no path on disk.
 */
export interface LogoTold {
  address: Address;
  sha256: Sha256;
}
