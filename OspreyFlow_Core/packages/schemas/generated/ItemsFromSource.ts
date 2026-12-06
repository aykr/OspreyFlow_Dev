// AUTO-GENERATED — do not edit by hand.
// Source: packages/schemas/domain.py, analytics.py, ingest.py, profile.py, model.py and compute.py, via generate_ts.py
export type Kind = "pipeline" | "merged" | "other" | "none";
export type Name = string | null;
export type Items = number;
export type LastLoaded = string | null;

/**
 * One row of *Where the items come from*. `kind`: a pipeline the reader may see (`name` its
 * name), what was merged from analysts' cases, other loads (a pipeline the reader's listing does
 * not hold, a gazetteer, a site's grid: never named), or what no load wrote (drawn or typed).
 * `last_loaded`: a pipeline's latest finished run, else none.
 */
export interface ItemsFromSource {
  kind: Kind;
  name?: Name;
  items: Items;
  last_loaded?: LastLoaded;
}
