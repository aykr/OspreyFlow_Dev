// The live graph page's explanation of a group shown as one, wired to the DOM (slice GG4i3; scenario RS8 to RS16): the selected item's
// group in its panel ("Shown as one with …" and *Why are these shown as one?*), the same offer as the last entry of the item's menu, the
// explanation's panel (its heading focused on opening, Escape and *Close* giving the focus back to the canvas), and what the page says
// when the case's matches change. The call, the reading, the rows and the words are `liveExplain.ts`'s. Elements are made with
// `createElement` and text set with `textContent` (decision 3); no id of an item or a group is ever written into the page.
import type { WorkingSetGraph } from "@ospreyflow/glass-shared";

import { EXPLAIN_WORDS, explainCalls, groupOf, pairRows } from "./liveExplain.js";
import type { PairRow } from "./liveExplain.js";

export interface ExplainContext {
  caseId: string;
  csrf: string;
  canvas: HTMLElement;
  graph(): WorkingSetGraph | undefined;
  /** What an item is called on the page (its label, never its id). */
  labelOf(id: string): string;
  /** Says a sentence in the page's polite notice region. */
  say(words: string): void;
}

export interface ExplainHandle {
  /** The selected item's panel: its group, if it is in one, and the offer. */
  panelFor(nodeId: string | null): void;
  /** The item's own menu entries: the offer, when the item is in a group. */
  menuItems(nodeId: string): { says: string; act: () => void }[];
  /** The stream's marker that the case's matches have changed (`resolution_threshold` or `manual_resolution`). */
  reprojected(reason: string): void;
}

const byId = <T extends HTMLElement>(id: string): T | null => document.getElementById(id) as T | null;
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, text?: string): HTMLElementTagNameMap[K] => {
  const made = document.createElement(tag);
  if (text !== undefined) made.textContent = text;
  return made;
};

function comparisonsTable(row: PairRow): HTMLTableElement {
  const table = el("table");
  table.className = "govuk-table live-explain__comparisons";
  table.append(el("caption", `${EXPLAIN_WORDS.headers.comparisons}: ${EXPLAIN_WORDS.pairOf(row.items[0], row.items[1])}`));
  const head = el("thead");
  const headRow = el("tr");
  for (const header of [EXPLAIN_WORDS.comparison, EXPLAIN_WORDS.weight]) {
    const th = el("th", header);
    th.scope = "col";
    headRow.append(th);
  }
  head.append(headRow);
  const body = el("tbody");
  for (const comparison of row.comparisons) {
    const tr = el("tr");
    const th = el("th", comparison.name);
    th.scope = "row";
    tr.append(th, el("td", comparison.weight));
    body.append(tr);
  }
  table.append(head, body);
  return table;
}

function pairsTable(rows: readonly PairRow[]): HTMLTableElement {
  const table = el("table");
  table.className = "govuk-table live-explain__pairs";
  table.append(el("caption", EXPLAIN_WORDS.caption));
  const head = el("thead");
  const headRow = el("tr");
  const h = EXPLAIN_WORDS.headers;
  for (const header of [h.items, h.link, h.basis, h.meets, h.comparisons]) {
    const th = el("th", header);
    th.scope = "col";
    headRow.append(th);
  }
  head.append(headRow);
  const body = el("tbody");
  for (const row of rows) {
    const tr = el("tr");
    const th = el("th", EXPLAIN_WORDS.pairOf(row.items[0], row.items[1]));
    th.scope = "row";
    const comparisons = el("td");
    if (row.comparisons.length > 0) comparisons.append(comparisonsTable(row));
    tr.append(th, el("td", row.link), el("td", row.basis), el("td", row.meets), comparisons);
    body.append(tr);
  }
  table.append(head, body);
  return table;
}

export function attachExplain(ctx: ExplainContext): ExplainHandle {
  const calls = explainCalls(ctx.caseId, ctx.csrf);
  const panel = byId("live-explain");
  const heading = byId("live-explain-heading");
  const status = byId("live-explain-status");
  const tableBox = byId("live-explain-table");
  const groupBox = byId("live-graph-panel-group");
  const strictnessSaid = byId("match-strictness-changed");
  // With scripts on the explanation is offered, so the section's scripts-off sentence goes.
  byId("match-strictness-explain-scripts")?.setAttribute("hidden", "");
  /** Each ask's number: an answer to an older ask is not drawn. */
  let asked = 0;

  const close = (): void => {
    asked += 1;
    if (!panel) return;
    const hadFocus = panel.contains(document.activeElement);
    panel.hidden = true;
    tableBox?.replaceChildren();
    if (status) status.textContent = "";
    if (hadFocus) ctx.canvas.focus();
  };
  const open = (clusterId: string): void => {
    if (!panel || !heading || !status || !tableBox) return;
    const mine = (asked += 1);
    tableBox.replaceChildren();
    status.textContent = EXPLAIN_WORDS.asking;
    panel.hidden = false;
    heading.focus();
    void calls.explain(clusterId).then((answer) => {
      if (mine !== asked) return;
      const graph = ctx.graph();
      if ("gone" in answer) {
        close();
        ctx.canvas.focus();
        ctx.say(answer.gone);
        return;
      }
      if ("refused" in answer || !graph) {
        status.textContent = "refused" in answer ? answer.refused : EXPLAIN_WORDS.failed;
        return;
      }
      const rows = pairRows(answer.explanation, graph, ctx.labelOf);
      status.textContent = rows.length === 0 ? EXPLAIN_WORDS.noneShown : "";
      if (rows.length > 0) tableBox.replaceChildren(pairsTable(rows));
    });
  };
  panel?.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    event.preventDefault();
    close();
    ctx.canvas.focus();
  });
  panel?.querySelector('button[data-action="explain-close"]')?.addEventListener("click", () => {
    close();
    ctx.canvas.focus();
  });

  return {
    panelFor(nodeId) {
      if (!groupBox) return;
      const graph = ctx.graph();
      const group = nodeId === null || !graph ? null : groupOf(graph, nodeId);
      if (group === null) {
        groupBox.replaceChildren();
        return;
      }
      const offer = el("button", EXPLAIN_WORDS.offer);
      offer.type = "button";
      offer.className = "govuk-button govuk-button--secondary";
      offer.addEventListener("click", () => open(group.clusterId));
      groupBox.replaceChildren(document.createTextNode(`${EXPLAIN_WORDS.shownWith(group.others.map(ctx.labelOf))} `), offer);
    },
    menuItems(nodeId) {
      const graph = ctx.graph();
      const group = graph ? groupOf(graph, nodeId) : null;
      return group === null ? [] : [{ says: EXPLAIN_WORDS.offer, act: () => open(group.clusterId) }];
    },
    reprojected(reason) {
      if (panel && !panel.hidden) close();
      ctx.say(EXPLAIN_WORDS.changed);
      if (reason === "resolution_threshold" && strictnessSaid) strictnessSaid.textContent = EXPLAIN_WORDS.strictnessChanged;
    },
  };
}
