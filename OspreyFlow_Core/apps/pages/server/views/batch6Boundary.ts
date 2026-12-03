/**
 * A boundary drawn on the case map (0.7.5 batch 6, slice M4; GG5d2's boundary; REQ-066 and REQ-023): the form's typed corners read
 * strictly, and which of this render's places lie inside them. Nothing here asks the Conduit: the places are the person's own, from this
 * render's reads, so a boundary can never count a place the person may not see (rule 3).
 *
 * A corner is "latitude, longitude" on a line of its own (a semicolon also ends one, so an address can carry them on one line). Three
 * to `BOUNDARY_MAX_POINTS` corners, in order around the area; the ring closes itself. Inside is the even-odd rule on longitude and
 * latitude taken as plane coordinates, which is right at a case's scale (a site, a town) and is what the module draws.
 */
import { BOUNDARY_MAX_POINTS, BOUNDARY_WORDS } from "./batch6MapWords.js";

export type Corner = { lat: number; lng: number };

export type BoundaryRead = { corners: Corner[] } | { problem: string };

const NUMBER = /^-?(?:\d+(?:\.\d*)?|\.\d+)$/;

/** The typed corners, or the problem with them in the page's words. */
export function readBoundary(typed: string): BoundaryRead {
  const lines = typed.split(/\r\n|\r|\n|;/).map((line) => line.trim()).filter((line) => line !== "");
  if (lines.length === 0) return { problem: BOUNDARY_WORDS.empty };
  const corners: Corner[] = [];
  for (const [i, line] of lines.entries()) {
    const parts = line.split(",").map((part) => part.trim());
    const [lat, lng] = parts.map(Number);
    if (parts.length !== 2 || !parts.every((part) => NUMBER.test(part)) || lat === undefined || lng === undefined || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
      return { problem: BOUNDARY_WORDS.notAPoint(i + 1) };
    }
    corners.push({ lat, lng });
  }
  if (corners.length > BOUNDARY_MAX_POINTS) return { problem: BOUNDARY_WORDS.tooMany };
  const distinct = new Set(corners.map((c) => `${c.lat},${c.lng}`));
  if (distinct.size < 3) return { problem: BOUNDARY_WORDS.tooFew };
  return { corners };
}

/** Whether `point` is inside the ring of `corners` (the even-odd rule). */
export function inside(point: Corner, corners: readonly Corner[]): boolean {
  let within = false;
  for (let i = 0, j = corners.length - 1; i < corners.length; j = i, i += 1) {
    const a = corners[i] as Corner;
    const b = corners[j] as Corner;
    if (a.lat > point.lat !== b.lat > point.lat && point.lng < ((b.lng - a.lng) * (point.lat - a.lat)) / (b.lat - a.lat) + a.lng) within = !within;
  }
  return within;
}

/** The ring as the module draws it: longitude and latitude pairs, closed. */
export function ringOf(corners: readonly Corner[]): [number, number][] {
  const ring = corners.map((c): [number, number] => [c.lng, c.lat]);
  const first = ring[0];
  return first === undefined ? [] : [...ring, first];
}
