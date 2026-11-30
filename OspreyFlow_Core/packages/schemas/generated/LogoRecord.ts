// AUTO-GENERATED — do not edit by hand.
// Source: packages/schemas/domain.py, analytics.py, ingest.py, profile.py, model.py and compute.py, via generate_ts.py
export type Kind = "png" | "svg";
export type Sha256 = string;

/**
 * The logo, as the appearance file records it (Amendment 6 point 5): its kind and the SHA-256
 * digest of its bytes, never the bytes, which sit beside the file.
 */
export interface LogoRecord {
  kind: Kind;
  sha256: Sha256;
}
