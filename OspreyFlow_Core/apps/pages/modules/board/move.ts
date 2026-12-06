// Moving an item on a board's picture, with no DOM in it (slice GG4e2; ADR-143 C6 and C7; scenario BD102 to BD115): the arrow keys' steps,
// a place as the fraction of the surface the board keeps, the one `PUT …/boards/{board}/layout` of one item through the `/v1` forwarder
// (the page's anti-forgery token in its header), and the queue that sends a move after the keys stop for 400 ms or at once on a drop,
// one at a time, the last place of each item kept, and an item put back where the board last kept it when a move is refused. The page
// module (`modules/board.ts`) wires these to the picture; the pages' Vitest suite runs them as they are (`test/govuk/board-module.test.ts`).

/** The arrow keys' steps, in the picture's own units, and the pause after the keys stop before a move is sent. */
export const STEP = 8;
export const BIG_STEP = 40;
export const PAUSE_MS = 400;

export const MOVE_WORDS = {
  keys: "Move it with the arrow keys, press Enter to draw a link from it, or N to add an item beside it",
  // The owner's ruling (a) of 6 December: Ctrl+Z with no step kept (the server's own words, `BOARDS_WORDS.nothingToUndo`).
  nothingToUndo: "There is nothing to undo.",
  // The owner's ruling (b): added to an own item's key words.
  deleteKey: ". Delete opens its Withdraw page",
  // FE3 (R94): a file dropped on the board.
  dropFor: (file: string, label: string): string => `Attach ${file} to ${label}`,
  dropNotYours: (label: string): string => `${label} is not one of your own drawn items, so it takes no picture here.`,
  dropNoItem: "Drop the file on one of your own items to attach it.",
  dropOpened: (label: string): string => `The form to attach a picture to ${label} is open below the board.`,
  linkFrom: (label: string): string => `Drawing a link from ${label}: move to the other item and press Enter, or press Escape to stop.`,
  linkStopped: "No link drawn.",
  notKept: (label: string): string => `${label} was not moved: the board did not keep it. It is back where it was.`,
  kept: (label: string): string => `${label} moved.`,
} as const;

export interface Place {
  x: number;
  y: number;
}
export interface Surface {
  width: number;
  height: number;
}

/** Where an arrow key takes a place: `undefined` for a key that is not an arrow. Kept on the surface. */
export function nudge(place: Place, key: string, shift: boolean, surface: Surface): Place | undefined {
  const by = shift ? BIG_STEP : STEP;
  const moved = key === "ArrowLeft" ? { x: place.x - by, y: place.y } : key === "ArrowRight" ? { x: place.x + by, y: place.y } : key === "ArrowUp" ? { x: place.x, y: place.y - by } : key === "ArrowDown" ? { x: place.x, y: place.y + by } : undefined;
  if (!moved) return undefined;
  return { x: Math.min(surface.width, Math.max(0, moved.x)), y: Math.min(surface.height, Math.max(0, moved.y)) };
}

/** A place as the board keeps it: a fraction of each side, to six places (so a place drawn again from it is the place to the picture's
 * own two places of a unit). */
export function fractionOf(place: Place, surface: Surface): Place {
  const six = (n: number): number => Math.round(n * 1_000_000) / 1_000_000;
  return { x: six(place.x / surface.width), y: six(place.y / surface.height) };
}

export type Sent = "kept" | "refused";
type Fetcher = (url: string, init: RequestInit) => Promise<Response>;

/** One item's move: `PUT /v1/investigations/{case}/boards/{board}/layout`, that item alone, as the person. 204 is kept; anything else,
 * or no answer, is not. */
export async function sendMove(caseId: string, boardId: string, csrf: string, itemId: string, at: Place, fetcher: Fetcher = (u, i) => fetch(u, i)): Promise<Sent> {
  try {
    const answer = await fetcher(`/v1/investigations/${encodeURIComponent(caseId)}/boards/${encodeURIComponent(boardId)}/layout`, {
      method: "PUT",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json", Accept: "application/json", "X-CSRF-Token": csrf },
      body: JSON.stringify({ positions: { [itemId]: { x: at.x, y: at.y } } }),
    });
    return answer.status === 204 ? "kept" : "refused";
  } catch {
    return "refused";
  }
}

/** Timers, given so a test can run them. */
export interface Clock {
  set(run: () => void, ms: number): unknown;
  clear(handle: unknown): void;
}
const REAL_CLOCK: Clock = { set: (run, ms) => setTimeout(run, ms), clear: (h) => clearTimeout(h as ReturnType<typeof setTimeout>) };

/**
 * The moves of one board: `held(id, place)` after a key (sent after the pause), `dropped(id, place)` after a drag (sent at once). One
 * move is in flight at a time; while it is, the next place of any item waits, and only the last place of each item is sent. A kept move
 * becomes the item's kept place; a refused one puts the item back to its kept place (`putBack`) and says so (`refused`).
 */
export function moveQueue(given: {
  send: (id: string, place: Place) => Promise<Sent>;
  kept: Record<string, Place>;
  putBack: (id: string, place: Place) => void;
  refused: (id: string) => void;
  done?: (id: string) => void;
  clock?: Clock;
}): { held(id: string, place: Place): void; dropped(id: string, place: Place): void; idle(): boolean } {
  const clock = given.clock ?? REAL_CLOCK;
  const kept = { ...given.kept };
  const waiting = new Map<string, Place>();
  let timer: unknown = null;
  let inFlight = false;
  const next = (): void => {
    if (inFlight) return;
    const first = waiting.entries().next();
    if (first.done) return;
    const [id, place] = first.value;
    waiting.delete(id);
    inFlight = true;
    void given.send(id, place).then((sent) => {
      inFlight = false;
      if (sent === "kept") {
        kept[id] = place;
        given.done?.(id);
      } else if (!waiting.has(id)) {
        // A later place of the same item is still to be sent: it is the reader's last move, so the item is not put back under it.
        const back = kept[id];
        if (back) given.putBack(id, back);
        given.refused(id);
      }
      next();
    });
  };
  const flush = (): void => {
    if (timer !== null) clock.clear(timer);
    timer = null;
    next();
  };
  return {
    held: (id, place) => {
      waiting.delete(id);
      waiting.set(id, place);
      if (timer !== null) clock.clear(timer);
      timer = clock.set(flush, PAUSE_MS);
    },
    dropped: (id, place) => {
      waiting.delete(id);
      waiting.set(id, place);
      flush();
    },
    idle: () => !inFlight && waiting.size === 0 && timer === null,
  };
}

/** FE3 (R94): GG4d's choice of type with a place on the board, a fraction of each side to three places, kept where a box is whole. */
export function quickAddHref(addForm: string, place: Place, surface: Surface): string {
  const side = (n: number): number => Math.round(Math.min(0.95, Math.max(0.05, n)) * 1000) / 1000;
  return `${addForm}&x=${side(place.x / surface.width)}&y=${side(place.y / surface.height)}`;
}

/** FE3: the place beside an item that N adds at: a row below it, or above it when that would leave the board. */
export const BESIDE = 64;
export function besidePlace(place: Place, surface: Surface): Place {
  const below = place.y + BESIDE;
  return { x: place.x, y: below <= surface.height * 0.95 ? below : place.y - BESIDE };
}

/** GG4d's *Draw a link* form with both ends chosen: the board's own form address and the two items. */
export const linkFormHref = (formHref: string, source: string, target: string): string => `${formHref}&${new URLSearchParams({ source, target }).toString()}`;

/** The `BOARD_ACTIONS` ids the GOV.UK board page offers, each with its keyboard case: GG4a's and GG4c's forms (`keyboard/boards.spec.ts`),
 * and this part's two (`keyboard/board-module.spec.ts`). The others are listed in `test/govuk/keyboard/pageRegistries.ts` with the part
 * that will offer each (I7a). */
export const OFFERED_BOARD_ACTIONS = [
  "open-a-board-from-the-boards-list-by-keyboard",
  "make-a-blank-board-by-keyboard",
  "share-a-board-with-the-case-by-keyboard",
  "go-back-to-the-boards-by-keyboard",
  "move-an-item-by-the-arrow-keys",
  "draw-a-link-from-the-selected-item-by-keyboard",
  // FE3 (R94): `keyboard/board-module.spec.ts` BM5 to BM7.
  "add-an-item-beside-another-by-the-n-key",
  "arrange-the-board-by-keyboard",
  "add-a-picture-to-a-drawn-item-by-keyboard",
  // The owner's ruling of 6 December: BM8 and BM9.
  "undo-the-last-arrange-or-add-by-ctrl-z",
  "withdraw-an-own-item-by-the-delete-key",
] as const;
