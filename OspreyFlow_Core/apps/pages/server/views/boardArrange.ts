/**
 * A board arranged in one of five ways (FE3; the owner's R94, "Board to be made easier to draw on"; the final prototype's board screen,
 * `final/board.html`, its *Arrange* choice): pure, with no DOM and no read, so the page's server half works it out and sends one
 * `PUT …/layout` of every item the picture shows, the same with a script and without.
 *
 * It works on the board as drawn, 960 by 480 (`boardPicture.ts`), where an item's box is 96 by 40, and gives each place back as the
 * fraction of each side the board keeps (six places, as the module's moves are kept), always between 0.05 and 0.95 so a box is whole on
 * the board. Each arrangement is the prototype's:
 *  - **Tidy**: a grid, read left to right then down, about twice as wide as it is tall, as the board is;
 *  - **Organic**: linked items pull together and every item pushes the others away, 300 steps from a fixed start, so the same board
 *    gives the same picture;
 *  - **Hierarchy**: the chosen item alone on the top row, the other ends of its links on the next, theirs after; an item linked to
 *    none of them on a last row of its own;
 *  - **Cluster by type**: a column for each type, in the order the types are first met;
 *  - **Circle**: round the middle, a circle on the board as drawn (not an oval), from the top, clockwise.
 * Organic's items whose boxes would overlap are then pushed apart (the prototype's last pass); the other four are spaced by their own
 * rule, and pushing apart would bend a circle or mix a hierarchy's rows. No two items ever share a place.
 */

export interface ArrangeItem {
  type: string;
}
export interface ArrangeLink {
  from: number;
  to: number;
}
export interface Fraction {
  x: number;
  y: number;
}

/** The arrangements the board offers, in the prototype's order and words: the form's choice, and what the banner after it names. */
export const ARRANGE_LAYOUTS = [
  { value: "tidy", text: "Tidy (a grid)", said: "Tidy" },
  { value: "organic", text: "Organic (linked items pull together)", said: "Organic" },
  { value: "hierarchy", text: "Hierarchy (from the chosen item down)", said: "Hierarchy" },
  { value: "cluster", text: "Cluster by type", said: "Cluster by type" },
  { value: "circle", text: "Circle", said: "Circle" },
] as const;

const WIDTH = 960;
const HEIGHT = 480;
const LEFT = 0.05 * WIDTH;
const RIGHT = 0.95 * WIDTH;
const TOP = 0.05 * HEIGHT;
const BOTTOM = 0.95 * HEIGHT;
/** The room an item takes, its box and a little more: two closer than this overlap. */
const ROOM_X = 104;
const ROOM_Y = 48;

interface Point {
  x: number;
  y: number;
}

const clampX = (x: number): number => Math.min(RIGHT, Math.max(LEFT, x));
const clampY = (y: number): number => Math.min(BOTTOM, Math.max(TOP, y));
/** `count` places evenly across a span, each in the middle of its share. */
const spread = (from: number, to: number, count: number, i: number): number => from + ((i + 0.5) * (to - from)) / Math.max(1, count);

function tidy(n: number): Point[] {
  const columns = Math.max(1, Math.min(n, Math.ceil(Math.sqrt(n * 2))));
  const rows = Math.max(1, Math.ceil(n / columns));
  return Array.from({ length: n }, (_, i) => ({ x: spread(LEFT, RIGHT, columns, i % columns), y: spread(TOP, BOTTOM, rows, Math.floor(i / columns)) }));
}

function circle(n: number): Point[] {
  if (n === 1) return [{ x: WIDTH / 2, y: HEIGHT / 2 }];
  const r = (BOTTOM - TOP) / 2 - ROOM_Y / 2;
  return Array.from({ length: n }, (_, i) => {
    const a = -Math.PI / 2 + (2 * Math.PI * i) / n;
    return { x: WIDTH / 2 + r * Math.cos(a), y: HEIGHT / 2 + r * Math.sin(a) };
  });
}

function cluster(items: readonly ArrangeItem[]): Point[] {
  const types: string[] = [];
  for (const item of items) if (!types.includes(item.type)) types.push(item.type);
  const counts = types.map((type) => items.filter((item) => item.type === type).length);
  const seen = new Map<string, number>();
  return items.map((item) => {
    const column = types.indexOf(item.type);
    const row = seen.get(item.type) ?? 0;
    seen.set(item.type, row + 1);
    return { x: spread(LEFT, RIGHT, types.length, column), y: spread(TOP, BOTTOM, counts[column] as number, row) };
  });
}

function hierarchy(n: number, links: readonly ArrangeLink[], top: number): Point[] {
  const level = new Array<number>(n).fill(-1);
  level[top] = 0;
  const queue = [top];
  while (queue.length > 0) {
    const at = queue.shift() as number;
    for (const link of links) {
      const other = link.from === at ? link.to : link.to === at ? link.from : -1;
      if (other >= 0 && other < n && level[other] === -1) {
        level[other] = (level[at] as number) + 1;
        queue.push(other);
      }
    }
  }
  const deepest = Math.max(...level);
  const rowOf = level.map((l) => (l === -1 ? deepest + 1 : l));
  const rows = Math.max(...rowOf) + 1;
  const inRow = new Map<number, number>();
  const sizes = Array.from({ length: rows }, (_, r) => rowOf.filter((x) => x === r).length);
  return rowOf.map((r) => {
    const i = inRow.get(r) ?? 0;
    inRow.set(r, i + 1);
    return { x: spread(LEFT, RIGHT, sizes[r] as number, i), y: spread(TOP, BOTTOM, rows, r) };
  });
}

function organic(n: number, links: readonly ArrangeLink[]): Point[] {
  const cx = WIDTH / 2;
  const cy = HEIGHT / 2;
  // A fixed start, each item on the golden angle's spiral: the same board always gives the same picture.
  const at: Point[] = Array.from({ length: n }, (_, i) => ({ x: cx + 200 * Math.sqrt((i + 0.5) / n) * Math.cos(i * 2.4), y: cy + 150 * Math.sqrt((i + 0.5) / n) * Math.sin(i * 2.4) }));
  const steps = 300;
  for (let step = 0; step < steps; step += 1) {
    const cool = 1 - step / steps;
    for (let a = 0; a < n; a += 1) {
      const p = at[a] as Point;
      let fx = 0;
      let fy = 0;
      for (let b = 0; b < n; b += 1) {
        if (a === b) continue;
        const q = at[b] as Point;
        const dx = (p.x - q.x) / 1.6;
        const dy = p.y - q.y;
        const d = Math.max(10, Math.hypot(dx, dy));
        fx += (dx / d) * (120_000 / (d * d));
        fy += (dy / d) * (120_000 / (d * d));
      }
      for (const link of links) {
        const other = link.from === a ? link.to : link.to === a ? link.from : -1;
        if (other < 0 || other >= n || other === a) continue;
        const q = at[other] as Point;
        const dx = q.x - p.x;
        const dy = q.y - p.y;
        const d = Math.max(1, Math.hypot(dx, dy));
        fx += (dx / d) * (d - 210) * 0.08;
        fy += (dy / d) * (d - 210) * 0.08;
      }
      fx += (cx - p.x) * 0.01;
      fy += (cy - p.y) * 0.02;
      at[a] = { x: clampX(p.x + Math.max(-25, Math.min(25, fx)) * cool), y: clampY(p.y + Math.max(-25, Math.min(25, fy)) * cool) };
    }
  }
  return at;
}

/** Items whose boxes would overlap pushed apart along the shorter way out, a few passes at most (the prototype's last pass). */
function apart(at: Point[]): Point[] {
  const out = at.map((p) => ({ ...p }));
  for (let pass = 0; pass < 120; pass += 1) {
    let moved = false;
    for (let a = 0; a < out.length; a += 1) {
      for (let b = a + 1; b < out.length; b += 1) {
        const p = out[a] as Point;
        const q = out[b] as Point;
        const dx = q.x - p.x;
        const dy = q.y - p.y;
        const ox = ROOM_X - Math.abs(dx);
        const oy = ROOM_Y - Math.abs(dy);
        if (ox <= 0 || oy <= 0) continue;
        moved = true;
        if (ox < oy * 2.7) {
          const s = ((dx >= 0 ? 1 : -1) * ox) / 2;
          p.x = clampX(p.x - s);
          q.x = clampX(q.x + s);
        } else {
          const s = ((dy >= 0 ? 1 : -1) * oy) / 2;
          p.y = clampY(p.y - s);
          q.y = clampY(q.y + s);
        }
      }
    }
    if (!moved) break;
  }
  return out;
}

const six = (n: number): number => Math.round(n * 1_000_000) / 1_000_000;

/**
 * Each item's new place, in the items' order, as fractions of the board: `layout` one of `ARRANGE_LAYOUTS`' values (any other throws),
 * `links` between the items by their places in that order, `top` the item Hierarchy starts from. Two items left on one place (the
 * board too full for its boxes) are set a hair apart, so no two share a place.
 */
export function arrangeBoard(layout: string, items: readonly ArrangeItem[], links: readonly ArrangeLink[], top: number): Fraction[] {
  const n = items.length;
  if (n === 0) return [];
  let at: Point[];
  if (layout === "tidy") at = tidy(n);
  else if (layout === "circle") at = circle(n);
  else if (layout === "cluster") at = cluster(items);
  else if (layout === "hierarchy") at = hierarchy(n, links, Math.min(n - 1, Math.max(0, top)));
  else if (layout === "organic") at = organic(n, links);
  else throw new Error(`no such arrangement: ${layout}`);
  const placed = layout === "organic" ? apart(at) : at;
  const taken = new Set<string>();
  return placed.map((p) => {
    let x = six(p.x / WIDTH);
    const y = six(p.y / HEIGHT);
    while (taken.has(`${x},${y}`)) x = six(Math.min(0.95, x + 0.000001 * (x < 0.95 ? 1 : -1)));
    taken.add(`${x},${y}`);
    return { x, y };
  });
}
