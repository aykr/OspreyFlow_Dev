/**
 * Admin › Places and views: its words and its strict reader of the proposed answer (0.7.5 batch 5, slice A13; REQ-075, "Proposed, owner to
 * rule", built on the batch's reading). The answer this page is built to, `GET /v1/admin/places-shown` (and `PUT` with `{"hidden": [ids]}`,
 * answering the same), is proposed for the security batch: `{places: [{id, shown}], views: [{id, shown}]}`, each id one this page
 * names, and no person who changed it (Audit says who). A place or view the page does not name is left out of the form and said, never
 * dropped unsaid (rule 2).
 */

export const PLACES_SECTION_HREF = "/admin?section=places";

/** The places and views the choice covers, by the id the Conduit sends, in the page's order, with the pages' own names (REQ-051). */
export const PLACE_NAMES: readonly { id: string; name: string; kind: "place" | "view" }[] = [
  { id: "glass", name: "Analyse networks", kind: "place" },
  { id: "ingest", name: "Load data", kind: "place" },
  { id: "rules", name: "Rules and alerts", kind: "place" },
  { id: "reports", name: "Reports", kind: "place" },
  { id: "map", name: "The map", kind: "view" },
  { id: "timeline", name: "The timeline", kind: "view" },
  { id: "matrix", name: "The matrix", kind: "view" },
  { id: "documents", name: "Documents", kind: "view" },
];

export const ADMIN_PLACES_WORDS = {
  title: "Admin: Places and views",
  label: "Places and views",
  lede: "Choose which places and views this deployment shows. No one's role or rights change: a place or view not shown is hidden from everyone.",
  adminAlways: "Admin is always shown: it is where this choice is made and undone.",
  audited: "Each change is recorded in the audit log.",
  legend: "Shown on this deployment",
  hint: "Untick a place or view to hide it from everyone.",
  save: "Save places and views",
  saved: (hidden: string[]): string => (hidden.length === 0 ? "Saved. Every place and view is shown." : `Saved. Hidden from everyone: ${hidden.join(", ")}.`),
  notYet:
    "Choosing the places and views this deployment shows is not available yet. It needs a change to the service that this release has not made; until then every place and view your roles open is shown.",
  unknown: (n: number): string => `${n} more ${n === 1 ? "place or view this page does not name is" : "places or views this page does not name are"} kept as they are.`,
  unreadable: "The places and views shown could not be read just now. Try again in a few minutes.",
  notDone: "The places and views shown could not be saved just now. Nothing was changed. Try again in a few minutes.",
  back: "Back to Admin",
} as const;

export interface PlacesView {
  items: { value: string; text: string; checked: boolean }[];
  unknown: number;
  /** The ids this page does not name that the Conduit holds hidden: sent back hidden on save, so they are kept as they are. */
  unknownHidden: string[];
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** The proposed answer, read strictly: `undefined` for a body that is not one (the page's 502, never a part drawn). */
export function placesView(body: unknown): PlacesView | undefined {
  if (!isObject(body) || !Array.isArray(body["places"]) || !Array.isArray(body["views"])) return undefined;
  const held = new Map<string, boolean>();
  for (const entry of [...(body["places"] as unknown[]), ...(body["views"] as unknown[])]) {
    if (!isObject(entry) || typeof entry["id"] !== "string" || typeof entry["shown"] !== "boolean") return undefined;
    held.set(entry["id"], entry["shown"]);
  }
  const items = PLACE_NAMES.filter((p) => held.has(p.id)).map((p) => ({ value: p.id, text: p.name, checked: held.get(p.id) === true }));
  const unknown = [...held.keys()].filter((id) => !PLACE_NAMES.some((p) => p.id === id));
  return { items, unknown: unknown.length, unknownHidden: unknown.filter((id) => held.get(id) === false) };
}

/** The names of what the saved answer hides, in the page's order. */
export function hiddenNames(body: unknown): string[] | undefined {
  const view = placesView(body);
  return view === undefined ? undefined : view.items.filter((i) => !i.checked).map((i) => i.text);
}
