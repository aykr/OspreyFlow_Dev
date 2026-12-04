/**
 * Batch 8 (0.7.5; the owner's ruling R50 F): the AI mark, and every answer on the Ask page labelled "Suggested by AI".
 *
 * What the built Ask page labelled before this slice (read at d4b06cb82: `server/ask.ts`, `views/ask.njk`, `server/views/askWords.ts`):
 * each answer says which engine answered ("Answered by …", or that it was not recorded) and what was read, and the model's proposals are
 * "Proposed by the model" with the note that a proposal is a suggestion, not a fact. Nothing said that an answer is suggested by AI, and
 * there was no AI mark anywhere. So this slice builds the mark (a placeholder pack component, `ui/aiMark.njk`, with its contract) and the
 * label on each answer; the mark on the Ask control is drawn by the case bar (R50 B, `case-bar.test.ts`).
 *
 * Which test fails if it is broken (rule 12):
 *  - the mark drawn alone, with no words beside it (REQ-012)                                          -> B8F1
 *  - the mark hidden from a screen reader where the words beside it do not say AI, or read out twice
 *    where they do                                                                                     -> B8F2
 *  - an answer on the Ask page not labelled "Suggested by AI" with the line to check it                -> B8F3
 *  - the words not exported for the graph page to reuse                                                -> B8F4
 */
import { JSDOM } from "jsdom";
import { afterEach, describe, expect, it, vi } from "vitest";

import nunjucks from "nunjucks";

import { DEFAULT_PACK, packTemplateFolders } from "../../server/pack.js";
import * as askWords from "../../server/views/askWords.js";
import { closeAll, openPage } from "../kit/page.js";
import { checkPage } from "../kit/pageRules.js";

afterEach(closeAll);
vi.setConfig({ testTimeout: 30_000 });

/** One component of the default pack, rendered as a page calls it (as `test/kit/pack.test.ts` renders each). */
function renderComponent(pack: typeof DEFAULT_PACK, name: string, params: unknown): string {
  const env = new nunjucks.Environment(new nunjucks.FileSystemLoader(packTemplateFolders(pack)), { autoescape: true });
  return env.renderString(`{% from "ui/${name}.njk" import ${name} %}{{ ${name}(p) }}`, { p: params });
}

const dom = (html: string): Document => new JSDOM(`<!DOCTYPE html><body>${html}</body>`).window.document;
/** The words a screen reader is given: the text, leaving out what is hidden from it. */
const spoken = (el: Element): string => {
  const copy = el.cloneNode(true) as Element;
  for (const hidden of Array.from(copy.querySelectorAll("[aria-hidden='true']"))) hidden.remove();
  return (copy.textContent ?? "").replace(/\s+/g, " ").trim();
};

describe("the AI mark, a pack component (R50 F; REQ-012)", () => {
  it("B8F1: the mark says AI, always with its words beside it; given no words it draws nothing", () => {
    const d = dom(renderComponent(DEFAULT_PACK, "aiMark", { words: "Suggested by AI" }));
    const mark = d.querySelector("[data-ai-mark]");
    expect(mark?.textContent?.trim()).toBe("AI");
    expect((mark?.parentElement?.textContent ?? "").replace(/\s+/g, " ").trim()).toBe("AI Suggested by AI");
    // Never alone: a mark with no words is no mark.
    expect(dom(renderComponent(DEFAULT_PACK, "aiMark", {})).querySelector("[data-ai-mark]")).toBeNull();
    expect(dom(renderComponent(DEFAULT_PACK, "aiMark", { words: "" })).querySelector("[data-ai-mark]")).toBeNull();
  });

  it("B8F2: hidden from a screen reader only where the words already say AI; a link drawn as a button keeps its words", () => {
    const says = dom(renderComponent(DEFAULT_PACK, "aiMark", { words: "Ask AI about this case" }));
    expect(says.querySelector("[data-ai-mark]")?.getAttribute("aria-hidden")).toBe("true");
    expect(spoken(says.body)).toBe("Ask AI about this case");
    const silent = dom(renderComponent(DEFAULT_PACK, "aiMark", { words: "Suggested answer" }));
    expect(silent.querySelector("[data-ai-mark]")?.getAttribute("aria-hidden")).toBeNull();
    expect(spoken(silent.body)).toBe("AI Suggested answer");
    // "AI" inside another word ("AIRPORT", "Kaiser") is not the words saying AI.
    expect(dom(renderComponent(DEFAULT_PACK, "aiMark", { words: "Airport notes" })).querySelector("[data-ai-mark]")?.getAttribute("aria-hidden")).toBeNull();
    const link = dom(renderComponent(DEFAULT_PACK, "aiMark", { words: "Ask AI about this case", href: "/cases/ask?case=c-quay" })).querySelector("a");
    expect(link?.getAttribute("href")).toBe("/cases/ask?case=c-quay");
    expect(link?.querySelector("[data-ai-mark]")).not.toBeNull();
    expect(link?.className).toContain("govuk-button--secondary");
    expect(spoken(link as Element)).toBe("Ask AI about this case");
  });
});

describe("every answer on the Ask page is labelled (R50 F)", () => {
  it("B8F3: each answer of the conversation says Suggested by AI, with the mark, and to check it against the case", async () => {
    const page = await openPage("/cases/ask?case=c-harbour", { recording: "ask-editor" });
    expect(page.status).toBe(200);
    const d = new JSDOM(page.html).window.document;
    const answers = Array.from(d.querySelectorAll("main ol > li"));
    expect(answers).toHaveLength(5);
    for (const answer of answers) {
      const label = answer.querySelector("[data-ai-label]");
      expect(label, answer.querySelector("h2")?.textContent ?? "").not.toBeNull();
      expect(spoken(label as Element)).toBe("Suggested by AI. Check it against the case before you rely on it.");
      expect(label?.querySelector("[data-ai-mark]")?.textContent?.trim()).toBe("AI");
      // Under its question, before the answer's own words and who answered.
      const parts = Array.from(answer.children);
      expect(parts[0]?.tagName).toBe("H2");
      const answeredBy = parts.findIndex((p) => /^(Answered by|The model that answered)/.test(p.textContent ?? ""));
      expect(answeredBy).toBeGreaterThan(0);
      expect(parts.indexOf(label as Element)).toBeGreaterThan(0);
      expect(parts.indexOf(label as Element)).toBeLessThan(answeredBy - 1);
    }
    await checkPage(page);
  });

  it("B8F4: the words are exported from askWords.ts, for the graph page to reuse", () => {
    const words = askWords as unknown as Record<string, unknown>;
    expect(words["suggestedByAi"]).toBe("Suggested by AI");
    expect(words["checkAgainstCase"]).toBe("Check it against the case before you rely on it.");
  });
});
