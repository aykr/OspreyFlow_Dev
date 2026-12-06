/**
 * Admin › Models' words and the view it is drawn from, read-only (slice AD3o; ADR-135 and its amendments; scenario MO; the owner's key
 * rules: never reveal). Nothing here is a call or a right. A key's state, each job's name and an engine's limits are the shared
 * package's words (`packages/glass-shared/src/admin/modelsWords.ts`), the React section's, imported and never written again. **An engine
 * is read from its named fields alone**, so nothing else an answer might carry, a key least of all, reaches the page. Who set a key, who
 * made a change and who checked an engine are left out for 0.7.0, as "who made it" is. Usage the gateway cannot give is a sentence of
 * the page's own, never the exception's words. A body that is not the shape the page draws from is not a view (rule 2).
 */
import { SERVICE } from "../serviceName.js";
import { JOB_WORDS, KEY_WORDS, formatNumber, limitsInWords, utcStampOf } from "@ospreyflow/glass-shared";

/** The jobs an engine outside the deployment may take, in the React section's order; embeddings never leave it. */
const JOBS = ["extraction", "vision", "transcription"] as const;
const ALL_JOBS = [...JOBS, "embedding"] as const;

const engineAdded = (label: string): string => `${label} is added and offered to analysts for cases whose data may leave this deployment.`;
const checkCancelled = (label: string): string => `${label} was not added; its check and key are removed.`;

export const ADMIN_MODELS_WORDS = {
  title: "Admin: Models",
  /** The section's name, a sub-view's way back and caption (the 6 December prototype). */
  modelsLabel: "Models",
  lede: "Engines outside this deployment that analysts may choose, each job's default engine, each engine's key and limits, and how much each is used. A key is kept by the model gateway alone: it is never shown again, never sent back and never in the audit log. Every change is recorded there.",
  declared: "What the installer declared",
  localOnly: "This deployment is local only: no engine outside it may be added here. The installer changes that in osprey.yaml (local_only: false), then runs ospreyflow apply.",
  sendable: (codes: readonly string[]): string =>
    `Case content may leave this deployment only with handling code${codes.length === 1 ? "" : "s"} ${codes.join(", ") || "(none)"}, and only from a dataset whose egress allows it (Admin › Datasets).`,
  source: (source: string): string => `Settings come from ${source}.`,
  extractionEngine: (engine: string): string =>
    `Extraction engine: ${engine === "laurium" ? "Laurium" : `${SERVICE} Deep read`}, chosen at set-up: change it in osprey.yaml, re-render, and have the platform team apply it.`,
  engines: "Engines",
  engineColumns: ["Engine", "Jobs and models", "Privacy contract", "Key", "Limits"],
  ownModels: "This deployment's own models",
  nothingLeaves: "Nothing leaves",
  noKeyNeeded: "No key needed",
  noLimits: "No limits",
  underContract: (ref: string | null): string => `Under contract${ref ? ` (${ref})` : ""}`,
  noContract: "No contract",
  keySetOn: (when: string): string => `Set on ${when}`,
  checked: "Being checked",
  checkedColumns: ["Being checked", "Add it before"],
  checkedNote: "Passed its check; not offered to analysts until it is added.",
  defaults: "Each job's default engine",
  defaultsLede: "An analyst may choose another engine for a request. A default whose key is not set runs on this deployment's own model.",
  ownModel: "This deployment's own model",
  usage: "Usage",
  usageLede: "Calls and tokens per engine and job, from the model gateway's own records, by whole days in UTC. Only counts are kept: no prompt, answer, key or person, and no figure for any one person. Calls refused for a budget are counted as failed. Transcriptions and embeddings are not counted yet.",
  usageCaption: (start: string, end: string): string => `Usage by engine and job, ${start === end ? start : `${start} to ${end}`}`,
  usageColumns: ["Engine", "Job", "Calls", "Failed", "Prompt tokens", "Answer tokens", "Tokens"],
  usageTotal: "All engines and jobs",
  noCalls: "No calls in this period.",
  usageUnavailable: "Usage could not be read from the model gateway just now. Everything else on this page is as it stands.",
  history: "History",
  historyCaption: "Engines' history",
  historyColumns: ["When", "What", "Engine", "Outcome"],
  noHistory: "Nothing has been changed here yet.",
  unreadable: "Models could not be read just now. Nothing is shown, and nothing has changed. Try again in a few minutes.",
  // An engine's own page and its key (slice AD3p1): the React section's words where it has them (`Models.tsx`'s `KeyForm`).
  keyHeading: "Key",
  keyLabel: (label: string, rotates: boolean): string => `${rotates ? "New key" : "Key"} for ${label} (not shown, never sent back)`,
  keyHint: (rotates: boolean): string =>
    rotates
      ? "The new key is checked against each of the engine's models before it replaces the one held: a key the provider refuses changes nothing."
      : "The key is checked against each of the engine's models before it is kept: a key the provider refuses is not kept.",
  setKey: (rotates: boolean): string => (rotates ? "Rotate the key" : "Set the key"),
  removeKey: "Remove the key",
  removeKeyLabel: (label: string): string => `Remove the key for ${label}`,
  removeTitle: (label: string): string => `Remove the key for ${label}?`,
  removeLede: (label: string): string =>
    `The model gateway deletes the key. ${label} is then offered to no analyst until a key is set again. Nothing of the key is shown, here or anywhere.`,
  removeConfirm: "Yes, remove the key",
  keepKey: "No, keep the key",
  iamRole: "This engine signs in by the gateway's own IAM role, so no key is kept for it.",
  /** What a key write did, said once by the engine's page. Fixed words: never anything of the key. */
  keySaid: (what: "set" | "rotated" | "removed"): string =>
    what === "removed"
      ? "Key removed. The engine is offered to no analyst until a key is set again."
      : `Key ${what}. It is kept by the model gateway and never shown again.`,
  errorTitle: "There is a problem",
  keyEmpty: "Enter the key",
  keyTooLong: "The key must be 4,096 characters or fewer. Nothing was sent.",
  keyIamRole: (label: string): string => `${label} signs in by the gateway's own IAM role, so no key is kept for it; nothing was sent.`,
  /** Said instead of the Conduit's words if they were ever to hold what was typed. */
  keyRefused: "The key was refused, and nothing was changed. Nothing of it is shown here.",
  keyNotKnown: "The Conduit could not be reached, so it is not known whether the key was changed. The key is not kept here: read the engine's key state again before entering it.",
  removeNotKnown: "The Conduit could not be reached, so it is not known whether the key was removed. Read the engine's key state again.",
  backToModels: "Back to Models",
  // An engine edited, and a new engine checked then added (slice AD3p2): React's words (`Models.tsx`'s `EngineForm`, `AddEngineForm`).
  editEngine: "Edit the engine",
  editLabel: (label: string): string => `Edit ${label}`,
  editTitle: (label: string): string => `Edit ${label}`,
  nameLabel: (kind: string): string => (kind === "provider" ? "Provider" : "Engine name"),
  kindLabel: "Kind of engine",
  kinds: {
    provider: "A model provider (Gemini, OpenAI, Anthropic, Azure)",
    gateway: "Your organisation's own AI gateway (OpenAI-compatible)",
    bedrock: "Amazon Bedrock in London, by the gateway's own IAM role",
  } as Record<string, string>,
  labelLabel: "Label analysts see",
  roleLabel: (job: string): string => `${job}: the provider's model`,
  rolesHint: "A job left empty uses this deployment's own model.",
  addressLabel: (kind: string): string => (kind === "gateway" ? "Address of your gateway (https://)" : "Address (https://, where it is not the provider's own)"),
  editKeyLabel: "Key for the new address (only if you change the address; not shown, never sent back): a key is never sent where it was not entered for",
  contractLabel: "Under a privacy contract (a data-processing agreement covering this key)",
  referenceLabel: "The agreement's reference, in words (only under a privacy contract)",
  editCheckedNote: "A changed model name or address is checked with one small call before it is saved: nothing changes unless it answers.",
  saveEngine: "Save the engine",
  backToEngine: "Back to the engine",
  engineSaved: (label: string, checked: boolean): string => (checked ? `${label} is checked and saved.` : `${label} is saved.`),
  editNotKnown: "The Conduit could not be reached, so it is not known whether the engine was changed. Read it again before changing it.",
  addEngine: "Add an engine",
  newTitle: "Add an engine",
  newLede: "Choose the provider. Only a provider on this deployment's list can be added; its key and each model are checked before it is added.",
  noProviders: "There is no provider on this deployment's list to add.",
  newFormTitle: (label: string): string => `Add ${label}`,
  addressShown: (address: string): string => `Address: ${address}`,
  // 0.7.5 batch 5 (slice A12; AD3o): an address is drawn without the parts that can hold a key, and says so.
  addressPartHidden: "(part of this address is not shown: it can hold a key)",
  addressFieldHidden: "Leave it as it is to keep the address as it is held (part of this address is not shown: it can hold a key); change it to set a new one.",
  addressAskedLabel: "Address (https://)",
  addressChangeLabel: "Address of the gateway in front of it (https://), only to change it",
  jobsHint: (label: string): string => `Type each model's name as ${label} gives it. A job left empty uses this deployment's own model.`,
  modelLabel: (job: string): string => `${job}: model name`,
  modelExample: (example: string): string => `For example, ${example}`,
  newKeyLabel: (kind: string): string => `${kind === "gateway" ? "Token" : "Key"} (sent once to the model gateway, never shown again)`,
  check: "Check",
  checkNote: "Check proves the key and each model by one call in the model gateway. Only a passed check can be added, and adding it never sends the key again.",
  checkPassedTitle: "The check passed",
  addIt: "Add the engine",
  cancelIt: "Cancel, and remove its check and key",
  engineAdded,
  checkCancelled,
  checkSaid: (added: boolean, label: string): string => (added ? engineAdded(label) : checkCancelled(label)),
  checkGone: "This check is no longer held: a check is removed with its key after 15 minutes. Check the key again, then add the engine.",
  checkNotKnown: "The Conduit could not be reached, so it is not known whether the check ran. A check that passed is listed under Being checked, and is removed with its key after 15 minutes.",
  addNotKnown: "The Conduit could not be reached, so it is not known whether the engine was added. Read Models again.",
  // Each job's default, an engine's limits, removing it and testing it (slice AD3q): React's words (`Models.tsx`, `ModelsUsage.tsx`).
  defaultsLink: "Change each job's default engine",
  saveDefaults: "Save the defaults",
  defaultsSaved: "Each job's default engine is saved.",
  defaultsWrong: "Choose, for each job, this deployment's own model or an engine that takes that job. Nothing was sent.",
  limitsLink: "Set limits",
  limitsLinkLabel: (label: string): string => `Set limits for ${label}`,
  limitsTitle: (label: string): string => `Limits for ${label}`,
  limitsLede: (label: string): string =>
    `The model gateway applies these to every call sent to ${label}. A call past a limit is refused, and the person who asked is told which limit stopped it and when to try again. The call that crosses a limit is still answered; the next one is refused. Leave a field blank for no limit.`,
  rpmLabel: "Requests a minute",
  tpmLabel: "Tokens a minute",
  budgetLabel: "Token budget (prompt and answer together)",
  periodLabel: "Budget period",
  periods: [
    { value: "", label: "No budget" },
    { value: "day", label: "A day (from midnight UTC)" },
    { value: "month", label: "A month (from the first, UTC)" },
  ],
  saveLimits: "Save the limits",
  limitsSaved: (label: string): string => `${label}: its limits are saved; the model gateway applies them from the next call.`,
  limitsWhole: "Each limit is a whole number of at least 1 (at most 1,000,000 requests or 1,000,000,000 tokens a minute, and 1,000,000,000,000 tokens a budget), or blank for no limit; the period is a day or a month. Nothing was sent.",
  limitsTogether: "A budget needs both its tokens and its period (a day or a month). Nothing was sent.",
  removeEngine: "Remove the engine",
  removeEngineLabel: (label: string): string => `Remove ${label}`,
  removeEngineTitle: (label: string): string => `Remove ${label}?`,
  removeEngineLede: (label: string): string =>
    `${label} is no longer offered to analysts, and the model gateway deletes its key. A job whose default it is needs another default first. It can be added again later, with a new check of its key.`,
  removeEngineConfirm: "Yes, remove the engine",
  keepEngine: "No, keep the engine",
  engineRemoved: (label: string): string => `${label} is removed.`,
  testConnection: "Test the connection",
  testLabel: (label: string): string => `Test the connection to ${label}`,
  connected: "Connected",
  notConnected: "Not connected",
  settingsRefused: "The Conduit refused the change, and nothing was changed.",
  settingsNotKnown: "The Conduit could not be reached, so it is not known whether the change was made. Read Models again before trying.",
} as const;

/** A provider of the deployment's list, as the add form draws it (`CatalogueEntry`'s named fields; slice AD3p2). */
export interface CatalogueView {
  id: string;
  label: string;
  kind: string;
  address: string | null;
  addressAsked: boolean;
  key: boolean;
  example: string | null;
  jobs: { role: string; label: string }[];
  prefix: string;
  note: string;
}

/** The deployment's list of providers a new engine may be: `undefined` for a body that is not one. */
export function catalogueView(body: unknown): CatalogueView[] | undefined {
  if (!isObject(body)) return undefined;
  const list = body["providers"] ?? [];
  if (!Array.isArray(list)) return undefined;
  const out: CatalogueView[] = [];
  for (const p of list) {
    if (!isObject(p) || !isString(p["id"]) || !isString(p["label"]) || !isString(p["kind"]) || !optionalString(p["address"]) || typeof p["address_asked"] !== "boolean") return undefined;
    if (typeof p["key"] !== "boolean" || !optionalString(p["example"]) || !Array.isArray(p["jobs"]) || !p["jobs"].every(isString) || !isString(p["prefix"]) || !optionalString(p["note"])) return undefined;
    out.push({
      id: p["id"],
      label: p["label"],
      kind: p["kind"],
      address: isString(p["address"]) ? addressSaid(p["address"]) : null,
      addressAsked: p["address_asked"],
      key: p["key"],
      example: isString(p["example"]) ? p["example"] : null,
      jobs: (p["jobs"] as string[]).map((role) => ({ role, label: jobName(role) })),
      prefix: p["prefix"],
      note: isString(p["note"]) ? p["note"] : "",
    });
  }
  return out;
}

/** The passed checks the view holds (`HeldCheck`'s id, engine and label), for *Add* and *Cancel*; never who checked. */
export function heldChecksView(body: unknown): { id: string; engine: string; label: string }[] | undefined {
  if (!isObject(body)) return undefined;
  const list = body["checks"] ?? [];
  if (!Array.isArray(list)) return undefined;
  const out: { id: string; engine: string; label: string }[] = [];
  for (const c of list) {
    if (!isObject(c) || !isString(c["id"]) || !isString(c["engine"]) || !isString(c["label"])) return undefined;
    out.push({ id: c["id"], engine: c["engine"], label: c["label"] });
  }
  return out;
}

/** A check's answer (`EngineCheckResult`): whether it passed, the check to add, and the Conduit's fixed words, never a typed name. */
export function checkResultView(body: unknown): { ok: boolean; check: string | null; words: string; models: string[] } | undefined {
  if (!isObject(body) || typeof body["ok"] !== "boolean" || !optionalString(body["check"]) || !isString(body["words"]) || !Array.isArray(body["models"])) return undefined;
  const models: string[] = [];
  for (const m of body["models"]) {
    if (!isObject(m) || !isString(m["words"])) return undefined;
    models.push(m["words"]);
  }
  return { ok: body["ok"], check: isString(body["check"]) ? body["check"] : null, words: body["words"], models };
}


const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isString = (v: unknown): v is string => typeof v === "string";
const isNumber = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const optionalString = (v: unknown): boolean => v === undefined || v === null || isString(v);

/**
 * An address without the parts that can hold a key (0.7.5 batch 5, slice A12; AD3o): its user information (`user:key@`), its query
 * (`?api-key=…`) and its fragment are left out, and `hidden` says so. An address that is not a web address is shown as nothing.
 */
export function withoutSecrets(address: string): { shown: string; hidden: boolean } {
  let url: URL;
  try {
    url = new URL(address);
  } catch {
    return { shown: "", hidden: address !== "" };
  }
  const hidden = url.username !== "" || url.password !== "" || url.search !== "" || url.hash !== "";
  return { shown: hidden ? `${url.protocol}//${url.host}${url.pathname}` : address, hidden };
}

/** An address as a page draws it in words: without its secret parts, and saying so when any were left out. */
export function addressSaid(address: string): string {
  const { shown, hidden } = withoutSecrets(address);
  return hidden ? `${shown} ${ADMIN_MODELS_WORDS.addressPartHidden}`.trim() : shown;
}
const KEY_STATES = new Set(Object.keys(KEY_WORDS));
const jobName = (role: string): string => JOB_WORDS[role] ?? role;

export interface ModelsView {
  declared: string[];
  /** `name` is the engine's own, for its page's link (slice AD3p1); none for the deployment's own models. */
  engines: { cells: string[]; name: string | null; address: string | null; keyNote: string | null; notMade: string | null }[];
  checks: { name: string; before: string }[];
  defaults: string[];
}

export function modelsView(body: unknown): ModelsView | undefined {
  if (!isObject(body) || !Array.isArray(body["engines"]) || !isObject(body["defaults"]) || !isObject(body["local_models"]) || typeof body["local_only"] !== "boolean") return undefined;
  if (!Array.isArray(body["sendable_handling_codes"]) || !body["sendable_handling_codes"].every(isString) || !isString(body["source"])) return undefined;
  const declared = [
    `${body["local_only"] ? ADMIN_MODELS_WORDS.localOnly : ADMIN_MODELS_WORDS.sendable(body["sendable_handling_codes"] as string[])} ${ADMIN_MODELS_WORDS.source(body["source"])}`,
  ];
  if (Array.isArray(body["engine_kinds"]) && body["engine_kinds"].includes("bedrock")) declared.push(ADMIN_MODELS_WORDS.extractionEngine(String(body["extraction_engine"] ?? "deep_read")));
  const local = body["local_models"];
  const labels = new Map<string, string>();
  const engines: ModelsView["engines"] = [
    {
      cells: [
        ADMIN_MODELS_WORDS.ownModels,
        ALL_JOBS.filter((j) => isString(local[j])).map((j) => `${jobName(j)}: ${local[j] as string}`).join("; "),
        ADMIN_MODELS_WORDS.nothingLeaves,
        ADMIN_MODELS_WORDS.noKeyNeeded,
        ADMIN_MODELS_WORDS.noLimits,
      ],
      name: null,
      address: null,
      keyNote: null,
      notMade: null,
    },
  ];
  for (const e of body["engines"]) {
    if (!isObject(e) || !isObject(e["provider"]) || !KEY_STATES.has(e["key_state"] as string)) return undefined;
    const p = e["provider"];
    if (!isString(p["name"]) || !optionalString(p["label"]) || !isObject(p["roles"]) || !optionalString(p["api_base"]) || !optionalString(p["contract_reference"])) return undefined;
    const roles = Object.entries(p["roles"]);
    if (!roles.every(([, model]) => isString(model))) return undefined;
    if (!optionalString(e["key_set_at"]) || !optionalString(e["not_made"])) return undefined;
    const limits = e["limits"] ?? {};
    if (!isObject(limits)) return undefined;
    const name = p["name"];
    const label = isString(p["label"]) && p["label"] !== "" ? p["label"] : name;
    labels.set(name, label);
    const state = e["key_state"] as keyof typeof KEY_WORDS;
    engines.push({
      // The named fields alone: the label and name, the jobs, the contract, the key's state in words, the limits in words.
      cells: [
        `${label} (${name})`,
        roles.map(([role, model]) => `${jobName(role)}: ${model as string}`).join("; "),
        p["privacy_contract"] === true ? ADMIN_MODELS_WORDS.underContract(isString(p["contract_reference"]) ? p["contract_reference"] : null) : ADMIN_MODELS_WORDS.noContract,
        KEY_WORDS[state],
        limitsInWords({
          requests_per_minute: isNumber(limits["requests_per_minute"]) ? limits["requests_per_minute"] : null,
          tokens_per_minute: isNumber(limits["tokens_per_minute"]) ? limits["tokens_per_minute"] : null,
          budget_tokens: isNumber(limits["budget_tokens"]) ? limits["budget_tokens"] : null,
          budget_period: limits["budget_period"] === "day" || limits["budget_period"] === "month" ? limits["budget_period"] : null,
        }),
      ],
      name,
      address: isString(p["api_base"]) ? addressSaid(p["api_base"]) : null,
      // The date a key was set; who set it is left out for 0.7.0.
      keyNote: state === "set" && isString(e["key_set_at"]) ? ADMIN_MODELS_WORDS.keySetOn(utcStampOf(e["key_set_at"])) : null,
      notMade: isString(e["not_made"]) ? e["not_made"] : null,
    });
  }
  const checks: ModelsView["checks"] = [];
  for (const c of (body["checks"] ?? []) as unknown[]) {
    if (!isObject(c) || !isString(c["engine"]) || !isString(c["label"]) || !isString(c["expires_at"])) return undefined;
    checks.push({ name: `${c["label"]} (${c["engine"]})`, before: utcStampOf(c["expires_at"]) });
  }
  const defaults = JOBS.map((job) => {
    const chosen = body["defaults"] as Record<string, unknown>;
    const engine = chosen[job];
    return `${jobName(job)}: ${isString(engine) && engine !== "local" ? (labels.get(engine) ?? engine) : ADMIN_MODELS_WORDS.ownModel}`;
  });
  return { declared, engines, checks, defaults };
}

/** One engine, for its own page (slice AD3p1): its name and label, its key's state as an identifier and in words, and its notes. */
export interface EngineView {
  name: string;
  label: string;
  state: keyof typeof KEY_WORDS;
  stateWords: string;
  keyNote: string | null;
  notMade: string | null;
  address: string | null;
  /** A key is set, so a new one rotates it ("New key", *Rotate the key*), as React says. */
  rotates: boolean;
  /** A key is set or lost, so *Remove the key* is offered, as React offers it. */
  removable: boolean;
  /** Whether a key may be entered at all: not for an engine signed in by the gateway's IAM role. */
  takesKey: boolean;
  /** The engine's kind (`provider`, `gateway`, `bedrock`), fixed once added (slice AD3p2). */
  kind: string;
  /** What the Conduit holds, for the edit form (slice AD3p2): its named fields alone, never anything typed. */
  form: {
    label: string;
    roles: Record<string, string>;
    /** The address as the edit field shows it: without the parts that can hold a key (slice A12; AD3o). */
    api_base: string;
    /** The address as the Conduit holds it, never drawn: what an unchanged field keeps (slice A12). */
    apiBaseHeld: string;
    /** The field's hint when part of the address is not shown, or `null`. */
    addressWithheld: string | null;
    privacy_contract: boolean;
    contract_reference: string;
  };
  /** The engine's limits as the Conduit holds them, for the limits form (slice AD3q): each a whole number as text, or "" for none. */
  limits: { requests_per_minute: string; tokens_per_minute: string; budget_tokens: string; budget_period: string };
}

/**
 * The engine named `name` in a view the page can draw: `undefined` for a body that is not one (rule 2), `null` for a name it does not
 * list. Its named fields alone, as `modelsView` reads them.
 */
export function engineView(body: unknown, name: string): EngineView | null | undefined {
  const drawn = modelsView(body);
  if (drawn === undefined) return undefined;
  const row = drawn.engines.find((e) => e.name === name);
  const raw = ((body as Record<string, unknown>)["engines"] as Record<string, unknown>[]).find((e) => (e["provider"] as Record<string, unknown>)["name"] === name);
  if (row === undefined || raw === undefined) return null;
  const state = raw["key_state"] as keyof typeof KEY_WORDS;
  const p = raw["provider"] as Record<string, unknown>;
  const given = p["label"];
  const kind = p["kind"] === "gateway" || p["kind"] === "bedrock" ? p["kind"] : "provider";
  const held = p["roles"] as Record<string, string>;
  const limits = isObject(raw["limits"]) ? raw["limits"] : {};
  const figure = (k: string): string => (isNumber(limits[k]) ? String(limits[k]) : "");
  return {
    kind,
    limits: {
      requests_per_minute: figure("requests_per_minute"),
      tokens_per_minute: figure("tokens_per_minute"),
      budget_tokens: figure("budget_tokens"),
      budget_period: limits["budget_period"] === "day" || limits["budget_period"] === "month" ? limits["budget_period"] : "",
    },
    form: {
      label: isString(given) ? given : "",
      roles: Object.fromEntries(JOBS.filter((j) => isString(held[j])).map((j) => [j, held[j] as string])),
      api_base: isString(p["api_base"]) ? withoutSecrets(p["api_base"]).shown : "",
      apiBaseHeld: isString(p["api_base"]) ? p["api_base"] : "",
      addressWithheld: isString(p["api_base"]) && withoutSecrets(p["api_base"]).hidden ? ADMIN_MODELS_WORDS.addressFieldHidden : null,
      privacy_contract: p["privacy_contract"] === true,
      contract_reference: isString(p["contract_reference"]) ? p["contract_reference"] : "",
    },
    name,
    label: isString(given) && given !== "" ? given : name,
    state,
    stateWords: KEY_WORDS[state],
    keyNote: row.keyNote,
    notMade: row.notMade,
    address: row.address,
    rotates: state === "set",
    removable: state === "set" || state === "lost",
    takesKey: state !== "iam_role",
  };
}

export interface UsageView {
  caption: string;
  rows: string[][];
  total: string[] | null;
}

const FIGURES = ["calls", "failed", "prompt_tokens", "completion_tokens", "tokens"] as const;
function figures(f: unknown): string[] | undefined {
  if (!isObject(f)) return undefined;
  const out: string[] = [];
  for (const k of FIGURES) {
    const v = f[k] ?? 0;
    if (!isNumber(v)) return undefined;
    out.push(formatNumber(v));
  }
  return out;
}

export function usageView(body: unknown): UsageView | undefined {
  if (!isObject(body) || !isString(body["start"]) || !isString(body["end"]) || !Array.isArray(body["rows"])) return undefined;
  const rows: string[][] = [];
  for (const r of body["rows"]) {
    if (!isObject(r) || !isString(r["engine_label"]) || !isString(r["job"])) return undefined;
    const f = figures(r["figures"]);
    if (f === undefined) return undefined;
    rows.push([r["engine_label"], jobName(r["job"]), ...f]);
  }
  const total = rows.length > 0 ? figures(body["total"]) : [];
  if (total === undefined) return undefined;
  return { caption: ADMIN_MODELS_WORDS.usageCaption(body["start"], body["end"]), rows, total: rows.length > 0 ? total : null };
}

/** The history, newest as sent; never who. */
export function historyView(body: unknown): string[][] | undefined {
  if (!isObject(body) || !Array.isArray(body["entries"])) return undefined;
  const rows: string[][] = [];
  for (const e of body["entries"]) {
    if (!isObject(e) || !isString(e["at"]) || !isString(e["action"]) || !optionalString(e["engine"]) || !isString(e["outcome"])) return undefined;
    rows.push([utcStampOf(e["at"]), e["action"].replaceAll("_", " "), isString(e["engine"]) ? e["engine"] : "", e["outcome"]]);
  }
  return rows;
}

/** The jobs an engine's form offers, in React's order, each with its words. */
export const FORM_JOBS = JOBS.map((role) => ({ role, label: jobName(role) }));

/**
 * Each job's default as the form offers it (slice AD3q): this deployment's own model, then each engine that takes the job, the one
 * chosen now marked; embeddings are never a default. `undefined` for a body that is not a view.
 */
export function defaultChoices(body: unknown): { role: string; label: string; choices: { value: string; label: string; chosen: boolean }[] }[] | undefined {
  if (modelsView(body) === undefined) return undefined;
  const view = body as Record<string, unknown>;
  const chosen = view["defaults"] as Record<string, unknown>;
  const engines = view["engines"] as Record<string, unknown>[];
  return FORM_JOBS.map((job) => {
    const now = isString(chosen[job.role]) ? chosen[job.role] : "local";
    const takers = engines
      .map((e) => e["provider"] as Record<string, unknown>)
      .filter((p) => job.role in (p["roles"] as Record<string, unknown>))
      .map((p) => ({ value: p["name"] as string, label: isString(p["label"]) && p["label"] !== "" ? p["label"] : (p["name"] as string), chosen: now === p["name"] }));
    return { ...job, choices: [{ value: "local", label: ADMIN_MODELS_WORDS.ownModel, chosen: !takers.some((t) => t.chosen) }, ...takers] };
  });
}

/** A connection test's answer (`ConnectionTestResult`): whether it connected, and the Conduit's fixed words for the outcome. */
export function testResultView(body: unknown): { ok: boolean; words: string } | undefined {
  if (!isObject(body) || typeof body["ok"] !== "boolean" || !isString(body["words"])) return undefined;
  return { ok: body["ok"], words: body["words"] };
}
