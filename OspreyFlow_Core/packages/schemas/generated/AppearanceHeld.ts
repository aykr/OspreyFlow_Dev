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
  logo?: LogoRecord | null;
}
/**
 * The logo, as the appearance file records it (Amendment 6 point 5): its kind and the SHA-256
 * digest of its bytes, never the bytes, which sit beside the file.
 */
export interface LogoRecord {
  kind: Kind;
  sha256: Sha256;
}
