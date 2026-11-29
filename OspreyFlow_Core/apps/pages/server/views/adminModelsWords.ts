/**
 * Admin › Models' words and the view it is drawn from, read-only (slice AD3o; ADR-135 and its amendments; scenario MO; the owner's key
 * rules: never reveal). Nothing here is a call or a right. A key's state, each job's name and an engine's limits are the shared
 * package's words (`packages/glass-shared/src/admin/modelsWords.ts`), the React section's, imported and never written again. **An engine
 * is read from its named fields alone**, so nothing else an answer might carry, a key least of all, reaches the page. Who set a key, who
 * made a change and who checked an engine are left out for 0.7.0, as "who made it" is. Usage the gateway cannot give is a sentence of
 * the page's own, never the exception's words. A body that is not the shape the page draws from is not a view (rule 2).
 */
import { JOB_WORDS, KEY_WORDS, formatNumber, limitsInWords, utcStampOf } from "@ospreyflow/glass-shared";

/** The jobs an engine outside the deployment may take, in the React section's order; embeddings never leave it. */
const JOBS = ["extraction", "vision", "transcription"] as const;
const ALL_JOBS = [...JOBS, "embedding"] as const;

export const ADMIN_MODELS_WORDS = {
  title: "Admin: Models",
  lede: "Engines outside this deployment that analysts may choose, each job's default engine, each engine's key and limits, and how much each is used. A key is kept by the model gateway alone: it is never shown again, never sent back and never in the audit log. Every change is recorded there.",
  declared: "What the installer declared",
  localOnly: "This deployment is local only: no engine outside it may be added here. The installer changes that in osprey.yaml (local_only: false), then runs ospreyflow apply.",
  sendable: (codes: readonly string[]): string =>
    `Case content may leave this deployment only with handling code${codes.length === 1 ? "" : "s"} ${codes.join(", ") || "(none)"}, and only from a dataset whose egress allows it (Admin › Datasets).`,
  source: (source: string): string => `Settings come from ${source}.`,
  extractionEngine: (engine: string): string =>
    `Extraction engine: ${engine === "laurium" ? "Laurium" : "OspreyFlow Deep read"}, chosen at set-up: change it in osprey.yaml, re-render, and have the platform team apply it.`,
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
} as const;

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isString = (v: unknown): v is string => typeof v === "string";
const isNumber = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const optionalString = (v: unknown): boolean => v === undefined || v === null || isString(v);
const KEY_STATES = new Set(Object.keys(KEY_WORDS));
const jobName = (role: string): string => JOB_WORDS[role] ?? role;

export interface ModelsView {
  declared: string[];
  engines: { cells: string[]; address: string | null; keyNote: string | null; notMade: string | null }[];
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
      address: isString(p["api_base"]) ? p["api_base"] : null,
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
