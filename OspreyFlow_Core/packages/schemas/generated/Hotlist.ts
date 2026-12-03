// AUTO-GENERATED — do not edit by hand.
// Source: packages/schemas/domain.py, analytics.py, ingest.py, profile.py, model.py and compute.py, via generate_ts.py
export type Id = string;
export type Identifier = string;
export type IdentifierTyped = string | null;
export type IdentifierCanonical = boolean | null;
export type OwnerId = string;
export type ReviewDate = string;
export type Status = "active" | "stopped";
export type StatusDetail =
  | (
      | "revoked"
      | "out_of_date"
      | "not_held"
      | "refused"
      | "unreachable"
      | "unresolved"
      | "pattern_gone"
      | "value_refused"
    )
  | null;
export type StoppedWhy = string | null;
export type UnreachableInARow = number;
export type StatusNote = string | null;
export type CreatedAt = string;
export type DatasetId = string | null;
export type Audience = "only_me" | "team";
export type Match = "exact" | "starts_with" | "contains" | "pattern";
export type LookIn = string;

/**
 * A watched identifier — `02_GLASS_FRONTEND.md` §3.3: "A list of identifiers with an owner
 * and a review date." Phase 7 Stage 6b/6c. Deliberately bare: an `identifier` is a normalised
 * value string (the same `value_normalised` shape `Endpoint`'s own identifiers already use, not
 * a node id — a hotlist entry can be created before anything resolves to a node at all, per
 * ADR-038's own "an analyst can hotlist a bare phone number read off a warrant before it
 * resolves to anything they can see"), an `owner_id`, and a `review_date` — no handling ceiling
 * (`06_DECISIONS.md` ADR-038's option (c), recorded there as not selected, not built here).
 *
 * `status` (Stage 6c): `06_DECISIONS.md` ADR-036's own "the monitor stops" requirement, extended
 * here — see `WatchStatus`'s own docstring. The case a jump from an alert is told of
 * comes from `Alert.investigation_id` (the *triggering* event's own investigation, threaded
 * through `ChangeStreamEntry`), not from this row — a hotlist is not investigation-scoped and
 * outlives any one investigation it happened to be set from.
 */
export interface Hotlist {
  id: Id;
  identifier: Identifier;
  identifier_typed?: IdentifierTyped;
  identifier_canonical?: IdentifierCanonical;
  owner_id: OwnerId;
  review_date: ReviewDate;
  status?: Status;
  status_detail?: StatusDetail;
  stopped_why?: StoppedWhy;
  unreachable_in_a_row?: UnreachableInARow;
  status_note?: StatusNote;
  created_at: CreatedAt;
  dataset_id?: DatasetId;
  audience?: Audience;
  match?: Match;
  look_in?: LookIn;
  [k: string]: unknown;
}
