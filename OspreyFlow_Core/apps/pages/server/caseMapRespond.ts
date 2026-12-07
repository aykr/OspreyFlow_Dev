/**
 * The case map that responds, on the server (0.7.5 batch 7, piece 3; R31; the owner on batch 6's map: "looks very bland" and "not
 * responsive"). Called once a render by `caseMap.ts` with this render's places as the page shows them (see `caseMapParts.ts`); drawn by
 * `views/case-map-respond.njk` (the map's panel: the key and the layer switches) and by the places table's section of `case-map.njk` (each
 * row a link to its own place's detail, and the detail itself). It makes no read of its own: everything it says is from this render's
 * reads, which the Conduit authorised (rules 3 and 4).
 *
 *   `place=<n>`  a place's index in this render's places (never an id): the page draws that place's detail (its name, type, where in
 *                words, its events where the page has them, and its links in this view by name) and marks its row; with scripts on,
 *                the map is centred on it (`respond.chosen`). Anything else in `place` is said, and no place is chosen; `place` given
 *                twice is said in its own words.
 *
 * Places are sized by their events where the page read a count (`input.events`: batch 6's hotspot histogram, asked only once security
 * fix A1 is in); otherwise every place is one size and the key says why.
 *
 * The data block's `respond` key carries, for the map module (`modules/map/caseMapRespond.ts`), each place's detail by index (where in
 * words, events or `null`, links by name), the chosen place and the module's words: the module draws the hover card and the detail from
 * these, so the page with scripts on says what the page with scripts off says.
 */
import { placeProvenanceHref } from "./caseMapProvenance.js";
import type { MapPartInput, MapPartOutput } from "./caseMapParts.js";
import { readsOn } from "./views/analyticsGates.js";
import { LAYER_WORDS, RESPOND_MODULE_WORDS, RESPOND_WORDS, SHAPE_WORDS } from "./views/batch7RespondWords.js";
import type { LayerName } from "./views/batch7RespondWords.js";
import { linksOf } from "./views/caseMapWords.js";
import type { Place } from "./views/caseMapWords.js";

/** One place's detail, as the page and the module draw it. */
export interface PlaceDetail {
  where: string;
  events: number | null;
  links: string[];
  /** FC4 (C-2237b): the place's Provenance, the map's own address with the place's index among the map's places as the server numbers
   * them (`placedOf`, before a boundary keeps only those inside), never an id; absent for a place whose item is not known here. */
  provenance?: string;
}

/** `place`, read: a place's index in this render's places, nothing asked, or what is wrong with it. */
export function chosenOf(field: unknown, count: number): { index: number } | { problem: string } | undefined {
  if (field === undefined) return undefined;
  if (Array.isArray(field)) return { problem: RESPOND_WORDS.twoPlaces };
  if (typeof field !== "string" || !/^(0|[1-9][0-9]{0,5})$/.test(field)) return { problem: RESPOND_WORDS.badPlace };
  const index = Number(field);
  return index < count ? { index } : { problem: RESPOND_WORDS.badPlace };
}

/**
 * Each of this render's places' node, by position. The places are the route's (in node order), less those outside a boundary when only the
 * places inside are shown: `indexOf` numbers every placed node, so with none left out the two agree; with some left out, the kept places
 * are a run of the same order, matched by name in order. (Reading: the part is not handed the place each node became; two places of one
 * name, one inside and one out, could be matched to the wrong node. The batch's builder is asked for the place itself in the contract.)
 */
export function nodesOfPlaces(places: readonly Place[], indexOf: ReadonlyMap<string, number>, labelOf: ReadonlyMap<string, string>): (string | undefined)[] {
  const ordered = [...indexOf.entries()].sort((a, b) => a[1] - b[1]).map(([id]) => id);
  if (ordered.length === places.length) return ordered;
  const out: (string | undefined)[] = [];
  let at = 0;
  for (const place of places) {
    while (at < ordered.length && labelOf.get(ordered[at] as string) !== place.name) at += 1;
    out.push(ordered[at]);
    at += 1;
  }
  return out;
}

/**
 * The layers the switches offer (part 5), each only where the map has it: links only when one is drawn between two places, shapes only
 * when a place has its own, the heat layer only when the page asks for it (after A1; the module leaves the switch out when the read
 * drew nothing).
 */
export function layersOf(drawnLinks: boolean, shapes: boolean, heat: boolean): LayerName[] {
  return (["places", "links", "shapes", "buildings", "names", "heat"] as const).filter((l) => (l === "links" ? drawnLinks : l === "shapes" ? shapes : l === "heat" ? heat : true));
}

/** The key (part 8): each type on the map with its shape in words, then how links, shapes and groups are drawn, and how places are sized. */
export function keyOf(places: readonly Place[], drawnLinks: boolean, shapes: boolean, sized: boolean): { lines: string[]; sizing: string } {
  const types = new Map<string, string>();
  for (const p of places) if (!types.has(p.type)) types.set(p.type, SHAPE_WORDS[p.shape] ?? (SHAPE_WORDS["circle"] as string));
  const lines = [...types.entries()].map(([type, shape]) => RESPOND_WORDS.legendType(type, shape));
  if (drawnLinks) lines.push(RESPOND_WORDS.legendLink);
  if (shapes) lines.push(RESPOND_WORDS.legendShape);
  lines.push(RESPOND_WORDS.legendGroup);
  return { lines, sizing: sized ? RESPOND_WORDS.sizedByEvents : RESPOND_WORDS.notSized };
}

/** Each place's links in this view, by name: the link's type and the other end's name, in the view's order. */
function linksByPlace(input: MapPartInput, nodeAt: readonly (string | undefined)[]): string[][] {
  const out: string[][] = input.places.map(() => []);
  const placeOf = new Map<string, number>();
  nodeAt.forEach((id, k) => {
    if (id !== undefined) placeOf.set(id, k);
  });
  // The links table's rows are the view's links whose two ends are both items of the view, in the view's order (`linkRowsOf`).
  const held = new Set(input.nodes.map((n) => n.id));
  const kept = input.edges.filter((e) => held.has(e.source) && held.has(e.target));
  const rows = linksOf(input.nodes, input.edges, new Map()).rows;
  kept.forEach((edge, k) => {
    const row = rows[k];
    if (row === undefined) return;
    const from = placeOf.get(edge.source);
    const to = placeOf.get(edge.target);
    if (from !== undefined) out[from]?.push(`${row.link}: ${row.to}`);
    if (to !== undefined && to !== from) out[to]?.push(`${row.link}: ${row.from}`);
  });
  return out;
}

export async function respondPart(input: MapPartInput): Promise<MapPartOutput> {
  const { places, query, mapHref } = input;
  const labelOf = new Map(input.nodes.map((n) => [n.id, n.label]));
  const nodeAt = nodesOfPlaces(places, input.indexOf, labelOf);
  const links = linksByPlace(input, nodeAt);
  // Each place's events, where the page read them (batch 6's hotspot histogram, after A1); `null` where it read none.
  const ownIndex = (i: number): number | undefined => {
    const id = nodeAt[i];
    return id === undefined ? undefined : input.indexOf.get(id);
  };
  const details: PlaceDetail[] = places.map((p, i) => {
    const own = ownIndex(i);
    const id = nodeAt[i];
    const check = id === undefined ? undefined : input.itemCheck?.(id);
    return {
      where: p.where,
      events: input.events === undefined ? null : (input.events.get(p) ?? 0),
      links: links[i] ?? [],
      ...(own === undefined || check === undefined ? {} : { provenance: placeProvenanceHref(mapHref, own, check) }),
    };
  });
  // A row's link keeps what numbers the places: the boundary and whether only the places inside are shown.
  const boundary = typeof query["boundary"] === "string" ? `&boundary=${encodeURIComponent(query["boundary"])}` : "";
  const inside = typeof query["inside"] === "string" && boundary !== "" ? `&inside=${encodeURIComponent(query["inside"])}` : "";
  const here = mapHref + boundary + inside;
  const placed = new Set(nodeAt.filter((id): id is string => id !== undefined));
  const drawnLinks = input.edges.some((e) => placed.has(e.source) && placed.has(e.target));
  const layers = layersOf(drawnLinks, input.shapes.length > 0, readsOn("heat")).map((l) => ({ value: l, text: LAYER_WORDS[l], checked: true }));
  const chosen = chosenOf(query["place"], places.length);
  const index = chosen !== undefined && "index" in chosen ? chosen.index : null;
  const rows = places.map((p, i) => ({ name: p.name, href: `${here}&place=${i}`, current: i === index, index: i }));
  const place = index === null ? undefined : places[index];
  const detail =
    place === undefined || index === null
      ? undefined
      : { name: place.name, type: place.type, where: place.where, events: details[index]?.events ?? null, links: details[index]?.links ?? [], closeHref: here, provenance: details[index]?.provenance };
  return {
    view: {
      rows,
      detail,
      problem: chosen !== undefined && "problem" in chosen ? chosen.problem : undefined,
      layers,
      key: keyOf(places, drawnLinks, input.shapes.length > 0, input.events !== undefined),
      shown: RESPOND_WORDS.shown(layers.map((l) => l.text)),
      words: RESPOND_WORDS,
    },
    data: { places: details, chosen: index, words: RESPOND_MODULE_WORDS },
  };
}
