/**
 * Admin › Organisation and units' words and the views it is drawn from (the owner's ruling R89 of 5 December 2026; ADR-145 Amendment 21;
 * the prototype's words, wave 2f). Nothing here is a call or a right: a word, or a function from what the Conduit answered to what the
 * template draws. `GET /v1/admin/units` is read strictly (`UnitsView`: each unit's name and its people, datasets and cases counted, and
 * each person whose directory unit is not on the list); a body of another shape is not a view, said as "could not be read" (rule 2).
 * Counts are names and counts an administrator manages, never anything inside a dataset or a case. Plain words, British English.
 */
export const UNITS_SECTION_HREF = "/admin?section=units";
export const unitHref = (name: string): string => `${UNITS_SECTION_HREF}&unit=${encodeURIComponent(name)}`;
/** Admin › Themes, where the organisation's name changes (the name is the appearance settings', which every footer reads). */
export const THEMES_HREF = "/admin?section=themes";

export const ADMIN_UNITS_WORDS = {
  title: "Organisation and units",
  unitCaption: "Units",
  organisationHeading: "Organisation",
  noOrganisation: "Not set",
  change: "Change",
  changeHidden: "the organisation's name",
  organisationSays: 'Shown as "Run by" in every footer, and in the header in place of a logo.',
  unitsHeading: "Units",
  unitsSays:
    "A unit is a wall: people see only their own unit's datasets and cases. Every person belongs to one unit on this list; every dataset to exactly one.",
  caption: "The organisation's units",
  columns: ["Unit", "People", "Datasets", "Cases"],
  noUnits: "No unit is on the list yet.",
  notOnTheList: (n: number): string =>
    n === 1
      ? "1 person has a unit that isn't on this list. They can't open anything until it matches:"
      : `${n} people have a unit that isn't on this list. They can't open anything until it matches:`,
  personNotOnTheList: (name: string, unit: string | null): string => (unit === null ? `${name} (no unit)` : `${name} ("${unit}", from the organisation's directory)`),
  addHeading: "Add a unit",
  unitName: "Unit name",
  unitNameHint: "As people in your organisation call it. If people sign in with the organisation's directory, use the same spelling as the directory.",
  add: "Add the unit",
  added: (name: string): string => `${name} is on the list.`,
  enterName: "Enter the unit's name",
  tooLong: "A unit's name must be 60 characters or fewer",
  taken: "A unit of that name is already on the list",
  // A unit's own page.
  people: "People",
  datasets: "Datasets",
  cases: "Cases",
  removeHeading: "Remove this unit",
  removable: "Nobody, no dataset and no case belongs to it, so it can be removed.",
  notRemovable: "A unit can be removed only when no person, dataset or case belongs to it. Move people to another unit first, on each person's page.",
  remove: "Remove the unit",
  // Another unit's counts are not sent (only the administrator's own unit is counted): said in words, never as none.
  notCounted: "Not counted",
  removed: (name: string): string => `${name} is removed from the list.`,
  notEmpty: "Something belongs to this unit now, so it cannot be removed.",
  // C3 (the owner's ruling R101): unit removal is a holder of Manage the organisation's.
  onlyOrganisation: "Only someone with the right Manage the organisation can remove a unit. Ask an administrator who holds it.",
  // ADR-145 Amendment 25 (the owner's ruling R126): and add one.
  onlyOrganisationAdds: "Only someone with the right Manage the organisation can add a unit. Ask an administrator who holds it.",
  problem: "There is a problem",
  errorPrefix: "Error:",
  toUnits: "Back to Organisation and units",
  unreadable: "The organisation's units could not be read just now. Nothing is shown, and nothing has changed. Try again in a few minutes.",
  notDone: "That could not be done just now. Nothing has changed. Try again in a few minutes.",
  back: "Back to Admin",
} as const;

export interface UnitRow {
  name: string;
  /** Each count, or `null` for another unit's (the route counts the administrator's own unit alone). */
  people: number | null;
  datasets: number | null;
  cases: number | null;
  href: string;
}

export interface UnitsView {
  units: UnitRow[];
  notOnTheList: string[];
}

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const isCount = (value: unknown): value is number | null => value === null || (typeof value === "number" && Number.isInteger(value) && value >= 0);

/** `GET /v1/admin/units`, read strictly, in the order sent; `undefined` when it is not the route's answer. */
export function unitsView(body: unknown): UnitsView | undefined {
  if (!isObject(body) || !Array.isArray(body["units"]) || !Array.isArray(body["not_on_the_list"])) return undefined;
  const units: UnitRow[] = [];
  for (const row of body["units"] as unknown[]) {
    if (!isObject(row) || typeof row["name"] !== "string" || !isCount(row["people"]) || !isCount(row["datasets"]) || !isCount(row["cases"])) return undefined;
    units.push({ name: row["name"], people: row["people"], datasets: row["datasets"], cases: row["cases"], href: unitHref(row["name"]) });
  }
  const notOnTheList: string[] = [];
  for (const row of body["not_on_the_list"] as unknown[]) {
    if (!isObject(row) || typeof row["id"] !== "string" || typeof row["name"] !== "string" || !(row["unit"] === null || typeof row["unit"] === "string")) return undefined;
    notOnTheList.push(ADMIN_UNITS_WORDS.personNotOnTheList(row["name"], row["unit"] as string | null));
  }
  return { units, notOnTheList };
}
