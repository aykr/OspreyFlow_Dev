/**
 * Batch 9 (0.7.5), part T: Rules and alerts as one side menu, a tree (ruling R52; the walkthrough v0.5). Alert rules (one kind of item,
 * several items, hotlists, screening lists, all alert rules), then Alerts (open, closed), then Reports, drawn by the pack's side
 * navigation component (`packages/themes/govuk/ui/sideNav.njk`) on every page of the place, the current leaf said and not linked.
 *
 * Which test fails if the tree is broken (rule 12):
 *  - the component links its current leaf, drops a leaf with no address, or puts the page beside nothing   -> B9T1, B9T2
 */
import { JSDOM } from "jsdom";
import nunjucks from "nunjucks";
import { describe, expect, it } from "vitest";

import { packTemplateFolders } from "../../server/pack.js";

/** The pack's side navigation, called with `params`, and with `body` beside it when one is given (a `call` block). */
function renderSideNav(params: unknown, body?: string): string {
  const env = new nunjucks.Environment(new nunjucks.FileSystemLoader(packTemplateFolders("govuk")), { autoescape: true });
  const call = body === undefined ? `{{ sideNav(p) }}` : `{% call sideNav(p) %}${body}{% endcall %}`;
  return env.renderString(`{% from "ui/sideNav.njk" import sideNav %}${call}`, { p: params });
}

const SAMPLE = {
  label: "Rules and alerts",
  groups: [
    { heading: "Alert rules", items: [{ text: "One kind of item", href: "/rules?case=c&new=1" }, { text: "All alert rules", current: true }] },
    { heading: "Alerts", items: [{ text: "Open alerts", href: "/alert-queue?case=c" }, { text: "Closed alerts" }] },
  ],
};

describe("batch 9, part T: the pack's side navigation", () => {
  it("B9T1: groups each with a heading and its leaves; the current leaf is aria-current and not a link; a leaf with no address is words", () => {
    const dom = new JSDOM(renderSideNav(SAMPLE));
    const doc = dom.window.document;
    const nav = doc.querySelector("nav[aria-label='Rules and alerts']");
    expect(nav).not.toBeNull();
    expect(Array.from(nav!.querySelectorAll("h2")).map((h) => h.textContent?.trim())).toEqual(["Alert rules", "Alerts"]);
    const leaves = Array.from(nav!.querySelectorAll("li")).map((li) => [li.textContent?.trim(), li.querySelector("a")?.getAttribute("href") ?? null]);
    expect(leaves).toEqual([
      ["One kind of item", "/rules?case=c&new=1"],
      ["All alert rules", null],
      ["Open alerts", "/alert-queue?case=c"],
      ["Closed alerts", null],
    ]);
    const current = nav!.querySelectorAll("[aria-current]");
    expect(Array.from(current).map((el) => [el.textContent?.trim(), el.getAttribute("aria-current"), el.tagName])).toEqual([["All alert rules", "page", "STRONG"]]);
    dom.window.close();
  });

  it("B9T2: called around a page's content, the menu stands beside the content (stacked on a narrow screen); with no tree, the content alone", () => {
    const html = renderSideNav(SAMPLE, "<h1>All alert rules</h1>");
    const dom = new JSDOM(html);
    const row = dom.window.document.querySelector(".govuk-grid-row");
    expect(row).not.toBeNull();
    const columns = Array.from(row!.children);
    expect(columns.map((c) => c.className)).toEqual(["govuk-grid-column-one-quarter", "govuk-grid-column-three-quarters"]);
    expect(columns[0]?.querySelector("nav[aria-label='Rules and alerts']")).not.toBeNull();
    expect(columns[1]?.querySelector("h1")?.textContent).toBe("All alert rules");
    dom.window.close();
    expect(renderSideNav(undefined, "<h1>Alone</h1>").trim()).toBe("<h1>Alone</h1>");
    expect(renderSideNav({ label: "Rules and alerts", groups: [] }, "<h1>Alone</h1>").trim()).toBe("<h1>Alone</h1>");
  });
});
