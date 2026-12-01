// A site plan's own bearing (slice GG5e2; `spec/02_GLASS_FRONTEND.md` §3.5, rotation and pitch): which way the plan's top points, in whole
// degrees east of north, 0 to 359, from its control points in their stored order (top left, top right, bottom right, bottom left). The
// direction from the top-left to the top-right point is the plan's "across"; its "up" is a quarter turn back from that. Distances are
// taken on the ground (longitude scaled by the cosine of the latitude), so a plan's bearing is the same wherever it lies.
//
// A plan whose four points run the other way round (placed in mirror order: nothing refuses it, since `formsASimpleQuadrilateral`
// accepts either winding and the Conduit checks no shape) has no top to find: it is answered "mirrored", never a bearing 180° wrong.
import type { WorldPoint } from "./bilinear";

const DEG = 180 / Math.PI;

/** The plan's bearing, `{ bearing }` in whole degrees 0 to 359, or "mirrored"; `undefined` for anything but four points. */
export function planBearing(points: readonly WorldPoint[]): { bearing: number } | "mirrored" | undefined {
  if (points.length !== 4) return undefined;
  const lat0 = (points.reduce((sum, p) => sum + p.lat, 0) / 4) * (Math.PI / 180);
  const ground = points.map((p) => ({ x: p.lon * Math.cos(lat0), y: p.lat }));
  // The ring's signed area: a plan as placed (top left, top right, bottom right, bottom left, seen from above with north up) runs
  // clockwise, a negative area; one placed in mirror order runs anticlockwise.
  let twice = 0;
  for (let i = 0; i < 4; i += 1) {
    const a = ground[i] as { x: number; y: number };
    const b = ground[(i + 1) % 4] as { x: number; y: number };
    twice += a.x * b.y - b.x * a.y;
  }
  if (twice >= 0) return "mirrored";
  const [tl, tr] = ground as [{ x: number; y: number }, { x: number; y: number }];
  const across = Math.atan2(tr.x - tl.x, tr.y - tl.y) * DEG;
  // "Up" is a quarter turn back from "across": a quarter turn back.
  const up = Math.round(across - 90);
  return { bearing: ((up % 360) + 360) % 360 };
}
