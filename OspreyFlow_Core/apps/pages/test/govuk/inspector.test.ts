/**
 * The inspector on the GOV.UK live graph page (slice GG3d1; scenario IN of `spec/08_ACCEPTANCE_SCENARIOS.md`, written first;
 * `tests/glass_trees/test_govuk_inspector_scenario.py` holds the scenario and this file in step).
 *
 * Two halves. **The shared view model** (`packages/glass-shared/src/inspector/inspectorView.ts`), which the module and the server both
 * draw, run here over the routes' own shapes. **The server half**: the real service for the GOV.UK tree, the real page list, against
 * the cases page's fixture Conduit (the case's gate, its views) with the inspector's four reads answered in front of it by
 * `inspectorConduit.ts`, which refuses as the real routes refuse (case IN15). The module in a browser is `live-inspector.spec.ts`'s;
 * the keyboard's, `keyboard/inspector.spec.ts`'s. Synthetic throughout (rule 9): suppliers, orders and deliveries.
 */
import { createServer, request as forward } from "node:http";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";

import type { Express } from "express";
import { afterEach, describe, expect, it } from "vitest";

import {
  CONTACTS_MAX,
  INSPECTOR_WORDS,
  inspectionText,
  inspectorAnswerOf,
  linkEventsOf,
  linkHistoryOf,
  linkInspection,
  linkNotesOf,
  nodeInspection,
  sharedContactsOf,
} from "@ospreyflow/glass-shared";
import type * as Real from "@ospreyflow/glass-shared";

import { createApp } from "../../server/app.js";
import { PAGES } from "../../server/pageList.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import type * as Stub from "../../server/types/glassShared.js";
import { NOT_FOUND } from "../../server/views/notFoundWords.js";
import { contactsUrl, eventsUrl } from "../../modules/graph/liveInspector.js";
import { testClock } from "../support/clock.js";
import { cookieFrom, request } from "../support/http.js";
import { noSessionEvents } from "../support/noSessionEvents.js";
import { generateSecret } from "../support/secret.js";
import { bearer, providerFor, textOf } from "../support/studioWorld.js";
import { byRole, casesConduit } from "./casesConduit.js";
import type { Case, CasesConduit, Reader } from "./casesConduit.js";
import { LINK_NOT_FOUND, RIGHT_REQUIRED, changeOf, contactOf, eventOf, inspectorFixture, noteOf } from "./inspectorConduit.js";
import type { InspectorReader, InspectorWorld, Recorded } from "./inspectorConduit.js";

// The compiled service is checked against `server/types/glassShared.d.ts`; this holds each declaration the inspector's server half uses
// to the package's own type (as `pack-trends.test.ts` does for its page's), so a shape the package changes fails `npm run typecheck`.
type Conforms<R, S> = R extends S ? true : never;
export const STUB_CONFORMS_TO_THE_PACKAGE: [
  Conforms<typeof Real.inspectorAnswerOf, typeof Stub.inspectorAnswerOf>,
  Conforms<typeof Real.linkHistoryOf, typeof Stub.linkHistoryOf>,
  Conforms<typeof Real.linkEventsOf, typeof Stub.linkEventsOf>,
  Conforms<typeof Real.linkNotesOf, typeof Stub.linkNotesOf>,
  Conforms<typeof Real.sharedContactsOf, typeof Stub.sharedContactsOf>,
  Conforms<typeof Real.eventsNounOfPage, typeof Stub.eventsNounOfPage>,
  Conforms<ReturnType<typeof Real.linkInspection>, Stub.InspectorView>,
  Conforms<Stub.InspectorView, ReturnType<typeof Real.linkInspection>>,
  Conforms<Parameters<typeof Stub.linkInspection>[0], Parameters<typeof Real.linkInspection>[0]>,
  Conforms<Parameters<typeof Stub.nodeInspection>[0], Parameters<typeof Real.nodeInspection>[0]>,
  // G4 GRAPH (d): the Matrix's Source words, shared with the Inspector's Provenance part.
  Conforms<typeof Real.provenancePlain, typeof Stub.provenancePlain>,
] = [true, true, true, true, true, true, true, true, true, true, true];

const CASE = "c-depot";
const UNIT = "depot-unit";
const PATH = `/cases/graph?case=${CASE}`;
const CASES: Case[] = [{ id: CASE, name: "Depot deliveries", created_at: "2026-10-02T09:05:00Z", created_by: "acct-reader", owning_unit: UNIT, domains: [], datasets: [], brief: { priority: "", requirements: [] } }] as Case[];

/** Three changes, newest first as the route sends them; `changed_by` an account id never drawn. */
const THREE = [
  changeOf(3, "The order was re-dated", { interval: { valid_from: "2026-01-01T00:00:00Z", valid_to: null } }, { interval: { valid_from: "2026-02-01T00:00:00Z", valid_to: null } }, "2026-03-03T10:00:00Z"),
  changeOf(2, "Quantity corrected", { properties: { quantity: 4 } }, { properties: { quantity: 40 } }, "2026-03-02T10:00:00Z"),
  changeOf(1, "Supplier confirmed it", { type: "KNOWS" }, { type: "SUPPLIES" }, "2026-03-01T10:00:00Z"),
];
const NOTES = [
  noteOf("note-1", "Delivery came late twice.", true, "Alex Example"),
  noteOf("note-2", "Checked against the depot's own log.", false, "Dana Colleague", "2026-03-11T08:00:00Z"),
  noteOf("note-3", "Same driver both times.", false, null),
];
const contactsList = (count: number) => Array.from({ length: count }, (_, i) => contactOf(i, 30 - Math.min(i, 28)));

/** Alex (cleared) and Casey (cleared lower): each reader's own world, as the adapter would filter it. */
const WORLD: InspectorWorld = {
  links: [
    { "link-h": { history: THREE, events: 312, notes: NOTES }, "link-t": { history: [THREE[0] as never], truncated: true, events: 0, notes: [] } },
    { "link-h": { history: [], events: 2, notes: [] } },
  ],
  contacts: [{ "n-supplier": { OWNS: contactsList(12), SEEN_AT: contactsList(120) } }, { "n-supplier": { OWNS: contactsList(1) } }],
};

interface World {
  app: Express;
  cookie: string;
  calls: Recorded[];
  conduit: CasesConduit;
  token: string;
}

const servers: Server[] = [];
const conduits: CasesConduit[] = [];
afterEach(async () => {
  while (servers.length > 0) {
    const s = servers.pop() as Server;
    await new Promise<void>((resolve) => {
      s.close(() => resolve());
      s.closeAllConnections();
    });
  }
  while (conduits.length > 0) await conduits.pop()?.stop();
});

/** The service, signed in as one reader; `readers` are every reader of the shared fixtures (the second world reuses the first's). */
async function worlds(options: { readers?: (Omit<Partial<InspectorReader>, "level"> & { level?: InspectorReader["level"] | null })[]; world?: InspectorWorld } = {}): Promise<World[]> {
  const specs = options.readers ?? [{ level: "viewer" }];
  const tokens = specs.map(() => bearer());
  const readers: InspectorReader[] = specs.map((s, i) => ({ token: tokens[i] as string, ...(s.level === null ? {} : { level: s.level ?? "viewer" }), rights: s.rights ?? ["investigate"] }));
  const caseReaders: Reader[] = readers.map((r) => ({ token: r.token, unit: UNIT, rights: r.rights ?? ["investigate"], levels: (r.level ? { [CASE]: r.level } : {}) as Reader["levels"] }));
  const conduit = await casesConduit(byRole({ readers: caseReaders, cases: CASES, views: [] }));
  conduits.push(conduit);
  const fixture = inspectorFixture({ caseId: CASE, readers, world: options.world ?? WORLD });
  const front = createServer((req, res) => {
    if (fixture.handle(req, res)) return;
    const target = new URL(conduit.url);
    const onward = forward({ host: target.hostname, port: target.port, path: req.url, method: req.method, headers: req.headers }, (answer) => {
      res.writeHead(answer.statusCode ?? 502, answer.headers);
      answer.pipe(res);
    });
    req.pipe(onward);
  });
  await new Promise<void>((resolve) => front.listen(0, "127.0.0.1", resolve));
  servers.push(front);
  const url = `http://127.0.0.1:${(front.address() as AddressInfo).port}`;
  const out: World[] = [];
  for (const token of tokens) {
    const app = createApp({
      store: new MemorySessionStore({ clock: testClock() }),
      identityProvider: providerFor(token),
      sessionSecret: generateSecret(48),
      pages: PAGES,
      tree: "govuk",
      sessionEvents: noSessionEvents,
      forward: { conduitUrl: url, bodyMaxBytes: 1024, uploadMaxBytes: 1024, upstreamTimeoutSeconds: 2 },
      assets: { dir: "", manifest: {} },
    });
    const cookie = cookieFrom(await request(app).get("/session/sign-in"));
    out.push({ app, cookie, calls: fixture.calls, conduit, token });
  }
  fixture.calls.splice(0);
  return out;
}

const getAs = (w: World, path: string) => request(w.app).get(path).set("Cookie", w.cookie);
const unescape = (s: string): string => s.replace(/&amp;/g, "&").replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">");
/** The inspector's box, as the server drew it. F07's empty mark (`data-inspector-empty`) is part of the opening tag asked for: with
 * something selected the box has none (`empty` false), with no ask it has it (`empty` true); a box with the other is not found. */
const MARKED = /<div class="inspector" id="inspector" data-inspector data-inspector-empty>([\s\S]*?)<\/section>/;
const UNMARKED = /<div class="inspector" id="inspector" data-inspector>([\s\S]*?)<\/section>/;
const boxOf = (html: string, empty = false): string => (empty ? MARKED : UNMARKED).exec(html)?.[1] ?? "";
/** A part as the server drew it: Details and Links in this case an always-open section (N3), every other part a fold, closed at first and open
 * only where it holds a form. */
const partOf = (html: string, id: string): string => {
  const box = boxOf(html);
  const fold = new RegExp(`<details class="govuk-details inspector__part" data-part="${id}"[^>]*>([\\s\\S]*?)</details>`).exec(box);
  if (fold) return fold[1] as string;
  const open = new RegExp(`<div class="inspector__part inspector__part--open" data-part="${id}"[^>]*>([\\s\\S]*?)</div>\\s*(?=<(?:div class="inspector__part|p class="inspector__lead|ul class="govuk-list inspector__jumps|details class)|\\s*$)`).exec(box);
  return open?.[1] ?? "";
};
const text = (html: string): string => unescape(textOf(html)).replace(/\s+/g, " ").trim();
const hrefsOf = (html: string): string[] => [...html.matchAll(/href="([^"]*)"/g)].map((m) => unescape(m[1] as string));
const itemsOf = (html: string): number => (html.match(/<li>/g) ?? []).length;

// ------------------------------------------------------------------------------------------------ the shared view model

const place = { caseId: CASE };
const ok = <T,>(body: T) => ({ kind: "ok" as const, body });

describe("the inspector's view model, which the module and the server both draw", () => {
  it("IN1: a selected item shows its name, type, marking and properties, with no internal reference", () => {
    const view = nodeInspection({
      place,
      nodeId: "n-supplier",
      details: { type: "Organisation", classification: "OFFICIAL", properties: { name: "Harbour Freight Ltd", registered_number: "08812345", site_ref: "depot:north:7", event_id: "evt-1", message_id: "m-1" }, links: { OWNS: 2, SUPPLIES: 1 } },
      contactTypes: [],
      asks: [],
    });
    const said = inspectionText(view).join("\n");
    // PV-GRAPH item 5: "Type: name", its marking beside it, and its name said as a fact after its type (IG1, IG2).
    expect(view.heading).toBe("Organisation: Harbour Freight Ltd");
    expect(view.marking).toBe("OFFICIAL");
    const details = view.parts.find((p) => p.id === "details");
    expect(details?.facts).toEqual([
      { term: "Type", value: "Organisation" },
      { term: "Name", value: "Harbour Freight Ltd" },
      { term: "Marking", value: "OFFICIAL" },
      { term: "Registered number", value: "08812345" },
    ]);
    for (const hidden of ["Site ref", "depot:north:7", "Event id", "evt-1", "Message id", "n-supplier"]) expect(said).not.toContain(hidden);
    expect(view.parts.find((p) => p.id === "links")?.items.map((i) => i.text)).toEqual(["Owns: 2", "Supplies: 1"]);
    expect(said).toContain(INSPECTOR_WORDS.leftOut);
  });

  it("IN2: a link's history, newest first: its time, reason and change in words, never an account id", () => {
    const history = linkHistoryOf({ changes: THREE, truncated: false });
    const view = linkInspection({ place, linkId: "link-h", noun: "emails", history: history ? ok(history) : { kind: "unreadable" }, events: { kind: "waiting" }, notes: { kind: "waiting" } });
    const part = view.parts.find((p) => p.id === "history");
    expect(part?.items.map((i) => i.text)).toEqual(["3 March 2026, 10:00 UTC: The order was re-dated", "2 March 2026, 10:00 UTC: Quantity corrected", "1 March 2026, 10:00 UTC: Supplier confirmed it"]);
    expect(part?.items.map((i) => i.lines)).toEqual([["Dates: from 2026-01-01 (open) → from 2026-02-01 (open)"], ["quantity: 4 → 40"], ["Type: Knows → Supplies"]]);
    expect(inspectionText(view).join("\n")).not.toMatch(/acct-|chg-|edge-(before|after)/);
  });

  it("IN3: a history the route cut says so", () => {
    const view = linkInspection({ place, linkId: "link-t", noun: "events", history: ok({ changes: [], truncated: true }), events: { kind: "waiting" }, notes: { kind: "waiting" } });
    expect(view.parts.find((p) => p.id === "history")?.says).toEqual([INSPECTOR_WORDS.noChanges, "Older changes are not listed."]);
  });

  it("IN4 and IN5: fifty events of 312, Older asks offset 50, and each email's Read is GG3b's reader with its document id", () => {
    const page = linkEventsOf({ total: 312, offset: 0, limit: 50, events: Array.from({ length: 50 }, (_, i) => eventOf(i, "link-h")) });
    const view = linkInspection({ place, linkId: "link-h", noun: "emails", history: { kind: "waiting" }, events: page ? ok(page) : { kind: "unreadable" }, notes: { kind: "waiting" } });
    const part = view.parts.find((p) => p.id === "events");
    expect(part?.title).toBe("Emails");
    expect(part?.says).toEqual(["Emails 1 to 50 of 312"]);
    expect(part?.items).toHaveLength(50);
    expect(part?.items[0]?.text).toBe("Delivery note 1, 10 March 2026, 09:00 UTC");
    expect(part?.items[0]?.link).toEqual({ href: `/cases/document?case=${CASE}&document=email%3Aevt-link-h-0`, words: "Read", name: "Read the email: Delivery note 1" });
    expect(part?.actions).toEqual([{ kind: "events", words: "Older", href: `/cases/graph?case=${CASE}&link=link-h&events=50`, offset: 50 }]);
    const said = inspectionText(view).join("\n");
    for (const id of ["node-from", "node-to", "load-secret-1", "COMMUNICATED_WITH"]) expect(said).not.toContain(id);
    // The module asks the route's own page of 50, at the offset the action names.
    expect(eventsUrl(CASE, "link-h", 50)).toBe(`/v1/investigations/${CASE}/links/link-h/events?offset=50&limit=50`);
  });

  it("IN6: notes say yours on the reader's own, and no author on any, named or not", () => {
    const notes = linkNotesOf({ notes: NOTES });
    const view = linkInspection({ place, linkId: "link-h", noun: "emails", history: { kind: "waiting" }, events: { kind: "waiting" }, notes: notes ? ok(notes) : { kind: "unreadable" } });
    const part = view.parts.find((p) => p.id === "notes");
    expect(part?.items.map((i) => [i.text, ...i.lines])).toEqual([
      ["Delivery came late twice.", "10 March 2026, 09:05 UTC, yours"],
      ["Checked against the depot's own log.", "10 March 2026, 09:05 UTC, edited 11 March 2026, 08:00 UTC"],
      ["Same driver both times.", "10 March 2026, 09:05 UTC"],
    ]);
    const said = inspectionText(view).join("\n");
    for (const who of ["Alex Example", "Dana Colleague", "acct-reader", "acct-colleague", "someone"]) expect(said).not.toContain(who);
  });

  it("IN7: who shares contacts by one type, said with the route's total; Show more asks a larger limit, up to 50", () => {
    const twelve = sharedContactsOf({ contacts: contactsList(12).slice(0, 10), total: 12 });
    const view = nodeInspection({ place, nodeId: "n-supplier", contactTypes: [{ name: "OWNS", label: "Owns" }, { name: "SEEN_AT" }], asks: [{ edgeType: "OWNS", limit: 10, answer: twelve ? ok(twelve) : { kind: "unreadable" } }] });
    const contacts = view.parts.find((p) => p.id === "contacts");
    expect(contacts?.groups.map((g) => g.title)).toEqual(["By Owns", "By Seen at"]);
    expect(contacts?.groups[0]?.says).toEqual(["12 share at least two contacts; the 10 most are shown."]);
    expect(contacts?.groups[0]?.items).toHaveLength(10);
    expect(contacts?.groups[0]?.items[0]?.text).toBe("Supplier 1, shares 30 contacts");
    expect(contacts?.groups[0]?.actions).toEqual([{ kind: "contacts", words: "Show more", href: `/cases/graph?case=${CASE}&node=n-supplier&contacts=OWNS&limit=20`, edgeType: "OWNS", limit: 20 }]);
    // The type not yet asked offers its ask and reads nothing.
    expect(contacts?.groups[1]?.actions.map((a) => a.words)).toEqual(["Ask who shares contacts by Seen at"]);
    const fifty = sharedContactsOf({ contacts: contactsList(50), total: 120 });
    const atMax = nodeInspection({ place, nodeId: "n-supplier", contactTypes: [{ name: "SEEN_AT" }], asks: [{ edgeType: "SEEN_AT", limit: CONTACTS_MAX, answer: fifty ? ok(fifty) : { kind: "unreadable" } }] });
    const group = atMax.parts.find((p) => p.id === "contacts")?.groups[0];
    expect(group?.says).toEqual(["120 share at least two contacts; the 50 most are shown.", "The 50 most are shown of 120."]);
    expect(group?.actions).toEqual([]);
    expect(contactsUrl(CASE, "n-supplier", "OWNS", 20)).toBe(`/v1/investigations/${CASE}/nodes/n-supplier/shared-contacts?edge_type=OWNS&limit=20`);
  });

  it("IN9: a link the reader may not see is said in each part as not in the case's graph, never as empty", () => {
    const gone = inspectorAnswerOf(404, LINK_NOT_FOUND, linkHistoryOf);
    expect(gone).toEqual({ kind: "not-found" });
    const view = linkInspection({ place, linkId: "link-x", noun: "events", history: gone as never, events: inspectorAnswerOf(404, LINK_NOT_FOUND, linkEventsOf), notes: inspectorAnswerOf(404, LINK_NOT_FOUND, linkNotesOf) });
    for (const id of ["history", "events", "notes"] as const) expect(view.parts.find((p) => p.id === id)?.says).toEqual(["This link is not in the case's graph."]);
    expect(inspectionText(view).join("\n")).not.toContain(INSPECTOR_WORDS.noChanges);
  });

  it("IN11 (module): a 403 is could not be read, never the refusal in words", () => {
    const refused = inspectorAnswerOf(403, RIGHT_REQUIRED, linkHistoryOf);
    expect(refused).toEqual({ kind: "refused" });
    const view = linkInspection({ place, linkId: "link-h", noun: "events", history: refused as never, events: { kind: "waiting" }, notes: { kind: "waiting" } });
    expect(view.parts.find((p) => p.id === "history")?.says).toEqual(["History could not be read."]);
    expect(inspectionText(view).join("\n")).not.toMatch(/right|investigate|permission/i);
  });

  it("IN14: a body missing any field its answer's type requires is unreadable, never drawn in part", () => {
    const full: [string, (b: unknown) => unknown, Record<string, unknown>, string[], (b: Record<string, unknown>) => Record<string, unknown>][] = [
      ["history", linkHistoryOf, { changes: [THREE[0]], truncated: false }, ["id", "investigation_id", "edge_id", "previous_edge_id", "changed_by", "changed_at", "reason", "before", "after"], (b) => (b["changes"] as Record<string, unknown>[])[0] as Record<string, unknown>],
      ["events", linkEventsOf, { total: 1, offset: 0, limit: 50, events: [eventOf(0, "l")] }, ["event_id", "edge_id", "edge_type", "source_id", "target_id", "occurred_at", "investigation_scope", "handling"], (b) => (b["events"] as Record<string, unknown>[])[0] as Record<string, unknown>],
      ["notes", linkNotesOf, { notes: [NOTES[0]] }, ["id", "investigation_id", "edge_id", "author", "body", "created_at"], (b) => (b["notes"] as Record<string, unknown>[])[0] as Record<string, unknown>],
      ["contacts", sharedContactsOf, { contacts: [contactOf(0, 3)], total: 1 }, ["node", "shared"], (b) => (b["contacts"] as Record<string, unknown>[])[0] as Record<string, unknown>],
    ];
    const tops: Record<string, string[]> = { history: ["changes", "truncated"], events: ["total", "offset", "limit", "events"], notes: ["notes"], contacts: ["contacts", "total"] };
    for (const [name, parse, body, fields, inner] of full) {
      expect(parse(structuredClone(body)), name).toBeDefined();
      for (const field of tops[name] as string[]) {
        const cut = structuredClone(body);
        delete cut[field];
        expect(parse(cut), `${name} without ${field}`).toBeUndefined();
      }
      for (const field of fields) {
        const cut = structuredClone(body);
        delete inner(cut)[field];
        expect(parse(cut), `${name}'s row without ${field}`).toBeUndefined();
      }
    }
    expect(inspectorAnswerOf(200, { changes: [], truncated: "no" }, linkHistoryOf)).toEqual({ kind: "unreadable" });
  });
});

// ------------------------------------------------------------------------------------------------ the server half

describe("the server draws the inspector for an address with &link= or &node=", () => {
  it("IN12 with IN2 and IN6: &link= draws the history, events and notes; the details are said as on the live graph", async () => {
    const [alex] = await worlds();
    const res = await getAs(alex as World, `${PATH}&link=link-h`);
    expect(res.status).toBe(200);
    expect(text(partOf(res.text, "details"))).toBe("Details This link's details are on the live graph.");
    const history = text(partOf(res.text, "history"));
    expect(history.indexOf("The order was re-dated")).toBeLessThan(history.indexOf("Quantity corrected"));
    expect(history.indexOf("Quantity corrected")).toBeLessThan(history.indexOf("Supplier confirmed it"));
    expect(history).toContain("quantity: 4 → 40");
    expect(text(partOf(res.text, "notes"))).toContain("Delivery came late twice. 10 March 2026, 09:05 UTC, yours");
    const box = boxOf(res.text);
    for (const leak of ["acct-", "Alex Example", "Dana Colleague", "node-from", "load-secret-1", "chg-", "edge-before"]) expect(box).not.toContain(leak);
    // Each of the three reads once, as this reader, and nothing else of the inspector's.
    expect((alex as World).calls.map((c) => `${c.path}?${new URLSearchParams(c.query).toString()}`)).toEqual([
      `/v1/investigations/${CASE}/links/link-h/history?`,
      `/v1/investigations/${CASE}/links/link-h/events?offset=0&limit=50`,
      `/v1/investigations/${CASE}/links/link-h/notes?`,
    ]);
    expect(new Set((alex as World).calls.map((c) => c.token))).toEqual(new Set([(alex as World).token]));
  });

  it("IN3: a history the route cut says Older changes are not listed", async () => {
    const [alex] = await worlds();
    const res = await getAs(alex as World, `${PATH}&link=link-t`);
    expect(text(partOf(res.text, "history"))).toContain("Older changes are not listed.");
  });

  it("IN4 and IN5: 50 emails of 312, Older and Newer as links of the page, each Read to GG3b's reader", async () => {
    const [alex] = await worlds();
    const first = await getAs(alex as World, `${PATH}&link=link-h`);
    const events = partOf(first.text, "events");
    expect(text(events)).toContain("Emails 1 to 50 of 312");
    expect(itemsOf(events)).toBe(50);
    expect(hrefsOf(events)).toContain(`/cases/document?case=${CASE}&document=email%3Aevt-link-h-0`);
    expect(hrefsOf(events)).toContain(`/cases/graph?case=${CASE}&link=link-h&events=50`);
    const second = await getAs(alex as World, `${PATH}&link=link-h&events=50`);
    const page2 = partOf(second.text, "events");
    expect(text(page2)).toContain("Emails 51 to 100 of 312");
    expect(text(page2)).toContain("Delivery note 51");
    expect(hrefsOf(page2).filter((h) => h.startsWith("/cases/graph"))).toEqual([`/cases/graph?case=${CASE}&link=link-h`, `/cases/graph?case=${CASE}&link=link-h&events=100`]);
    expect((alex as World).calls.filter((c) => c.path.endsWith("/events")).map((c) => c.query)).toEqual([{ offset: "0", limit: "50" }, { offset: "50", limit: "50" }]);
  });

  it("IN7: &node= with &contacts= reads that one type, says the total, and Show more is a link with a larger limit", async () => {
    const [alex] = await worlds();
    const bare = await getAs(alex as World, `${PATH}&node=n-supplier`);
    expect(bare.status).toBe(200);
    expect(text(partOf(bare.text, "contacts"))).toContain(INSPECTOR_WORDS.contactsElsewhere);
    expect((alex as World).calls).toEqual([]);
    const res = await getAs(alex as World, `${PATH}&node=n-supplier&contacts=OWNS`);
    const contacts = partOf(res.text, "contacts");
    expect(text(contacts)).toContain("By Owns 12 share at least two contacts; the 10 most are shown.");
    expect(itemsOf(contacts)).toBe(10);
    expect(hrefsOf(contacts)).toEqual([`/cases/graph?case=${CASE}&node=n-supplier&contacts=OWNS&limit=20`]);
    const most = await getAs(alex as World, `${PATH}&node=n-supplier&contacts=SEEN_AT&limit=50`);
    expect(text(partOf(most.text, "contacts"))).toContain("The 50 most are shown of 120.");
    expect(hrefsOf(partOf(most.text, "contacts"))).toEqual([]);
    expect((alex as World).calls.map((c) => c.query)).toEqual([{ edge_type: "OWNS", limit: "10" }, { edge_type: "SEEN_AT", limit: "50" }]);
  });

  it("IN9: a link outside the reader's working set: each part says it is not in the case's graph", async () => {
    const [alex] = await worlds();
    const res = await getAs(alex as World, `${PATH}&link=link-elsewhere`);
    expect(res.status).toBe(200);
    for (const id of ["history", "events", "notes"]) expect(text(partOf(res.text, id))).toContain("This link is not in the case's graph.");
    expect(text(boxOf(res.text))).not.toContain(INSPECTOR_WORDS.noChanges);
    expect(text(boxOf(res.text))).not.toContain(INSPECTOR_WORDS.noNotes);
  });

  it("IN10: two readers of different clearance each see only what their own reads sent, read as themselves, nothing kept", async () => {
    const [alex, casey] = await worlds({ readers: [{ level: "viewer" }, { level: "viewer" }] });
    for (const round of [0, 1]) {
      const a = await getAs(alex as World, `${PATH}&link=link-h`);
      const c = await getAs(casey as World, `${PATH}&link=link-h`);
      expect(text(partOf(a.text, "events")), `round ${round}`).toContain("Emails 1 to 50 of 312");
      expect(text(partOf(c.text, "events")), `round ${round}`).toContain("Emails 1 to 2 of 2");
      expect(text(boxOf(c.text))).not.toMatch(/312|re-dated|Delivery came late/);
      expect(text(partOf(c.text, "history"))).toContain(INSPECTOR_WORDS.noChanges);
      const s1 = await getAs(alex as World, `${PATH}&node=n-supplier&contacts=OWNS`);
      const s2 = await getAs(casey as World, `${PATH}&node=n-supplier&contacts=OWNS`);
      expect(text(partOf(s1.text, "contacts"))).toContain("12 share");
      expect(text(partOf(s2.text, "contacts"))).toContain("1 shares at least two contacts; all are shown.");
    }
    const calls = (alex as World).calls;
    expect(calls).toHaveLength(16);
    // Each reader's reads were made with that reader's own bearer, in the order they were drawn.
    expect(calls.map((c) => c.token)).toEqual([0, 1].flatMap(() => [...Array(3).fill((alex as World).token), ...Array(3).fill((casey as World).token), (alex as World).token, (casey as World).token]));
  });

  it("IN11 (server): no level on the case, no INVESTIGATE, or a 403 from a read: the 404 page, words and status", async () => {
    const [none] = await worlds({ readers: [{ level: null }] });
    const nowhere = await getAs(none as World, "/nothing-is-served-here");
    const noLevel = await getAs(none as World, `${PATH}&link=link-h`);
    expect(noLevel.status).toBe(404);
    expect(text(noLevel.text)).toBe(text(nowhere.text));
    expect((none as World).calls).toEqual([]);
    const [noRight] = await worlds({ readers: [{ rights: [] }] });
    const refused = await getAs(noRight as World, `${PATH}&link=link-h`);
    expect(refused.status).toBe(404);
    expect(refused.text).toContain(NOT_FOUND.message);
    expect(text(refused.text)).not.toMatch(/right_required|investigate|could not be read/i);
    const [late] = await worlds({ world: { ...WORLD, answers: [{ path: "/notes", status: 403, body: RIGHT_REQUIRED }] } });
    const lateRes = await getAs(late as World, `${PATH}&link=link-h`);
    expect(lateRes.status).toBe(404);
  });

  it("IN14 (server): a read whose body is not its type says could not be read in its part, and the page stands", async () => {
    const [alex] = await worlds({ world: { ...WORLD, answers: [{ path: "/history", status: 200, body: { changes: [{ reason: "no id" }], truncated: false } }] } });
    const res = await getAs(alex as World, `${PATH}&link=link-h`);
    expect(res.status).toBe(200);
    expect(text(partOf(res.text, "history"))).toBe("History History could not be read.");
    expect(text(partOf(res.text, "events"))).toContain("Emails 1 to 50 of 312");
  });

  it("a malformed ask is the one 404 page, and nothing is asked", async () => {
    const [alex] = await worlds();
    const nowhere = await getAs(alex as World, "/nothing-is-served-here");
    for (const ask of ["&link=a&node=b", "&link=a&link=b", "&link=", "&link=..", "&link=a%2Fb", "&link=a&events=-1", "&link=a&events=1.5", "&link=a&events=x", "&link=a&contacts=OWNS", "&node=a&events=50", "&node=a&limit=20", "&node=a&contacts=OWNS&limit=0", "&node=a&contacts=OWNS&limit=51", "&node=a&contacts=", "&events=50", "&contacts=OWNS"]) {
      const res = await getAs(alex as World, `${PATH}${ask}`);
      expect(res.status, ask).toBe(404);
      expect(text(res.text), ask).toBe(text(nowhere.text));
    }
    expect((alex as World).calls).toEqual([]);
  });

  it("with no ask, the panel says to select something and the inspector makes no read", async () => {
    const [alex] = await worlds();
    const res = await getAs(alex as World, PATH);
    expect(res.status).toBe(200);
    expect(text(boxOf(res.text, true))).toBe(INSPECTOR_WORDS.nothing);
    expect(res.text).toContain('data-panel-slot="inspector"');
    expect((alex as World).calls).toEqual([]);
  });

  it("the server's drawing holds exactly the view model's words, in its order (the template's half of IN13)", async () => {
    const [alex] = await worlds();
    const res = await getAs(alex as World, `${PATH}&link=link-h`);
    // The same answers, read by the test as the server read them, through the same function.
    const view = linkInspection({
      place,
      linkId: "link-h",
      noun: "emails",
      history: ok(linkHistoryOf({ changes: THREE, truncated: false }) as never),
      events: ok(linkEventsOf({ total: 312, offset: 0, limit: 50, events: Array.from({ length: 50 }, (_, i) => eventOf(i, "link-h")) }) as never),
      notes: ok(linkNotesOf({ notes: NOTES }) as never),
    });
    expect(text(boxOf(res.text))).toBe(inspectionText(view).join(" ").replace(/\s+/g, " "));
  });
});

describe("IN15: the fixture refuses as the routes do", () => {
  it("IN15: link_not_found outside the reader's working set, 422 above the events' 200 and shared contacts' 50, and a system type", async () => {
    const reader: InspectorReader = { token: "t-a", level: "viewer" };
    const fixture = inspectorFixture({ caseId: CASE, readers: [reader, { token: "t-none" }, { token: "t-noright", level: "viewer", rights: [] }], world: WORLD });
    const server = createServer((req, res) => {
      if (!fixture.handle(req, res)) res.writeHead(599).end();
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    servers.push(server);
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const get = async (path: string, token = "t-a", method = "GET"): Promise<[number, unknown]> => {
      const r = await fetch(`${base}${path}`, { method, headers: token ? { Authorization: `Bearer ${token}` } : {} });
      return [r.status, await r.json()];
    };
    const link = (id: string, read: string) => `/v1/investigations/${CASE}/links/${id}/${read}`;
    for (const read of ["history", "events", "notes"]) expect(await get(link("link-elsewhere", read))).toEqual([404, LINK_NOT_FOUND]);
    // A link of this reader's own world answers.
    expect((await get(link("link-t", "history"), "t-a"))[0]).toBe(200);
    expect((await get(`${link("link-h", "events")}?limit=201`))[0]).toBe(422);
    expect((await get(`${link("link-h", "events")}?limit=0`))[0]).toBe(422);
    expect((await get(`${link("link-h", "events")}?offset=-1`))[0]).toBe(422);
    expect((await get(`${link("link-h", "events")}?limit=200`))[0]).toBe(200);
    const contacts = `/v1/investigations/${CASE}/nodes/n-supplier/shared-contacts`;
    expect((await get(`${contacts}?edge_type=OWNS&limit=51`))[0]).toBe(422);
    expect((await get(`${contacts}?limit=10`))[0]).toBe(422);
    expect((await get(`${contacts}?edge_type=SAME_AS`))[0]).toBe(422);
    expect((await get(`${contacts}?edge_type=NOT_A_TYPE`))[0]).toBe(422);
    expect(await get(`/v1/investigations/${CASE}/nodes/n-unseen/shared-contacts?edge_type=OWNS`)).toEqual([200, { contacts: [], total: 0 }]);
    // The bearer, the right and the case's gate come first, in the routes' order.
    expect((await get(link("link-h", "history"), ""))[0]).toBe(401);
    expect(await get(link("link-h", "history"), "t-noright")).toEqual([403, RIGHT_REQUIRED]);
    expect((await get(link("link-h", "history"), "t-none"))[0]).toBe(404);
    expect((await get(`/v1/investigations/another-case/links/link-h/history`))[0]).toBe(404);
    expect((await get(link("link-h", "history"), "t-a", "POST"))[0]).toBe(405);
  });
});
