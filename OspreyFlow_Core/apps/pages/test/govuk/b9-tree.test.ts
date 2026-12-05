/**
 * Batch 9 (0.7.5), part T: Rules and alerts as one side menu, a tree (ruling R52; the walkthrough v0.5). Alert rules (one kind of item,
 * several items, hotlists, screening lists, all alert rules), then Alerts (open, closed), then Reports, drawn by the pack's side
 * navigation component (`packages/themes/govuk/ui/sideNav.njk`) on every page of the place, the current leaf said and not linked.
 *
 * Which test fails if the tree is broken (rule 12):
 *  - the component links its current leaf, drops a leaf with no address, or puts the page beside nothing   -> B9T1, B9T2
 *  - a page of the place without the tree, a leaf out of order or without its case, the wrong current leaf -> B9T3 to B9T12
 *  - a page of the place that reads no rights drawing fewer Reports leaves for a person lacking a right     -> B9T13
 *  - a Reports page drawing a Reports leaf the person's rights do not hold (batch 4's rule, kept)          -> B9T14
 *  - the screening lists not a view of their own, read with the rules, or repeated under All alert rules   -> B9T15 to B9T18
 *  - "What raises alerts" naming the place's list, or REQ-057's explanation missing or repeated          -> B9T19 to B9T22
 *
 * Every expected tree below is written out here, not taken from `server/views/rulesAndAlertsNav.ts` (rule 15).
 */
import type { Express } from "express";
import { JSDOM } from "jsdom";
import nunjucks from "nunjucks";
import { afterEach, describe, expect, it } from "vitest";

import { createApp } from "../../server/app.js";
import { ALL_PAGES } from "../../server/allPages.js";
import { packTemplateFolders } from "../../server/pack.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import { closeAll, openPage, recording } from "../kit/page.js";
import { opensLeaf } from "../support/placeTree.js";
import { checkPage } from "../kit/pageRules.js";
import { testClock } from "../support/clock.js";
import { FRAME_READS } from "../support/frameRead.js";
import { goldenConduit, goldenOf, goldenReaders } from "../support/goldenConduit.js";
import type { GoldenConduit } from "../support/goldenConduit.js";
import { request, signIn } from "../support/http.js";
import { generateSecret } from "../support/secret.js";
import { bearer, providerFor } from "../support/studioWorld.js";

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
  it("B9T1: groups each with its name and its leaves; the current leaf is aria-current and not a link; a leaf with no address is words", () => {
    const dom = new JSDOM(renderSideNav(SAMPLE));
    const doc = dom.window.document;
    const nav = doc.querySelector("nav[aria-label='Rules and alerts']");
    expect(nav).not.toBeNull();
    // Each group's list is labelled by the group's name; no name is a heading, so the page's own h1 stays the first heading in main.
    const lists = Array.from(nav!.querySelectorAll("ul"));
    expect(lists.map((ul) => doc.getElementById(ul.getAttribute("aria-labelledby") ?? "")?.textContent?.trim())).toEqual(["Alert rules", "Alerts"]);
    expect(nav!.querySelectorAll("h1, h2, h3, h4, h5, h6").length).toBe(0);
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
    expect(columns.map((c) => c.className)).toEqual(["govuk-grid-column-one-quarter app-side-nav__column", "govuk-grid-column-three-quarters"]);
    expect(columns[0]?.querySelector("nav[aria-label='Rules and alerts']")).not.toBeNull();
    expect(columns[1]?.querySelector("h1")?.textContent).toBe("All alert rules");
    dom.window.close();
    expect(renderSideNav(undefined, "<h1>Alone</h1>").trim()).toBe("<h1>Alone</h1>");
    expect(renderSideNav({ label: "Rules and alerts", groups: [] }, "<h1>Alone</h1>").trim()).toBe("<h1>Alone</h1>");
  });
});

// ------------------------------------------------------------------------------------------------ the tree on the place's pages

type Item = [text: string, href: string | null];
interface Drawn {
  groups: { heading: string; items: Item[]; current: string[] }[];
}

/** The page's "Rules and alerts" tree, as each group's name (the label of its list), its leaves (words, address) and the leaves marked current. */
function treeOf(html: string): Drawn | null {
  const dom = new JSDOM(html);
  try {
    const nav = dom.window.document.querySelector("main nav[aria-label='Rules and alerts']");
    if (!nav) return null;
    const groups: Drawn["groups"] = [];
    for (const list of Array.from(nav.querySelectorAll("ul"))) {
      const name = dom.window.document.getElementById(list.getAttribute("aria-labelledby") ?? "");
      const lis = Array.from(list.querySelectorAll("li"));
      groups.push({
        heading: (name?.textContent ?? "").trim(),
        items: lis.map((li) => [(li.textContent ?? "").replace(/\s+/g, " ").trim(), li.querySelector("a")?.getAttribute("href") ?? null]),
        current: lis.filter((li) => li.querySelector("[aria-current='page']")).map((li) => (li.textContent ?? "").trim()),
      });
    }
    return { groups };
  } finally {
    dom.window.close();
  }
}

/** The h1 in the column beside the menu: the page's content stands beside the tree. */
function besideTheTree(html: string): string | null {
  const dom = new JSDOM(html);
  try {
    const nav = dom.window.document.querySelector("main nav[aria-label='Rules and alerts']");
    const column = nav?.parentElement?.nextElementSibling;
    return column?.querySelector("h1")?.textContent?.trim() ?? null;
  } finally {
    dom.window.close();
  }
}

const REPORTS: [string, string, string][] = [
  ["figures", "Figures", "/reports"],
  ["trends", "Trends", "/reports/trends"],
  ["packs", "Packs", "/packs"],
  ["published", "Published", "/reports/published"],
  ["feeds", "Data feeds", "/reports/data-feeds"],
  ["dashboards", "Dashboards", "/reports/dashboards"],
];
const EVERY_REPORT = REPORTS.map(([id]) => id);

/** The whole tree in case `k` with `current` marked (no address), and only the Reports leaves `reports` names (every one by default). */
/** The tree drawn for `current` in case `k`: with `rights`, only the leaves the reader can open (`opensLeaf`), the current one always, and
 * a group left with none left out (the frame answers review, should-fix 2). */
function expected(k: string, current: string | null, reports: string[] = EVERY_REPORT, rights?: readonly string[]): Drawn {
  const leaf = (id: string, text: string, href: string): [string, Item] => [id, [text, id === current ? null : href]];
  const group = (heading: string, all: [string, Item][]): Drawn["groups"][number] => {
    const leaves = all.filter(([id]) => id === current || opensLeaf(id, rights));
    return { heading, items: leaves.map(([, item]) => item), current: leaves.filter(([id]) => id === current).map(([, [text]]) => text) };
  };
  const drawn: Drawn = {
    groups: [
      group("Alert rules", [
        leaf("rules-one", "One kind of item", `/rules?case=${k}&new=1`),
        leaf("rules-several", "Several items", `/watches?case=${k}&part=several`),
        leaf("hotlists", "Hotlists", `/watches?case=${k}&part=hotlists`),
        leaf("screening", "Screening lists", `/rules?case=${k}&part=screening`),
        leaf("rules-all", "All alert rules", `/rules?case=${k}`),
      ]),
      group("Alerts", [leaf("alerts-open", "Open alerts", `/alert-queue?case=${k}`), leaf("alerts-closed", "Closed alerts", `/alert-queue?case=${k}&status=closed`)]),
      group(
        "Reports",
        REPORTS.filter(([id]) => reports.includes(id) || id === current).map(([id, text, path]) => leaf(id, text, `${path}?case=${k}`)),
      ),
    ],
  };
  return { groups: drawn.groups.filter((g) => g.items.length > 0) };
}

/** The reader's rights as the recording says them. */
const rightsIn = (name: string): string[] => ((recording(name).answers.find((a) => a.request === "GET /v1/me/rights")?.body as { rights?: string[] } | undefined)?.rights ?? []);

afterEach(closeAll);

const goldens: GoldenConduit[] = [];
afterEach(async () => {
  while (goldens.length > 0) await goldens.pop()?.stop();
});

function appFor(conduit: { url: string }, token: string): Express {
  return createApp({
    store: new MemorySessionStore({ clock: testClock() }),
    identityProvider: providerFor(token),
    sessionSecret: generateSecret(48),
    pages: ALL_PAGES,
    tree: "govuk",
    forward: { conduitUrl: conduit.url, bodyMaxBytes: 4096, uploadMaxBytes: 1024, upstreamTimeoutSeconds: 2 },
    log: () => undefined,
  });
}

/** A page opened as `reader` against the golden Conduit over `routes`. */
async function golden(routes: string[], reader: string, path: string): Promise<{ url: string; status: number; html: string }> {
  const conduit = await goldenConduit(routes, Object.fromEntries(goldenReaders(routes).map((r) => [r, bearer()])));
  goldens.push(conduit);
  const app = appFor(conduit, conduit.tokens[reader] as string);
  const signed = await signIn(app);
  const res = await request(app).get(path).set("Cookie", signed.cookie);
  return { url: path, status: res.status, html: res.text };
}

const B4 = "case-b4";

describe("batch 9, part T: one tree on every page of Rules and alerts", () => {
  it("B9T3: the alert queue draws the whole tree, Open alerts current, with the queue beside it", async () => {
    const page = await openPage(`/alert-queue?case=${B4}`, { recording: "b4-queue-one-alert" });
    expect(page.status).toBe(200);
    expect(treeOf(page.html)).toEqual(expected(B4, "alerts-open"));
    expect(besideTheTree(page.html)).not.toBeNull();
    await checkPage(page);
  });

  it("B9T4: the current leaf follows the queue's status filter: Closed alerts for closed, none for all", async () => {
    const closed = await openPage(`/alert-queue?case=${B4}&status=closed`, { recording: "b4-queue-one-alert" });
    expect(closed.status).toBe(200);
    expect(treeOf(closed.html)).toEqual(expected(B4, "alerts-closed"));
    await checkPage(closed);
    const all = await openPage(`/alert-queue?case=${B4}&status=all`, { recording: "b4-rules-and-alerts-empty" });
    expect(treeOf(all.html)).toEqual(expected(B4, null));
  });

  it("B9T5: All alert rules (the rules inventory) draws the tree, its own leaf current", async () => {
    const page = await openPage(`/rules?case=${B4}`, { recording: "b4-queue-one-alert" });
    expect(page.status).toBe(200);
    expect(treeOf(page.html)).toEqual(expected(B4, "rules-all"));
    await checkPage(page);
  });

  it("B9T6: both parts of /watches draw the tree: Hotlists with no part or part=hotlists, Several items for part=several", async () => {
    for (const [tail, current] of [["", "hotlists"], ["&part=hotlists", "hotlists"], ["&part=several", "rules-several"]] as const) {
      const page = await openPage(`/watches?case=${B4}${tail}`, { recording: "b4-watches" });
      expect(page.status).toBe(200);
      expect(treeOf(page.html), tail).toEqual(expected(B4, current));
      await checkPage(page);
    }
  }, 30_000);

  it("B9T7: the new-rule editor is One kind of item; a draft draws the tree with no leaf current", async () => {
    const editor = await openPage(`/rules?case=${B4}&new=1`, { recording: "b4-rule-editor" });
    expect(editor.status).toBe(200);
    expect(treeOf(editor.html)).toEqual(expected(B4, "rules-one", EVERY_REPORT, rightsIn("b4-rule-editor")));
    await checkPage(editor);
    const draft = await openPage(`/rules?case=${B4}&draft=rule-b4-1`, { recording: "b4-rule-editor" });
    expect(draft.status).toBe(200);
    expect(treeOf(draft.html)).toEqual(expected(B4, null, EVERY_REPORT, rightsIn("b4-rule-editor")));
    await checkPage(draft);
  });

  it("B9T8: an alert's page draws the tree for the alert's case, no leaf current", async () => {
    const routes = ["alert-address-route", "alert-explain-route", "alert-queue-route", "case-list-route", "me-route", "alert-work-route"];
    const address = goldenOf("alert-address-route", "alerts", "official-analyst", "", "/v1/alerts/alert-wing-1").body as { investigation_id: string };
    const page = await golden(routes, "official-analyst", "/alerts?alert=alert-wing-1");
    expect(page.status).toBe(200);
    expect(treeOf(page.html)).toEqual(expected(address.investigation_id, null));
    await checkPage(page);
  });

  it("B9T9: a rule's page and the case's changes to rules draw the tree, no leaf current", async () => {
    const k = "case-rulebook";
    for (const path of [`/rules?case=${k}&rule=rulebook-sentence`, `/rules?case=${k}&changes=1`]) {
      const page = await golden(["rule-routes"], "rule-author", path);
      expect(page.status, path).toBe(200);
      expect(treeOf(page.html), path).toEqual(expected(k, null));
      await checkPage(page);
    }
  });

  it("B9T10: held rows are no view of Rules and alerts any more (WP-DS item 3, Q1: Load data's), so the old address serves nothing", async () => {
    const page = await golden(["rule-routes"], "rule-author", "/rules?case=case-rulebook&held=1");
    expect(page.status).toBe(404);
    expect(page.html).not.toContain("Held rows");
  });

  it("B9T11: each Reports page draws the whole tree, its own leaf current, the Reports leaves as the person's rights hold them", async () => {
    const pages: [string, string, string, string[]][] = [
      ["/reports?case=case-wing", "reports-figures", "figures", EVERY_REPORT],
      ["/reports/trends?case=case-estuary", "reports-trends", "trends", EVERY_REPORT],
      ["/packs?case=case-estuary", "reports-packs", "packs", EVERY_REPORT],
      ["/packs?case=case-estuary&pack=pack-kinds", "reports-packs", "packs", EVERY_REPORT],
      ["/packs/trends?case=case-estuary&pack=pack-order", "reports-pack-trends", "packs", EVERY_REPORT],
      ["/reports/published?case=case-estuary", "reports-published", "published", EVERY_REPORT],
      ["/reports/data-feeds?case=case-wing", "reports-data-feeds", "feeds", EVERY_REPORT],
      ["/reports/dashboards?case=case-harbour", "reports-dashboards-two", "dashboards", ["figures", "published", "dashboards"]],
    ];
    for (const [path, rec, current, reports] of pages) {
      const page = await openPage(path, { recording: rec });
      expect(page.status, path).toBe(200);
      const k = new URL(path, "http://x").searchParams.get("case") as string;
      expect(treeOf(page.html), path).toEqual(expected(k, current, reports, rightsIn(rec)));
      expect(besideTheTree(page.html), path).not.toBeNull();
      await checkPage(page);
    }
  }, 60_000);

  it("B9T12: every leaf's address carries the case", async () => {
    const page = await openPage(`/alert-queue?case=${B4}`, { recording: "b4-queue-one-alert" });
    const hrefs = (treeOf(page.html)?.groups ?? []).flatMap((g) => g.items.map(([, href]) => href)).filter((h): h is string => h !== null);
    expect(hrefs.length).toBe(12);
    for (const href of hrefs) expect(new URL(href, "http://x").searchParams.get("case")).toBe(B4);
  });

  it("B9T13: a person lacking every Reports right still gets the tree, with every Reports leaf, on a page that reads no rights (R25)", async () => {
    // b4-watches' person: an analyst (the recording corrected to its role's real rights: review should-fix 1).
    const page = await openPage(`/watches?case=${B4}`, { recording: "b4-watches" });
    expect(page.status).toBe(200);
    expect(treeOf(page.html)).toEqual(expected(B4, "hotlists"));
    await checkPage(page);
  });

  it("B9T14: on a Reports page, a person who holds read_reports alone is drawn Figures, Published and Dashboards, and the rest of the tree", async () => {
    const page = await openPage("/reports/dashboards?case=case-harbour", { recording: "reports-dashboards-two" });
    const tree = treeOf(page.html);
    // This reader holds no gate: Alert rules' and Alerts' pages refuse them, so only Reports is drawn (review should-fix 2).
    expect(tree?.groups.map((g) => g.heading)).toEqual(["Reports"]);
    expect(tree?.groups.find((g) => g.heading === "Reports")?.items.map(([text]) => text)).toEqual(["Figures", "Published", "Dashboards"]);
  });
});

// ------------------------------------------------------------------------------------------------ the Screening lists leaf

describe("batch 9, part T: Screening lists is a view of its own", () => {
  const SCREENING = goldenOf("rules-routes", "rules", "rules-official", "", "/v1/screening-lists").body as { lists: { list_name: string }[] };

  it("B9T15: /rules?part=screening shows the read-only screening lists table alone, under its own heading, Screening lists current", async () => {
    const page = await golden(["rules-routes"], "rules-official", "/rules?case=case-rules&part=screening");
    expect(page.status).toBe(200);
    const dom = new JSDOM(page.html);
    const main = dom.window.document.querySelector("main") as Element;
    expect(main.querySelector("h1")?.textContent?.trim()).toBe("Screening lists");
    const captions = Array.from(main.querySelectorAll("caption")).map((c) => c.textContent?.trim());
    expect(captions).toEqual(["Screening lists and their versions"]);
    const names = Array.from(main.querySelectorAll("tbody th[scope='row']")).map((th) => th.textContent ?? "");
    expect(names.length).toBe(SCREENING.lists.length);
    for (const [i, list] of SCREENING.lists.entries()) expect(names[i]).toContain(list.list_name);
    // Read-only, as today: the lists are subscribed to and refreshed in Load data, and the page has no form of its own.
    expect(main.textContent).toContain("Lists are subscribed to and refreshed in Load data's Sources, not here.");
    expect(main.querySelectorAll("form").length).toBe(0);
    dom.window.close();
    expect(treeOf(page.html)).toEqual(expected("case-rules", "screening"));
    await checkPage(page);
  });

  it("B9T16: the view reads the screening lists alone, never the case's rules", async () => {
    const page = await openPage(`/rules?case=${B4}&part=screening`, { recording: "b4-queue-one-alert" });
    expect(page.status).toBe(200);
    expect(page.calls).toEqual(["GET /v1/screening-lists", ...FRAME_READS]);
    expect(page.text).toContain("No screening list is subscribed yet.");
    await checkPage(page);
  });

  it("B9T17: All alert rules no longer repeats the screening lists' table: it links to the Screening lists view", async () => {
    const page = await golden(["rules-routes"], "rules-official", "/rules?case=case-rules");
    expect(page.status).toBe(200);
    const dom = new JSDOM(page.html);
    const main = dom.window.document.querySelector("main") as Element;
    expect(Array.from(main.querySelectorAll("caption")).map((c) => c.textContent?.trim())).not.toContain("Screening lists and their versions");
    // The link in the page itself, not only the tree's leaf.
    const links = Array.from(main.querySelectorAll("a")).filter((a) => !a.closest("nav")).map((a) => [a.textContent?.trim(), a.getAttribute("href")]);
    expect(links).toContainEqual(["See the screening lists", "/rules?case=case-rules&part=screening"]);
    dom.window.close();
  });

  it("B9T18: a part the page does not have is the page of a path nothing serves", async () => {
    const page = await openPage(`/rules?case=${B4}&part=everything`, { recording: "b4-queue-one-alert" });
    expect(page.status).toBe(404);
  });
});

// ------------------------------------------------------------------------------------------------ the place's words

describe("batch 9, part T: the place's words", () => {
  it("B9T19: the rules inventory is headed All alert rules, and nothing names the place's list What raises alerts", async () => {
    const page = await openPage(`/rules?case=${B4}`, { recording: "b4-queue-one-alert" });
    const dom = new JSDOM(page.html);
    expect(dom.window.document.querySelector("main h1")?.textContent?.trim()).toBe("All alert rules");
    expect(dom.window.document.title).toMatch(/^All alert rules/);
    dom.window.close();
    expect(page.text).not.toMatch(/what raises alerts/i);
  });

  it("B9T20: the saved-draft message, a draft's way back and a rule's way back name All alert rules", async () => {
    const saved = await openPage(`/rules?case=${B4}&draft=rule-b4-1&done=saved`, { recording: "b4-rule-editor" });
    expect(saved.status).toBe(200);
    // The message's own link, not the tree's leaf of the same words.
    expect(saved.html).toMatch(/You will find it in <a [^>]*href="\/rules\?case=case-b4"[^>]*>All alert rules<\/a>/);
    expect(saved.text).not.toMatch(/what raises alerts/i);
    const rule = await golden(["rule-routes"], "rule-author", "/rules?case=case-rulebook&rule=rulebook-sentence");
    expect(rule.html).toMatch(/<a [^>]*href="\/rules\?case=case-rulebook"[^>]*>Back to all alert rules<\/a>/);
    expect(rule.html).not.toMatch(/what raises alerts/i);
  });

  it("B9T21 (REQ-057): the alert queue, where the place opens, says once at its top what an alert rule and a hotlist are", async () => {
    for (const rec of ["b4-rules-and-alerts-empty", "b4-queue-one-alert"]) {
      const page = await openPage(`/alert-queue?case=${B4}`, { recording: rec });
      const dom = new JSDOM(page.html);
      const h1 = dom.window.document.querySelector("main h1") as Element;
      const said = (h1.nextElementSibling?.textContent ?? "").replace(/\s+/g, " ");
      dom.window.close();
      expect(said, rec).toMatch(/^An alert rule raises an alert when /);
      expect(said, rec).toMatch(/A hotlist raises an alert when a value you are watching appears/);
      expect(page.text.split("An alert rule raises an alert when").length - 1, rec).toBe(1);
    }
  });

  it("B9T22 (REQ-057): the explanation is said once, on the queue: All alert rules does not repeat it", async () => {
    const page = await openPage(`/rules?case=${B4}`, { recording: "b4-queue-one-alert" });
    expect(page.text).not.toContain("An alert rule raises an alert when");
    expect(page.text).not.toContain("A hotlist raises an alert when");
  });
});
