// AUTO-GENERATED — do not edit by hand.
// Source: packages/schemas/domain.py, analytics.py, ingest.py, profile.py, model.py and compute.py, via generate_ts.py
export type Seen = boolean;
export type SeenAt = string | null;

/**
 * `GET /v1/me/welcome` and `POST /v1/me/welcome/seen` (0.7.5 group 4, task FC16; R100):
 * whether the signed-in person has
 * seen the Welcome page, and when they first did. Their own flag alone.
 */
export interface WelcomeState {
  seen: Seen;
  seen_at?: SeenAt;
  [k: string]: unknown;
}
