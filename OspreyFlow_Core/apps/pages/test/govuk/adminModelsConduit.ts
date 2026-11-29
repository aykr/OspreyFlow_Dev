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
}
export interface ModelsConduit {
  url: string;
  calls: Call[];
  stop(): Promise<void>;
}

const engine = (name: string, label: string, key_state: string, over: Record<string, unknown> = {}): Record<string, unknown> => ({
  provider: { name, label, roles: { extraction: `${name}-model-synthetic` }, api_base: null, privacy_contract: name !== "pr-bedrock", contract_reference: name === "pr-alpha" ? "DPA-0000-synthetic" : null },
  key_state,
  key_set_at: key_state === "set" ? "2026-11-20T09:00:00Z" : null,
  key_set_by: key_state === "set" ? "Keyholder Synthetic" : null,
  default_for: name === "pr-alpha" ? ["extraction"] : [],
  limits: name === "pr-alpha" ? { requests_per_minute: 60, tokens_per_minute: null, budget_tokens: 2000000, budget_period: "month" } : {},
  not_made: null,
  ...over,
});

export function viewBody(over: Partial<Record<string, unknown>> = {}): Record<string, unknown> {
  return {
    engines: [engine("pr-alpha", "Provider Alpha", "set"), engine("pr-beta", "Provider Beta", "none"), engine("pr-gamma", "Provider Gamma", "lost"), engine("pr-bedrock", "Bedrock London", "iam_role")],
    defaults: { extraction: "pr-alpha" },
    local_models: { extraction: "local-extractor-synthetic", vision: null, transcription: "local-transcriber-synthetic", embedding: "local-embedder-synthetic" },
    local_only: false,
    sendable_handling_codes: ["OPEN"],
    source: "models file",
    engine_kinds: ["provider", "gateway", "bedrock"],
    extraction_engine: "deep_read",
    providers: [],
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

export async function modelsConduit(options: ModelsConduitOptions): Promise<ModelsConduit> {
  const calls: Call[] = [];
  // The view the fixture serves, changed by its own key writes, so that the next read sees what a write did.
  const view = structuredClone(options.view ?? viewBody());
  let keyAnswer = options.keyAnswer;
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
