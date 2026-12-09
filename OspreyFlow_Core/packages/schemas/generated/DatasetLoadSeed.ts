// AUTO-GENERATED — do not edit by hand.
// Source: packages/schemas/domain.py, analytics.py, ingest.py, profile.py, model.py and compute.py, via generate_ts.py
export type Name = string;
export type Items = number;
export type Links = number;

/**
 * A load a demo seed wrote, not a person's pipelines (the owner's R208, B5 (a);
 * `spec/09_INGEST_STUDIO.md` section 1.2, "A demo seed's load"): the seed by its dataset's name,
 * and the distinct items and links it wrote in that run.
 */
export interface DatasetLoadSeed {
  name: Name;
  items: Items;
  links: Links;
}
