/**
 * Admin › Cases' words and the views it is drawn from (the owner's ruling R90 of 5 December 2026; ADR-052 Amendment 13; the prototype's
 * screen, wave 2f). Nothing here is a call or a right. `GET /v1/admin/cases` is read strictly (`AdminCaseRow`: a case's id, name, unit,
 * the dataset it reads, its Authors by name and whether it has no Author who can sign in); `GET /v1/admin/people` gives Change Author's
 * choice. An administrator sees a case's name, dataset and Author, never what is in it. Plain words, British English.
 */
export const CASES_SECTION_HREF = "/admin?section=cases";
export const adminCaseHref = (id: string): string => `${CASES_SECTION_HREF}&case=${encodeURIComponent(id)}`;

export const ADMIN_CASES_WORDS = {
  title: "Cases",
  lede: "Every case in your unit. A case reads one dataset and belongs to that dataset's unit; every Analyst in the unit can work it and every Reports viewer can read it.",
  caption: "The cases of your unit",
  columns: ["Case", "Reads dataset", "Unit", "Author"],
  noCaseYet: "Your unit has no case yet.",
  noAuthor: "No Author",
  noDataset: "None",
  unit: "Unit",
  readsDataset: "Reads dataset",
  author: "Author",
  whoCanWork: "Who can work it",
  who: (unit: string): string => `Every Analyst in ${unit}; every Reports viewer there can read it`,
  stranded: "Nobody can rename this case, hand it over or send its additions to the dataset until it has an Author.",
  changeHeading: "Change Author",
  changeHint: (unit: string): string => `An Analyst in ${unit} who can sign in: the name they sign in with.`,
  newAuthor: "New Author",
  change: "Change Author",
  noCandidate: (unit: string): string => `Nobody in ${unit} who can sign in works cases, so there is no one to choose.`,
  changed: (who: string, caseName: string): string => `${who} is now the Author of ${caseName}.`,
  choose: "Enter the new Author's sign-in name",
  cannot: (unit: string): string => `That person can't be this case's Author: its Author is an Analyst in ${unit} who can sign in.`,
  homeCase: "This case is its dataset's home case: its Authors are the dataset's owners, who change in Admin › Datasets.",
  problem: "There is a problem",
  errorPrefix: "Error:",
  toCases: "Back to Cases",
  unreadable: "The cases could not be read just now. Nothing is shown, and nothing has changed. Try again in a few minutes.",
  notDone: "The Author could not be changed just now. Nothing has changed. Try again in a few minutes.",
  back: "Back to Admin",
} as const;

export interface AdminCaseRow {
  id: string;
  name: string;
  unit: string;
  dataset: string;
  author: string;
  noAuthor: boolean;
  href: string;
}

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const isText = (value: unknown): value is string => typeof value === "string";

/** `GET /v1/admin/cases`, read strictly, in the order sent; `undefined` when it is not the route's answer. */
export function adminCasesOf(body: unknown): AdminCaseRow[] | undefined {
  if (!Array.isArray(body)) return undefined;
  const rows: AdminCaseRow[] = [];
  for (const row of body as unknown[]) {
    if (!isObject(row) || !isText(row["id"]) || !isText(row["name"]) || !isText(row["unit"]) || typeof row["no_author"] !== "boolean") return undefined;
    const dataset = row["dataset"];
    if (!(dataset === null || (isObject(dataset) && isText(dataset["id"]) && isText(dataset["name"])))) return undefined;
    const authors = row["authors"];
    if (!Array.isArray(authors) || !(authors as unknown[]).every((a) => isObject(a) && isText(a["id"]) && (a["name"] === null || isText(a["name"])))) return undefined;
    const named = (authors as { name: string | null }[]).map((a) => a.name).filter((n): n is string => n !== null);
    rows.push({
      id: row["id"],
      name: row["name"],
      unit: row["unit"],
      dataset: dataset === null ? ADMIN_CASES_WORDS.noDataset : (dataset as { name: string }).name,
      author: row["no_author"] || named.length === 0 ? ADMIN_CASES_WORDS.noAuthor : named.join(", "),
      noAuthor: row["no_author"],
      href: adminCaseHref(row["id"]),
    });
  }
  return rows;
}

/** Who Change Author offers (an offer: the route decides): each enabled person of the unit holding the Analyst or the Data engineer role,
 * by name, from `GET /v1/admin/people`; `undefined` when it is not the route's answer. */
/** Unused since Change Author takes a sign-in name; kept for the parent to source candidates from a route of this section's right. */
export function candidatesOf(body: unknown, unit: string): { value: string; text: string }[] | undefined {
  if (!Array.isArray(body)) return undefined;
  const out: { value: string; text: string }[] = [];
  for (const p of body as unknown[]) {
    if (!isObject(p) || !isText(p["id"]) || !isText(p["name"]) || typeof p["enabled"] !== "boolean" || !Array.isArray(p["roles"])) return undefined;
    const roles = p["roles"] as unknown[];
    if (p["enabled"] && p["org_unit"] === unit && (roles.includes("analyst") || roles.includes("data_engineer"))) out.push({ value: p["id"], text: p["name"] });
  }
  return out;
}
