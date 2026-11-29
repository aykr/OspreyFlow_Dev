/**
 * The inspector's writes on the GOV.UK live graph page (slice GG3d2; scenario IN, rows IN17 to IN33, written first;
 * `tests/glass_trees/test_govuk_inspector_scenario.py` holds the scenario and this file in step).
 *
 * The notes are server forms: the real service for the GOV.UK tree posts to the live page's own path, and its server half calls the
 * fixture Conduit (`inspectorConduit.ts`, which refuses each code where and in the order the service checks it, IN32). The link's
 * change is the module's (`live-inspector-write.spec.ts`); its pure halves, the request it builds and the words of its refusals, are
 * here. Synthetic throughout (rule 9): suppliers, orders and deliveries.
 */
import { afterEach, describe, expect, it } from "vitest";

import {
  CHANGE_WORDS,
  NOTE_WORDS,
  changeRefusalWords,
  initialDraft,
  linkChangeRefusalOf,
  noteRefusalOf,
  toChangeInput,
} from "@ospreyflow/glass-shared";

import { CSRF_REFUSED } from "../../server/csrf.js";
import { textOf } from "../support/studioWorld.js";
import { CASE_LINK_TYPES, SCHEME, changeOf, inspectorFixture, noteOf } from "./inspectorConduit.js";
import type { InspectorWorld, LinkEdge } from "./inspectorConduit.js";
import { CASE, PATH, getAs, postAs, signedIn, stopAll } from "./inspectorServer.js";

afterEach(async () => {
  await stopAll();
});

const LINK = `${PATH}&link=link-h`;
const unescape = (s: string): string => s.replace(/&amp;/g, "&").replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">");
const text = (html: string): string => unescape(textOf(html)).replace(/\s+/g, " ").trim();
const boxOf = (html: string): string => /<div class="inspector" id="inspector" data-inspector>([\s\S]*?)<\/section>/.exec(html)?.[1] ?? "";
const notesOf = (html: string): string => /<details class="govuk-details inspector__part" data-part="notes" open>([\s\S]*?)<\/details>/.exec(boxOf(html))?.[1] ?? "";
const formsOf = (html: string): string[] => [...notesOf(html).matchAll(/<form\b[\s\S]*?<\/form>/g)].map((m) => m[0]);
const hrefsOf = (html: string): string[] => [...html.matchAll(/href="([^"]*)"/g)].map((m) => unescape(m[1] as string));

const edgeOf = (over: Partial<LinkEdge> = {}): LinkEdge => ({ type: "SUPPLIES", source: "sup", target: "depot", sourceType: "Organisation", targetType: "Location", properties: { quantity: 4 }, interval: { valid_from: "2026-01-01T00:00:00Z", valid_to: null }, occurrences: 1, classification: "OFFICIAL-SENSITIVE", ...over });
const world = (): InspectorWorld => ({
  links: [
    {
      "link-h": {
        history: [changeOf(1, "Supplier confirmed it", {}, {})],
        events: 0,
        notes: [noteOf("note-1", "Delivery came late twice.", true, "Alex Example"), noteOf("note-2", "Checked against the depot's own log.", false, "Dana Colleague")],
        edge: edgeOf(),
      },
    },
    { "link-h": { history: [], events: 0, notes: [noteOf("note-1", "Delivery came late twice.", false, "Alex Example")], edge: edgeOf() } },
  ],
});
const EDITOR = { level: "editor" as const, rights: ["investigate", "edit_graph"] };

describe("a link's notes as server forms", () => {
  it("IN17: Add a note: one POST with {body} alone, a 303 to &link=, the note listed as yours, and the banner said once", async () => {
    const [alex] = await signedIn(world(), [EDITOR]);
    const page = await getAs(alex!, LINK);
    const [form] = formsOf(page.text);
    expect(form).toContain('method="post"');
    expect(form).toContain(`action="${PATH.replace(/&/g, "&amp;")}&amp;link=link-h"`);
    expect(form).toContain('name="_csrf"');
    expect(text(form ?? "")).toContain(NOTE_WORDS.hint);
    const res = await postAs(alex!, LINK, { action: "add-note", body: "  The van was seen at the north gate.  " });
    expect(res.status).toBe(303);
    expect(res.headers["location"]).toBe(LINK);
    expect(alex!.writes.map((w) => [w.method, w.path, w.body])).toEqual([["POST", `/v1/investigations/${CASE}/links/link-h/notes`, { body: "  The van was seen at the north gate.  " }]]);
    expect(new Set(alex!.writes.map((w) => w.token))).toEqual(new Set([alex!.token]));
    const after = await getAs(alex!, LINK);
    expect(text(notesOf(after.text))).toContain("The note was added.");
    expect(text(notesOf(after.text))).toContain("The van was seen at the north gate. 12 March 2026, 10:00 UTC, yours");
    const again = await getAs(alex!, LINK);
    expect(text(notesOf(again.text))).not.toContain("The note was added.");
  });

  it("IN18: an empty note, and one of 4,001 characters: the route's own sentence above the box, the text kept", async () => {
    const [alex] = await signedIn(world(), [EDITOR]);
    const empty = await postAs(alex!, LINK, { action: "add-note", body: "   " });
    expect(empty.status).toBe(422);
    expect(text(notesOf(empty.text))).toContain("A note cannot be empty.");
    const long = "x".repeat(4001);
    const tooLong = await postAs(alex!, LINK, { action: "add-note", body: long });
    expect(tooLong.status).toBe(422);
    expect(text(notesOf(tooLong.text))).toContain("A note can be at most 4000 characters.");
    expect(notesOf(tooLong.text)).toContain(`>${long}</textarea>`);
    expect(tooLong.text).toContain('class="govuk-error-summary"');
    expect(text(tooLong.text)).not.toContain("invalid_note");
  });

  it("IN19: Change one's own note: the form holds its text; one PUT to that note; edited with its time", async () => {
    const [alex] = await signedIn(world(), [EDITOR]);
    const page = await getAs(alex!, LINK);
    expect(hrefsOf(notesOf(page.text))).toContain(`${LINK}&change-note=note-1`);
    const editing = await getAs(alex!, `${LINK}&change-note=note-1`);
    const [form] = formsOf(editing.text);
    expect(form).toContain(">Delivery came late twice.</textarea>");
    expect(form).toContain('name="note" value="note-1"');
    const res = await postAs(alex!, LINK, { action: "change-note", note: "note-1", body: "Delivery came late three times." });
    expect(res.status).toBe(303);
    expect(alex!.writes.map((w) => [w.method, w.path, w.body])).toEqual([["PUT", `/v1/investigations/${CASE}/links/link-h/notes/note-1`, { body: "Delivery came late three times." }]]);
    const after = await getAs(alex!, LINK);
    expect(text(notesOf(after.text))).toContain("The note was changed.");
    expect(text(notesOf(after.text))).toContain("Delivery came late three times. 10 March 2026, 09:05 UTC, edited 12 March 2026, 11:00 UTC, yours");
  });

  it("IN20: another's note offers no change or remove; a hand-sent change is refused in words, the text kept", async () => {
    const [alex] = await signedIn(world(), [EDITOR]);
    const page = await getAs(alex!, LINK);
    const hrefs = hrefsOf(notesOf(page.text));
    expect(hrefs.filter((h) => h.includes("note-2"))).toEqual([]);
    const notYours = await getAs(alex!, `${LINK}&change-note=note-2`);
    expect(formsOf(notYours.text).some((f) => f.includes('value="note-2"'))).toBe(false);
    const res = await postAs(alex!, LINK, { action: "change-note", note: "note-2", body: "Not mine to change." });
    expect(res.status).toBe(403);
    expect(text(notesOf(res.text))).toContain("Only the person who wrote a note can change or remove it.");
    expect(res.text).toContain(">Not mine to change.</textarea>");
    const removing = await postAs(alex!, LINK, { action: "remove-note", note: "note-2" });
    expect(removing.status).toBe(403);
    expect(text(notesOf(removing.text))).toContain(NOTE_WORDS.notYours);
  });

  it("IN21: Remove asks first; one DELETE after the confirmation; the note was removed", async () => {
    const [alex] = await signedIn(world(), [EDITOR]);
    const asking = await getAs(alex!, `${LINK}&remove-note=note-1`);
    expect(asking.status).toBe(200);
    expect(text(notesOf(asking.text))).toContain("Remove this note? It cannot be put back.");
    expect(hrefsOf(notesOf(asking.text))).toContain(LINK);
    expect(alex!.writes).toEqual([]);
    const res = await postAs(alex!, LINK, { action: "remove-note", note: "note-1" });
    expect(res.status).toBe(303);
    expect(alex!.writes.map((w) => [w.method, w.path, w.body])).toEqual([["DELETE", `/v1/investigations/${CASE}/links/link-h/notes/note-1`, null]]);
    const after = await getAs(alex!, LINK);
    expect(text(notesOf(after.text))).toContain("The note was removed.");
    expect(text(notesOf(after.text))).not.toContain("Delivery came late twice.");
  });

  it("IN30: a Viewer, or an Editor without edit_graph, is offered no form, and a hand-sent post is the 404 page", async () => {
    for (const spec of [{ level: "viewer" as const, rights: ["investigate", "edit_graph"] }, { level: "editor" as const, rights: ["investigate"] }]) {
      const [reader] = await signedIn(world(), [spec]);
      const nowhere = await getAs(reader!, "/nothing-is-served-here");
      const page = await getAs(reader!, LINK);
      expect(formsOf(page.text), JSON.stringify(spec)).toEqual([]);
      expect(hrefsOf(notesOf(page.text)).filter((h) => h.includes("note=") || h.includes("-note="))).toEqual([]);
      const res = await postAs(reader!, LINK, { action: "add-note", body: "Should not land." });
      expect(res.status).toBe(404);
      expect(text(res.text)).toBe(text(nowhere.text));
      await stopAll();
    }
  });

  it("IN31: no _csrf on a note post is refused by the page service, and nothing is sent", async () => {
    const [alex] = await signedIn(world(), [EDITOR]);
    const res = await postAs(alex!, LINK, { action: "add-note", body: "Forged." }, null);
    expect(res.status).toBe(403);
    expect(text(res.text)).toContain("Request not carried out");
    expect(text(res.text)).toContain(CSRF_REFUSED.split(". ")[0] as string);
    expect(alex!.writes).toEqual([]);
  });

  it("a post that names no write of this page, or the wrong address for one, is the 404 page and nothing is sent", async () => {
    const [alex] = await signedIn(world(), [EDITOR]);
    for (const [path, fields] of [
      [LINK, { action: "remove-everything" }],
      [PATH, { action: "add-note", body: "No link named." }],
      [`${LINK}&events=50`, { action: "add-note", body: "An extra key." }],
      [LINK, { action: "change-note", body: "No note named." }],
      [LINK, { action: "change-note", note: "../x", body: "A dot segment." }],
      [`${PATH}&node=sup`, { action: "add-note", body: "An item, not a link." }],
    ] as [string, Record<string, string>][]) {
      const res = await postAs(alex!, path, fields);
      expect(res.status, `${path} ${JSON.stringify(fields)}`).toBe(404);
    }
    expect(alex!.writes).toEqual([]);
  });

  it("two readers: Casey's page offers no change of Alex's note, and each write is made as its own reader", async () => {
    const [alex, casey] = await signedIn(world(), [EDITOR, EDITOR]);
    const caseyPage = await getAs(casey!, LINK);
    expect(hrefsOf(notesOf(caseyPage.text)).filter((h) => h.includes("note-1"))).toEqual([]);
    await postAs(casey!, LINK, { action: "add-note", body: "Casey's own." });
    await postAs(alex!, LINK, { action: "add-note", body: "Alex's own." });
    expect(alex!.writes.map((w) => w.token)).toEqual([casey!.token, alex!.token]);
  });
});

describe("a link's change: the request the module builds and the words of its refusals", () => {
  const edge = { id: "link-h", type: "SUPPLIES", source: "sup", target: "depot", properties: { quantity: 4 }, interval: { valid_from: "2026-01-01T00:00:00Z", valid_to: null }, occurrences: 1, basis: "direct", handling: { classification: "OFFICIAL-SENSITIVE", handling_code: "P", originator: "u", owning_unit: "u" }, provenance: { state: "asserted", sources: [], first_seen: "2026-01-01T00:00:00Z" }, audit: { created_at: "2026-01-01T00:00:00Z", created_by: "loader" } } as never;
  const types = CASE_LINK_TYPES as never;

  it("IN24: a cleared validity period is sent as null; an untouched one is left out", () => {
    const draft = initialDraft(edge);
    const kept = toChangeInput(edge, { ...draft, occurrences: "2", reason: "Two deliveries", basis: "direct" }, types, SCHEME as never);
    expect(kept).toEqual({ kind: "change", input: { reason: "Two deliveries", occurrences: 2 } });
    const cleared = toChangeInput(edge, { ...draft, validFrom: "", validTo: "", reason: "The dates were wrong", basis: "direct" }, types, SCHEME as never);
    expect(cleared).toEqual({ kind: "change", input: { reason: "The dates were wrong", interval: null } });
  });

  it("IN25: raising the marking sends the handling without confirm_lower", () => {
    const draft = initialDraft(edge);
    const raised = toChangeInput(edge, { ...draft, handling: { ...draft.handling, classification: "SECRET" }, reason: "Sensitive supplier", basis: "direct" }, types, SCHEME as never);
    expect(raised.kind).toBe("change");
    const input = (raised as unknown as { input: Record<string, unknown> }).input;
    expect(input["handling"]).toEqual({ classification: "SECRET", handling_code: "P", originator: "u", owning_unit: "u" });
    expect("confirm_lower" in input).toBe(false);
    const lowered = toChangeInput(edge, { ...draft, handling: { ...draft.handling, classification: "OFFICIAL" }, reason: "Released", basis: "direct", confirmLower: true }, types, SCHEME as never);
    expect((lowered as unknown as { input: Record<string, unknown> }).input["confirm_lower"]).toBe(true);
  });

  it("IN28: the two 409s are kinds of their own, each said in its own words, never as could not be changed", () => {
    const drawn = linkChangeRefusalOf(409, { error: "drawn_on_its_board", detail: "This was drawn on a board…" });
    const composite = linkChangeRefusalOf(409, { error: "composite_read_only", detail: "A combined dataset…" });
    expect(drawn.kind).toBe("drawn_on_its_board");
    expect(composite.kind).toBe("composite_read_only");
    expect(changeRefusalWords(drawn)).toBe(CHANGE_WORDS.drawn);
    expect(changeRefusalWords(composite)).toBe(CHANGE_WORDS.composite);
    for (const said of [changeRefusalWords(drawn), changeRefusalWords(composite)]) expect(said).not.toBe(CHANGE_WORDS.failed);
    expect(changeRefusalWords(linkChangeRefusalOf(403, { error: "lowering_needs_author" }))).toBe(CHANGE_WORDS.needsAuthor);
    expect(changeRefusalWords(linkChangeRefusalOf(422, { error: "invalid_link_change", detail: "A link from Organisation to Location cannot be OWNS." }))).toBe("A link from Organisation to Location cannot be OWNS.");
    expect(changeRefusalWords(linkChangeRefusalOf(422, { error: "resolution_link", detail: "Same-as links are confirmed or marked, not edited." }))).toBe("Same-as links are confirmed or marked, not edited.");
    expect(changeRefusalWords(linkChangeRefusalOf(500, {}))).toBe(CHANGE_WORDS.failed);
    expect(changeRefusalWords(linkChangeRefusalOf(403, { detail: "This needs Editor access to the case." }))).toBe(CHANGE_WORDS.forbidden);
  });

  it("IN18 and IN20 (shared): a note's refusals, the route's sentence where it sends one meant for a person", () => {
    expect(noteRefusalOf(422, { error: "invalid_note", detail: "A note cannot be empty." })).toEqual({ kind: "invalid", says: "A note cannot be empty." });
    expect(noteRefusalOf(403, { error: "note_not_yours", detail: "anything" })).toEqual({ kind: "not-yours", says: NOTE_WORDS.notYours });
    expect(noteRefusalOf(404, { error: "note_not_found" })).toEqual({ kind: "not-found" });
    expect(noteRefusalOf(404, { error: "link_not_found" })).toEqual({ kind: "not-found" });
    expect(noteRefusalOf(403, { detail: { error: "right_required" } })).toEqual({ kind: "refused" });
    expect(noteRefusalOf(422, { detail: [{ loc: ["body", "body"] }] })).toEqual({ kind: "failed" });
  });
});

describe("IN32: the fixture refuses each code where, and in the order, the service checks it", () => {
  it("IN32: the link, drawn, composite, the reason, same-as, the ends, nothing changed, lowering without the Author or the confirmation", async () => {
    const readers = [
      { token: "t-editor", level: "editor" as const, rights: ["investigate", "edit_graph"] },
      { token: "t-author", level: "author" as const, rights: ["investigate", "edit_graph"] },
      { token: "t-viewer", level: "viewer" as const, rights: ["investigate", "edit_graph"] },
      { token: "t-noright", level: "editor" as const, rights: ["investigate"] },
    ];
    const links = () => ({ "link-h": { edge: edgeOf() }, "link-d": { edge: edgeOf({ drawn: true }) }, "link-s": { edge: edgeOf({ type: "SAME_AS" }) } });
    const make = (composite = false) => inspectorFixture({ caseId: CASE, readers, world: { links: readers.map(links), composite } });
    const ask = async (fixture: ReturnType<typeof make>, token: string, path: string, body: unknown, method = "POST"): Promise<[number, unknown]> => {
      const { createServer } = await import("node:http");
      const server = createServer((req, res) => void (fixture.handle(req, res) || res.writeHead(599).end()));
      await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
      const port = (server.address() as { port: number }).port;
      const r = await fetch(`http://127.0.0.1:${port}${path}`, { method, headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
      const out: [number, unknown] = [r.status, r.status === 204 ? null : await r.json()];
      await new Promise<void>((resolve) => server.close(() => resolve()));
      return out;
    };
    const change = (link: string) => `/v1/investigations/${CASE}/links/${link}/change`;
    const f = make();
    const code = async (token: string, link: string, body: unknown) => {
      const [status, json] = await ask(f, token, change(link), body);
      return [status, (json as { error?: string } | null)?.error ?? (json as { detail?: { error?: string } } | null)?.detail?.error ?? ""];
    };
    expect(await code("t-noright", "link-h", { reason: "r" })).toEqual([403, "right_required"]);
    expect((await code("t-viewer", "link-h", { reason: "r" }))[0]).toBe(403);
    expect((await code("t-editor", "link-h", { reason: "r", extra: 1 }))[0]).toBe(422);
    expect(await code("t-editor", "link-gone", { reason: "r", occurrences: 2 })).toEqual([404, "link_not_found"]);
    expect(await code("t-editor", "link-d", { reason: "", occurrences: 2 })).toEqual([409, "drawn_on_its_board"]);
    expect(await code("t-editor", "link-h", { reason: " ", occurrences: 2 })).toEqual([422, "invalid_link_change"]);
    expect(await code("t-editor", "link-s", { reason: "r", occurrences: 2 })).toEqual([422, "resolution_link"]);
    expect(await code("t-editor", "link-h", { reason: "r", type: "OWNS" })).toEqual([422, "invalid_link_change"]);
    expect(await code("t-editor", "link-h", { reason: "r" })).toEqual([422, "nothing_changed"]);
    expect(await code("t-editor", "link-h", { reason: "r", handling: { classification: "OFFICIAL" }, confirm_lower: true })).toEqual([403, "lowering_needs_author"]);
    expect(await code("t-author", "link-h", { reason: "r", handling: { classification: "OFFICIAL" } })).toEqual([409, "confirm_lower_handling"]);
    expect((await code("t-author", "link-h", { reason: "r", handling: { classification: "OFFICIAL" }, confirm_lower: true }))[0]).toBe(200);
    expect((await code("t-editor", "link-h", { reason: "r", handling: { classification: "SECRET" } }))[0]).toBe(200);
    const g = make(true);
    const [status, json] = await ask(g, "t-editor", change("link-d"), { reason: "r", occurrences: 2 });
    expect([status, (json as { error: string }).error]).toEqual([409, "drawn_on_its_board"]);
    const [status2, json2] = await ask(g, "t-editor", change("link-h"), { reason: "", occurrences: 2 });
    expect([status2, (json2 as { error: string }).error]).toEqual([409, "composite_read_only"]);
    // A note, on a fresh world: the body before the link, the link before the note, the note before whose it is.
    const h = make();
    const notes = `/v1/investigations/${CASE}/links/link-h/notes`;
    expect((await ask(h, "t-editor", notes, { body: "" }))[0]).toBe(422);
    expect((await ask(h, "t-editor", `/v1/investigations/${CASE}/links/link-gone/notes`, { body: "x" }))[0]).toBe(404);
    expect(await ask(h, "t-editor", `${notes}/note-x`, { body: "x" }, "PUT")).toEqual([404, { error: "note_not_found" }]);
    expect((await ask(h, "t-viewer", notes, { body: "x" }))[0]).toBe(403);
  });
});
