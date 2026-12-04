// AUTO-GENERATED — do not edit by hand.
// Source: packages/schemas/domain.py, analytics.py, ingest.py, profile.py, model.py and compute.py, via generate_ts.py
export type Error = "limit_exceeded";
export type CapKind = "incidents" | "sightings" | "pairs";
export type Cap = number;
export type WouldBe = number;
export type Options = (
  "narrow_the_window" | "draw_a_smaller_boundary" | "choose_fewer_incidents" | "choose_a_smaller_tolerance"
)[];

/**
 * The 409 a question past its bound answers (rule 2): what was past it, the bound, how many the
 * reader may see, and what to do instead. Never a part answer.
 */
export interface ProximityLimitExceededBody {
  error?: Error;
  cap_kind: CapKind;
  cap: Cap;
  would_be: WouldBe;
  options: Options;
  [k: string]: unknown;
}
