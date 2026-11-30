// AUTO-GENERATED — do not edit by hand.
// Source: packages/schemas/domain.py, analytics.py, ingest.py, profile.py, model.py and compute.py, via generate_ts.py
export type Text = string;
export type Href = string;

/**
 * One header or footer link: its words and its address. Checked by the list that holds it,
 * which names it by its place.
 */
export interface ThemeLink {
  text: Text;
  href: Href;
}
