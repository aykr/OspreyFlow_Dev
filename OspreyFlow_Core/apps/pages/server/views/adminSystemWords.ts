/**
 * Admin › System's words and the view it is drawn from (slice AD3n; ADR-110 Amendment 1; ADR-135 decision 5; ADR-145 Amendment 4
 * decision 7; scenario SY). Nothing here is a call or a right. The section's shared words (who may be a dataset's owner, an engine's
 * contract, the cases converted to views, the update notice) are the shared package's, the React section's, imported and never written
 * again. A component's own failure text (`ComponentHealth.detail`) is never read (the owner's O-A6 (a)): a component that is down is
 * "not answering", or its notice. An engine's key is said as present, Yes or No, from the route's yes or no alone; nothing else of an
 * engine is read. A body that is not the shape the page draws from is not a view (rule 2). Plain words, British English.
 */
import { SERVICE } from "../serviceName.js";
import { OWNERS_MAY_BE, contractWords, convertedWords, formatNumber, updateWords } from "@ospreyflow/glass-shared";

export const ADMIN_SYSTEM_WORDS = {
  title: "Admin: System",
  components: "Components",
  answered: (ms: number): string => `answered in ${formatNumber(ms)} ms`,
  notAnswering: "not answering",
  models: "Models",
  modelColumns: ["Role", "Model", "Runs at"],
  localModel: (model: string): string => `Anything that may not be sent runs on ${model}.`,
  engines: "Engines",
  engineColumns: ["Engine", "Models", "Default for", "Key present", "Privacy contract"],
  none: "None",
  yes: "Yes",
  no: "No",
  enginesNote: "Engines, each job's default and their keys are changed in Admin › Models, or with ospreyflow models on the deployment's host.",
  version: "Version",
  versionLine: (version: string): string => `${SERVICE} ${version}`,
  release: (latest: string): string => `The ${latest} release`,
  whatIsNew: (latest: string): string => `What is new in ${latest}`,
  highestMarking: "Highest marking",
  highestMarkingNote: (marking: string): string =>
    `The highest marking this deployment may hold. A load or an import marked above ${marking} is refused before anything is written.`,
  converted: "Cases converted to views",
  askAgain: "Ask again",
  owners: "Dataset owners",
  ownersLede:
    "Who may be named to answer for a dataset, at its first Make live and in Admin › Datasets' Change owner. Choose teams only if no person's name should be shown as an owner. Teams arrive with teams themselves: until then a dataset's owners are people, and teams only refuses every owner.",
  ownersLegend: "Dataset owners may be",
  save: "Save",
  ownersSaved: (label: string): string => `Dataset owners may now be: ${label.toLowerCase()}.`,
  ownersWrong: "Choose who dataset owners may be: people and teams, people only, or teams only.",
  errorTitle: "There is a problem",
  // 0.7.5 batch 5 (slice A12; AD3n): the update check's own failure text can hold the checkout's origin with a credential in it (O-A6 (a)'s
  // reading, applied to it): the page says the check failed and where its words are, and never draws them.
  updateProblemHidden:
    "Its own words are not shown here, as they can hold an address with a credential in it. Run ospreyflow update --check on the server to read them.",
  notDone: "That could not be done just now. Nothing has changed. Try again in a few minutes.",
  unreadable: "System could not be read just now. Nothing is shown, and nothing has changed. Try again in a few minutes.",
  backToSystem: "Back to System",
} as const;

export const OWNER_CHOICES = OWNERS_MAY_BE;

type Engine = Parameters<typeof contractWords>[0];
type Converted = Parameters<typeof convertedWords>[0];
type Update = NonNullable<Parameters<typeof updateWords>[1]>;

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isString = (v: unknown): v is string => typeof v === "string";
const isNumber = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const optionalString = (v: unknown): boolean => v === undefined || v === null || isString(v);

export interface SystemView {
  components: { name: string; said: string }[];
  modelNotice: string | null;
  models: { role: string; model: string; local: string | null; runsAt: string }[];
  engines: string[][];
  version: string | null;
  update: { headline: string; detail: string; problem: boolean; release: { href: string; label: string } | null; notes: { summary: string; text: string } | null };
  highestMarking: string | null;
  converted: string[] | null;
}

export function systemView(body: unknown): SystemView | undefined {
  if (!isObject(body) || !Array.isArray(body["components"])) return undefined;
  const components: SystemView["components"] = [];
  for (const c of body["components"]) {
    if (!isObject(c) || !isString(c["name"]) || typeof c["ok"] !== "boolean" || !isNumber(c["millis"]) || !optionalString(c["notice"])) return undefined;
    // `detail` is never read (O-A6 (a)).
    const said = c["ok"] ? ADMIN_SYSTEM_WORDS.answered(c["millis"]) : isString(c["notice"]) && c["notice"] !== "" ? c["notice"] : ADMIN_SYSTEM_WORDS.notAnswering;
    components.push({ name: c["name"], said });
  }
  const models: SystemView["models"] = [];
  for (const m of (body["models"] ?? []) as unknown[]) {
    if (!isObject(m) || !isString(m["role"]) || !isString(m["model"]) || !isString(m["runs_at"]) || !optionalString(m["local_model"])) return undefined;
    const local = m["runs_at"] !== "this deployment" && isString(m["local_model"]) ? ADMIN_SYSTEM_WORDS.localModel(m["local_model"]) : null;
    models.push({ role: m["role"], model: m["model"], local, runsAt: m["runs_at"] });
  }
  const engines: string[][] = [];
  for (const e of (body["engines"] ?? []) as unknown[]) {
    if (!isObject(e) || !isString(e["name"]) || !isString(e["label"]) || !isObject(e["models"]) || !Array.isArray(e["default_for"]) || typeof e["key_present"] !== "boolean") return undefined;
    const roles = Object.entries(e["models"]);
    if (!roles.every(([, model]) => isString(model)) || !e["default_for"].every(isString)) return undefined;
    // Only the named fields are read, so nothing else an answer might carry, a key least of all, reaches the page.
    const engine: Engine = {
      name: e["name"],
      label: e["label"],
      models: Object.fromEntries(roles) as Record<string, string>,
      default_for: e["default_for"] as string[],
      key_present: e["key_present"],
      privacy_contract: e["privacy_contract"] === true,
      contract_reference: isString(e["contract_reference"]) ? e["contract_reference"] : null,
    };
    engines.push([
      engine.label,
      roles.map(([role, model]) => `${role}: ${model as string}`).join("; "),
      engine.default_for.length > 0 ? engine.default_for.join(", ") : ADMIN_SYSTEM_WORDS.none,
      engine.key_present ? ADMIN_SYSTEM_WORDS.yes : ADMIN_SYSTEM_WORDS.no,
      contractWords(engine),
    ]);
  }
  if (!optionalString(body["version"]) || !optionalString(body["model_notice"]) || !optionalString(body["highest_marking"])) return undefined;
  const update = body["update"];
  if (update !== undefined && update !== null && (!isObject(update) || !isString(update["current"]) || !isString(update["checked_at"]) || typeof update["update_available"] !== "boolean")) return undefined;
  const notice = updateWords(body["version"] as string | null | undefined, (update ?? null) as Update | null);
  const u = (update ?? null) as Update | null;
  const converted = body["converted_views"];
  if (converted !== undefined && converted !== null && !isObject(converted)) return undefined;
  return {
    components,
    modelNotice: isString(body["model_notice"]) ? body["model_notice"] : null,
    models,
    engines,
    version: isString(body["version"]) ? body["version"] : null,
    update: {
      headline: notice.headline,
      detail: notice.tone === "problem" ? ADMIN_SYSTEM_WORDS.updateProblemHidden : notice.detail,
      problem: notice.tone === "problem",
      release: u?.update_available && isString(u.url) && /^https:\/\//.test(u.url) && isString(u.latest) ? { href: u.url, label: ADMIN_SYSTEM_WORDS.release(u.latest) } : null,
      notes: u?.update_available && isString(u.notes) && isString(u.latest) ? { summary: ADMIN_SYSTEM_WORDS.whatIsNew(u.latest), text: u.notes } : null,
    },
    highestMarking: isString(body["highest_marking"]) ? body["highest_marking"] : null,
    converted: isObject(converted) ? convertedWords(converted as Converted) : null,
  };
}

/** The setting the route answered: one of the three, or not a view. */
export function ownerSettingOf(body: unknown): string | undefined {
  const value = isObject(body) ? body["owners_may_be"] ?? "people_and_teams" : undefined;
  return OWNERS_MAY_BE.some((o) => o.value === value) ? (value as string) : undefined;
}
