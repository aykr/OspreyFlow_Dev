/**
 * A saved view's *First seen* table (slice GG3i; scenario GV38 to GV41; the owner's P1 (a)): with scripts off there is no playback, and
 * this table, the items in the order they were first seen, takes the place of the graph under the existing `scripts-off-drawn-canvas`
 * line. The real page service for the GOV.UK tree and the saved view's fixture Conduit, which records every call and answers the
 * first-seen read as the route does: the case's gate, then the items named that the reader may see. Synthetic throughout (rule 9).
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - the case's whole read, items outside the view listed, the order not first seen's, the undated not last      -> GV38
 *  - the read made as anyone but the person, an item the reader cannot see named or asked                         -> GV39
 *  - a failed read drawn as a table, or failing the page                                                           -> GV40
 *  - an item's id in the table; a parity line written                                                              -> GV41
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { afterEach, describe, expect, it } from "vitest";

import { createApp } from "../../server/app.js";
import { PAGES } from "../../server/pageList.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import { FIRST_SEEN_WORDS } from "../../server/views/firstSeenWords.js";
import { testClock } from "../support/clock.js";
import { cookieFrom, request } from "../support/http.js";
import { noSessionEvents } from "../support/noSessionEvents.js";
import { generateSecret } from "../support/secret.js";
import { bearer, textOf } from "../support/studioWorld.js";
import { savedViewConduit } from "./savedViewConduit.js";
import type { Item, Reader, SavedViewConduit, SavedViewConduitOptions } from "./savedViewConduit.js";

const PAGES_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const CASE = "c-depot";
const UNIT = "depot-unit";
const VIEW = "v-orders";
const ITEMS: Item[] = [
  { id: "fs-supplier", type: "Supplier", properties: { name: "Northgate Supplies" }, marking: "OFFICIAL" },
  { id: "fs-order", type: "Order", properties: { name: "Order 4471" }, marking: "OFFICIAL" },
  { id: "fs-courier", type: "Person", properties: { family_name: "Hale", given_names: "Rowan" }, marking: "OFFICIAL-SENSITIVE" },
  { id: "fs-depot", type: "Depot", properties: { name: "East depot" }, marking: "OFFICIAL" },
  { id: "fs-elsewhere", type: "Order", properties: { name: "Order outside the view" }, marking: "OFFICIAL" },
];
// The order on the 10th, the supplier on the 3rd, the courier on the 1st; the depot never; an item outside the view on the 2nd.
const FIRST_SEEN = { "fs-supplier": "2026-03-03T08:00:00Z", "fs-order": "2026-03-10T12:00:00Z", "fs-courier": "2026-03-01T09:00:00Z", "fs-elsewhere": "2026-03-02T09:00:00Z" };

const conduits: SavedViewConduit[] = [];
afterEach(async () => {
  while (conduits.length > 0) await conduits.pop()?.stop();
});

async function world(clearance: Reader["clearance"] = "OFFICIAL-SENSITIVE", over: Partial<SavedViewConduitOptions> = {}) {
  const reader: Reader = { token: bearer(), id: "acct-alex", unit: UNIT, cases: [CASE], clearance };
  const conduit = await savedViewConduit({
    readers: [reader],
    cases: [{ id: CASE, owning_unit: UNIT }],
    views: [{ id: VIEW, case_id: CASE, name: "Orders on the depot", created_by: "acct-alex", created_at: "2026-11-10T09:30:00Z", shared: false, items: ["fs-order", "fs-supplier", "fs-courier", "fs-depot"], layout: {} }],
    items: ITEMS,
    links: [],
    firstSeen: FIRST_SEEN,
    ...over,
  });
  conduits.push(conduit);
  const app = createApp({
    store: new MemorySessionStore({ clock: testClock() }),
    identityProvider: { signIn: async () => ({ subject: "sub-alex", displayName: "Alex Example", accessToken: reader.token, refreshToken: "not-used", idpSessionExpiresAt: Date.now() + 3_600_000 }) } as never,
    sessionSecret: generateSecret(48),
    pages: PAGES,
    tree: "govuk",
    sessionEvents: noSessionEvents,
    forward: { conduitUrl: conduit.url, bodyMaxBytes: 1024, uploadMaxBytes: 1024, upstreamTimeoutSeconds: 2 },
  });
  const cookie = cookieFrom(await request(app).get("/session/sign-in"));
  conduit.calls.splice(0);
  const page = await request(app).get(`/cases/views?case=${CASE}&view=${VIEW}`).set("Cookie", cookie);
  return { conduit, reader, page };
}

const section = (html: string): string => /<section aria-labelledby="first-seen-heading">([\s\S]*?)<\/section>/.exec(html)?.[1] ?? "";
const rows = (html: string): string[][] =>
  [...section(html).matchAll(/<tr><th scope="row">([^<]*)<\/th><td>([^<]*)<\/td><td>([^<]*)<\/td><\/tr>/g)].map((m) => [m[1] as string, m[2] as string, m[3] as string]);
const reads = (c: SavedViewConduit) => c.calls.filter((call) => call.url === "/v1/analytics/first-seen");

describe("a saved view's First seen table (GG3i)", () => {
  it("GV38: one read of the view's own items; the items first seen earliest first, with their dates; the undated last", async () => {
    const { conduit, page } = await world();
    expect(page.status).toBe(200);
    expect(reads(conduit)).toHaveLength(1);
    expect(JSON.parse(reads(conduit)[0]?.body ?? "{}")).toEqual({ filter: { investigation_scope: CASE, node_ids: ["fs-order", "fs-supplier", "fs-courier", "fs-depot"] } });
    expect(rows(page.text)).toEqual([
      ["Hale, Rowan", "Person", "1 March 2026"],
      ["Northgate Supplies", "Supplier", "3 March 2026"],
      ["Order 4471", "Order", "10 March 2026"],
      ["East depot", "Depot", FIRST_SEEN_WORDS.none],
    ]);
    expect(section(page.text)).not.toContain("Order outside the view");
  });

  it("GV39: the read is the person's; an item the reader can no longer see is in neither the read nor the table", async () => {
    const { conduit, reader, page } = await world("OFFICIAL");
    expect(reads(conduit).map((c) => c.headers["authorization"])).toEqual([`Bearer ${reader.token}`]);
    expect(JSON.parse(reads(conduit)[0]?.body ?? "{}").filter.node_ids).toEqual(["fs-order", "fs-supplier", "fs-depot"]);
    expect(rows(page.text).map((r) => r[0])).toEqual(["Northgate Supplies", "Order 4471", "East depot"]);
    expect(page.text).not.toContain("Hale");
  });

  it("GV40: a read refused or failing is said under the heading; the view's own tables stand", async () => {
    for (const [answer, said] of [[{ status: 403, body: { detail: { error: "right_required", right: "investigate" } } }, FIRST_SEEN_WORDS.refused], [{ status: 500, body: {} }, FIRST_SEEN_WORDS.failed]] as const) {
      const { page } = await world("OFFICIAL-SENSITIVE", { firstSeenAnswer: answer });
      expect(page.status).toBe(200);
      expect(textOf(section(page.text))).toContain(said);
      expect(rows(page.text)).toEqual([]);
      expect(page.text).toContain('data-matrix="entities"');
    }
  });

  it("GV41: no item's id is in the table, and no parity line is written for it (the owner's P1 (a))", async () => {
    const { page } = await world();
    for (const item of ITEMS) expect(section(page.text)).not.toContain(item.id);
    const parity = readFileSync(join(PAGES_DIR, "PARITY_EXCEPTIONS.yaml"), "utf8");
    expect(parity).toContain("scripts-off-drawn-canvas");
    expect(parity).not.toContain("scripts-off-playback");
  });
});
