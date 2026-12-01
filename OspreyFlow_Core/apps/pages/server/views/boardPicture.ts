/**
 * A board drawn as a picture on its GOV.UK page (slice GG4e1; ADR-143 C6 and decision 4; ADR-152 decisions 5 and 8; scenario BD48 to
 * BD55): where each item stands, where each link's two ends are, and how tall the surface is. Pure: nothing here is a call, and no place
 * worked out here is written anywhere. The template (`tree-govuk/board-picture.njk`) writes what this gives, as attributes of an SVG;
 * every colour and dash is a class of `packages/design/primitives.css`, which the pages' stylesheet is built from.
 *
 * **Drawn from the items given and from nothing else** (rule 3). The items and links are those the route sent this reader. A stored place
 * is looked up for one of those items alone, so a place the layout holds for any other id changes nothing: not a mark, not where the grid
 * begins, not how tall the surface is. A link is a line only when both its ends are among the items given.
 *
 * **The surface** is 960 by 480 (the conductor's answer of 28 November 2026). A stored place is a fraction of its width and height, kept
 * within 0.05 and 0.95, as the React board draws one: its surface is 480 high and as wide as the window
 * (`apps/workspace/src/boards/boards.css`, `.board__surface`), and it places and clamps by fraction (`boardModel.ts`, `placed` and
 * `clamp`). 0, 0 is a stored place like any other.
 *
 * **An item with no stored place** (a reference of a board made from a selection or a view, which saves no layout) stands on a grid:
 * columns 160 apart and rows 120 apart, filled left to right in the order sent, the first row 120 below the lowest stored place (at the
 * top when no item has one). When the grid does not fit, the surface grows taller; no item is moved onto another or left out (the
 * conductor's second answer of 28 November 2026).
 *
 * **Past 500 items no picture is drawn**, and the page says so (rule 2: never a part of the board). An item's box is 96 by 40, so one kept
 * at 0.05 or 0.95 is whole on the surface; a label longer than the box takes is cut with a mark, as the React board cuts one, and is
 * whole in its table.
 */
const SURFACE_WIDTH = 960;
const SURFACE_HEIGHT = 480;
/** The surface's stored height (slice GG4e2): a place is kept as a fraction of it, as the React board keeps it; a picture grown
 * taller for its unplaced items keeps the same stored height. */
export const BOARD_SURFACE_HEIGHT = SURFACE_HEIGHT;
const GRID_COLUMN = 160;
const GRID_ROW = 120;
const PICTURE_LIMIT = 500;
const ITEM_WIDTH = 96;
const ITEM_HEIGHT = 40;
/** The most characters, by code point, written on an item's box. */
const LABEL_LIMIT = 15;

export interface Place {
  x: number;
  y: number;
}

export interface PictureNode {
  id: string;
  label: string;
  drawn: boolean;
}

export interface PictureLink {
  source: string;
  target: string;
  drawn: boolean;
}

/** An item as drawn: its centre, its box's top left corner and what is written on it. No id of it is kept. */
export interface PictureItem {
  x: number;
  y: number;
  left: number;
  top: number;
  label: string;
  drawn: boolean;
}

export interface PictureLine {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  drawn: boolean;
}

export type BoardPicture =
  | { kind: "picture"; width: number; height: number; box: { width: number; height: number }; items: PictureItem[]; lines: PictureLine[] }
  | { kind: "too-large" };

/** A coordinate to two places, so a fraction of the surface is written as the number it is. */
const rounded = (value: number): number => Math.round(value * 100) / 100;

/** A stored fraction on a side of the surface, kept where the React board keeps it. */
const onSide = (value: number, side: number): number => rounded(Math.min(0.95, Math.max(0.05, value)) * side);

function written(label: string): string {
  const characters = [...label];
  return characters.length <= LABEL_LIMIT ? label : `${characters.slice(0, LABEL_LIMIT - 1).join("")}…`;
}

/** The picture of these items and links, their places from `layout`; `undefined` when there is no item to draw. */
export function boardPicture(nodes: readonly PictureNode[], links: readonly PictureLink[], layout: Readonly<Record<string, Place>>): BoardPicture | undefined {
  if (nodes.length === 0) return undefined;
  if (nodes.length > PICTURE_LIMIT) return { kind: "too-large" };
  const stored = new Map<string, Place>();
  for (const node of nodes) {
    const kept = Object.hasOwn(layout, node.id) ? layout[node.id] : undefined;
    if (kept !== undefined) stored.set(node.id, { x: onSide(kept.x, SURFACE_WIDTH), y: onSide(kept.y, SURFACE_HEIGHT) });
  }
  const firstRow = stored.size === 0 ? GRID_ROW / 2 : [...stored.values()].reduce((lowest, place) => Math.max(lowest, place.y), 0) + GRID_ROW;
  const columns = SURFACE_WIDTH / GRID_COLUMN;
  const places = new Map<string, Place>();
  let onGrid = 0;
  let height = SURFACE_HEIGHT;
  const items = nodes.map((node): PictureItem => {
    let place = stored.get(node.id);
    if (place === undefined) {
      place = { x: GRID_COLUMN / 2 + (onGrid % columns) * GRID_COLUMN, y: rounded(firstRow + Math.floor(onGrid / columns) * GRID_ROW) };
      onGrid += 1;
      height = Math.max(height, rounded(place.y + GRID_ROW / 2));
    }
    places.set(node.id, place);
    return { x: place.x, y: place.y, left: rounded(place.x - ITEM_WIDTH / 2), top: rounded(place.y - ITEM_HEIGHT / 2), label: written(node.label), drawn: node.drawn };
  });
  const lines: PictureLine[] = [];
  for (const link of links) {
    const from = places.get(link.source);
    const to = places.get(link.target);
    if (from !== undefined && to !== undefined) lines.push({ x1: from.x, y1: from.y, x2: to.x, y2: to.y, drawn: link.drawn });
  }
  return { kind: "picture", width: SURFACE_WIDTH, height, box: { width: ITEM_WIDTH, height: ITEM_HEIGHT }, items, lines };
}
