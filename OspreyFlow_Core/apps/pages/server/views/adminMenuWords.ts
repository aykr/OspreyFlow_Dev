/**
 * Admin › Menu's words and its view (0.7.5 lane B2, FC13; the owner's ruling R101, as TASKS_BY_AREA's decision column and the final
 * prototype's `admin` › Menu say them). The answer is `GET /v1/admin/menu`'s (`services/api/admin_menu.py`), read strictly: anything
 * else is a read that failed, never a half-drawn table.
 */
import { PLACE_NAME } from "@ospreyflow/glass-shared";
import type { PlaceId } from "@ospreyflow/glass-shared";

export const MENU_SECTION_HREF = "/admin?section=menu";

type Level = "hidden" | "read" | "work";
const LEVELS: readonly Level[] = ["hidden", "read", "work"];
const PLACES: readonly PlaceId[] = ["glass", "ingest", "rules", "admin"];
/** The rights a row may show without giving them (C-2205 (c)): each is given on a role's own page. */
const SHOWN_RIGHT: Readonly<Record<string, string>> = { verify_submitted: "Verify" };

export const ADMIN_MENU_WORDS = {
  title: "Menu",
  label: "Menu",
  caption: "What people see",
  lede: "What each role sees, place by place. This is the same thing as the roles' rights, shown by place: Hidden takes the place's rights away, so it leaves the menu and its pages refuse; Read opens it to read; Work adds its actions. Finer rights inside a place, such as Verify and Merge, are on each role's page.",
  tableCaption: "Each role's level, place by place",
  place: "Place",
  builtIn: "Built-in, fixed",
  custom: "Custom",
  level: { hidden: "Hidden", read: "Read", work: "Work" } satisfies Record<Level, string>,
  cellLabel: (row: string, role: string): string => `${row} for ${role}`,
  /** A row that only shows a right, for a role holding it: the right named, and where it is given. */
  shownHeld: (rights: string): string => `${rights}, given on each role's page`,
  save: "Save the custom roles",
  fixed: "Built-in roles are fixed. To change one,",
  basedOn: "make a new role based on it",
  rolesHref: "/admin?section=roles",
  saved: (n: number): string =>
    n === 0 ? "Nothing changed: every choice was as it was." : `${n} ${n === 1 ? "change" : "changes"} saved. The roles' rights are updated, the change is audited, and people see it from their next page.`,
  orderHeading: "Order of the menu",
  orderLede: "The order everyone sees the places in. Names can't be changed, so the guides always match the screen.",
  orderLabel: "The places, in the order everyone sees them",
  up: "Move up",
  down: "Move down",
  help: "Help",
  helpLast: "(always last)",
  orderSaved: "The menu's order is saved. Everyone sees it from their next page.",
  problemTitle: "There is a problem",
  roleGone: "A role you changed is no longer there, so nothing was saved. The table shows the roles there are now.",
  unreadable: "The menu could not be read just now. Try again in a few minutes.",
  notDone: "The menu could not be saved just now. Nothing was changed. Try again in a few minutes.",
  back: "Back to Admin",
} as const;

export interface MenuView {
  rows: { id: string; name: string; levels: Level[]; shown: string[] }[];
  roles: { id: string; name: string; builtIn: boolean; levels: Record<string, Level> }[];
  order: PlaceId[];
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isLevel = (v: unknown): v is Level => typeof v === "string" && (LEVELS as readonly string[]).includes(v);
const isText = (v: unknown): v is string => typeof v === "string" && v !== "";

/** The route's answer, read strictly; undefined for anything else. */
export function menuOf(body: unknown): MenuView | undefined {
  if (!isObject(body) || !Array.isArray(body["rows"]) || !Array.isArray(body["roles"]) || !Array.isArray(body["order"])) return undefined;
  const rows: MenuView["rows"] = [];
  for (const row of body["rows"] as unknown[]) {
    if (!isObject(row) || !isText(row["id"]) || !isText(row["name"]) || !Array.isArray(row["levels"]) || !(row["levels"] as unknown[]).every(isLevel)) return undefined;
    const shown = row["shown"];
    if (!Array.isArray(shown) || !shown.every((r) => isText(r) && SHOWN_RIGHT[r] !== undefined)) return undefined;
    rows.push({ id: row["id"], name: row["name"], levels: row["levels"] as Level[], shown: shown as string[] });
  }
  const roles: MenuView["roles"] = [];
  for (const role of body["roles"] as unknown[]) {
    if (!isObject(role) || !isText(role["id"]) || !isText(role["name"]) || typeof role["built_in"] !== "boolean" || !isObject(role["levels"])) return undefined;
    const held = role["levels"];
    if (!rows.every((row) => isLevel(held[row.id]))) return undefined;
    roles.push({ id: role["id"], name: role["name"], builtIn: role["built_in"], levels: Object.fromEntries(rows.map((row) => [row.id, held[row.id] as Level])) });
  }
  const order = body["order"] as unknown[];
  if (order.length !== PLACES.length || !PLACES.every((p) => order.includes(p))) return undefined;
  return { rows, roles, order: order as PlaceId[] };
}

/** A custom role's cell's field name: the role's id and the row's, which the save reads back. */
export const cellName = (role: string, row: string): string => `level-${role}-${row}`;

/** The page's table and order, as the template draws them; `chosen` keeps what the person chose on a refused save. */
export function menuPage(view: MenuView, chosen: Record<string, string> = {}) {
  return {
    heads: view.roles.map((role) => ({ name: role.name, kind: role.builtIn ? ADMIN_MENU_WORDS.builtIn : ADMIN_MENU_WORDS.custom })),
    rows: view.rows.map((row) => ({
      name: row.name,
      cells: view.roles.map((role) => {
        const level = role.levels[row.id] as Level;
        // C-2205 (c): a row that only shows a right is words for every role; the grid never gives it.
        if (row.shown.length > 0 && row.levels.length === 0) {
          const named = row.shown.map((r) => SHOWN_RIGHT[r] as string).join(", ");
          return { fixed: true, level, words: level === "hidden" ? ADMIN_MENU_WORDS.level.hidden : ADMIN_MENU_WORDS.shownHeld(named) };
        }
        if (role.builtIn) return { fixed: true, level, words: ADMIN_MENU_WORDS.level[level] };
        const name = cellName(role.id, row.id);
        const picked = chosen[name] !== undefined && (row.levels as string[]).includes(chosen[name] as string) ? (chosen[name] as Level) : level;
        return {
          fixed: false,
          name,
          label: ADMIN_MENU_WORDS.cellLabel(row.name, role.name),
          items: row.levels.map((l) => ({ value: l, text: ADMIN_MENU_WORDS.level[l], selected: l === picked })),
        };
      }),
    })),
    order: view.order.map((place, i) => ({ place, name: PLACE_NAME[place], position: i + 1, up: i > 0, down: i < view.order.length - 1 })),
  };
}

/** The order with `place` moved one step; the same order where it cannot move. */
export function moved(order: readonly PlaceId[], place: string, way: "up" | "down"): PlaceId[] {
  const at = order.indexOf(place as PlaceId);
  const to = way === "up" ? at - 1 : at + 1;
  if (at < 0 || to < 0 || to >= order.length) return [...order];
  const next = [...order];
  [next[at], next[to]] = [next[to] as PlaceId, next[at] as PlaceId];
  return next;
}
