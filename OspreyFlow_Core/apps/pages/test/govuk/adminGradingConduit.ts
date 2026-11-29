/**
 * A fixture Conduit for Admin › Grading scheme (slice AD3u, read-only): a real HTTP server on a free port that RECORDS every call and
 * REFUSES what the real routes refuse (rule 15). Synthetic throughout (rule 9).
 *
 * As `services/api/app.py` does: a path it has not is 404 and another method 405; no bearer or an unknown one 401. `GET
 * /v1/grading-scheme` takes `PrincipalDep` and **no right** (`get_grading_scheme_route`: "the deployment's own reference settings"), so
 * any signed-in person gets the scheme; `GET /v1/me/rights` takes the principal alone.
 */
import { createServer } from "node:http";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";

export const ADMINISTER_SYSTEM = "administer_system";

export interface Canned {
  status: number;
  body: unknown;
}
export interface GradingConduit {
  url: string;
  calls: string[];
  stop(): Promise<void>;
}

export function schemeBody(over: Partial<Record<string, unknown>> = {}): Record<string, unknown> {
  // The order is the scheme's own; it is drawn as sent, never sorted (grades out of alphabetical order on purpose).
  return { scheme: "5x5x5", source: ["A", "B", "C", "D", "E"], intelligence: ["1", "2", "3", "4", "5"], handling: ["P", "C", "H", "M", "L"], ...over };
}

export async function gradingConduit(options: { readers: { token: string; rights: string[] }[]; scheme?: Canned }): Promise<GradingConduit> {
  const calls: string[] = [];
  const server: Server = createServer((req, res) => {
    calls.push(`${req.method} ${req.url}`);
    const send = (status: number, json: unknown): void => {
      res.statusCode = status;
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify(json));
    };
    const path = new URL(req.url ?? "/", "http://fixture").pathname;
    if (path !== "/v1/grading-scheme" && path !== "/v1/me/rights") return send(404, { detail: "Not Found" });
    if (req.method !== "GET") return send(405, { detail: "Method Not Allowed" });
    const header = req.headers["authorization"];
    const token = typeof header === "string" && header.startsWith("Bearer ") ? header.slice(7) : undefined;
    const reader = options.readers.find((r) => r.token === token);
    if (!reader) return send(401, { detail: "Not authenticated" });
    if (path === "/v1/me/rights") return send(200, { rights: [...reader.rights].sort() });
    if (options.scheme) return send(options.scheme.status, options.scheme.body);
    return send(200, schemeBody());
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    calls,
    stop: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}
