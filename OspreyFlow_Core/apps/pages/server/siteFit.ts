/**
 * Pinning a site's plan to the map by three matching points, and checking the fit (0.7.5 group 4, lane B2, task FE8; the final
 * prototype's `mapx`, Add a site, steps 3 and 4). Pure arithmetic: nothing here calls anything.
 *
 * **Three points, four corners.** The person chooses three points on the plan and the same three on the map. Three pairs fix exactly
 * one affine placement of the plan (turn, stretch, shear, move), which `cornersOf` applies to the picture's own four corners, top left
 * first, the order and meaning the Conduit stores (`ControlPointQuad`, `services/api/sites.py`: the four points are the picture's
 * corners, drawn by MapLibre's image source and divided by `computeGridCells`). So the Conduit's route is unchanged.
 *
 * **The fit.** Three pairs always fit an affine placement exactly, so the check asks something else: how far the plan had to be
 * stretched or sheared off its own shape to fit. `fitOf` places the plan by the best shape-keeping placement (turn, one scale, move:
 * a least-squares similarity) and measures, in metres on the ground, how far, at most, one of the three points lands from where the
 * person put it on the map. A plan drawn to scale, pinned by well-chosen points, lands within a few metres. Up to 5 m is Good, up to
 * 15 m Fair, above that Poor; the person may still save a poor fit, as the prototype has it ("go back and choose the points again").
 *
 * Refused, in words, before any fit: two points in the same place, three points in a line (no placement), and points chosen the other
 * way round on the map from the plan (the plan would be mirrored).
 */

export interface Pair {
  px: number;
  py: number;
  lat: number;
  lon: number;
}

export interface Corner {
  px: number;
  py: number;
  lon: number;
  lat: number;
}

export type Grade = "good" | "fair" | "poor";
export type Refusal = "samePlace" | "inALine" | "mirrored";

export interface Fit {
  /** How far, at most, a point lands from where it was put, in whole metres. */
  furthest: number;
  grade: Grade;
  /** The picture's four corners on the map, top left, top right, bottom right, bottom left. */
  corners: [Corner, Corner, Corner, Corner];
}

const METRES_PER_DEGREE = 111_320;
export const GOOD_WITHIN = 5;
export const FAIR_WITHIN = 15;

interface Local {
  toMetres: (lat: number, lon: number) => [number, number];
  toDegrees: (e: number, n: number) => { lat: number; lon: number };
}

/** A flat frame in metres about the points' middle: east and north. Good to well under a metre across a site. */
function localFrame(pairs: readonly Pair[]): Local {
  const lat0 = pairs.reduce((s, p) => s + p.lat, 0) / pairs.length;
  const lon0 = pairs.reduce((s, p) => s + p.lon, 0) / pairs.length;
  const across = METRES_PER_DEGREE * Math.cos((lat0 * Math.PI) / 180);
  return {
    toMetres: (lat, lon) => [(lon - lon0) * across, (lat - lat0) * METRES_PER_DEGREE],
    toDegrees: (e, n) => ({ lat: lat0 + n / METRES_PER_DEGREE, lon: lon0 + e / across }),
  };
}

/** Twice the signed area of a triangle; positive when its points run anticlockwise in an x-right, y-up frame. */
const area2 = (a: [number, number], b: [number, number], c: [number, number]): number => (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]);

/** Why three pairs cannot place a plan, or `undefined` when they can. The plan's y runs down, so it is turned to run up first. */
export function refusalOf(pairs: readonly [Pair, Pair, Pair]): Refusal | undefined {
  const local = localFrame(pairs);
  const plan = pairs.map((p) => [p.px, -p.py] as [number, number]);
  const map = pairs.map((p) => local.toMetres(p.lat, p.lon));
  const near = (a: [number, number], b: [number, number], within: number): boolean => Math.hypot(a[0] - b[0], a[1] - b[1]) < within;
  for (const [i, j] of [[0, 1], [1, 2], [0, 2]] as const) {
    if (near(plan[i]!, plan[j]!, 1) || near(map[i]!, map[j]!, 0.5)) return "samePlace";
  }
  const planArea = area2(plan[0]!, plan[1]!, plan[2]!);
  const mapArea = area2(map[0]!, map[1]!, map[2]!);
  // A triangle thinner than a hundredth of its longest side squared is a line, for this purpose.
  const thin = (a: number, pts: [number, number][]): boolean => {
    const longest = Math.max(...[[0, 1], [1, 2], [0, 2]].map(([i, j]) => Math.hypot(pts[i!]![0] - pts[j!]![0], pts[i!]![1] - pts[j!]![1])));
    return Math.abs(a) < 0.01 * longest * longest;
  };
  if (thin(planArea, plan) || thin(mapArea, map)) return "inALine";
  if (Math.sign(planArea) !== Math.sign(mapArea)) return "mirrored";
  return undefined;
}

/** The affine placement through three pairs, in the local frame: east and north from the plan's x (right) and y (up). */
function affineOf(plan: [number, number][], map: [number, number][]): (x: number, y: number) => [number, number] {
  const [a, b, c] = plan as [[number, number], [number, number], [number, number]];
  const det = area2(a, b, c);
  // Barycentric weights of (x, y) in the plan's triangle, carried to the map's.
  return (x, y) => {
    const wa = area2([x, y], b, c) / det;
    const wb = area2(a, [x, y], c) / det;
    const wc = 1 - wa - wb;
    return [wa * map[0]![0] + wb * map[1]![0] + wc * map[2]![0], wa * map[0]![1] + wb * map[1]![1] + wc * map[2]![1]];
  };
}

/** The least-squares similarity's worst miss, in metres: how far the plan had to leave its own shape to fit the three points. */
function furthestOf(plan: [number, number][], map: [number, number][]): number {
  const mean = (pts: [number, number][]): [number, number] => [pts.reduce((s, p) => s + p[0], 0) / pts.length, pts.reduce((s, p) => s + p[1], 0) / pts.length];
  const pc = mean(plan);
  const mc = mean(map);
  const p = plan.map(([x, y]) => [x - pc[0], y - pc[1]] as [number, number]);
  const m = map.map(([x, y]) => [x - mc[0], y - mc[1]] as [number, number]);
  const norm = p.reduce((s, [x, y]) => s + x * x + y * y, 0);
  const a = p.reduce((s, [x, y], i) => s + x * m[i]![0] + y * m[i]![1], 0) / norm;
  const b = p.reduce((s, [x, y], i) => s + x * m[i]![1] - y * m[i]![0], 0) / norm;
  return Math.max(...p.map(([x, y], i) => Math.hypot(a * x - b * y - m[i]![0], b * x + a * y - m[i]![1])));
}

export const gradeOf = (furthest: number): Grade => (furthest <= GOOD_WITHIN ? "good" : furthest <= FAIR_WITHIN ? "fair" : "poor");

/** The fit of three pairs on a picture `width` by `height`, or why there is none. */
export function fitOf(pairs: readonly [Pair, Pair, Pair], width: number, height: number): Fit | { refused: Refusal } {
  const refused = refusalOf(pairs);
  if (refused !== undefined) return { refused };
  const local = localFrame(pairs);
  const plan = pairs.map((p) => [p.px, -p.py] as [number, number]);
  const map = pairs.map((p) => local.toMetres(p.lat, p.lon));
  const place = affineOf(plan, map);
  const corner = (px: number, py: number): Corner => {
    const [e, n] = place(px, -py);
    const { lat, lon } = local.toDegrees(e, n);
    return { px, py, lon: round(lon), lat: round(lat) };
  };
  const furthest = Math.round(furthestOf(plan, map));
  return { furthest, grade: gradeOf(furthest), corners: [corner(0, 0), corner(width, 0), corner(width, height), corner(0, height)] };
}

/** Seven decimal places of a degree: about a centimetre, more than the map can show. */
const round = (degrees: number): number => Math.round(degrees * 1e7) / 1e7;
