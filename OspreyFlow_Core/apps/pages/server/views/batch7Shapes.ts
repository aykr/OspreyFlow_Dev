/**
 * A place's own shape on the case map (0.7.5 batch 7, piece 2; R29, R40). Before this batch a polygon place was drawn at its centre alone
 * (`packages/glass-shared/src/map/geometries.ts`'s `polygonCentroid`, the conductor's site report of 3 December); now its outer ring is
 * kept and drawn, flat, and raised in 3D by its height where it has one. Plain functions of what the Conduit answered; no call.
 *
 * **The height.** No type of the core ontology declares a height today (`packages/ontology/default.yaml`, read 3 December). The demo lane
 * publishes the prison's shapes with `height_m` (metres; a wall 5.2, a wing 11.0, a yard none: `2026-12-03_1125_demo12-progress-1.md`), so
 * a place's height is its node's own `height_m`, when that is a number above 0 and at most 1,000 m; anything else is no height, and the
 * shape stays flat. Batch 7's reading, recorded in its report: how the shapes and their heights reach a live case is the conductor's
 * decision (demo12's ready report, reading 10).
 */

/** The outer ring of a WKB polygon (base64, little-endian, `packages/geo/wkb.py`'s layout), as (lon, lat) pairs, closed; `null` for
 * anything that is not a well-formed polygon of at least three corners with finite coordinates. */
export function polygonRing(wkbBase64: string): [number, number][] | null {
  let bytes: Buffer;
  try {
    bytes = Buffer.from(wkbBase64.replace(/-/g, "+").replace(/_/g, "/"), "base64");
  } catch {
    return null;
  }
  if (bytes.length < 13 || bytes.readUInt8(0) !== 1 || bytes.readUInt32LE(1) !== 3 || bytes.readUInt32LE(5) < 1) return null;
  const points = bytes.readUInt32LE(9);
  if (points < 4 || points > 10_000 || bytes.length < 13 + points * 16) return null;
  const ring: [number, number][] = [];
  for (let i = 0; i < points; i += 1) {
    const lon = bytes.readDoubleLE(13 + i * 16);
    const lat = bytes.readDoubleLE(13 + i * 16 + 8);
    if (!Number.isFinite(lon) || !Number.isFinite(lat) || Math.abs(lon) > 180 || Math.abs(lat) > 90) return null;
    ring.push([lon, lat]);
  }
  const [first, last] = [ring[0] as [number, number], ring[ring.length - 1] as [number, number]];
  if (first[0] !== last[0] || first[1] !== last[1]) ring.push([first[0], first[1]]);
  return ring;
}

/** The place's height in metres from its own `height_m`, or `null`. */
export function heightOf(properties: Record<string, unknown>): number | null {
  const h = properties["height_m"];
  return typeof h === "number" && Number.isFinite(h) && h > 0 && h <= 1000 ? h : null;
}
