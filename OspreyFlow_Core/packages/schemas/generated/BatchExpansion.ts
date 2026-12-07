// AUTO-GENERATED — do not edit by hand.
// Source: packages/schemas/domain.py, analytics.py, ingest.py, profile.py, model.py and compute.py, via generate_ts.py
export type Id = string;
export type State = "queued" | "running" | "done" | "refused" | "failed";
export type Words = string;
export type Nodes = number | null;
export type Links = number | null;
export type Code = "too_many_nodes" | "too_many_links" | "found_nothing" | "no_longer_an_editor" | "took_too_long";
export type CapKind = ("nodes" | "edges") | null;
export type Cap = number | null;
export type WouldBe = number | null;

/**
 * A batch expansion as its requester is told it.
 */
export interface BatchExpansion {
  id: Id;
  state: State;
  words: Words;
  nodes?: Nodes;
  links?: Links;
  refusal?: BatchRefusal | null;
}
/**
 * Why nothing was kept. For a result past the cap, the cap and the figure it would have
 * been, so the analyst knows how far to narrow.
 */
export interface BatchRefusal {
  code: Code;
  cap_kind?: CapKind;
  cap?: Cap;
  would_be?: WouldBe;
}
