/**
 * FE5 (R97; the final prototype's search screen): "How are these connected?" from a case's search. Each result has a Choose box; the
 * page says "Choose 2 to 25 results."; the secondary button sends what is chosen. With 2 to 25 the page answers 303 to the case's graph
 * with each chosen item in the address (`choose=`), which the graph's module selects on arrival; with fewer or more it draws the search
 * again with an error summary, "Choose between 2 and 25 results", and the choices kept. The form is a GET, so it all works with scripts
 * off; the boxes join it by their `form` attribute, since each result's row also holds the add's own POST form (GG2f1b).
 *
 * Which test fails if it is broken (rule 12):
 *  - a result with no Choose box, a box not named by the result, or not in the connect form; the button primary or not a submit;
 *    the hint missing; the box drawn with the pack's raw classes in the page's own template in place of `ui/choose.njk`     -> CN1
 *  - two results chosen not landing on the case's graph with both, in order, or the search asked again on the way             -> CN2
 *  - one, none or twenty-six chosen sent anywhere but back to the search, with the error said and linked, the choices lost    -> CN3
 *  - the graph page passing a choice of the wrong size, a repeated item, or an id it should not carry to its module           -> CN4
 *  - the module's choice not selecting what is on the graph, or not saying how many are not                                   -> CN5
 *  - the search's limit and the graph's Shift-click limit drifting apart                                                      -> CN6
 */
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { JSDOM } from "jsdom";
import { afterEach, describe, expect, it } from "vitest";

import { MAX_CHOSEN, CHOOSE_WORDS, chosenFromSearch } from "../../modules/graph/liveSelection.js";
import { CONNECT_LEAST, CONNECT_MOST, CONNECT_WORDS, graphChoice } from "../../server/searchConnect.js";
import { checkPage } from "../kit/pageRules.js";
import { closeAll, openPage } from "../kit/page.js";
import type { OpenedPage } from "../kit/page.js";
import { submit } from "../kit/scriptsOff.js";

const PAGES_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const CASE = "c-quay";
const SEARCH = `POST /v1/investigations/${CASE}/search`;
const RESULTS = `/cases/search?case=${CASE}&q=harbour`;
const NODES = ["nd-harbour-office", "nd-harbour-master", "nd-harbour-note"];

afterEach(closeAll);

const doc = (page: Pick<OpenedPage, "html">): Document => new JSDOM(page.html).window.document;

/** The searches the page has asked of the Conduit so far (the kit's own record, `calls`, shared by every request to the page's app). */
const searchesOf = (page: OpenedPage): number => page.calls.filter((call) => call === SEARCH).length;

describe("How are these connected? from a case's search (FE5, R97)", () => {
  it("CN1: each result has a Choose box named by it, in the connect form, with the hint and a secondary button", async () => {
    const page = await openPage(RESULTS, { recording: "search-results" });
    expect(page.status).toBe(200);
    await expect(checkPage(page)).resolves.toBeUndefined();
    const d = doc(page);
    const main = d.querySelector("main") as HTMLElement;
    const form = main.querySelector("form#search-connect") as HTMLFormElement;
    expect(form).not.toBeNull();
    expect(form.getAttribute("method")).toBe("get");
    expect(form.getAttribute("action")).toBe("/cases/search");
    const hidden = Object.fromEntries(Array.from(form.querySelectorAll<HTMLInputElement>("input[type=hidden]")).map((i) => [i.name, i.value]));
    expect(hidden).toMatchObject({ case: CASE, q: "harbour" });
    const button = Array.from(form.querySelectorAll("button")).find((b) => (b.textContent ?? "").trim() === CONNECT_WORDS.button) as HTMLButtonElement;
    expect(button).toBeDefined();
    expect(button.className).toContain("govuk-button--secondary");
    expect(button.getAttribute("type") ?? "submit").toBe("submit");
    expect(main.textContent).toContain("Choose 2 to 25 results.");
    // The table's first column is the Choose column, its header said to a screen reader alone.
    const firstHead = main.querySelector("thead th") as HTMLElement;
    expect((firstHead.textContent ?? "").trim()).toBe("Choose");
    expect(firstHead.querySelector(".govuk-visually-hidden")).not.toBeNull();
    const rows = Array.from(main.querySelectorAll("tbody tr"));
    expect(rows).toHaveLength(3);
    // The name stays each row's header (the Choose box is a cell before it), its words the header's first text.
    const names = rows.map((row) => (row.querySelector("th[scope=row]")?.childNodes[0]?.textContent ?? "").trim());
    expect(names.every((name) => name !== "")).toBe(true);
    rows.forEach((row, i) => {
      const box = row.querySelector<HTMLInputElement>("input[type=checkbox]") as HTMLInputElement;
      expect(box, `row ${i}`).not.toBeNull();
      expect(box.name).toBe("choose");
      expect(box.value).toBe(NODES[i]);
      expect(box.getAttribute("form")).toBe("search-connect");
      expect(box.form).toBe(form);
      expect(box.checked).toBe(false);
      expect((box.labels?.[0]?.textContent ?? "").trim()).toBe(`Choose ${names[i]}`);
      expect(box.closest("td")).toBe(row.firstElementChild);
    });
    // The page's own template names the pack's component, never the box's classes (the seam check's rule).
    const template = readFileSync(join(PAGES_DIR, "views", "search.njk"), "utf8");
    expect(template).toContain('{% from "ui/choose.njk" import choose %}');
    expect(existsSync(join(PAGES_DIR, "ui-contract", "choose.json"))).toBe(true);
  }, 30_000);

  it("CN2: two results chosen and the button pressed land on the case's graph with both, in the order chosen, and ask no search on the way", async () => {
    const page = await openPage(RESULTS, { recording: "search-results" });
    const before = searchesOf(page);
    expect(before).toBe(1);
    const res = await submit(page, { button: CONNECT_WORDS.button }, { choose: [NODES[0] as string, NODES[1] as string] });
    // FC2 (R97): the graph opens on its Analyse panel, How are these connected? for those chosen (the kit's address leaves out the
    // `#analyse` the redirect ends with).
    expect(res.url).toBe(`/cases/graph?case=${CASE}&analyse=connected&choose=nd-harbour-office&choose=nd-harbour-master`);
    expect(searchesOf(page)).toBe(before);
  }, 30_000);

  it("CN3: one, none or twenty-six chosen: the search again, the error said and linked to the first box, and the choices kept", async () => {
    const too = Array.from({ length: 26 }, (_, i) => `nd-x${i}`);
    for (const [name, chosen] of [
      ["one", [NODES[0] as string]],
      ["none", []],
      ["twenty-six", too],
    ] as [string, string[]][]) {
      const page = await openPage(RESULTS, { recording: "search-results" });
      const fields: Record<string, string[]> = chosen.length ? { choose: chosen } : {};
      const res = await submit(page, { button: CONNECT_WORDS.button }, fields);
      expect(res.status, name).toBe(422);
      expect(res.url.startsWith("/cases/search?"), name).toBe(true);
      await expect(checkPage(res), name).resolves.toBeUndefined();
      const d = doc(res);
      const summary = d.querySelector(".govuk-error-summary") as HTMLElement;
      expect(summary, name).not.toBeNull();
      const link = summary.querySelector("a") as HTMLAnchorElement;
      expect((link.textContent ?? "").trim(), name).toBe("Choose between 2 and 25 results");
      expect(link.getAttribute("href"), name).toBe("#choose-1");
      expect(d.getElementById("choose-1"), name).not.toBeNull();
      // The results are drawn again, each box as it was sent.
      const boxes = Array.from(d.querySelectorAll<HTMLInputElement>("input[name=choose]"));
      expect(boxes.map((b) => b.checked), name).toEqual(NODES.map((n) => chosen.includes(n)));
    }
  }, 60_000);

  it("CN4: the graph page carries 2 to 25 distinct chosen items to its module, and nothing else", async () => {
    expect(graphChoice({ choose: ["a", "b"] })).toEqual(["a", "b"]);
    expect(graphChoice({ choose: Array.from({ length: 25 }, (_, i) => `n${i}`) })).toHaveLength(25);
    expect(graphChoice({})).toBeUndefined();
    expect(graphChoice({ choose: "a" })).toBeUndefined();
    expect(graphChoice({ choose: ["a", "a"] })).toBeUndefined();
    expect(graphChoice({ choose: Array.from({ length: 26 }, (_, i) => `n${i}`) })).toBeUndefined();
    expect(graphChoice({ choose: ["a", ""] })).toBeUndefined();
    expect(graphChoice({ choose: ["a", { b: "c" }] })).toBeUndefined();
    expect(graphChoice({ choose: ["a", "x".repeat(201)] })).toBeUndefined();
    const dataOf = (page: OpenedPage): Record<string, unknown> => JSON.parse(doc(page).getElementById("page-data")?.textContent ?? "{}") as Record<string, unknown>;
    const chosen = await openPage("/cases/graph?case=c-harbour&choose=s-a&choose=s-b", { recording: "graph" });
    expect(chosen.status).toBe(200);
    expect(dataOf(chosen)["choose"]).toEqual(["s-a", "s-b"]);
    const one = await openPage("/cases/graph?case=c-harbour&choose=s-a", { recording: "graph" });
    expect(one.status).toBe(200);
    expect(dataOf(one)).not.toHaveProperty("choose");
  }, 30_000);

  it("CN5: the graph selects the chosen items it holds and says how many of them it does not", () => {
    const on = new Set(["a", "b", "c"]);
    const holds = (id: string): boolean => on.has(id);
    expect(chosenFromSearch(["a", "b"], holds)).toEqual({ ring: ["a", "b"], says: "2 chosen from your search." });
    expect(chosenFromSearch(["c", "x", "a"], holds)).toEqual({ ring: ["c", "a"], says: "2 chosen from your search. 1 of them is not on the graph." });
    expect(chosenFromSearch(["x", "y", "a"], holds)).toEqual({ ring: ["a"], says: "1 chosen from your search. 2 of them are not on the graph." });
    expect(chosenFromSearch(["x", "y"], holds)).toEqual({ ring: [], says: "None of the 2 chosen from your search is on the graph." });
    expect(CHOOSE_WORDS.chosen(3)).toBe("3 chosen from your search.");
  });

  it("CN6: the search's limits are the graph's: 2 to 25", () => {
    expect([CONNECT_LEAST, CONNECT_MOST]).toEqual([2, 25]);
    expect(CONNECT_MOST).toBe(MAX_CHOSEN);
    expect(CONNECT_WORDS).toMatchObject({ button: "How are these connected?", hint: "Choose 2 to 25 results.", error: "Choose between 2 and 25 results" });
  });
});
