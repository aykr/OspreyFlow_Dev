// AUTO-GENERATED — do not edit by hand.
// Source: packages/schemas/domain.py, analytics.py, ingest.py, profile.py, model.py and compute.py, via generate_ts.py
/**
 * *Export*'s answer: the bundle's files as text by path, and nothing more. How many
 * published pipelines were left out, being marked above the exporter's view, is not said: a
 * count would tell the exporter of what they may not view (rule 3; the security batch's S9,
 * batch 1's item 3). Rule 2 is kept in words, the same whatever was left out: Studio ›
 * Releases and `ospreyflow release export` each say that any published pipeline marked above
 * what the person may view is not in the bundle. The export ledger, read by compliance alone,
 * still records whether any was (`withheld`).
 */
export interface ReleaseExport {
  files: Files;
}
export interface Files {
  [k: string]: string;
}
