// The live graph's inspector by keyboard alone, with scripts on (slice GG3d1; `CLAUDE.md` rule 13; scenario IN16): one case for each
// `INSPECTOR_ACTIONS` and `LINK_EVENTS_ACTIONS` id the live page offers (`OFFERED_INSPECTOR_ACTIONS`, `OFFERED_LINK_EVENTS_ACTIONS`), each
// proving its action end to end and calling `registerCovered` where it does, the shared-contacts ask proved by keys too (its id's second
// half, adding the pair, is GG2f's, so the id stays listed), and a last case that checks every offered id was proved. The ids the page
// does not offer are `NOT_OFFERED_INSPECTOR_ACTIONS` and `NOT_OFFERED_LINK_EVENTS_ACTIONS`, each with its part. No `page.mouse`, no
// `.click()`.
import { expect, test } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";

import { assertAllCovered, registerCovered } from "../../../../provedActions.js";
import { OFFERED_INSPECTOR_ACTIONS, OFFERED_LINK_CHANGE_ACTIONS, OFFERED_LINK_EVENTS_ACTIONS, OFFERED_LINK_NOTES_ACTIONS } from "../../../modules/graph/liveInspector.js";
import { buildScratchAssets, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";
import { LIVE_PATH, READY, openLive, withLive } from "../liveGraphServer.js";
import { DEPOT, DEPOT_WORLD, DEPOT_WRITE, SAID, writeWorld } from "../inspectorWorld.js";
import { riskOf } from "../inspectorConduit.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});

async function tabTo(page: Page, target: Locator): Promise<void> {
  for (let i = 0; i < 250; i += 1) {
    await page.keyboard.press("Tab");
    if (await target.evaluate((element) => element === document.activeElement)) return;
  }
  throw new Error("Tab never reached the target");
}

const canvasOf = (page: Page): Locator => page.getByRole("application", { name: "The case's live graph" });
const part = (page: Page, id: string): Locator => page.locator(`#inspector [data-part="${id}"]`);
/** N3 (0.7.5): every part but Details and Links is a fold, closed at first: opened as a reader does, Tab to its summary and Enter. */
async function unfold(page: Page, id: string): Promise<void> {
  await part(page, id).locator("summary").focus();
  await page.keyboard.press("Enter");
  await expect(part(page, id)).toHaveJSProperty("open", true);
  await page.waitForTimeout(200);
}

async function live(page: Page, base: string): Promise<void> {
  await openLive(page, base);
  await expect(page.locator(READY)).toHaveCount(1);
  await tabTo(page, canvasOf(page));
}

test("IK1 (IN16): a part of the inspector folds and opens again by keyboard", async ({ page }) => {
  await withLive(
    assets,
    async ({ base }) => {
      await live(page, base);
      await page.keyboard.press("Control+Shift+ArrowRight");
      await page.keyboard.press("Control+Shift+ArrowRight");
      await expect(page.locator("#inspector-heading")).toHaveText("Organisation: Harbour Freight Ltd");
      // N3 (0.7.5): Details and Links are always open, so the fold proved here is a closed one (Provenance): closed at first, Enter opens it
      // and Space folds it again, and its words are seen only while it is open.
      const fold = part(page, "provenance");
      await expect(part(page, "details").locator("summary")).toHaveCount(0);
      await tabTo(page, fold.locator("summary"));
      await expect(fold).toHaveJSProperty("open", false);
      await expect(fold.locator(".govuk-details__text")).toBeHidden();
      await page.keyboard.press("Enter");
      await expect(fold).toHaveJSProperty("open", true);
      await expect(fold.locator(".govuk-details__text")).toBeVisible();
      await page.keyboard.press("Space");
      await expect(fold).toHaveJSProperty("open", false);
      registerCovered("INSPECTOR_ACTIONS", "a-part-opens-and-folds-by-keyboard");
    },
    { snapshots: [DEPOT], inspector: DEPOT_WORLD },
  );
});

test("IK2 (IN16): a link's events, newest first, and the next page by keyboard", async ({ page }) => {
  await withLive(
    assets,
    async ({ base, inspectorCalls }) => {
      await live(page, base);
      await page.keyboard.press("l");
      const events = part(page, "events");
      await unfold(page, "events");
      await expect(events).toContainText("Emails 1 to 50 of 312");
      await expect(events.locator("li").first()).toContainText("Delivery note 1, 10 March 2026, 09:00 UTC");
      await expect(events.locator("li").nth(1)).toContainText("Delivery note 2, 10 March 2026, 08:59 UTC");
      await tabTo(page, events.getByRole("button", { name: "Older" }));
      await page.keyboard.press("Enter");
      await expect(events).toContainText("Emails 51 to 100 of 312");
      await expect(events.locator("li").first()).toContainText("Delivery note 51");
      // Focus stays on the button that turned the page, so the next press turns the next.
      await expect(events.getByRole("button", { name: "Older" })).toBeFocused();
      expect(inspectorCalls.filter((c) => c.path.endsWith("/events")).map((c) => c.query)).toEqual([{ offset: "0", limit: "50" }, { offset: "50", limit: "50" }]);
      registerCovered("LINK_EVENTS_ACTIONS", "events-list-newest-first-and-show-more-by-keyboard");
    },
    { snapshots: [DEPOT], inspector: DEPOT_WORLD },
  );
});

test("IK3 (IN16): who shares an item's contacts is asked by keyboard, by one link type, with the route's total", async ({ page }) => {
  await withLive(
    assets,
    async ({ base, inspectorCalls }) => {
      await live(page, base);
      await page.keyboard.press("Control+Shift+ArrowRight");
      await page.keyboard.press("Control+Shift+ArrowRight");
      await unfold(page, "contacts");
      await tabTo(page, part(page, "contacts").getByRole("button", { name: "Ask who shares contacts by Owns" }));
      await page.keyboard.press("Enter");
      await expect(part(page, "contacts")).toContainText("12 share at least two contacts; the 10 most are shown.");
      await tabTo(page, part(page, "contacts").getByRole("button", { name: "Show more" }));
      await page.keyboard.press("Enter");
      await expect(part(page, "contacts")).toContainText("12 share at least two contacts; all are shown.");
      expect(inspectorCalls.map((c) => c.query)).toEqual([{ edge_type: "OWNS", limit: "10" }, { edge_type: "OWNS", limit: "20" }]);
    },
    { snapshots: [DEPOT], inspector: DEPOT_WORLD },
  );
});


// ------------------------------------------------------------------------------------------------ GG3d2: the notes and the link's change

const WRITER = ["investigate", "edit_graph"];
const notes = (page: Page): Locator => page.locator('#inspector [data-part="notes"]');
const changeForm = (page: Page): Locator => page.locator("#inspector-change");

/** The server's drawing of the supplier's link, with its note forms; the module loaded. */
async function onNotes(page: Page, base: string, extra = ""): Promise<void> {
  await openLive(page, base, `${LIVE_PATH}&link=link-s1${extra}`);
  await expect(page.locator(READY)).toHaveCount(1);
  // Tab starts from the notes part's own heading, as the canvas's cases start from the canvas: what is proved is the part's own order.
  await notes(page).locator("summary").focus();
}

test("IK5 (IN33): a note added by the button, and another by Ctrl+Enter in the box", async ({ page }) => {
  await withLive(
    assets,
    async ({ base, inspectorWrites }) => {
      await onNotes(page, base);
      const box = notes(page).getByLabel("Your note", { exact: true });
      await tabTo(page, box);
      await page.keyboard.type("The van was seen at the north gate.");
      await page.keyboard.press("Tab");
      await expect(notes(page).getByRole("button", { name: "Add the note" })).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(notes(page)).toContainText("The note was added.");
      await expect(notes(page)).toContainText("The van was seen at the north gate.");
      registerCovered("LINK_NOTES_ACTIONS", "add-note-button-by-keyboard");
      await notes(page).locator("summary").focus();
      await tabTo(page, notes(page).getByLabel("Your note", { exact: true }));
      await page.keyboard.type("Second delivery late.");
      await page.keyboard.press("Control+Enter");
      await expect(notes(page)).toContainText("Second delivery late.");
      expect(inspectorWrites.map((w) => w.body)).toEqual([{ body: "The van was seen at the north gate." }, { body: "Second delivery late." }]);
      registerCovered("LINK_NOTES_ACTIONS", "ctrl-enter-adds-a-note");
    },
    { snapshots: [DEPOT_WRITE], inspector: writeWorld(), level: "editor", rights: WRITER },
  );
});

test("IK6 (IN33): one's own note changed and saved by keyboard", async ({ page }) => {
  await withLive(
    assets,
    async ({ base, inspectorWrites }) => {
      await onNotes(page, base);
      await tabTo(page, notes(page).getByRole("link", { name: /^Change your note/ }));
      await page.keyboard.press("Enter");
      const box = notes(page).getByLabel("Your note", { exact: true });
      await expect(box).toHaveValue("Delivery came late twice.");
      await notes(page).locator("summary").focus();
      await tabTo(page, box);
      await page.keyboard.press("Control+A");
      await page.keyboard.type("Delivery came late three times.");
      await tabTo(page, notes(page).getByRole("button", { name: "Save the note" }));
      await page.keyboard.press("Enter");
      await expect(notes(page)).toContainText("The note was changed.");
      await expect(notes(page)).toContainText("Delivery came late three times.");
      expect(inspectorWrites.map((w) => [w.method, w.body])).toEqual([["PUT", { body: "Delivery came late three times." }]]);
      registerCovered("LINK_NOTES_ACTIONS", "edit-own-note-and-save-by-keyboard");
    },
    { snapshots: [DEPOT_WRITE], inspector: writeWorld(), level: "editor", rights: WRITER },
  );
});

test("IK7 (IN33): a remove cancelled by keyboard sends nothing; one confirmed removes the note", async ({ page }) => {
  await withLive(
    assets,
    async ({ base, inspectorWrites }) => {
      await onNotes(page, base);
      await tabTo(page, notes(page).getByRole("link", { name: /^Remove your note/ }));
      await page.keyboard.press("Enter");
      await expect(notes(page)).toContainText("Remove this note? It cannot be put back.");
      await notes(page).locator("summary").focus();
      await tabTo(page, notes(page).getByRole("link", { name: "Cancel" }));
      await page.keyboard.press("Enter");
      await expect(notes(page)).not.toContainText("Remove this note?");
      await expect(notes(page)).toContainText("Delivery came late twice.");
      expect(inspectorWrites).toEqual([]);
      registerCovered("LINK_NOTES_ACTIONS", "cancel-a-delete-by-keyboard");
      await notes(page).locator("summary").focus();
      await tabTo(page, notes(page).getByRole("link", { name: /^Remove your note/ }));
      await page.keyboard.press("Enter");
      await notes(page).locator("summary").focus();
      await tabTo(page, notes(page).getByRole("button", { name: "Remove the note" }));
      await page.keyboard.press("Enter");
      await expect(notes(page)).toContainText("The note was removed.");
      await expect(notes(page)).not.toContainText("Delivery came late twice.");
      expect(inspectorWrites.map((w) => w.method)).toEqual(["DELETE"]);
      registerCovered("LINK_NOTES_ACTIONS", "delete-own-note-by-keyboard-after-confirming");
    },
    { snapshots: [DEPOT_WRITE], inspector: writeWorld(), level: "editor", rights: WRITER },
  );
});

/** The live page, the supplier focused, L to its first link, and Tab to *Change this link*. */
async function toChange(page: Page, base: string, said: string = SAID.supplies): Promise<void> {
  await live(page, base);
  for (let i = 0; i < 8 && (await page.locator("#live-graph-announce").textContent()) !== said; i += 1) await page.keyboard.press("l");
  await expect(page.locator("#live-graph-announce")).toHaveText(said);
  await expect(page.locator("#inspector")).toHaveAttribute("data-inspector-shown", "link");
  await tabTo(page, page.locator("#inspector").getByRole("button", { name: "Change this link" }));
}

test("IK8 (IN33): Enter on Change this link opens the form at the type; Escape closes it and changes nothing", async ({ page }) => {
  await withLive(
    assets,
    async ({ base, inspectorWrites }) => {
      await toChange(page, base);
      await page.keyboard.press("Enter");
      await expect(changeForm(page).getByLabel("Type")).toBeFocused();
      registerCovered("INSPECTOR_ACTIONS", "opening-change-this-link-opens-the-form");
      registerCovered("LINK_CHANGE_ACTIONS", "enter-on-change-this-link-opens-the-form-at-the-type");
      await page.keyboard.press("Escape");
      await expect(changeForm(page)).toHaveCount(0);
      await expect(page.locator("#inspector").getByRole("button", { name: "Change this link" })).toBeFocused();
      expect(inspectorWrites).toEqual([]);
      registerCovered("LINK_CHANGE_ACTIONS", "escape-closes-the-form-and-changes-nothing");
    },
    { snapshots: [DEPOT_WRITE], inspector: writeWorld(), level: "editor", rights: WRITER },
  );
});

test("IK9 (IN33): a save with no reason is refused and lands on the reason; the type changed and saved with Ctrl+Enter", async ({ page }) => {
  await withLive(
    assets,
    async ({ base, inspectorWrites }) => {
      await toChange(page, base);
      await page.keyboard.press("Enter");
      await expect(changeForm(page).getByLabel("Type")).toBeFocused();
      await page.keyboard.press("Control+Enter");
      await expect(changeForm(page).getByRole("alert")).toHaveText("Nothing would change, so nothing was saved.");
      await page.keyboard.press("ArrowDown");
      await expect(changeForm(page).getByLabel("Type")).toHaveValue("DELIVERS_TO");
      await page.keyboard.press("Control+Enter");
      await expect(changeForm(page).getByRole("alert")).toHaveText("Say why the link is being changed.");
      await expect(changeForm(page).getByLabel("Why you are changing it")).toBeFocused();
      expect(inspectorWrites).toEqual([]);
      registerCovered("LINK_CHANGE_ACTIONS", "save-needs-a-reason");
      await page.keyboard.type("Delivered, not supplied");
      await page.keyboard.press("Control+Enter");
      await expect(page.locator("#inspector-said")).toHaveText("The link was changed. Its notes moved with it.");
      expect(inspectorWrites.map((w) => w.body)).toEqual([{ reason: "Delivered, not supplied", type: "DELIVERS_TO", properties: {} }]);
      registerCovered("LINK_CHANGE_ACTIONS", "change-the-type-and-save-with-ctrl-enter");
    },
    { snapshots: [DEPOT_WRITE], inspector: writeWorld(), level: "editor", rights: WRITER },
  );
});

test("IK10 (IN33): what stands behind the link is asked before saving, and chosen by keyboard", async ({ page }) => {
  await withLive(
    assets,
    async ({ base, inspectorWrites }) => {
      await toChange(page, base, SAID.direct);
      await page.keyboard.press("Enter");
      await expect(changeForm(page).getByLabel("Type")).toBeFocused();
      await tabTo(page, changeForm(page).getByLabel("Records behind it"));
      await page.keyboard.press("Control+A");
      await page.keyboard.type("2");
      await tabTo(page, changeForm(page).getByLabel("Why you are changing it"));
      await page.keyboard.type("Two deliveries");
      await page.keyboard.press("Control+Enter");
      await expect(changeForm(page).getByRole("alert")).toHaveText("Say what stands behind the link: Direct or Probabilistic.");
      expect(inspectorWrites).toEqual([]);
      await tabTo(page, changeForm(page).getByLabel("Direct"));
      await page.keyboard.press("Space");
      await expect(changeForm(page).getByLabel("Direct")).toBeChecked();
      await page.keyboard.press("Control+Enter");
      await expect(page.locator("#inspector-said")).toHaveText("The link was changed. Its notes moved with it.");
      expect(inspectorWrites.map((w) => w.body)).toEqual([{ reason: "Two deliveries", occurrences: 2 }]);
      registerCovered("LINK_CHANGE_ACTIONS", "choose-what-stands-behind-the-link-before-saving");
    },
    { snapshots: [DEPOT_WRITE], inspector: writeWorld(), level: "editor", rights: WRITER },
  );
});

test("IK11 (IN33): the Author lowers the marking by keyboard, after its confirmation", async ({ page }) => {
  await withLive(
    assets,
    async ({ base, inspectorWrites }) => {
      await toChange(page, base);
      await page.keyboard.press("Enter");
      await expect(changeForm(page).getByLabel("Type")).toBeFocused();
      await tabTo(page, changeForm(page).getByLabel("Marking"));
      await page.keyboard.press("ArrowUp");
      await expect(changeForm(page).getByLabel("Marking")).toHaveValue("OFFICIAL");
      await tabTo(page, changeForm(page).getByLabel("Why you are changing it"));
      await page.keyboard.type("Released to the depot");
      await page.keyboard.press("Control+Enter");
      const confirm = changeForm(page).getByRole("button", { name: "Lower the marking and save" });
      await expect(confirm).toBeFocused();
      expect(inspectorWrites).toEqual([]);
      await page.keyboard.press("Enter");
      await expect(page.locator("#inspector-said")).toHaveText("The link was changed. Its notes moved with it.");
      expect((inspectorWrites[0]?.body as Record<string, unknown>)["confirm_lower"]).toBe(true);
      registerCovered("INSPECTOR_ACTIONS", "lower-a-links-handling-with-a-confirmation-by-keyboard");
    },
    { snapshots: [DEPOT_WRITE], inspector: writeWorld(), level: "author", rights: WRITER },
  );
});

test("IK12 (IN44): Tab to Neighbourhood risk in the inspector, Enter, and the risk page with its table", async ({ page }) => {
  await withLive(
    assets,
    async ({ base }) => {
      await live(page, base);
      await page.keyboard.press("Control+Shift+ArrowRight");
      await page.keyboard.press("Control+Shift+ArrowRight");
      await expect(page.locator("#inspector-heading")).toHaveText("Organisation: Harbour Freight Ltd");
      const link = page.locator("#inspector .inspector__jumps").getByRole("link", { name: "Neighbourhood risk of Harbour Freight Ltd" });
      await tabTo(page, link);
      await page.keyboard.press("Enter");
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Neighbourhood risk");
      await expect(page.locator("main")).toContainText("Of the item you chose: Harbour Freight Ltd.");
      await expect(page.locator("main table tbody tr")).toHaveCount(1);
      await tabTo(page, page.getByRole("link", { name: "Back to the case's live graph" }));
      registerCovered("INSPECTOR_ACTIONS", "score-a-neighbourhoods-risk-by-keyboard");
    },
    { snapshots: [DEPOT], inspector: { ...DEPOT_WORLD, risk: [{ sup: riskOf("sup", [{ name: "Night crew", hops: 1, contribution: 1, summaries: ["Deliveries at night to a closed office"] }]) }] }, rights: ["investigate", "trace_ownership"] },
  );
});

// FE4 (R97; the final prototype's graph screen): the item open in the Inspector has Expand and, beside it, a grey Provenance button.
const lead = (page: Page, which: "expand" | "provenance"): Locator => page.locator(`#inspector [data-inspector-lead="${which}"]`);

/** FC4 (C-2135): the item's provenance, as the route answers it. */
const SUP_PROVENANCE = {"node": {"id": "sup", "label": "Harbour Freight Ltd", "entity_type": "Organisation"}, "state": "asserted", "stays_inferred": false, "extracted_by": null, "extraction_confidence": null, "first_seen": "2026-03-03T00:00:00Z", "last_confirmed": null, "drawn": false, "sources_withheld": false, "sources_per_item": true, "facts": [{"name": "name", "value": "Harbour Freight Ltd"}], "loaded": {"pipeline": "Companies House loader", "run_started_at": "2026-03-02T06:00:00Z", "run_finished_at": "2026-03-02T06:05:00Z"}, "cluster": null, "in_this_case": [], "other_cases": [], "other_cases_limited": false};

test("IK13 (FE4, R97; FC4, C-2135): Provenance beside Expand, by Tab and Enter, opens the item's Provenance page; a Viewer is offered no Expand", async ({ page }) => {
  await withLive(
    assets,
    async ({ base }) => {
      await live(page, base);
      await page.keyboard.press("Control+Shift+ArrowRight");
      await page.keyboard.press("Control+Shift+ArrowRight");
      await expect(page.locator("#inspector-heading")).toHaveText("Organisation: Harbour Freight Ltd");
      await expect(lead(page, "expand")).toHaveCount(0);
      await expect(lead(page, "provenance")).toHaveText("Provenance");
      await expect(lead(page, "provenance")).toHaveClass(/govuk-button--secondary/);
      await expect(lead(page, "provenance")).toHaveAttribute("href", "/cases/provenance?case=k-harbour&node=sup");
      await tabTo(page, lead(page, "provenance"));
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(/\/cases\/provenance\?case=k-harbour&node=sup$/);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Provenance: Harbour Freight Ltd");
      await expect(page.getByRole("heading", { level: 2, name: "Where each fact comes from" })).toBeVisible();
      // The way back to the graph, by Tab and Enter, with the item open in the Inspector.
      await tabTo(page, page.getByRole("link", { name: "Back to the case's graph" }));
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(/\/cases\/graph\?case=k-harbour&node=sup$/);
      registerCovered("INSPECTOR_ACTIONS", "open-an-items-provenance-from-the-inspector-by-keyboard");
    },
    { snapshots: [DEPOT], inspector: DEPOT_WORLD, provenance: { sup: SUP_PROVENANCE } },
  );
});

test("IK14 (FE4, R97): an Editor's Expand in the Inspector, first and green, by Tab and Enter, expands the item as the selection bar's does", async ({ page }) => {
  await withLive(
    assets,
    async ({ base, writes }) => {
      await live(page, base);
      await expect(canvasOf(page)).toHaveAttribute("data-level", "editor");
      await page.keyboard.press("Control+Shift+ArrowRight");
      await page.keyboard.press("Control+Shift+ArrowRight");
      await expect(page.locator("#inspector-heading")).toHaveText("Organisation: Harbour Freight Ltd");
      const before = Number(await canvasOf(page).getAttribute("data-drawn-items"));
      // FC4 (C-2135): Provenance is now a link styled as a button (IK13 follows it), so the row is read by its lead marks.
      const buttons = page.locator("#inspector .inspector__lead [data-inspector-lead]");
      await expect(buttons).toHaveText(["Expand", "Provenance"]);
      await expect(lead(page, "expand")).not.toHaveClass(/govuk-button--secondary/);
      await tabTo(page, lead(page, "expand"));
      await page.keyboard.press("Enter");
      await expect(canvasOf(page)).toHaveAttribute("data-drawn-items", String(before + 2));
      expect(writes.filter((w) => w.path.endsWith("/expand")).map((w) => w.body)).toEqual([{ request: { node_ids: ["sup"], depth: 1 } }]);
      registerCovered("INSPECTOR_ACTIONS", "expand-a-node-from-the-inspector-by-keyboard");
    },
    { snapshots: [DEPOT], inspector: DEPOT_WORLD, level: "editor", world: { around: { sup: { OWNS: 2 } } } },
  );
});

// PV-GRAPH item 5 (the final prototype's graph screen; the owner's look at 17:08, item 3): Links in this case, each item a way to it, and the
// row of links under the heading, by Tab and Enter.
test("IK15 (PV-GRAPH 5): an item named in Links in this case, by Tab and Enter, is chosen on the graph and shown in the Inspector", async ({ page }) => {
  await withLive(
    assets,
    async ({ base }) => {
      await live(page, base);
      await page.keyboard.press("Control+Shift+ArrowRight");
      await page.keyboard.press("Control+Shift+ArrowRight");
      await expect(page.locator("#inspector-heading")).toHaveText("Organisation: Harbour Freight Ltd");
      await expect(part(page, "links").getByRole("heading", { level: 3 })).toHaveText("Links in this case (2)");
      await tabTo(page, part(page, "links").getByRole("link", { name: "Show White van in the Inspector" }));
      await page.keyboard.press("Enter");
      await expect(page.locator("#inspector-heading")).toHaveText("Vehicle: White van");
      await expect(page.locator("#graph")).toHaveAttribute("data-selected-name", "White van");
      // Chosen in place: no new page was opened.
      await expect(page).toHaveURL(new RegExp(`${LIVE_PATH.replace("?", "\\?")}$`));
      registerCovered("INSPECTOR_ACTIONS", "choose-a-linked-item-from-the-inspector-by-keyboard");
    },
    { snapshots: [DEPOT], inspector: DEPOT_WORLD },
  );
});

test("IK16 (PV-GRAPH 5): Relationships under the heading, by Tab and Enter, opens Find connections with From filled in", async ({ page }) => {
  await withLive(
    assets,
    async ({ base }) => {
      await live(page, base);
      await page.keyboard.press("Control+Shift+ArrowRight");
      await page.keyboard.press("Control+Shift+ArrowRight");
      await expect(page.locator("#inspector-heading")).toHaveText("Organisation: Harbour Freight Ltd");
      await tabTo(page, page.locator("#inspector .inspector__jumps").getByRole("link", { name: "Relationships of Harbour Freight Ltd" }));
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(/\/cases\/connections\?case=k-harbour&from_name=Harbour%20Freight%20Ltd$/);
      await expect(page.locator("#connections-from")).toHaveValue("Harbour Freight Ltd");
      registerCovered("INSPECTOR_ACTIONS", "open-an-items-relationships-from-the-inspector-by-keyboard");
    },
    { snapshots: [DEPOT], inspector: DEPOT_WORLD },
  );
});

test("IK17 (PV-GRAPH 5): Show on the map under the heading, by Tab and Enter, opens the graph's map", async ({ page }) => {
  await withLive(
    assets,
    async ({ base }) => {
      await live(page, base);
      await page.keyboard.press("Control+Shift+ArrowRight");
      await page.keyboard.press("Control+Shift+ArrowRight");
      await expect(page.locator("#inspector-heading")).toHaveText("Organisation: Harbour Freight Ltd");
      await tabTo(page, page.locator("#inspector .inspector__jumps").getByRole("link", { name: "Show on the map: Harbour Freight Ltd" }));
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(/\/cases\/map\?case=k-harbour&graph=now$/);
      registerCovered("INSPECTOR_ACTIONS", "show-an-item-on-the-map-from-the-inspector-by-keyboard");
    },
    { snapshots: [DEPOT], inspector: DEPOT_WORLD },
  );
});

test("IK4 (IN16, IN33): every inspector, link events, notes and link change action the live page offers was proved by a case above", () => {
  assertAllCovered("INSPECTOR_ACTIONS", OFFERED_INSPECTOR_ACTIONS);
  assertAllCovered("LINK_EVENTS_ACTIONS", OFFERED_LINK_EVENTS_ACTIONS);
  assertAllCovered("LINK_NOTES_ACTIONS", OFFERED_LINK_NOTES_ACTIONS);
  assertAllCovered("LINK_CHANGE_ACTIONS", OFFERED_LINK_CHANGE_ACTIONS);
});
