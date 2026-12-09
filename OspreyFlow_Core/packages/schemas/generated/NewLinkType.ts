// AUTO-GENERATED — do not edit by hand.
// Source: packages/schemas/domain.py, analytics.py, ingest.py, profile.py, model.py and compute.py, via generate_ts.py
export type Name = string;
export type Reason = string;
export type Directed = boolean;

/**
 * A new kind of link named on a board (FC8 part 2; R94: a new type is a board submission): the
 * case's proposal, made through `LinkTypeService` and kept as submitted data, which the link is
 * drawn under at once. The service refuses its name and its reason in words.
 */
export interface NewLinkType {
  name: Name;
  reason: Reason;
  directed?: Directed;
}
