/**
 * Admin › Menu, the rights by place (0.7.5 lane B2, FC13; the owner's ruling R101, from TASKS_BY_AREA's decision column and the
 * final prototype's `admin` › Menu). Opened with the kit against recorded Conduit answers, the routes' own shapes
 * (`services/api/admin_menu.py`); scripts off is the kit's `submit`. Synthetic throughout.
 *
 * Which test fails if it is broken (rule 12):
 *  - a built-in role offered a choice, or a custom role's level not offered as its row allows, or the table not the prototype's  -> AM1
 *  - a save sending a cell that did not change, or sending nothing for one that did; no word said after it                      -> AM2
 *  - a refusal swallowed, or said without the Conduit's words, or anything said as saved                                          -> AM3
 *  - Move up or Move down sending anything but the four places reordered once; no word said after it                              -> AM4
 *  - the page drawn for a reader the Conduit refuses (rule 4)                                                                    -> AM5
 *  - the frame drawing the places in any order but the one the rights answer gives                                               -> AM6
 *  - a row that only shows a right (C-2205 (c): Submitted data shows Verify) offered as a choice, or not naming that right          -> AM11
 */
import { JSDOM } from "jsdom";
import { afterEach, describe, expect, it } from "vitest";

import { closeAll, openPage } from "../kit/page.js";
import type { Recording } from "../kit/page.js";
import { checkPage } from "../kit/pageRules.js";
import { submit } from "../kit/scriptsOff.js";
import { openCapturing } from "../batch5/support/capturing.js";
import { buttonProblems, mainActions } from "../batch5/support/controls.js";
import { bannerWords, errorSummaryOf } from "../batch5/support/read.js";
import { rightRefusalProblems } from "../batch5/support/refusal.js";

afterEach(closeAll);

const SECTION = "/admin?section=menu";
// An administrator who also works cases, loads data and works alerts, so the frame offers every place (AM6).
const FRAME = (order = ["glass", "ingest", "rules", "admin"]) => [
  { request: "GET /v1/me/rights", status: 200, body: { rights: ["administer_system", "manage_people", "investigate", "edit_pipelines", "read_alert_queue", "triage_alerts"], place_order: order } },
  { request: "GET /v1/handling-scheme", status: 404, body: { detail: "Not Found" } },
];
const ROWS = [
  { id: "cases", name: "Cases: graph, map, timeline", levels: ["hidden", "read", "work"], shown: [] },
  { id: "board", name: "Board", levels: ["hidden", "work"], shown: [] },
  { id: "reports", name: "Reports", levels: ["hidden", "read"], shown: [] },
  { id: "admin", name: "Admin", levels: ["hidden", "work"], shown: [] },
];
const levels = (cases: string, board: string, reports: string, admin: string) => ({ cases, board, reports, admin });
const MENU = {
  rows: ROWS,
  roles: [
    { id: "analyst", name: "Analyst", built_in: true, levels: levels("work", "work", "read", "hidden") },
    { id: "osprey-admin", name: "Admin", built_in: true, levels: levels("hidden", "hidden", "hidden", "work") },
    { id: "r1", name: "Lead analyst", built_in: false, levels: levels("work", "work", "read", "hidden") },
  ],
  order: ["glass", "ingest", "rules", "admin"],
};
const menu: Recording = { answers: [{ request: "GET /v1/admin/menu", status: 200, body: MENU }, ...FRAME()] };

const docOf = (html: string): Document => new JSDOM(html).window.document;
const words = (el: Element | null | undefined): string => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
/** What the eye reads: the words less what is said to a screen reader alone. */
const seen = (el: Element | null | undefined): string => {
  if (!el) return "";
  const copy = el.cloneNode(true) as Element;
  copy.querySelectorAll(".visually-hidden").forEach((hidden) => hidden.remove());
  return words(copy);
};

describe("Admin › Menu (R101)", () => {
  it("AM1: the rights by place: a row for each place, a column for each role, built-in roles fixed as words, custom roles a choice of the row's levels; the order below", async () => {
    const page = await openPage(SECTION, { recording: menu });
    expect(page.status).toBe(200);
    const doc = docOf(page.html);
    expect(words(doc.querySelector("main h1"))).toBe("Menu");
    const table = doc.querySelector("main table");
    expect(Array.from(table?.querySelectorAll("thead th") ?? []).map((th) => words(th))).toEqual(["Place", "Analyst Built-in, fixed", "Admin Built-in, fixed", "Lead analyst Custom"]);
    const rows = Array.from(table?.querySelectorAll("tbody tr") ?? []);
    expect(rows.map((tr) => words(tr.querySelector("th")))).toEqual(["Cases: graph, map, timeline", "Board", "Reports", "Admin"]);
    // A built-in role's level is words; a custom role's a choice of what its row offers, chosen as the Conduit holds it.
    expect(rows.map((tr) => words(tr.querySelectorAll("td")[0]))).toEqual(["Work", "Work", "Read", "Hidden"]);
    expect(doc.querySelectorAll("main td select").length).toBe(4);
    const board = doc.querySelector<HTMLSelectElement>('select[name="level-r1-board"]');
    expect(Array.from(board?.options ?? []).map((o) => o.textContent?.trim())).toEqual(["Hidden", "Work"]);
    expect(board?.value).toBe("work");
    expect(words(doc.querySelector(`label[for="${board?.id ?? ""}"]`))).toBe("Board for Lead analyst");
    expect(words(doc.querySelector("main form p:last-of-type"))).toBe("Save the custom roles Built-in roles are fixed. To change one, make a new role based on it.");
    expect(mainActions(page.html)).toEqual(["Save the custom roles"]);
    expect(buttonProblems(page.html)).toEqual([]);
    // The order: the four places, Help always last, each with its moves.
    const order = Array.from(doc.querySelectorAll("#menu-order li")).map((li) => seen(li));
    expect(order).toEqual(["1 Analyse networks Move down", "2 Load data Move up Move down", "3 Rules and alerts Move up Move down", "4 Admin Move up", "5 Help (always last)"]);
    await checkPage(page);
  });

  it("AM2: Save the custom roles sends exactly the cells that changed, then says once what was done", async () => {
    const saved = { saved: 1, menu: { ...MENU, roles: MENU.roles.map((r) => (r.id === "r1" ? { ...r, levels: { ...r.levels, reports: "hidden" } } : r)) } };
    const rec: Recording = { answers: [...menu.answers, { request: "PUT /v1/admin/menu", status: 200, body: saved }] };
    const opened = await openCapturing(SECTION, rec);
    try {
      const after = await submit(opened.page, { button: "Save the custom roles" }, { "level-r1-cases": "work", "level-r1-board": "work", "level-r1-reports": "hidden", "level-r1-admin": "hidden" });
      const puts = opened.sent.filter((s) => s.request === "PUT /v1/admin/menu");
      expect(puts.map((p) => JSON.parse(p.body) as unknown)).toEqual([{ changes: [{ role: "r1", row: "reports", level: "hidden" }] }]);
      expect(after.status).toBe(200);
      expect(bannerWords(after.html)).toEqual(["1 change saved. The roles' rights are updated, the change is audited, and people see it from their next page."]);
    } finally {
      await opened.close();
    }
  });

  it("AM3: a refusal is said in the Conduit's words, linked to the choice that asked for it, and nothing is said as saved", async () => {
    const refusal = { detail: { error: "admin_needs_an_administrators_role", message: "Admin can only go to a role for administrators: make one based on Administrator" } };
    const rec: Recording = { answers: [...menu.answers, { request: "PUT /v1/admin/menu", status: 409, body: refusal }] };
    const opened = await openCapturing(SECTION, rec);
    try {
      const after = await submit(opened.page, { button: "Save the custom roles" }, { "level-r1-cases": "work", "level-r1-board": "work", "level-r1-reports": "read", "level-r1-admin": "work" });
      expect(after.status).toBe(400);
      const summary = errorSummaryOf(after.html);
      expect(summary?.items).toEqual([{ words: "Admin can only go to a role for administrators: make one based on Administrator", href: "#level-r1-admin" }]);
      expect(bannerWords(after.html)).toEqual([]);
      // The choice the person made is kept on the page they are sent back to.
      expect(docOf(after.html).querySelector<HTMLSelectElement>('select[name="level-r1-admin"]')?.value).toBe("work");
    } finally {
      await opened.close();
    }
  });

  it("AM4: Move down sends the four places with that one moved, then says the order is saved", async () => {
    const rec: Recording = { answers: [...menu.answers, { request: "PUT /v1/admin/menu/order", status: 200, body: { order: ["ingest", "glass", "rules", "admin"] } }] };
    const opened = await openCapturing(SECTION, rec);
    try {
      const after = await submit(opened.page, { button: "Move down Analyse networks" }, {});
      const puts = opened.sent.filter((s) => s.request === "PUT /v1/admin/menu/order");
      expect(puts.map((p) => JSON.parse(p.body) as unknown)).toEqual([{ order: ["ingest", "glass", "rules", "admin"] }]);
      expect(bannerWords(after.html)).toEqual(["The menu's order is saved. Everyone sees it from their next page."]);
    } finally {
      await opened.close();
    }
  });

  it("AM5: a reader the Conduit refuses is told the right they lack, as every Admin section tells it (slice A11), with nothing of the menu", async () => {
    const page = await openPage(SECTION, { recording: { answers: [{ request: "GET /v1/admin/menu", status: 403, body: { detail: { error: "right_required", right: "manage_people" } } }, ...FRAME()] } });
    expect(rightRefusalProblems(page, "manage_people")).toEqual([]);
    expect(page.text).not.toContain("Lead analyst");
  });

  it("AM6: the frame draws the places in the menu's order, as the rights answer gives it", async () => {
    const page = await openPage(SECTION, { recording: { answers: [{ request: "GET /v1/admin/menu", status: 200, body: { ...MENU, order: ["rules", "glass", "ingest", "admin"] } }, ...FRAME(["rules", "glass", "ingest", "admin"])] } });
    const places = Array.from(docOf(page.html).querySelectorAll("header nav a")).map((a) => words(a)).filter((w) => ["Analyse networks", "Load data", "Rules and alerts", "Admin"].includes(w));
    expect(places).toEqual(["Rules and alerts", "Analyse networks", "Load data", "Admin"]);
  });
});

describe("Admin › Menu: the Conduit's other answers to a save (FC13 review S5)", () => {
  const save = { "level-r1-cases": "work", "level-r1-board": "hidden", "level-r1-reports": "read", "level-r1-admin": "hidden" };
  const refusedWith = async (status: number, body: unknown) => {
    const rec: Recording = { answers: [...menu.answers, { request: "PUT /v1/admin/menu", status, body }] };
    const opened = await openCapturing(SECTION, rec);
    try {
      return await submit(opened.page, { button: "Save the custom roles" }, save);
    } finally {
      await opened.close();
    }
  };

  it("AM7: a level the row does not offer (422) is said in the Conduit's words, the choice kept, nothing said as saved", async () => {
    const after = await refusedWith(422, { detail: { error: "level_not_offered", message: "Board offers hidden, work, not read" } });
    expect(after.status).toBe(400);
    expect(errorSummaryOf(after.html)?.items.map((i) => i.words)).toEqual(["Board offers hidden, work, not read"]);
    expect(bannerWords(after.html)).toEqual([]);
    expect(docOf(after.html).querySelector<HTMLSelectElement>('select[name="level-r1-board"]')?.value).toBe("hidden");
  });

  it("AM8: a row whose rights open no place alone (409 needs_its_place) is said in the Conduit's words", async () => {
    const words = "Board can only be given to a role that opens Analyse networks: give it Read or Work on Cases: graph, map, timeline first";
    const after = await refusedWith(409, { detail: { error: "needs_its_place", message: words } });
    expect(after.status).toBe(400);
    expect(errorSummaryOf(after.html)?.items.map((i) => i.words)).toEqual([words]);
  });

  it("AM9: a role no longer there (404) is said, nothing saved, the choices kept", async () => {
    const after = await refusedWith(404, { detail: { error: "no_such_role" } });
    expect(after.status).toBe(400);
    expect(errorSummaryOf(after.html)?.items.map((i) => i.words)).toEqual(["A role you changed is no longer there, so nothing was saved. The table shows the roles there are now."]);
    expect(bannerWords(after.html)).toEqual([]);
  });

  it("AM11: a row that only shows a right (C-2205 (c): Submitted data opens on Verify, given on each role's page) is words for every role, never a choice", async () => {
    const submitted = { id: "submitted", name: "Submitted data", levels: [], shown: ["verify_submitted"] };
    const body = {
      ...MENU,
      rows: [ROWS[0], ROWS[1], submitted, ROWS[2], ROWS[3]],
      roles: MENU.roles.map((r) => ({ ...r, levels: { ...r.levels, submitted: r.id === "analyst" ? "work" : "hidden" } })),
    };
    const page = await openPage(SECTION, { recording: { answers: [{ request: "GET /v1/admin/menu", status: 200, body }, ...FRAME()] } });
    expect(page.status).toBe(200);
    const doc = docOf(page.html);
    const row = Array.from(doc.querySelectorAll("main table tbody tr")).find((tr) => words(tr.querySelector("th")) === "Submitted data");
    expect(Array.from(row?.querySelectorAll("td") ?? []).map((td) => words(td))).toEqual(["Verify, given on each role's page", "Hidden", "Hidden"]);
    // The custom role's cell is words too: the grid never gives or takes Verify, so a save cannot send it.
    expect(doc.querySelector('select[name="level-r1-submitted"]')).toBeNull();
    expect(doc.querySelectorAll("main td select").length).toBe(4);
    await checkPage(page);
  });

  it("AM10: a refusal for want of the right at the save (403) is the page a refused reader gets, nothing saved", async () => {
    const after = await refusedWith(403, { detail: { error: "right_required", right: "manage_people" } });
    expect(after.status).toBeGreaterThanOrEqual(403);
    expect(after.text).not.toContain("change saved");
  });
});
