/**
 * A fixture Conduit for Admin › Models, read-only (slice AD3o): a real HTTP server on a free port that RECORDS every call and REFUSES what
 * the real routes refuse (rule 15). Synthetic throughout (rule 9). **It holds no key**: `ModelsAdminView` has no field that could hold
 * one, and nothing here makes one; a test may plant a key-shaped value (`sk-test-0000-synthetic`) to show the page never draws a field it
 * does not name.
 *
 * As `services/api/app.py` does, in the router's order: a path it has not is 404, a method a path does not serve 405; no bearer or an
 * unknown one 401; `GET /v1/admin/models`, `…/usage` and `…/history` are behind `_MANAGE_MODELS` (403 `right_required`);
 * `GET /v1/me/rights` takes the principal alone. Usage the gateway cannot give is 502 `model_usage_unavailable` with the exception's
 * words, which the page must not show.
 *
 * The key routes (slice AD3p1), as `models_admin_set_key_route`, `models_admin_remove_key_route`, `ModelAdmin.set_key` and `remove_key`
 * refuse, in their order: 401, then 403 `right_required`; `PUT …/engines/{name}/key` with any query is 422 `key_refused` (`_no_query`),
 * and a body that is not exactly `{"key": "<1 to 4,096 characters>"}` (`KeyInput`, `extra="forbid"`) is 422 `key_refused` in fixed
 * words; then an engine not in the view is 404, an engine signed in by the IAM role 409, a local-only deployment 422, and a key with a
 * space or a line break in it 422 (`_plain_key`), each `model_admin_refused` in the Conduit's fixed words. `DELETE …/key` is 404 and 409
 * the same way. A test may answer the next key write with a canned reply (`keyAnswer`), such as the gateway refusing the new key after the
 * old one was removed (502), which leaves the engine "lost" as the real one does. **Every call's body is recorded**, so that a test can
 * show a key went once, and only there. The served view records that a key was set, never what it was.
 */
import { createServer } from "node:http";
import type { IncomingHttpHeaders, IncomingMessage, Server, ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";

export const MANAGE_MODELS = "manage_models";
export const USAGE_FAILURE = "gateway at litellm.internal:4000 refused the spend log read";

export interface Reader {
  token: string;
  rights: string[];
}
export interface Call {
  method: string;
  url: string;
  headers: IncomingHttpHeaders;
  /** The body as received, every byte of it, "" for none (slice AD3p1). */
  body: string;
}
export interface Canned {
  status: number;
  body: unknown;
}
export interface ModelsConduitOptions {
  readers: Reader[];
  view?: Record<string, unknown>;
  answers?: Partial<Record<"view" | "usage" | "history" | "rights", Canned>>;
  /** The next key write's reply, given after the checks the route makes before its work (slice AD3p1); `lose` marks the key lost. */
  keyAnswer?: (Canned & { lose?: boolean }) | { drop: true };
  /** The next edit's reply, after the route's own refusals (slice AD3p2): the check of a changed model refused, for one. */
  editAnswer?: Canned;
  /** The next check's answer: a refusal, or a check that ran and failed with these fixed words for each model (slice AD3p2). */
  checkAnswer?: Canned | { outcome: string; words: string };
  /** The next Add's reply: 410 for a check past its 15 minutes (slice AD3p2). */
  addAnswer?: Canned;
  /** The next defaults, limits, removal or test reply, after the route's own refusals (slice AD3q). */
  settingsAnswer?: Canned;
}
export interface ModelsConduit {
  url: string;
  calls: Call[];
  stop(): Promise<void>;
}

const engine = (name: string, label: string, key_state: string, over: Record<string, unknown> = {}): Record<string, unknown> => ({
  provider: {
    name,
    label,
    roles: { extraction: `${name}-model-synthetic` },
    api_base: null,
    privacy_contract: name !== "pr-bedrock",
    contract_reference: name === "pr-alpha" ? "DPA-0000-synthetic" : null,
    // The real route sends these (AD3p2: an edit keeps the kind); a Bedrock engine signs in by the gateway's own IAM role.
    kind: name === "pr-bedrock" ? "bedrock" : "provider",
    auth: name === "pr-bedrock" ? "iam_role" : "key",
    region: name === "pr-bedrock" ? "eu-west-2" : null,
  },
  key_state,
  key_set_at: key_state === "set" ? "2026-11-20T09:00:00Z" : null,
  key_set_by: key_state === "set" ? "Keyholder Synthetic" : null,
  default_for: name === "pr-alpha" ? ["extraction"] : [],
  limits: name === "pr-alpha" ? { requests_per_minute: 60, tokens_per_minute: null, budget_tokens: 2000000, budget_period: "month" } : {},
  not_made: null,
  ...over,
});

export const EXTRACTOR = "local-extractor-synthetic";
export const ASKER = "local-asker-synthetic";
export const LARGER = "local-larger-synthetic";
export const TRANSCRIBER = "local-transcriber-synthetic";
const party = (name: string, country: string | null): Record<string, unknown> => ({ name, country });
const local = (name: string, jobs: string[], over: Record<string, unknown>): Record<string, unknown> => ({
  name,
  download_bytes: 4_200_000_000,
  digest: "0123456789ab",
  publisher: party("Synthetic Labs", "GB"),
  origin: party("Synthetic Labs", "GB"),
  licence: "Apache-2.0",
  context_tokens: jobs.includes("ask") ? 32768 : null,
  needs_gpu_gb: null,
  jobs,
  used_for: [],
  may_answer_ask: jobs.includes("ask"),
  ask_runs_on: false,
  ask_default: false,
  ...over,
});
/** `ModelsAdminView.on_this_service` (Amendment 18 decision 4), with Ask running on `runsOn`. Synthetic facts, never a catalogue's. */
export function onThisService(runsOn: string): Record<string, unknown>[] {
  return [
    local(EXTRACTOR, ["ask", "extraction"], { used_for: ["extraction", ...(runsOn === EXTRACTOR ? ["ask"] : [])], ask_runs_on: runsOn === EXTRACTOR }),
    local(ASKER, ["ask", "extraction"], { used_for: runsOn === ASKER ? ["ask"] : [], ask_runs_on: runsOn === ASKER, ask_default: true, download_bytes: 2_100_000_000 }),
    local(LARGER, ["ask", "extraction"], { used_for: runsOn === LARGER ? ["ask"] : [], ask_runs_on: runsOn === LARGER, download_bytes: 19_500_000_000, needs_gpu_gb: 24, origin: party("Synthetic Research", "US") }),
    local(TRANSCRIBER, ["transcription"], { used_for: ["transcription"], licence: "MIT", digest: "0123456789abcdef0123456789abcdef01234567" }),
    local("local-embedder-synthetic", ["embedding"], { used_for: ["embedding"], download_bytes: 46_000_000, origin: party("Synthetic Origin", null) }),
  ];
}

export function viewBody(over: Partial<Record<string, unknown>> = {}): Record<string, unknown> {
  return {
    engines: [engine("pr-alpha", "Provider Alpha", "set"), engine("pr-beta", "Provider Beta", "none"), engine("pr-gamma", "Provider Gamma", "lost"), engine("pr-bedrock", "Bedrock London", "iam_role")],
    defaults: { extraction: "pr-alpha" },
    local_models: { extraction: "local-extractor-synthetic", ask: "local-asker-synthetic", vision: null, transcription: "local-transcriber-synthetic", embedding: "local-embedder-synthetic" },
    // ADR-135 Amendments 17 and 18: Ask's model among the installed ones, what runs here, the router's own defaults, and the
    // engines whose key only deployment.env declares (none here; a case sets them).
    ask: { installed: [EXTRACTOR, ASKER, LARGER], chosen: null, runs_on: ASKER, default: ASKER },
    on_this_service: onThisService(ASKER),
    effective_defaults: { extraction: "pr-alpha", ask: "pr-alpha", vision: "local", transcription: "local", embedding: "local" },
    keys_to_enter_again: [],
    local_only: false,
    sendable_handling_codes: ["OPEN"],
    source: "models file",
    engine_kinds: ["provider", "gateway", "bedrock"],
    extraction_engine: "deep_read",
    // The deployment's list a new engine is chosen from (`CatalogueEntry`; slice AD3p2): `key` says whether it signs in by a key.
    providers: [
      { id: "pr_epsilon", label: "Provider Epsilon", kind: "provider", address: "https://epsilon.example.test/v1", address_asked: false, key: true, example: "epsilon-model-synthetic", jobs: ["extraction", "vision"], prefix: "epsilon", note: "" },
      { id: "pr_gateway", label: "Your organisation's AI gateway", kind: "gateway", address: null, address_asked: true, key: true, example: null, jobs: ["extraction"], prefix: "openai", note: "" },
      { id: "pr_iam", label: "Bedrock in London (synthetic)", kind: "bedrock", address: null, address_asked: false, key: false, example: "vendor.iam-model-synthetic", jobs: ["extraction"], prefix: "bedrock", note: "Signs in by the gateway's own IAM role: no key is asked." },
    ],
    checks: [{ id: "chk-1", engine: "pr-delta", label: "Provider Delta", by: "Checker Synthetic", at: "2026-11-28T09:00:00Z", expires_at: "2026-11-28T09:15:00Z" }],
    ...over,
  };
}

export function usageBody(): Record<string, unknown> {
  const f = { calls: 12, succeeded: 11, failed: 1, prompt_tokens: 3400, completion_tokens: 1200, tokens: 4600 };
  return { start: "2026-10-30", end: "2026-11-28", rows: [{ engine: "pr-alpha", engine_label: "Provider Alpha", job: "extraction", figures: f }], by_engine: { "pr-alpha": f }, by_job: { extraction: f }, total: f };
}

export function historyBody(): Record<string, unknown> {
  return {
    entries: [
      { at: "2026-11-20T09:00:00Z", by: "Keyholder Synthetic", action: "key_set", engine: "pr-alpha", changes: {}, outcome: "set" },
      { at: "2026-11-21T10:00:00Z", by: "Editor Synthetic", action: "default_changed", engine: null, changes: {}, outcome: "saved" },
    ],
  };
}

/** The Conduit's fixed words (`services/api/app.py`, `services/api/model_admin.py`), never a key. */
export const KEY_BODY_REFUSED = 'Send the key as JSON, {"key": "…"}, at most 4096 characters. Nothing was changed.';
export const KEY_IN_THE_ADDRESS = "Send the key in the request's body, never in the address: an address is logged and kept by every hop. Nothing was changed.";
export const NO_SUCH_ENGINE = "There is no engine of that name.";
export const KEY_HAS_SPACES = "A key has no spaces or line breaks in it; nothing was changed.";
export const KEY_LOST_502 =
  "The model gateway refused the new key (HTTP 400) after the old one was removed: the engine has no key now and is offered to no analyst. Enter the key again; run ospreyflow doctor if it is refused again.";
export const keylessSet = (name: string): string => name + " signs in by the gateway's own IAM role, so no key is kept for it; nothing was changed.";
const keylessRemove = (name: string): string => name + " signs in by the gateway's own IAM role and keeps no key; there is none to remove.";
const LOCAL_ONLY_KEY = "This deployment's osprey.yaml declares local_only: true, so no key for an engine outside it is taken here.";
export const refusedBy = (status: number, words: string): Canned => ({ status, body: { detail: { error: "model_admin_refused", detail: words } } });
const KEY_PATH = /^\/v1\/admin\/models\/engines\/([^/]+)\/key$/;
const ENGINE_PATH = /^\/v1\/admin\/models\/engines\/([^/]+)$/;
const LIMITS_PATH = /^\/v1\/admin\/models\/engines\/([^/]+)\/limits$/;
const TEST_PATH = /^\/v1\/admin\/models\/engines\/([^/]+)\/test$/;
const ROLES = ["extraction", "vision", "transcription", "embedding"];
export const TEST_CONNECTED = "Connected: the engine answered.";
const CHECK_PATH = /^\/v1\/admin\/models\/checks\/([^/]+)(\/add)?$/;
export const EDIT_BODY_REFUSED =
  'Send the engine as JSON, {"provider": {…}}, with "key": "…" where its address or key changes, the key at most 4096 characters. Nothing was changed.';
export const CHECK_BODY_REFUSED = 'Send the engine and its key as JSON, {"provider": {…}, "key": "…"}, the key at most 4096 characters. Nothing was checked.';
export const ADDRESS_WORDS = "The address must start https://, so case content is encrypted.";
export const movedWithNoKey = (label: string): string =>
  label + "'s address changed: give its key with it, so the key is checked at the new address and never sent where it was not entered for. Nothing was changed.";
export const CHECK_PASSED = "The key and every model answered. Add the engine within 15 minutes to offer it to analysts.";
export const CHECK_MODEL_OK = "The model answered.";
export const NO_SUCH_CHECK_ADD = "There is no check of that name. Check the key first, then add the engine.";
export const CHECK_TOO_OLD = "This check is more than 15 minutes old, so its key was removed. Check the key again, then add the engine.";
const PROVIDER_FIELDS = new Set(["name", "label", "roles", "api_base", "privacy_contract", "contract_reference", "kind", "auth", "region"]);

/**
 * `EngineInput` / `EngineCheckInput` read by hand, as the routes read them: `provider` (a `ModelProviderConfig`, extra fields forbidden,
 * a lower-case name, at least one role with a model name holding no space, an address that is `https://`) and `key` (1 to 4,096), and
 * nothing else. A refused field is named with its fixed words (`_engine_refusal`), never what was sent.
 */
function engineBody(body: string): { provider: Record<string, unknown>; key: string | undefined } | { refused: string; fields?: { field: string; words: string }[] } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(body);
  } catch {
    return { refused: "" };
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return { refused: "" };
  const top = parsed as Record<string, unknown>;
  if (Object.keys(top).some((k) => k !== "provider" && k !== "key")) return { refused: "" };
  const provider = top["provider"];
  const key = top["key"];
  if (typeof provider !== "object" || provider === null || Array.isArray(provider)) return { refused: "" };
  const p = provider as Record<string, unknown>;
  if (Object.keys(p).some((k) => !PROVIDER_FIELDS.has(k))) return { refused: "" };
  if (key !== undefined && (typeof key !== "string" || [...key].length < 1 || [...key].length > 4096)) return { refused: "" };
  if (typeof p["name"] !== "string" || !/^[a-z][a-z0-9_-]*$/.test(p["name"])) return { refused: "" };
  const roles = p["roles"];
  if (typeof roles !== "object" || roles === null || Object.keys(roles).length === 0 || !Object.values(roles).every((m) => typeof m === "string" && m.trim() !== "" && !/\s/.test(m))) {
    return { refused: "A job needs a model name. Nothing was changed.", fields: [{ field: "provider.roles", words: "A job needs a model name." }] };
  }
  if (p["api_base"] !== undefined && p["api_base"] !== null && !(typeof p["api_base"] === "string" && p["api_base"].startsWith("https://"))) {
    return { refused: `${ADDRESS_WORDS} Nothing was changed.`, fields: [{ field: "provider.api_base", words: ADDRESS_WORDS }] };
  }
  return { provider: p, key: key as string | undefined };
}

export async function modelsConduit(options: ModelsConduitOptions): Promise<ModelsConduit> {
  const calls: Call[] = [];
  // The view the fixture serves, changed by its own key writes, so that the next read sees what a write did.
  const view = structuredClone(options.view ?? viewBody());
  let keyAnswer = options.keyAnswer;
  let editAnswer = options.editAnswer;
  let checkAnswer = options.checkAnswer;
  let addAnswer = options.addAnswer;
  let settingsAnswer = options.settingsAnswer;
  // A passed check's engine, held for Add (as `PendingCheck`); its key is never kept here, only whether it has one.
  const held = new Map<string, { provider: Record<string, unknown>; keyless: boolean }>();
  let checkCount = 0;
  const answer = (req: IncomingMessage, res: ServerResponse, body: string): void => {
    const send = (status: number, json: unknown): void => {
      res.statusCode = status;
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify(json));
    };
    const url = new URL(req.url ?? "/", "http://fixture");
    const path = url.pathname;
    const keyPath = KEY_PATH.exec(path);
    if (keyPath) {
      if (req.method !== "PUT" && req.method !== "DELETE") return send(405, { detail: "Method Not Allowed" });
      const header = req.headers["authorization"];
      const token = typeof header === "string" && header.startsWith("Bearer ") ? header.slice(7) : undefined;
      const reader = options.readers.find((r) => r.token === token);
      if (!reader) return send(401, { detail: "Not authenticated" });
      if (!reader.rights.includes(MANAGE_MODELS)) return send(403, { detail: { error: "right_required", right: MANAGE_MODELS } });
      const name = decodeURIComponent(keyPath[1] as string);
      let key = "";
      if (req.method === "PUT") {
        if (url.search !== "") return send(422, { detail: { error: "key_refused", detail: KEY_IN_THE_ADDRESS } });
        let parsed: unknown;
        try {
          parsed = JSON.parse(body);
        } catch {
          parsed = undefined;
        }
        const fields = typeof parsed === "object" && parsed !== null && !Array.isArray(parsed) ? Object.keys(parsed) : [];
        const value = (parsed as { key?: unknown } | undefined)?.key;
        if (fields.length !== 1 || fields[0] !== "key" || typeof value !== "string" || [...value].length < 1 || [...value].length > 4096) {
          return send(422, { detail: { error: "key_refused", detail: KEY_BODY_REFUSED } });
        }
        key = value;
      }
      const engines = view["engines"] as Record<string, unknown>[];
      const engine = engines.find((e) => (e["provider"] as { name?: unknown }).name === name);
      const refuse = (canned: Canned): void => send(canned.status, canned.body);
      if (!engine) return refuse(refusedBy(404, NO_SUCH_ENGINE));
      if (engine["key_state"] === "iam_role") return refuse(refusedBy(409, req.method === "PUT" ? keylessSet(name) : keylessRemove(name)));
      if (req.method === "PUT") {
        if (view["local_only"] === true) return refuse(refusedBy(422, LOCAL_ONLY_KEY));
        if (key.trim() === "" || /\s/u.test(key)) return refuse(refusedBy(422, KEY_HAS_SPACES));
      }
      if (keyAnswer) {
        const canned = keyAnswer;
        keyAnswer = undefined;
        // The connection dropped with no answer: the page cannot tell whether the write landed.
        if ("drop" in canned) return void res.socket?.destroy();
        if (canned.lose) engine["key_state"] = "lost";
        return refuse(canned);
      }
      const set = req.method === "PUT";
      engine["key_state"] = set ? "set" : "none";
      engine["key_set_at"] = set ? "2026-11-29T10:00:00Z" : null;
      engine["key_set_by"] = set ? "Keyholder Synthetic" : null;
      return send(200, view);
    }
    // Defaults, limits, removing an engine and testing it (slice AD3q), as `set_defaults`, `set_limits`, `remove_engine` and `test` refuse.
    const limitsPath = LIMITS_PATH.exec(path);
    const testPath = TEST_PATH.exec(path);
    const removePath = req.method === "DELETE" ? ENGINE_PATH.exec(path) : null;
    if (path === "/v1/admin/models/ask") {
      // ADR-135 Amendment 17's route, refusing as it refuses (rule 15): a body that is not `{"model": name | null}` (422), a model not
      // installed, or one the catalogue does not give Ask (409), each with nothing changed.
      if (req.method !== "PUT") return send(405, { detail: "Method Not Allowed" });
      const header = req.headers["authorization"];
      const token = typeof header === "string" && header.startsWith("Bearer ") ? header.slice(7) : undefined;
      const reader = options.readers.find((r) => r.token === token);
      if (!reader) return send(401, { detail: "Not authenticated" });
      if (!reader.rights.includes(MANAGE_MODELS)) return send(403, { detail: { error: "right_required", right: MANAGE_MODELS } });
      const canned = settingsAnswer;
      settingsAnswer = undefined;
      if (canned) return send(canned.status, canned.body);
      let parsed: unknown;
      try {
        parsed = JSON.parse(body);
      } catch {
        parsed = undefined;
      }
      const top = typeof parsed === "object" && parsed !== null && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : undefined;
      if (!top || Object.keys(top).some((k) => k !== "model") || !(typeof top["model"] === "string" || top["model"] === null)) {
        return send(422, { detail: { error: "model_admin_refused", detail: "model: Field required" } });
      }
      const ask = view["ask"] as Record<string, unknown>;
      const model = top["model"] as string | null;
      const installed = ask["installed"] as string[];
      if (model !== null && !installed.includes(model)) {
        // The Conduit's words: never the value sent (ruling 22; landing M's M1), the installed models listed.
        return send(409, refusedBy(409, "That model is not installed on this deployment, so Ask cannot run on it. The installed models are " + installed.join(", ") + "; one is added with ospreyflow models add. Nothing was changed.").body);
      }
      const entries = view["on_this_service"] as Record<string, unknown>[];
      if (model !== null && entries.find((e) => e["name"] === model)?.["may_answer_ask"] !== true) {
        return send(409, refusedBy(409, model + " cannot do ask, so Ask cannot run on it. Nothing was changed.").body);
      }
      const runsOn = model ?? (ask["default"] as string);
      view["ask"] = { ...ask, chosen: model, runs_on: runsOn };
      view["on_this_service"] = onThisService(runsOn);
      (view["local_models"] as Record<string, unknown>)["ask"] = runsOn;
      return send(200, view);
    }
    if (path === "/v1/admin/models/defaults" || limitsPath || testPath || removePath) {
      const allowed = path === "/v1/admin/models/defaults" || limitsPath ? "PUT" : testPath ? "POST" : "DELETE";
      if (req.method !== allowed) return send(405, { detail: "Method Not Allowed" });
      const header = req.headers["authorization"];
      const token = typeof header === "string" && header.startsWith("Bearer ") ? header.slice(7) : undefined;
      const reader = options.readers.find((r) => r.token === token);
      if (!reader) return send(401, { detail: "Not authenticated" });
      if (!reader.rights.includes(MANAGE_MODELS)) return send(403, { detail: { error: "right_required", right: MANAGE_MODELS } });
      const engines = view["engines"] as Record<string, unknown>[];
      const refuse = (canned: Canned): void => send(canned.status, canned.body);
      const named = (n: string): Record<string, unknown> | undefined => engines.find((e) => (e["provider"] as Record<string, unknown>)["name"] === n);
      const canned = settingsAnswer;
      settingsAnswer = undefined;
      if (path === "/v1/admin/models/defaults") {
        // `_model_admin_body(DefaultsInput)`: `{"defaults": {<job>: <engine>}}` and nothing else; then `ModelsConfig`'s own rules.
        let parsed: unknown;
        try {
          parsed = JSON.parse(body);
        } catch {
          parsed = undefined;
        }
        const top = typeof parsed === "object" && parsed !== null && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : undefined;
        const chosen = top?.["defaults"];
        if (!top || Object.keys(top).some((k) => k !== "defaults") || typeof chosen !== "object" || chosen === null || Array.isArray(chosen)) return refuse(refusedBy(422, "defaults: Field required"));
        for (const [role, engine] of Object.entries(chosen as Record<string, unknown>)) {
          if (!ROLES.includes(role) || typeof engine !== "string") return refuse(refusedBy(422, "defaults: Input should be 'extraction', 'vision', 'transcription' or 'embedding'"));
          if (engine === "local") continue;
          const held = named(engine);
          if (!held) return refuse(refusedBy(422, `models.defaults names ${engine} for ${role}, which is not an enabled engine (local, or one of: ${engines.map((e) => (e["provider"] as Record<string, unknown>)["name"]).join(", ")})`));
          if (!(role in ((held["provider"] as Record<string, unknown>)["roles"] as Record<string, unknown>))) return refuse(refusedBy(422, `models.defaults names ${engine} for ${role}, but ${engine} takes no ${role} model`));
        }
        if (canned) return refuse(canned);
        view["defaults"] = chosen;
        // The router's own defaults after the save (`ModelRoutes.default_for`): an engine with no key set, and not signing in by an IAM
        // role, runs the job here; Ask, with no default of its own, follows extraction's (Amendment 16).
        const runs = (engine: unknown): string => {
          const keyed = ["set", "iam_role"].includes(String(typeof engine === "string" ? (named(engine)?.["key_state"] ?? "") : ""));
          return typeof engine === "string" && engine !== "local" && keyed ? engine : "local";
        };
        const saved = chosen as Record<string, unknown>;
        const effective: Record<string, string> = {};
        for (const role of ROLES) effective[role] = runs(saved[role]);
        effective["ask"] = "ask" in saved ? runs(saved["ask"]) : (effective["extraction"] ?? "local");
        view["effective_defaults"] = effective;
        for (const e of engines) e["default_for"] = Object.entries(chosen as Record<string, string>).filter(([, n]) => n === (e["provider"] as Record<string, unknown>)["name"]).map(([r]) => r);
        return send(200, view);
      }
      const name = decodeURIComponent(((limitsPath ?? testPath ?? removePath) as RegExpExecArray)[1] as string);
      if (limitsPath) {
        // `_model_admin_body(LimitsInput)`: `{"limits": EngineLimits}`, each a whole number in its bounds, a budget with its period.
        let parsed: unknown;
        try {
          parsed = JSON.parse(body);
        } catch {
          parsed = undefined;
        }
        const top = typeof parsed === "object" && parsed !== null && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : undefined;
        const limits = top?.["limits"] as Record<string, unknown> | undefined;
        const bounds: Record<string, number> = { requests_per_minute: 1_000_000, tokens_per_minute: 1_000_000_000, budget_tokens: 1_000_000_000_000 };
        if (!top || Object.keys(top).some((k) => k !== "limits") || typeof limits !== "object" || limits === null || Object.keys(limits).some((k) => !(k in bounds) && k !== "budget_period")) return refuse(refusedBy(422, "limits: Field required"));
        for (const [k, most] of Object.entries(bounds)) {
          const v = limits[k];
          if (v !== undefined && v !== null && !(Number.isInteger(v) && (v as number) >= 1 && (v as number) <= most)) return refuse(refusedBy(422, `limits.${k}: Input should be a valid whole number in its bounds`));
        }
        const period = limits["budget_period"];
        if (period !== undefined && period !== null && period !== "day" && period !== "month") return refuse(refusedBy(422, "limits.budget_period: Input should be 'day' or 'month'"));
        if ((limits["budget_tokens"] ?? null) === null !== ((period ?? null) === null)) return refuse(refusedBy(422, "limits: a budget needs both its tokens and its period (day or month)"));
        const held = named(name);
        if (!held) return refuse(refusedBy(404, NO_SUCH_ENGINE));
        if (view["local_only"] === true) return refuse(refusedBy(422, "This deployment's osprey.yaml declares local_only: true, so no engine outside it is asked anything and there is nothing to limit."));
        if (canned) return refuse(canned);
        held["limits"] = limits;
        return send(200, view);
      }
      if (removePath) {
        const held = named(name);
        if (!held) return refuse(refusedBy(404, NO_SUCH_ENGINE));
        const roles = Object.entries(view["defaults"] as Record<string, string>).filter(([, n]) => n === name).map(([r]) => r).sort();
        if (roles.length > 0) return refuse(refusedBy(422, `${name} is the default engine for ${roles.join(", ")}; choose another default first.`));
        if (canned) return refuse(canned);
        engines.splice(engines.indexOf(held), 1);
        return send(200, view);
      }
      // The test: one call to the engine's first model with the key the gateway holds; its answer in fixed words.
      const held = named(name);
      if (!held) return refuse(refusedBy(404, `There is no engine ${name} on this deployment.`));
      if (canned) return refuse(canned);
      const state = held["key_state"];
      if (state !== "set" && state !== "iam_role") {
        const words = state === "lost" ? "The gateway no longer holds this engine's key. Enter it again first." : "This engine has no key on this deployment. Enter one first.";
        return send(200, { engine: name, outcome: "key_refused", ok: false, words });
      }
      return send(200, { engine: name, outcome: "ok", ok: true, words: TEST_CONNECTED });
    }
    const enginePath = ENGINE_PATH.exec(path);
    const checkPath = path === "/v1/admin/models/checks" ? [path] : null;
    const heldPath = CHECK_PATH.exec(path);
    if (enginePath || checkPath || heldPath) {
      const allowed = enginePath ? ["PUT", "DELETE"] : checkPath ? ["POST"] : heldPath?.[2] === "/add" ? ["POST"] : ["DELETE"];
      if (!allowed.includes(req.method ?? "")) return send(405, { detail: "Method Not Allowed" });
      const header = req.headers["authorization"];
      const token = typeof header === "string" && header.startsWith("Bearer ") ? header.slice(7) : undefined;
      const reader = options.readers.find((r) => r.token === token);
      if (!reader) return send(401, { detail: "Not authenticated" });
      if (!reader.rights.includes(MANAGE_MODELS)) return send(403, { detail: { error: "right_required", right: MANAGE_MODELS } });
      const engines = view["engines"] as Record<string, unknown>[];
      const checks = view["checks"] as Record<string, unknown>[];
      const refuse = (canned: Canned): void => send(canned.status, canned.body);
      if (enginePath || checkPath) {
        // `_no_query`, then the body read by hand (`EngineInput` / `EngineCheckInput`, extra fields forbidden).
        const error = enginePath ? "model_admin_refused" : "check_refused";
        if (url.search !== "") return send(422, { detail: { error, detail: KEY_IN_THE_ADDRESS } });
        const parsed = engineBody(body);
        if ("refused" in parsed) return send(422, { detail: parsed.fields ? { error, detail: parsed.refused, fields: parsed.fields } : { error, detail: enginePath ? EDIT_BODY_REFUSED : CHECK_BODY_REFUSED } });
        const { provider, key } = parsed;
        const keyless = provider["auth"] === "iam_role" || (provider["kind"] === "bedrock" && provider["auth"] === undefined);
        if (enginePath) {
          const name = decodeURIComponent(enginePath[1] as string);
          if (provider["name"] !== name) return refuse(refusedBy(422, "An engine's provider name cannot change; add a new one."));
          const held = engines.find((e) => (e["provider"] as Record<string, unknown>)["name"] === name);
          if (!held) return refuse(refusedBy(404, NO_SUCH_ENGINE));
          const before = held["provider"] as Record<string, unknown>;
          if ((before["kind"] ?? "provider") !== (provider["kind"] ?? "provider")) return refuse(refusedBy(422, "An engine's kind cannot change; remove it and add one of the other kind."));
          if (keyless && key !== undefined) return refuse(refusedBy(422, `${name} signs in by the gateway's own IAM role, so no key is kept for it; send none. Nothing was changed.`));
          const moved = (before["api_base"] ?? null) !== (provider["api_base"] ?? null);
          if (moved && !keyless && key === undefined) return refuse(refusedBy(422, movedWithNoKey(String(provider["label"] ?? name))));
          if (key !== undefined && (key.trim() === "" || /\s/u.test(key))) return refuse(refusedBy(422, KEY_HAS_SPACES));
          if (editAnswer) {
            const canned = editAnswer;
            editAnswer = undefined;
            return refuse(canned);
          }
          held["provider"] = { ...before, ...provider, region: before["region"] ?? null };
          if (key !== undefined) {
            held["key_state"] = "set";
            held["key_set_at"] = "2026-11-29T11:00:00Z";
          }
          return send(200, view);
        }
        const name = String(provider["name"]);
        if (engines.some((e) => (e["provider"] as Record<string, unknown>)["name"] === name) || checks.some((c) => c["engine"] === name)) {
          return refuse(refusedBy(422, `An engine named ${name} is already added or being checked; change its key on the engine itself.`));
        }
        if (keyless && key !== undefined) return refuse(refusedBy(422, `${name} signs in by the gateway's own IAM role, so no key is kept for it; send none.`));
        if (!keyless && (key === undefined || key.trim() === "" || /\s/u.test(key))) return refuse(refusedBy(422, "Give the key, with no spaces or line breaks in it; nothing was checked."));
        const roles = Object.entries(provider["roles"] as Record<string, string>);
        if (checkAnswer) {
          const canned = checkAnswer;
          checkAnswer = undefined;
          if ("status" in canned) return refuse(canned);
          return send(200, { engine: name, ok: false, check: null, models: roles.map(([role]) => ({ roles: [role], outcome: canned.outcome, ok: false, words: canned.words })), words: `${canned.words} Nothing was kept: correct it and check again.` });
        }
        checkCount += 1;
        const id = `chk-held-${checkCount}`;
        held.set(id, { provider, keyless });
        checks.push({ id, engine: name, label: String(provider["label"] ?? name), by: "Checker Synthetic", at: "2026-11-29T11:00:00Z", expires_at: "2026-11-29T11:15:00Z" });
        return send(200, {
          engine: name,
          ok: true,
          check: id,
          models: roles.map(([role]) => ({ roles: [role], outcome: "ok", ok: true, words: CHECK_MODEL_OK })),
          words: CHECK_PASSED,
        });
      }
      const id = decodeURIComponent((heldPath as RegExpExecArray)[1] as string);
      const at = checks.findIndex((c) => c["id"] === id);
      if (at === -1) return refuse(refusedBy(404, heldPath?.[2] === "/add" ? NO_SUCH_CHECK_ADD : "There is no check of that name."));
      if (heldPath?.[2] === "/add" && addAnswer) {
        const canned = addAnswer;
        addAnswer = undefined;
        if (canned.status === 410) checks.splice(at, 1);
        return refuse(canned);
      }
      const [check] = checks.splice(at, 1);
      const record = held.get(id);
      held.delete(id);
      if (heldPath?.[2] === "/add" && record) {
        engines.push({
          provider: { label: check?.["label"], api_base: null, privacy_contract: false, contract_reference: null, kind: "provider", auth: "key", region: null, ...record.provider },
          key_state: record.keyless ? "iam_role" : "set",
          key_set_at: record.keyless ? null : "2026-11-29T11:00:00Z",
          key_set_by: record.keyless ? null : "Checker Synthetic",
          default_for: [],
          limits: {},
          not_made: null,
        });
      }
      return send(200, view);
    }
    const reads: Record<string, "view" | "usage" | "history" | "rights"> = { "/v1/admin/models": "view", "/v1/admin/models/usage": "usage", "/v1/admin/models/history": "history", "/v1/me/rights": "rights" };
    const read = reads[path];
    if (!read) return send(404, { detail: "Not Found" });
    if (req.method !== "GET") return send(405, { detail: "Method Not Allowed" });
    const header = req.headers["authorization"];
    const token = typeof header === "string" && header.startsWith("Bearer ") ? header.slice(7) : undefined;
    const reader = options.readers.find((r) => r.token === token);
    if (!reader) return send(401, { detail: "Not authenticated" });
    if (read === "rights") return options.answers?.rights ? send(options.answers.rights.status, options.answers.rights.body) : send(200, { rights: [...reader.rights].sort() });
    if (!reader.rights.includes(MANAGE_MODELS)) return send(403, { detail: { error: "right_required", right: MANAGE_MODELS } });
    const canned = options.answers?.[read];
    if (canned) return send(canned.status, canned.body);
    if (read === "view") return send(200, view);
    if (read === "usage") return send(200, usageBody());
    return send(200, historyBody());
  };
  const server: Server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (chunk: Buffer) => chunks.push(chunk));
    req.on("end", () => {
      const body = Buffer.concat(chunks).toString("utf8");
      calls.push({ method: req.method ?? "", url: req.url ?? "/", headers: req.headers, body });
      answer(req, res, body);
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    calls,
    stop: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}
