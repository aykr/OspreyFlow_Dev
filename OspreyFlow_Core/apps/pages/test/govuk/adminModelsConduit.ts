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
 */
import { createServer } from "node:http";
import type { IncomingHttpHeaders, Server } from "node:http";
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
}
export interface Canned {
  status: number;
  body: unknown;
}
export interface ModelsConduitOptions {
  readers: Reader[];
  view?: Record<string, unknown>;
  answers?: Partial<Record<"view" | "usage" | "history" | "rights", Canned>>;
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

export async function modelsConduit(options: ModelsConduitOptions): Promise<ModelsConduit> {
  const calls: Call[] = [];
  const server: Server = createServer((req, res) => {
    calls.push({ method: req.method ?? "", url: req.url ?? "/", headers: req.headers });
    const send = (status: number, json: unknown): void => {
      res.statusCode = status;
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify(json));
    };
    const path = new URL(req.url ?? "/", "http://fixture").pathname;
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
    if (read === "view") return send(200, options.view ?? viewBody());
    if (read === "usage") return send(200, usageBody());
    return send(200, historyBody());
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    calls,
    stop: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}
