/**
 * The case map's heat layer and hotspot cells (0.7.5 batch 6, slice M3; acceptance A2 and A3; `spec/08` "Implementation note — A2's
 * mechanism"; REQ-067). Read after the places, once per render, as the person, through the same door as the page's other reads:
 *
 *  1. the heat layer: `POST /v1/analytics/geobins` with `{filter: {investigation_scope, node_ids}, precision}`, answered as `GeoBin[]`
 *     (`cell_id`, `centroid_lon`, `centroid_lat`, `count`);
 *  2. the hotspot cells: `POST /v1/analytics/histogram` with the same filter, `bucketing: "categorical"` and `field: "target_id"`,
 *     answered as a `Histogram` (`buckets: [{label, count}]`, `total`). A2's cells are the places each event is at (its target), which
 *     `geo_bins` cannot resolve at a site's scale.
 * The filter is the case and the view's own items (each id from this render's read of the view, which holds only what the person may
 * see). Both routes are behind `investigate`, and their adapters filter in their own `WHERE` (rule 3).
 *
 * **Both are asked since the analytics fix A1 is in** (`MAP_HEAT.reads`, `views/batch6MapWords.ts`, on); with it off the page would say
 * the layers are not available yet.
 *
 * What the page shows, and what it never shows:
 *  - each cell by its place's name, from this render's places; never a bucket's label (a node id) or a bin's `cell_id`;
 *  - a bucket whose target is not a place in the view is counted in one sentence, never dropped unsaid (rule 2);
 *  - `cell=<n>` (a place's index in this render's places) chooses one hotspot cell: the page says so as it arrives, centres the map on
 *    it, marks its row and offers every cell again. Anything else in `cell` is said, and every cell is shown;
 *  - a failure of either read is said in its own section, with a next step; a `403 right_required` names the right. Neither takes the
 *    map or the places away.
 */
import { rightName } from "./views/helpWords.js";
import { MAP_HEAT, MAP_HEAT_WORDS } from "./views/batch6MapWords.js";
import { positionWords } from "./views/caseMapWords.js";
import type { Place } from "./views/caseMapWords.js";
import { v1 } from "./conduit.js";
import type { Call, Reply } from "./conduit.js";

export interface HotspotRow {
  name: string;
  count: number;
  share: string;
  href: string;
  bar: string;
  current: boolean;
  /** The bar's geometry in the chart: its top and its length, of a 100-wide scale. */
  y: number;
  width: number;
}

export interface HeatPart {
  off?: string;
  heat?: { rows: { where: string; count: number }[]; cells: { lat: number; lng: number; count: number }[] } | { problem: string };
  hotspots?: { rows: HotspotRow[]; total: string; elsewhere?: string; height: number; empty?: string } | { problem: string };
  chosen?: { says: string; allHref: string; centre: { lat: number; lng: number } };
  badCell?: string;
  /** Each place's event count from the hotspot histogram, keyed by the place (batch 7, piece 3: places sized by their events). */
  counts?: ReadonlyMap<Place, number>;
}

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const isCount = (value: unknown): value is number => typeof value === "number" && Number.isInteger(value) && value >= 0;
const isCoordinate = (value: unknown, limit: number): value is number => typeof value === "number" && Number.isFinite(value) && Math.abs(value) <= limit;

/** `GeoBin[]`, read strictly; `undefined` when it is not one. */
export function readGeoBins(body: unknown): { lat: number; lng: number; count: number }[] | undefined {
  if (!Array.isArray(body)) return undefined;
  const out: { lat: number; lng: number; count: number }[] = [];
  for (const row of body as unknown[]) {
    if (!isObject(row) || typeof row["cell_id"] !== "string" || !isCoordinate(row["centroid_lat"], 90) || !isCoordinate(row["centroid_lon"], 180) || !isCount(row["count"])) return undefined;
    out.push({ lat: row["centroid_lat"], lng: row["centroid_lon"], count: row["count"] });
  }
  return out;
}

/** A categorical `Histogram`, read strictly; `undefined` when it is not one. */
export function readCategorical(body: unknown): { buckets: { label: string; count: number }[]; total: number } | undefined {
  if (!isObject(body) || body["bucketing"] !== "categorical" || !Array.isArray(body["buckets"]) || !isCount(body["total"])) return undefined;
  const buckets: { label: string; count: number }[] = [];
  for (const row of body["buckets"] as unknown[]) {
    if (!isObject(row) || typeof row["label"] !== "string" || !isCount(row["count"])) return undefined;
    buckets.push({ label: row["label"], count: row["count"] });
  }
  return { buckets, total: body["total"] };
}

/** The right a `403` refuses for, when its detail is `right_required` naming one. */
function rightOf(reply: Reply): string | undefined {
  if (reply.status !== 403 || !isObject(reply.json)) return undefined;
  const detail = reply.json["detail"];
  return isObject(detail) && detail["error"] === "right_required" && typeof detail["right"] === "string" && /^[a-z][a-z_]*$/.test(detail["right"]) ? detail["right"] : undefined;
}

/** A refusal's or a failure's sentence. */
const problemOf = (reply: Reply, failed: string): string => {
  const right = rightOf(reply);
  return right === undefined ? failed : MAP_HEAT_WORDS.rightNeeded(rightName(right));
};

/** `cell`, when it is a place's index in this render's places; `undefined` for anything else. */
function cellOf(field: unknown, places: number): number | undefined {
  if (typeof field !== "string" || !/^(0|[1-9][0-9]{0,5})$/.test(field)) return undefined;
  const n = Number(field);
  return n < places ? n : undefined;
}

/** The two reads and what the page draws from them. `ended` is thrown by `call` for a 401, as the page's other reads are. */
export async function heatPart(
  call: (what: Call) => Promise<Reply>,
  caseId: string,
  nodeIds: readonly string[],
  places: readonly Place[],
  indexOf: ReadonlyMap<string, number>,
  cellField: unknown,
  hrefOf: (cell: number | undefined) => string,
  ended: () => never,
): Promise<HeatPart> {
  if (!MAP_HEAT.reads) return { off: MAP_HEAT_WORDS.notYet };
  const filter = { investigation_scope: caseId, node_ids: [...new Set(nodeIds)].sort() };
  const part: HeatPart = {};

  const bins = await call({ method: "POST", path: v1("analytics", "geobins"), json: { filter, precision: MAP_HEAT.precision } });
  if (bins.status === 401) ended();
  const cells = bins.status === 200 ? readGeoBins(bins.json) : undefined;
  if (cells === undefined) part.heat = { problem: problemOf(bins, MAP_HEAT_WORDS.heatFailed) };
  else {
    const ranked = [...cells].sort((a, b) => b.count - a.count);
    part.heat = { rows: ranked.map((c) => ({ where: positionWords(c.lat, c.lng), count: c.count })), cells: ranked };
  }

  const histogram = await call({ method: "POST", path: v1("analytics", "histogram"), json: { filter, bucketing: "categorical", field: "target_id" } });
  if (histogram.status === 401) ended();
  const read = histogram.status === 200 ? readCategorical(histogram.json) : undefined;
  if (read === undefined) {
    part.hotspots = { problem: problemOf(histogram, MAP_HEAT_WORDS.hotspotsFailed) };
    if (cellField !== undefined) part.badCell = MAP_HEAT_WORDS.badCell;
    return part;
  }
  // Each bucket at a place of this view is a cell; the rest are counted together, never named.
  const byPlace = new Map<number, number>();
  let elsewhere = 0;
  for (const bucket of read.buckets) {
    const index = indexOf.get(bucket.label);
    if (index === undefined || bucket.count === 0) elsewhere += bucket.count;
    else byPlace.set(index, (byPlace.get(index) ?? 0) + bucket.count);
  }
  part.counts = new Map([...byPlace.entries()].flatMap(([index, n]) => (places[index] ? [[places[index] as Place, n] as const] : [])));
  const ranked = [...byPlace.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0]);
  const chosenIndex = cellOf(cellField, places.length);
  const chosen = chosenIndex !== undefined && byPlace.has(chosenIndex) ? chosenIndex : undefined;
  if (cellField !== undefined && chosen === undefined) part.badCell = MAP_HEAT_WORDS.badCell;
  const most = ranked[0]?.[1] ?? 0;
  const rows: HotspotRow[] = ranked.map(([index, n], i) => {
    const name = places[index]?.name ?? "";
    return {
      name,
      count: n,
      share: MAP_HEAT_WORDS.share(n, read.total),
      href: hrefOf(index),
      bar: MAP_HEAT_WORDS.bar(name, n),
      current: index === chosen,
      y: i * 28,
      width: most === 0 ? 0 : Math.max(1, Math.round((n / most) * 60)),
    };
  });
  part.hotspots = {
    rows,
    total: MAP_HEAT_WORDS.total(read.total),
    height: rows.length * 28,
    ...(elsewhere > 0 ? { elsewhere: MAP_HEAT_WORDS.elsewhere(elsewhere) } : {}),
    ...(rows.length === 0 ? { empty: MAP_HEAT_WORDS.noHotspots } : {}),
  };
  if (chosen !== undefined) {
    const place = places[chosen] as Place;
    part.chosen = { says: MAP_HEAT_WORDS.showing(place.name, byPlace.get(chosen) ?? 0, read.total), allHref: hrefOf(undefined), centre: { lat: place.lat, lng: place.lng } };
  }
  return part;
}
