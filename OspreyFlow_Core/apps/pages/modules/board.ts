// The board module (slice GG4e2; ADR-143 C6 and C7; ADR-152 decisions 1, 3 and 8; scenario BD102 to BD115): on GG4e1's picture, the board's
// creator moves an item by dragging it or by the arrow keys, and draws a link from its handle, or by Enter on one item and Enter on
// another, into GG4d's *Draw a link* form with both ends chosen. It runs only when the page's data block is the board's (`page: "board"`,
// which the server writes for the board's creator and a picture alone); with no script, or for any other reader, the picture is GG4e1's,
// unchanged. A move is kept by the board's layout route (`PUT …/layout`, one item, through the `/v1` forwarder with the page's token),
// after the keys stop for 400 ms or at once on a drop, one at a time; a refused move is put back and said (`modules/board/move.ts`).
//
// Every place is an SVG attribute set with `setAttribute` (`x`, `y`, `x1`…); no style is ever written (decision 8), and no markup as a
// string (decision 3). An item is named by its label alone; its id is only in the data block and the link form's address (rule 7).
//
// FE3 (R94, "Board to be made easier to draw on"): a double-click on an empty space opens GG4d's choice of type with that place, and N on
// an item opens it with the place beside the item; a file dropped on one of the reader's own drawn items fills and shows the picture's
// upload form the page holds hidden below the board (`#board-drop`), which the reader completes and sends as the picture page's form.
// The module shows the board's hint (`#board-hint`), which says what it adds. With no script none of this exists, and the page's own
// links and forms are the way: *Add an item*, each item's picture page, *Draw a link*, and *Arrange* (a form, never the module's).
//
// The owner's ruling of 6 December 2026: Ctrl+Z (or Cmd+Z) sends the page's own *Undo* form (`#board-undo`, one step, the last Arrange
// or Add), or says there is nothing to undo when the page offers none; Delete on one of the reader's own items opens its Withdraw page,
// the confirmation its own link opens. Neither is taken from a text field.
import { MOVE_WORDS, besidePlace, fractionOf, linkFormHref, moveQueue, nudge, quickAddHref, sendMove } from "./board/move.js";
import type { Place } from "./board/move.js";

interface BoardData {
  page: "board";
  case: string;
  board: string;
  surface: { width: number; height: number };
  items: { id: string; x: number; y: number; picture?: boolean; withdraw?: string | null }[];
  links: { from: number; to: number }[];
  linkForm: string | null;
  addForm?: string;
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
    // A kept move is the last thing done (the Undo review's S1): the step the page offers is no longer Undo's.
    done: () => document.getElementById("board-undo")?.remove(),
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
  // FE3 (the review's S6): the item chosen on the board (focused, or pressed) is Hierarchy's top item in Arrange's form, as the
  // prototype's "Arrange with Hierarchy after choosing an item". Its value is its place in the picture's order, as the form's own.
  const chooseTop = (i: number): void => {
    const radio = document.querySelector<HTMLInputElement>(`form.board-arrange input[name='top'][value='${i}']`);
    if (radio) radio.checked = true;
    const list = document.querySelector<HTMLSelectElement>("form.board-arrange select[name='top']");
    if (list) list.value = String(i);
  };
  boxes.forEach((box, i) => {
    box.addEventListener("focus", () => chooseTop(i));
    box.setAttribute("tabindex", "0");
    box.setAttribute("role", "button");
    box.setAttribute("aria-label", `${names[i] ?? ""}. ${MOVE_WORDS.keys}${data.items[i]?.withdraw ? MOVE_WORDS.deleteKey : ""}`);
    box.classList.add("board-picture__item--movable");
    box.addEventListener("keydown", (event) => {
      // The owner's ruling (b): Delete on one's own item opens its Withdraw page; on any other item it does nothing. Backspace too, as the
      // prototype has it (a Mac's delete key: the Undo review's S3). Only an item takes it, never a text field.
      if ((event.key === "Delete" || event.key === "Backspace") && !event.ctrlKey && !event.metaKey && !event.altKey) {
        const withdraw = data.items[i]?.withdraw;
        if (typeof withdraw === "string" && withdraw !== "") {
          event.preventDefault();
          window.location.assign(withdraw);
        }
        return;
      }
      // FE3: N adds an item beside this one, by GG4d's choice of type with the place.
      if ((event.key === "n" || event.key === "N") && !event.ctrlKey && !event.metaKey && !event.altKey && data.addForm !== undefined) {
        event.preventDefault();
        window.location.assign(quickAddHref(data.addForm, besidePlace(places[i] as Place, data.surface), data.surface));
        return;
      }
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
  const pointOf = (event: MouseEvent): Place => {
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
    chooseTop(i);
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

  // FE3: a double-click on an empty space adds an item there.
  if (data.addForm !== undefined) {
    const addForm = data.addForm;
    svg.addEventListener("dblclick", (event) => {
      const at = pointOf(event);
      if (itemAt(at) !== -1) return;
      event.preventDefault();
      window.location.assign(quickAddHref(addForm, at, data.surface));
    });
  }

  // FE3: a file dropped on one of the reader's own drawn items fills the picture's form below the board and shows it.
  const drop = document.getElementById("board-drop");
  const dropForm = drop?.querySelector("form");
  const dropTitle = document.getElementById("board-drop-title");
  const dropNode = dropForm?.querySelector<HTMLInputElement>("input[name='node']");
  const dropFile = dropForm?.querySelector<HTMLInputElement>("input[type='file']");
  const carriesFiles = (event: DragEvent): boolean => Array.from(event.dataTransfer?.types ?? []).includes("Files");
  svg.addEventListener("dragover", (event) => {
    if (!carriesFiles(event)) return;
    event.preventDefault();
    svg.classList.add("board-picture--drop");
  });
  svg.addEventListener("dragleave", () => svg.classList.remove("board-picture--drop"));
  svg.addEventListener("drop", (event) => {
    if (!carriesFiles(event)) return;
    event.preventDefault();
    svg.classList.remove("board-picture--drop");
    const file = event.dataTransfer?.files[0];
    if (file === undefined) return;
    const i = itemAt(pointOf(event));
    const name = names[i] ?? "";
    if (i === -1) return say(MOVE_WORDS.dropNoItem);
    if (data.items[i]?.picture !== true || !drop || !dropTitle || !dropNode || !dropFile) return say(MOVE_WORDS.dropNotYours(name));
    const one = new DataTransfer();
    one.items.add(file);
    dropFile.files = one.files;
    dropNode.value = data.items[i]?.id ?? "";
    dropTitle.textContent = MOVE_WORDS.dropFor(file.name, name);
    drop.hidden = false;
    say(MOVE_WORDS.dropOpened(name));
    dropTitle.focus();
  });

  // The owner's ruling (a): Ctrl+Z undoes one step by the page's own form, never from a text field, where it is the field's own.
  // Sent once: a key held, or pressed again while Undo is on its way, sends nothing more (the Undo review's S2).
  let undoSent = false;
  document.addEventListener("keydown", (event) => {
    if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey || (event.key !== "z" && event.key !== "Z")) return;
    const at = event.target;
    if (at instanceof HTMLInputElement || at instanceof HTMLTextAreaElement || at instanceof HTMLSelectElement || (at instanceof HTMLElement && at.isContentEditable)) return;
    event.preventDefault();
    if (event.repeat || undoSent) return;
    const undo = document.getElementById("board-undo");
    if (undo instanceof HTMLFormElement) {
      undoSent = true;
      undo.requestSubmit();
    } else say(MOVE_WORDS.nothingToUndo);
  });

  // What the module adds, said now that it runs.
  const hint = document.getElementById("board-hint");
  if (hint) hint.hidden = false;
}

start();
