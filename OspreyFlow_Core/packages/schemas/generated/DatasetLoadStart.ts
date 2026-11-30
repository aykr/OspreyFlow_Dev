// AUTO-GENERATED — do not edit by hand.
// Source: packages/schemas/domain.py, analytics.py, ingest.py, profile.py, model.py and compute.py, via generate_ts.py
export type ExpectedOrderVersion = number;

/**
 * A start: the number of the stored run order the person read (0 when none is stored). It is
 * required and a whole number, never a string or a flag, so a client that sends none cannot skip
 * the check that the order has not moved on.
 */
export interface DatasetLoadStart {
  expected_order_version: ExpectedOrderVersion;
}
