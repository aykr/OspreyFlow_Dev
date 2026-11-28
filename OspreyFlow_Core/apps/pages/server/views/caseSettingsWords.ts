/**
 * A case's settings and access page's words and the view it is drawn from (slice GR1f1; ADR-052 §4, §5 and §7; ADR-099 Amendments 6, 11
 * and 12; ADR-126 Amendment 2; ADR-152 decisions 5, 6 and 12; FUNCTIONS row `cases-and-views`; scenario CS's rows CS62 to CS73). Nothing
 * here is a call or an access rule: a word, or a function from what the Conduit answered to what the template draws.
 *
 * What the page says of a level, a domain pack and a dataset is the shared package's (`packages/glass-shared`): the Help page's level
 * names, the Studio's pack labels, the Glass's way of naming a dataset (`datasetLabel`, ADR-099 Amendment 6) and the one sentence that
 * says where a case's domain models come from (`FROM_THE_DATASET`), imported and never written again here. The headings are the React
 * drawer's ("Data this case reads", "Domain models", "Who can open this case").
 *
 * **The strict reader.** `AccessView` (`services/api/app.py`) and `Dataset` (`services/api/datasets.py`) are read field by field: every
 * field the route sends (`ACCESS_REQUIRED`, `DATASET_REQUIRED`) must be there, of its type, a level one of `AccessLevel`'s; a body
 * missing one, or with one of another shape, is not a view (`undefined`), said as "could not be read", never as no grants or no dataset
 * (rule 2). The case's own read and the list are read as the case's page reads them (`casesWords.ts`).
 * **The settings census.** `SETTINGS_CENSUS` names, for each model, the fields the page draws and those it leaves out; Scenario CS's
 * "settings census" sentence names the same, and `tests/glass_trees/test_govuk_cases_scenario.py` holds both to the models' own fields.
 *
 * The view keeps every dataset and every grant the Conduit sent, in the order it sent them: nothing here removes, cuts, sorts or counts
 * (decision 5). Who holds a level is the Conduit's to say: it sends the grants to the case's Author alone, and this page draws them
 * only when it sends them. Plain words, British English.
 */
import { FROM_THE_DATASET, LEVEL_WORDS, caseLabel, datasetLabel, domainLabels } from "@ospreyflow/glass-shared";

import { DATASET_KINDS, LEVELS, caseHref, caseSettingsHref, investigationOf, listingsOf } from "./casesWords.js";
/** The settings page's address, for the case's page's link and the page's own tests. */
export const settingsHref = caseSettingsHref;

export const SETTINGS_WORDS = {
  title: "Settings and access",
  caseIs: (name: string): string => `Case: ${name}`,
  /** The case's page's link to this page. */
  link: "Settings and access",
  datasetsHeading: "Data this case reads",
  // An empty list is said as none shown, never as "none": the route sends no dataset to a reader holding no right (ADR-099
  // Amendment 11), so the page cannot tell a case that reads none from one whose datasets are withheld (GR1a's words).
  noDatasets: "None shown",
  composite: (members: number): string => `a composite of ${members} datasets`,
  domainsHeading: "Domain models",
  accessHeading: "Who can open this case",
  yourLevel: "Your level",
  unit: "Everyone in your unit",
  noUnitLevel: "No level unless named below",
  grantsCaption: "Who holds a level on this case",
  grantsColumns: ["Who", "Level"],
  team: (id: string): string => `Team: ${id}`,
  noGrants: "No one holds a level on this case by name.",
  unreadable: "This case's settings could not be read just now. Nothing is shown, and nothing has changed. Try again in a few minutes.",
  toCase: "Back to the case",
} as const;

/** A team holds a case level as `team:<its role's id>` (ADR-112 Amendment 5 decision 3; `services/api/investigations.py`). */
export const TEAM_GRANT_PREFIX = "team:";

/** Each model the settings page reads: the fields it draws and the fields it leaves out (Scenario CS names the same). */
export const SETTINGS_CENSUS = {
  AccessView: { drawn: ["unit_level", "grants", "names"], left: ["your_level"] },
  Dataset: { drawn: ["id", "name", "kind", "members"], left: ["owning_unit", "created_at", "created_by", "egress", "layer_of", "highest_marking", "promotion_policy"] },
} as const;

/** Every field each model sends: the strict reader asks for each one. */
export const ACCESS_REQUIRED: readonly string[] = [...SETTINGS_CENSUS.AccessView.drawn, ...SETTINGS_CENSUS.AccessView.left];
export const DATASET_REQUIRED: readonly string[] = [...SETTINGS_CENSUS.Dataset.drawn, ...SETTINGS_CENSUS.Dataset.left];

type Level = (typeof LEVELS)[number];

export interface GrantRow {
  who: string;
  level: string;
}

export interface SettingsView {
  kind: "settings";
  name: string;
  caseHref: string;
  datasets: string[];
  domains: string;
  /** Where the domain models come from: the shared sentence, never written again here. */
  domainsFrom: string;
  level: string;
  /** Sent to the case's Author alone; `undefined` for any other reader, whose page says nothing about anyone else. */
  access: { unit: string; grants: GrantRow[] } | undefined;
}

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const isText = (value: unknown): value is string => typeof value === "string";
const isTexts = (value: unknown): value is string[] => Array.isArray(value) && (value as unknown[]).every(isText);
const isLevel = (value: unknown): value is Level => LEVELS.some((level) => level === value);
const isTime = (value: unknown): value is string => isText(value) && !Number.isNaN(new Date(value).getTime());

/** One `Dataset` of `GET .../datasets`, read strictly, as the words that name it; `undefined` when it is not one. */
function datasetOf(row: unknown): string | undefined {
  if (!isObject(row)) return undefined;
  const { id, name, owning_unit, created_at, created_by, egress, kind, members, layer_of, highest_marking, promotion_policy } = row;
  if (!isText(id) || !isText(name) || !isText(owning_unit) || !isTime(created_at) || !isText(created_by) || !isText(egress)) return undefined;
  if (!DATASET_KINDS.some((known) => known === kind) || !isTexts(members) || !isText(promotion_policy)) return undefined;
  if (!(layer_of === null || isText(layer_of)) || !(highest_marking === null || isText(highest_marking))) return undefined;
  const label = datasetLabel(id, name);
  // A composite says how many it joins, as the shared package's choice does; its members' ids are never drawn.
  return kind === "composite" && members.length > 0 ? `${label}, ${SETTINGS_WORDS.composite(members.length)}` : label;
}

/** `GET .../datasets` as the words of each, in the order sent; `undefined` when it is not a list of datasets (never none). */
function datasetsOf(body: unknown): string[] | undefined {
  if (!Array.isArray(body)) return undefined;
  const out: string[] = [];
  for (const row of body as unknown[]) {
    const read = datasetOf(row);
    if (read === undefined) return undefined;
    out.push(read);
  }
  return out;
}

/** `AccessView`, read strictly: the grants as rows in the order sent, or `null` when the Conduit sent none; `undefined` when the body is
 * not the route's. `your_level` is read and left out: the reader's level is the list's, for every reader alike. */
function accessOf(body: unknown): { unit: string; grants: GrantRow[] } | null | undefined {
  if (!isObject(body)) return undefined;
  const { your_level, unit_level, grants, names } = body;
  if (!(your_level === null || isLevel(your_level)) || !(unit_level === null || isLevel(unit_level))) return undefined;
  if (!(grants === null || isObject(grants)) || !(names === null || isObject(names))) return undefined;
  if (names !== null && !Object.values(names).every(isText)) return undefined;
  if (grants === null) return null;
  const rows: GrantRow[] = [];
  for (const [id, level] of Object.entries(grants)) {
    if (!isLevel(level)) return undefined;
    // A name the Conduit sends is drawn alone; an id with none is drawn as its id (ADR-106: an account with no name to give is absent).
    const named = names?.[id];
    const who = id.startsWith(TEAM_GRANT_PREFIX) ? SETTINGS_WORDS.team(isText(named) ? named : id.slice(TEAM_GRANT_PREFIX.length)) : isText(named) ? named : id;
    rows.push({ who, level: LEVEL_WORDS[level].name });
  }
  return { unit: unit_level === null ? SETTINGS_WORDS.noUnitLevel : LEVEL_WORDS[unit_level].name, grants: rows };
}

/**
 * The settings page of a case (`caseId`, the address's), from its own read (`Investigation`), the list (for the reader's level),
 * its datasets (`list[Dataset]`) and its access (`AccessView`, or `"refused"` for the access read's 403, a reader without the right to
 * share cases, who is shown their own level and nothing about anyone else); `undefined` when any is not the route's, or the list does
 * not hold the case.
 */
export function settingsView(caseId: string, investigation: unknown, list: unknown, datasets: unknown, access: unknown): SettingsView | undefined {
  const read = investigationOf(investigation);
  const listings = listingsOf(list);
  const reads = datasetsOf(datasets);
  const held = access === "refused" ? null : accessOf(access);
  if (read === undefined || listings === undefined || reads === undefined || held === undefined) return undefined;
  const listed = listings.find((row) => row.id === caseId);
  if (listed === undefined) return undefined;
  return {
    kind: "settings",
    name: caseLabel({ name: read.name, created_at: read.created_at }),
    caseHref: caseHref(caseId),
    datasets: reads,
    domains: domainLabels(read.domains),
    domainsFrom: FROM_THE_DATASET,
    level: LEVEL_WORDS[listed.level].name,
    access: held ?? undefined,
  };
}
