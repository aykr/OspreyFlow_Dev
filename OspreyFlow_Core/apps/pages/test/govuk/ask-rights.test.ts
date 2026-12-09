/**
 * The case's Ask page says which right a refusal is for (0.7.5 batch 3, slice A2; REQ-044, the F1 look of 2 December 2026, finding 3:
 * "a refusal shows as Page not found"), run with the kit against recorded answers (`test/recorded/ask-*.json`).
 *
 * The routes check the right before the case (`require_right`, then the case's gate), so a 403 `right_required` is the same for any
 * case, one that does not exist included: saying the right reveals nothing of the case. A 404 (no level, another unit, no such case)
 * stays the page of a path nothing serves (rule 3).
 *
 * Which test fails if it is broken (rule 12):
 *  - the conversation's read refused for a right said as "Page not found", or naming the right by its code             -> A2a (shown red
 *    by its plants: the not-found page the page drew before, and the right's code in place of its name)
 *  - a 404 said as anything but the page of a path nothing serves                                                       -> A2b
 *  - the question's form left out with no word of the right or the level it needs                                      -> A2c
 *  - a post refused for a right (an ask, a check, Show all on graph) not saying which, or for the level not saying so   -> A2d
 *  - any of these pages breaking an every-page rule (the kit's `checkPage`)                                             -> A2a to A2d
 */
import { JSDOM } from "jsdom";
import { afterEach, describe, expect, it } from "vitest";

import { ACTION_WORDS, ASK_FORM_WORDS, REVIEW_WORDS } from "../../server/views/askWords.js";
import { NOT_FOUND } from "../../server/views/notFoundWords.js";
import { closeAll, openPage } from "../kit/page.js";
import { announced, checkPage } from "../kit/pageRules.js";
import { submit } from "../kit/scriptsOff.js";

afterEach(closeAll);

const ASK = "/cases/ask?case=c-harbour";
const ADMIN = "Ask an administrator to give it to you.";

const mainText = (html: string): string => (new JSDOM(html).window.document.querySelector("main")?.textContent ?? "").replace(/\s+/g, " ").trim();

/** REQ-044 for a right: the page says the right by its name, and to ask an administrator; never "Page not found", never the code. */
function rightProblems(page: { status: number; html: string }, name: string, code: string): string[] {
  const found: string[] = [];
  const text = mainText(page.html);
  if (page.status !== 403) found.push(`the refusal answered ${page.status}, not 403`);
  if (text.includes(NOT_FOUND.title) || text.includes(NOT_FOUND.message)) found.push("the refusal is said as a page that could not be found");
  if (!text.includes(`“${name}”`)) found.push(`the right “${name}” is not named`);
  if (!text.includes(ADMIN)) found.push("the page does not say to ask an administrator");
  if (new RegExp(`\\b${code}\\b`).test(text)) found.push(`the right's code ${code} is on the page`);
  if (!announced(page.html).includes(`“${name}”`)) found.push("the refusal is not announced");
  return found;
}

/** The question's form, in the main landmark. */
const hasForm = (html: string): boolean => new JSDOM(html).window.document.querySelector("main textarea[name='question']") !== null;

describe("the case's Ask page says which right a refusal is for (slice A2)", () => {
  it("A2a: without the right to investigate, the conversation's read says the right and to ask an administrator, not Page not found", async () => {
    const page = await openPage(ASK, { recording: "ask-no-investigate" });
    expect(rightProblems(page, "Investigate", "investigate")).toEqual([]);
    await checkPage(page);
    // After the refused read nothing more is asked (the frame's own read of the handling scheme aside).
    expect(page.calls.filter((c) => c !== "GET /v1/handling-scheme")).toEqual(["GET /v1/investigations/c-harbour/questions", "GET /v1/me/rights"]);

    // Rule 15: the check is red for the not-found page the page drew before, and for the right's code in place of its name.
    const notFound = await openPage("/nothing-is-served-here", { recording: "ask-no-investigate" });
    expect(rightProblems({ status: 403, html: notFound.html }, "Investigate", "investigate")).toContain("the refusal is said as a page that could not be found");
    expect(rightProblems({ ...page, html: page.html.replace(/“Investigate”/g, "investigate") }, "Investigate", "investigate")).toContain("the right's code investigate is on the page");
  }, 30_000);

  it("A2b: no level, another unit or no such case stays the page of a path nothing serves, naming no right", async () => {
    const page = await openPage(ASK, { recording: "ask-no-case" });
    const unknown = await openPage("/nothing-is-served-here", { recording: "ask-no-case" });
    expect(page.status).toBe(404);
    expect(mainText(page.html)).toBe(mainText(unknown.html));
    expect(mainText(page.html)).not.toMatch(/right|administrator/i);
  }, 30_000);

  it("A2c: the form left out says what it needs: the right to ask the model, or the Editor's or the Author's level", async () => {
    const noRight = await openPage(ASK, { recording: "ask-no-ask-model" });
    expect(noRight.status).toBe(200);
    await checkPage(noRight);
    expect(hasForm(noRight.html)).toBe(false);
    expect(mainText(noRight.html)).toContain(ASK_FORM_WORDS.needsRight("Ask model"));
    expect(mainText(noRight.html)).toContain(ADMIN);

    const viewer = await openPage(ASK, { recording: "ask-viewer" });
    expect(viewer.status).toBe(200);
    await checkPage(viewer);
    expect(hasForm(viewer.html)).toBe(false);
    expect(mainText(viewer.html)).toContain(ASK_FORM_WORDS.needsLevel);
    expect(mainText(viewer.html)).not.toContain(ADMIN);
  }, 30_000);

  it("A2d: a post refused for a right says which; one refused for the level says the level", async () => {
    const page = await openPage(ASK, { recording: "ask-refused" });
    expect(hasForm(page.html)).toBe(true);
    const asked = await submit(page, { button: ASK_FORM_WORDS.ask }, { question: "Who rented the unit in March?" });
    expect(rightProblems(asked, "Ask model", "ask_model")).toEqual([]);
    await checkPage(asked);
    const checked = await submit(page, { button: ASK_FORM_WORDS.check }, { question: "Who rented the unit in March?" });
    expect(rightProblems(checked, "Ask model", "ask_model")).toEqual([]);
    const button = (words: string): string =>
      (Array.from(new JSDOM(page.html).window.document.querySelectorAll("main button")).find((b) => (b.textContent ?? "").trim() === words)?.textContent ?? "").trim();
    const shown = await submit(page, { button: button(ACTION_WORDS.showAll) }, {});
    expect(rightProblems(shown, "Investigate", "investigate")).toEqual([]);
    await checkPage(shown);
    // The review's 403 is the case's level, not a right: said as the level, and no right is named.
    const reviewed = await submit(page, { button: button(REVIEW_WORDS.accept) }, {});
    expect(reviewed.status).toBe(403);
    expect(mainText(reviewed.html)).toContain(REVIEW_WORDS.cannotLede);
    expect(mainText(reviewed.html)).not.toContain(ADMIN);
  }, 30_000);
});
