/**
 * A fixture Conduit for Admin › Themes (slice AD4b): a real HTTP server on a free port that RECORDS every call and REFUSES what the real
 * routes refuse (rule 15). Synthetic throughout (rule 9).
 *
 * As `services/api/app.py` and `services/api/appearance_admin.py` / `appearance_logo.py` do (slices AD4a1 and AD4a2):
 *  - `GET /v1/appearance` and `GET /v1/appearance/logo` answer anyone, with no bearer or any bearer (no principal);
 *  - `PUT /v1/appearance`, `PUT` and `DELETE /v1/appearance/logo`: no bearer or an unknown one 401; without `administer_system` 403
 *    `right_required`, before the body is judged;
 *  - `PUT /v1/appearance`: a body that is not a JSON object 422; `brand` or `govuk_identity` 422 `appearance_refused` naming the field in
 *    the identity's words, before any other key is judged; any other key not a Themes key 422 in its words; a phase not of the four, a
 *    banner over 200 characters, blank or of two lines, an empty name 422 in the field's words; else the file replaced whole;
 *  - `PUT /v1/appearance/logo`: a type not `image/png` or `image/svg+xml` 422; over 256 KB 413; **any other refusal is the real check's,
 *    read from the shared table** (`OspreyFlow_Build/tests/fixtures/appearance_logos/answers.json`, held to `checked_logo` itself by
 *    `test_govuk_admin_themes_scenario.py`): a file of that folder is answered as the table says, and bytes in no row are refused, never
 *    accepted (a fixture that accepted what the real route refuses would hide the fault);
 *  - `DELETE /v1/appearance/logo` with no logo: 404 in words;
 *  - `GET /v1/me/rights` takes the principal alone;
 *  - the logo is answered with the real route's headers (`get_appearance_logo_route`): its type, `nosniff`, `LOGO_POLICY`, `no-cache` and
 *    its digest as `ETag`; the public read with `Cache-Control: no-cache` (slice AD4c, which carries them through the page service);
 *  - **a forced answer** (`answers`, kept on the returned fixture so a test can change it between renders) is taken for the two public
 *    reads too, before the real shape: a hand-edited file's body, a 5xx, or `status: 0`, the connection dropped with no answer (an
 *    unreachable Conduit, slice AD4c).
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import type { IncomingHttpHeaders, Server } from "node:http";
import type { AddressInfo } from "node:net";
import { fileURLToPath } from "node:url";

export const ADMINISTER_SYSTEM = "administer_system";
export const LOGOS = fileURLToPath(new URL("../../../../../OspreyFlow_Build/tests/fixtures/appearance_logos/", import.meta.url));
export const IDENTITY_WORDS = "The brand and the GOV.UK identity are set when the deployment is set up, not here.";
export const BANNER_WORDS = "appearance.banner_text must be one line of at most 200 characters";
export const NOT_A_KIND = "The logo must be a PNG (image/png) or an SVG (image/svg+xml).";
const MAX_LOGO_BYTES = 256 * 1024;
/** `services/api/app.py`'s `LOGO_POLICY`, which `test_govuk_frame_appearance_scenario.py` holds to the real route's text. */
export const LOGO_POLICY = "default-src 'none'; style-src 'unsafe-inline'; sandbox";
const THEMES_KEYS = ["service_name", "organisation", "phase", "banner_text"] as const;
const PHASES = ["alpha", "beta", "live", "none"];

interface Answer {
  type: string;
  status: number;
  words?: string;
  sha256?: string;
}
/** The shared table: each file's name, the type it is sent as, and the real check's answer. */
export const ANSWERS: Record<string, Answer> = JSON.parse(readFileSync(LOGOS + "answers.json", "utf8")) as Record<string, Answer>;
export const logoFile = (name: string): Buffer => readFileSync(LOGOS + name);
const BY_DIGEST = new Map(Object.entries(ANSWERS).map(([name, a]) => [createHash("sha256").update(logoFile(name)).digest("hex"), a]));

export interface Reader {
  token: string;
  rights: string[];
}
export interface Call {
  method: string;
  url: string;
  headers: IncomingHttpHeaders;
  body: Buffer;
}
export interface Canned {
  status: number;
  body: unknown;
  /** Headers of the public reads' forced answer (slice AD4c: a policy the page service must not carry on another path). */
  headers?: Record<string, string>;
}
export interface Appearance {
  brand: "ospreyflow" | "govuk";
  govuk_identity: boolean;
  service_name: string | null;
  organisation: string | null;
  phase: string;
  banner_text?: string | null;
}
export interface ThemesConduitOptions {
  readers: Reader[];
  appearance?: Partial<Appearance>;
  logo?: { data: Buffer; type: string };
  /** A route's answer forced, by its key (e.g. `PUT /v1/appearance`), whatever the person's rights: the Conduit's own decision. */
  answers?: Record<string, Canned>;
}
export interface ThemesConduit {
  url: string;
  calls: Call[];
  /** The forced answers, by route key: the options' own record, which a test may change between renders. */
  answers: Record<string, Canned>;
  state: { appearance: Appearance; logo?: { data: Buffer; type: string; sha256: string } };
  stop(): Promise<void>;
}

const refusal = (detail: Record<string, unknown>): { detail: Record<string, unknown> } => ({ detail });

function themesRefusal(body: unknown): { status: number; body: unknown } | undefined {
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return { status: 422, body: refusal({ error: "appearance_refused", detail: "The appearance must be sent as the whole set of Themes settings." }) };
  }
  const sent = body as Record<string, unknown>;
  for (const key of ["brand", "govuk_identity"]) {
    if (key in sent) return { status: 422, body: refusal({ error: "appearance_refused", field: key, detail: IDENTITY_WORDS }) };
  }
  for (const key of Object.keys(sent)) {
    if (!(THEMES_KEYS as readonly string[]).includes(key)) {
      return { status: 422, body: refusal({ error: "appearance_refused", field: key, detail: `${key} is not a Themes setting.` }) };
    }
  }
  for (const key of ["service_name", "organisation"]) {
    const value = sent[key];
    if (value !== undefined && value !== null && typeof value !== "string") return { status: 422, body: refusal({ error: "appearance_refused", field: key, detail: `${key} must be text` }) };
    if (value === "") return { status: 422, body: refusal({ error: "appearance_refused", field: key, detail: `${key} must be at least 1 character` }) };
  }
  if (sent["phase"] !== undefined && !PHASES.includes(String(sent["phase"]))) {
    return { status: 422, body: refusal({ error: "appearance_refused", field: "phase", detail: "the phase must be alpha, beta, live or none" }) };
  }
  const banner = sent["banner_text"];
  if (banner !== undefined && banner !== null && (typeof banner !== "string" || banner.trim() === "" || banner.length > 200 || /[\r\n]/.test(banner))) {
    return { status: 422, body: refusal({ error: "appearance_refused", field: "banner_text", detail: BANNER_WORDS }) };
  }
  return undefined;
}

function logoRefusal(data: Buffer, type: string | undefined): { status: number; body: unknown } | { sha256: string } {
  const media = (type ?? "").split(";")[0]?.trim().toLowerCase() ?? "";
  if (data.length > MAX_LOGO_BYTES) return { status: 413, body: refusal({ error: "appearance_logo_refused", detail: "The logo is larger than 256 KB." }) };
  if (media !== "image/png" && media !== "image/svg+xml") return { status: 422, body: refusal({ error: "appearance_logo_refused", detail: NOT_A_KIND }) };
  const sha256 = createHash("sha256").update(data).digest("hex");
  const row = BY_DIGEST.get(sha256);
  if (row === undefined || row.type !== media) {
    // Bytes the table does not hold: refused, never accepted (the real check was not asked about them).
    return { status: 422, body: refusal({ error: "appearance_logo_refused", detail: "fixture: these bytes are not one of the shared files" }) };
  }
  if (row.status !== 200) return { status: row.status, body: refusal({ error: "appearance_logo_refused", detail: row.words }) };
  return { sha256 };
}

export async function themesConduit(options: ThemesConduitOptions): Promise<ThemesConduit> {
  const calls: Call[] = [];
  const state: ThemesConduit["state"] = {
    appearance: { brand: "govuk", govuk_identity: false, service_name: "Supplier deliveries", organisation: "A UK government department", phase: "beta", ...options.appearance },
  };
  if (options.logo) state.logo = { ...options.logo, sha256: createHash("sha256").update(options.logo.data).digest("hex") };
  const told = (): Record<string, unknown> => {
    const a: Record<string, unknown> = { ...state.appearance };
    if (a["banner_text"] === null || a["banner_text"] === undefined) delete a["banner_text"];
    if (state.logo) a["logo"] = { address: "/v1/appearance/logo", sha256: state.logo.sha256 };
    return a;
  };
  const readers = new Map(options.readers.map((r) => [r.token, r]));
  const answers: Record<string, Canned> = options.answers ?? {};
  const server: Server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (c: Buffer) => chunks.push(c));
    req.on("end", () => {
      const body = Buffer.concat(chunks);
      const method = req.method ?? "GET";
      const path = (req.url ?? "/").split("?")[0] ?? "/";
      calls.push({ method, url: req.url ?? "/", headers: req.headers, body });
      const send = (status: number, payload: unknown, headers: Record<string, string> = {}): void => {
        res.writeHead(status, { "Content-Type": "application/json", ...headers });
        res.end(JSON.stringify(payload));
      };
      const key = `${method} ${path}`;
      const canned = answers[key];
      const isPublic = key === "GET /v1/appearance" || key === "GET /v1/appearance/logo";
      if (isPublic && canned?.status === 0) return void req.socket.destroy();
      if (isPublic && canned) return send(canned.status, canned.body, { "Cache-Control": "no-cache", ...(canned.headers ?? {}) });
      const auth = req.headers["authorization"];
      const reader = typeof auth === "string" && auth.startsWith("Bearer ") ? readers.get(auth.slice(7)) : undefined;
      if (key === "GET /v1/appearance") return send(200, told(), { "Cache-Control": "no-cache" });
      if (key === "GET /v1/appearance/logo") {
        if (!state.logo) return send(404, { detail: "There is no logo." }, { "Cache-Control": "no-cache" });
        res.writeHead(200, {
          "Content-Type": state.logo.type,
          "X-Content-Type-Options": "nosniff",
          "Content-Security-Policy": LOGO_POLICY,
          "Cache-Control": "no-cache",
          ETag: `"${state.logo.sha256}"`,
        });
        return void res.end(state.logo.data);
      }
      const known = ["GET /v1/me/rights", "PUT /v1/appearance", "PUT /v1/appearance/logo", "DELETE /v1/appearance/logo"];
      if (!known.includes(key)) return send(404, { detail: "Not Found" });
      if (reader === undefined) return send(401, { detail: "the token is not valid" });
      if (key === "GET /v1/me/rights") return canned ? send(canned.status, canned.body) : send(200, { rights: reader.rights });
      if (!reader.rights.includes(ADMINISTER_SYSTEM)) return send(403, refusal({ error: "right_required", right: ADMINISTER_SYSTEM }));
      if (canned) return send(canned.status, canned.body);
      if (key === "PUT /v1/appearance") {
        let parsed: unknown;
        try {
          parsed = JSON.parse(body.toString("utf8"));
        } catch {
          parsed = undefined;
        }
        const no = themesRefusal(parsed);
        if (no) return send(no.status, no.body);
        const sent = parsed as Record<string, unknown>;
        state.appearance = {
          brand: state.appearance.brand,
          govuk_identity: state.appearance.govuk_identity,
          service_name: (sent["service_name"] as string | null | undefined) ?? null,
          organisation: (sent["organisation"] as string | null | undefined) ?? null,
          phase: (sent["phase"] as string | undefined) ?? "none",
          banner_text: (sent["banner_text"] as string | null | undefined) ?? null,
        };
        return send(200, told());
      }
      if (key === "PUT /v1/appearance/logo") {
        const judged = logoRefusal(body, req.headers["content-type"]);
        if ("status" in judged) return send(judged.status, judged.body);
        state.logo = { data: body, type: (req.headers["content-type"] ?? "").split(";")[0] ?? "", sha256: judged.sha256 };
        return send(200, told());
      }
      if (!state.logo) return send(404, refusal({ error: "appearance_logo_refused", detail: "There is no logo to remove." }));
      delete state.logo;
      return send(200, told());
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${port}`,
    calls,
    answers,
    state,
    stop: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}
