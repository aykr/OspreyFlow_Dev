// The board module (slice GG4e2; ADR-143 C6 and C7; ADR-152 decisions 1, 3 and 8; scenario BD102 to BD115): on GG4e1's picture, the board's
// creator moves an item by dragging it or by the arrow keys, and draws a link from its handle, or by Enter on one item and Enter on
// another, into GG4d's *Draw a link* form with both ends chosen. It runs only when the page's data block is the board's (`page: "board"`,
// which the server writes for the board's creator and a picture alone); with no script, or for any other reader, the picture is GG4e1's,
// unchanged. A move is kept by the board's layout route (`PUT …/layout`, one item, through the `/v1` forwarder with the page's token),
// after the keys stop for 400 ms or at once on a drop, one at a time; a refused move is put back and said (`modules/board/move.ts`).
//
// Every place is an SVG attribute set with `setAttribute` (`x`, `y`, `x1`…); no style is ever written (decision 8), and no markup as a
// string (decision 3). An item is named by its label alone; its id is only in the data block and the link form's address (rule 7).
import { MOVE_WORDS, fractionOf, linkFormHref, moveQueue, nudge, sendMove } from "./board/move.js";
import type { Place } from "./board/move.js";

interface BoardData {
  page: "board";
  case: string;
  board: string;
  surface: { width: number; height: number };
  items: { id: string; x: number; y: number }[];
  links: { from: number; to: number }[];
  linkForm: string | null;
}

const SVG = "http://www.w3.org/2000/svg";

function dataOf(): BoardData | undefined {
  try {
    const data = JSON.parse(document.getElementById("page-data")?.textContent ?? "") as BoardData;
    return data.page === "board" && Array.isArray(data.items) ? data : undefined;
  } catch {
    return undefined;
  }
}

function start(): void {
  const data = dataOf();
  const svg = document.querySelector<SVGSVGElement>("svg.board-picture");
  const said = document.getElementById("board-moves");
  if (!data || !svg || !said) return;
  const csrf = document.querySelector<HTMLMetaElement>('meta[name="csrf-token"]')?.content ?? "";
  const boxes = Array.from(svg.querySelectorAll<SVGRectElement>("rect.board-picture__item"));
  const labels = Array.from(svg.querySelectorAll<SVGTextElement>("text.board-picture__label"));
  const lines = Array.from(svg.querySelectorAll<SVGLineElement>("line.board-picture__line"));
  if (boxes.length !== data.items.length || labels.length !== data.items.length || lines.length !== data.links.length) return;
  const width = Number(boxes[0]?.getAttribute("width") ?? 0);
  const height = Number(boxes[0]?.getAttribute("height") ?? 0);
  const places: Place[] = data.items.map((item) => ({ x: item.x, y: item.y }));
  const names = labels.map((label) => label.textContent ?? "");
  const say = (words: string): void => {
    said.textContent = words;
  };

  /** Draws item `i` at `place`: its box, its label, its handle and the ends of its lines, each an SVG attribute. */
  const handles: SVGCircleElement[] = [];
  const draw = (i: number, place: Place): void => {
    places[i] = place;
    boxes[i]?.setAttribute("x", String(place.x - width / 2));
    boxes[i]?.setAttribute("y", String(place.y - height / 2));
    labels[i]?.setAttribute("x", String(place.x));
    labels[i]?.setAttribute("y", String(place.y));
    handles[i]?.setAttribute("cx", String(place.x + width / 2));
    handles[i]?.setAttribute("cy", String(place.y));
    data.links.forEach((link, n) => {
      if (link.from === i) {
        lines[n]?.setAttribute("x1", String(place.x));
        lines[n]?.setAttribute("y1", String(place.y));
      }
      if (link.to === i) {
        lines[n]?.setAttribute("x2", String(place.x));
        lines[n]?.setAttribute("y2", String(place.y));
      }
    });
  };
  const indexOf = (id: string): number => data.items.findIndex((item) => item.id === id);
  const kept: Record<string, Place> = Object.fromEntries(data.items.map((item) => [item.id, fractionOf(item, data.surface)]));
  const queue = moveQueue({
    send: (id, at) => sendMove(data.case, data.board, csrf, id, at),
    kept,
    putBack: (id, at) => draw(indexOf(id), { x: at.x * data.surface.width, y: at.y * data.surface.height }),
    refused: (id) => say(MOVE_WORDS.notKept(names[indexOf(id)] ?? "")),
  });

  // The picture becomes a group of buttons: each item a stop, named by its label, with what its keys do.
  svg.setAttribute("role", "group");
  let linkFrom: number | null = null;
  const openLink = (from: number, to: number): void => {
    const a = data.items[from]?.id;
    const b = data.items[to]?.id;
    if (data.linkForm === null || a === undefined || b === undefined || from === to) return;
    window.location.assign(linkFormHref(data.linkForm, a, b));
  };
  boxes.forEach((box, i) => {
    box.setAttribute("tabindex", "0");
    box.setAttribute("role", "button");
    box.setAttribute("aria-label", `${names[i] ?? ""}. ${MOVE_WORDS.keys}`);
    box.classList.add("board-picture__item--movable");
    box.addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        if (linkFrom === null) {
          if (data.linkForm === null) return;
          linkFrom = i;
          box.classList.add("board-picture__item--from");
          say(MOVE_WORDS.linkFrom(names[i] ?? ""));
        } else if (linkFrom !== i) {
          openLink(linkFrom, i);
        }
        return;
      }
      if (event.key === "Escape" && linkFrom !== null) {
        event.preventDefault();
        boxes[linkFrom]?.classList.remove("board-picture__item--from");
        linkFrom = null;
        say(MOVE_WORDS.linkStopped);
        return;
      }
      const to = nudge(places[i] as Place, event.key, event.shiftKey, data.surface);
      if (!to) return;
      event.preventDefault();
      draw(i, to);
      const id = data.items[i]?.id;
      if (id !== undefined) queue.held(id, fractionOf(to, data.surface));
    });
  });

  // Dragging an item, and its link handle, by pointer: the point in the picture's own units.
  const pointOf = (event: PointerEvent): Place => {
    const box = svg.getBoundingClientRect();
    const view = svg.viewBox.baseVal;
    return { x: ((event.clientX - box.left) / box.width) * view.width, y: ((event.clientY - box.top) / box.height) * view.height };
  };
  const itemAt = (point: Place): number =>
    places.findIndex((p) => Math.abs(point.x - p.x) <= width / 2 && Math.abs(point.y - p.y) <= height / 2);
  const drag: { now: { i: number; dx: number; dy: number } | null } = { now: null };
  // On the picture as a whole, so a press on an item's label moves the item too: the item under the point is the one dragged.
  svg.addEventListener("pointerdown", (event) => {
    const at = pointOf(event);
    const i = itemAt(at);
    if (i === -1) return;
    drag.now = { i, dx: (places[i] as Place).x - at.x, dy: (places[i] as Place).y - at.y };
    svg.setPointerCapture(event.pointerId);
    svg.classList.add("board-picture--dragging");
  });
  svg.addEventListener("pointermove", (event) => {
    const now = drag.now;
    if (now === null) return;
    const at = pointOf(event);
    draw(now.i, { x: Math.min(data.surface.width, Math.max(0, at.x + now.dx)), y: Math.min(data.surface.height, Math.max(0, at.y + now.dy)) });
  });
  svg.addEventListener("pointerup", () => {
    const now = drag.now;
    if (now === null) return;
    drag.now = null;
    svg.classList.remove("board-picture--dragging");
    const id = data.items[now.i]?.id;
    if (id !== undefined) queue.dropped(id, fractionOf(places[now.i] as Place, data.surface));
  });
  if (data.linkForm !== null) {
    places.forEach((place, i) => {
      const handle = document.createElementNS(SVG, "circle");
      handle.setAttribute("class", "board-picture__handle");
      handle.setAttribute("r", "6");
      handle.setAttribute("cx", String(place.x + width / 2));
      handle.setAttribute("cy", String(place.y));
      handle.setAttribute("aria-hidden", "true");
      handle.addEventListener("pointerdown", (event) => {
        event.stopPropagation();
        handle.setPointerCapture(event.pointerId);
      });
      handle.addEventListener("pointerup", (event) => {
        const to = itemAt(pointOf(event));
        if (to !== -1 && to !== i) openLink(i, to);
      });
      handles[i] = handle;
      svg.append(handle);
    });
  }
}

start();
