// AUTO-GENERATED — do not edit by hand.
// Source: packages/schemas/domain.py, analytics.py, ingest.py, profile.py, model.py and compute.py, via generate_ts.py
export type Address = "/v1/appearance/logo";
export type Sha256 = string;

/**
 * The logo as the public read tells it: its fixed address and its digest, no path on disk.
 */
export interface LogoTold {
  address: Address;
  sha256: Sha256;
}
