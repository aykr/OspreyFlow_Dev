/**
 * A fixture Conduit for `GET /v1/handling-scheme` (slice F2): the read the protective marking strip will rest on (SB2). A real HTTP
 * server on a free port that RECORDS every call and REFUSES what the real route refuses (CLAUDE.md rule 15: a fixture that only grants
 * proves the page agrees with our hopes). Synthetic throughout (rule 9).
 *
 * The real route (`services/api/app.py`, `get_handling_scheme_route`) takes `PrincipalDep` and no right, so:
 *  - a path it has not is 404 `{"detail": "Not Found"}` and another method is 405 `{"detail": "Method Not Allowed"}`, for anyone;
 *  - no `Authorization: Bearer`, or a bearer it does not know, is 401 `{"detail": "Not authenticated"}`;
 *  - any signed-in principal gets the scheme (`HandlingScheme`, `packages/ontology/handling.py`), whose `classification` is the
 *    deployment's order, lowest first.
 */
import { createServer } from "node:http";
import type { IncomingMessage, Server, ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";

export const SYNTHETIC_ORDER = ["OFFICIAL", "OFFICIAL-SENSITIVE", "SECRET"] as const;

export interface HandlingSchemeConduit {
  url: string;
  calls: { method: string; url: string; authorization: string | undefined }[];
  stop(): Promise<void>;
}

export async function handlingSchemeConduit(options: { tokens: string[]; order?: readonly string[] }): Promise<HandlingSchemeConduit> {
  const calls: HandlingSchemeConduit["calls"] = [];
  const send = (res: ServerResponse, status: number, body: unknown): void => {
    res.writeHead(status, { "content-type": "application/json" });
    res.end(JSON.stringify(body));
  };
  const server: Server = createServer((req: IncomingMessage, res: ServerResponse) => {
    calls.push({ method: req.method ?? "", url: req.url ?? "", authorization: req.headers.authorization });
    const path = new URL(req.url ?? "/", "http://fixture").pathname;
    if (path !== "/v1/handling-scheme") return send(res, 404, { detail: "Not Found" });
    if (req.method !== "GET") return send(res, 405, { detail: "Method Not Allowed" });
    const auth = req.headers.authorization ?? "";
    const token = auth.startsWith("Bearer ") ? auth.slice("Bearer ".length) : "";
    if (!options.tokens.includes(token)) return send(res, 401, { detail: "Not authenticated" });
    send(res, 200, {
      name: "synthetic-scheme",
      classification: [...(options.order ?? SYNTHETIC_ORDER)],
      handling_codes: {},
      action_codes: {},
      sanitisation_codes: {},
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = (server.address() as AddressInfo).port;
  return {
    url: `http://127.0.0.1:${port}`,
    calls,
    stop: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}
