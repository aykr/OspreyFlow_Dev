/**
 * A fixture Conduit for Admin › Demo packs (slice AD3w, read-only): a real HTTP server on a free port that RECORDS every call and REFUSES
 * what the real route refuses (rule 15). Synthetic throughout (rule 9): the packs are invented, and a pack marked `real_data` is a
 * synthetic row with the flag set, never a real dataset's name.
 *
 * As `services/api/app.py` does: a path it has not is 404, another method 405; no bearer or an unknown one 401; `GET
 * /v1/admin/demo-packs` behind `administer_system` (403 `right_required`), each pack's `command` built by the Conduit and `loaded_case_id`
 * set only for a case the reader can open; `GET /v1/me/rights` takes the principal alone.
 */
import { createServer } from "node:http";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";

export const ADMINISTER_SYSTEM = "administer_system";

export interface Canned {
  status: number;
  body: unknown;
}
export interface DemoPacksConduit {
  url: string;
  calls: string[];
  stop(): Promise<void>;
}

export function packsBody(): Record<string, unknown>[] {
  return [
    {
      id: "supplier-orders",
      title: "Supplier orders (synthetic)",
      shows: "Orders and deliveries between invented suppliers, for a first look at the canvas.",
      delivery: "seed",
      licence: "CC0-1.0",
      attribution: null,
      case_name: "Supplier orders demo",
      loaded_case_id: "case-supplier-orders",
      command: "ospreyflow demo add supplier-orders",
      source_page: null,
      size_bytes: null,
      real_data: false,
    },
    {
      id: "depot-mail",
      title: "Depot mail (synthetic, flagged as real)",
      shows: "A mailbox of invented depot staff, flagged as real data to show the warning.",
      delivery: "download",
      licence: "Synthetic-Licence-1",
      attribution: "Synthetic Archive",
      case_name: "Depot mail demo",
      loaded_case_id: null,
      command: "ospreyflow demo add depot-mail --file <the downloaded depot-mail-synthetic.tar.gz>",
      source_page: "https://archive.example.test/depot-mail",
      size_bytes: 12_000_000,
      real_data: true,
    },
  ];
}

export async function demoPacksConduit(options: { readers: { token: string; rights: string[] }[]; packs?: Canned }): Promise<DemoPacksConduit> {
  const calls: string[] = [];
  const server: Server = createServer((req, res) => {
    calls.push(`${req.method} ${req.url}`);
    const send = (status: number, json: unknown): void => {
      res.statusCode = status;
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify(json));
    };
    const path = new URL(req.url ?? "/", "http://fixture").pathname;
    if (path !== "/v1/admin/demo-packs" && path !== "/v1/me/rights") return send(404, { detail: "Not Found" });
    if (req.method !== "GET") return send(405, { detail: "Method Not Allowed" });
    const header = req.headers["authorization"];
    const token = typeof header === "string" && header.startsWith("Bearer ") ? header.slice(7) : undefined;
    const reader = options.readers.find((r) => r.token === token);
    if (!reader) return send(401, { detail: "Not authenticated" });
    if (path === "/v1/me/rights") return send(200, { rights: [...reader.rights].sort() });
    if (!reader.rights.includes(ADMINISTER_SYSTEM)) return send(403, { detail: { error: "right_required", right: ADMINISTER_SYSTEM } });
    if (options.packs) return send(options.packs.status, options.packs.body);
    return send(200, packsBody());
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    calls,
    stop: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}
