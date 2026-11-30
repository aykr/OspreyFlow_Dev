// Admin › System's words, kept once for both front ends (ADR-152 decision 6; slice AD3n moved them, byte for byte but for `export`,
// out of the React `admin/sections/System.tsx`, which imports them back): who may be a dataset's owner, an engine's privacy contract
// in words, and what the conversion to views made of cases made from another.
import type { ConvertedViews, DatasetOwnerSetting, EngineStatus } from "../../../schemas/generated";

export type OwnersMayBeValue = NonNullable<DatasetOwnerSetting["owners_may_be"]>;

export const OWNERS_MAY_BE: { value: OwnersMayBeValue; label: string }[] = [
  { value: "people_and_teams", label: "People and teams" },
  { value: "people_only", label: "People only" },
  { value: "teams_only", label: "Teams only" },
];

export function contractWords(engine: EngineStatus): string {
  if (engine.name === "local") return "Not needed: nothing leaves";
  if (!engine.privacy_contract) return "No contract";
  return engine.contract_reference ? `Under contract (${engine.contract_reference})` : "Under contract";
}

const many = (n: number, one: string, more: string) => `${n} ${n === 1 ? one : more}`;

/** ADR-144 decision 6: what the conversion to views made of the cases made from another, counted
 * by the Conduit in this administrator's own unit only. */
export function convertedWords(c: ConvertedViews): string[] {
  if (c.problem) return [c.problem, "The conversion's dry-run report, which the operator runs, names each case it did not place."];
  const views = c.views ?? 0;
  const cases = c.cases ?? 0;
  return [
    views
      ? `${many(views, "case made from another", "cases made from another")} became ${views === 1 ? "a view" : "views"}, in ${many(cases, "case", "cases")} of your unit.`
      : "No case made from another has become a view in your unit.",
    "Any the conversion could not place stays as it was: its dry-run report, which the operator runs, names each and why.",
  ];
}
