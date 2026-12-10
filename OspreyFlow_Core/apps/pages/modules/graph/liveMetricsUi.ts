// The live graph page's Ranking section wired to the DOM (slice GG4i2; scenario MT): the section the server drew folded
// (`tree-govuk/live-graph.njk`), filled once the person's rights are read, ranked when it is opened and when *Rank* is pressed, never by
// itself. Text is set with `textContent` and elements are made with `createElement` (decision 3); no style is written. Each row's item is
// named as the page's store holds it, never by its id (rule 7); its button focuses and centres it on the canvas through the page.
import { RANK_CHOICES, RANK_WORDS, figureOf, memberOfAll, mentionsOf, offeredChoices, pageOfRanking, rankCaption, rankingOf } from "@ospreyflow/glass-shared";
import type { RankChoice, RankMetric, Ranked, WorkingSetGraph } from "@ospreyflow/glass-shared";

import { choiceControl } from "./choice.js";
import type { GraphHandle } from "./index.js";
import { METRICS_WORDS, legendLines, metricsCalls } from "./liveMetrics.js";
import type { Answer, LegendLike } from "./liveMetrics.js";

export interface MetricsDeps {
  caseId: string;
  csrf: string;
  region: HTMLElement;
  graph(): WorkingSetGraph | undefined;
  labelOf(id: string): string | undefined;
  /** Focuses the item on the canvas (the page's selection and live region), then centres it. */
  focusOn(id: string): void;
}

/** Centres the camera on the item where it is drawn now (the camera's own frame, as the workspace canvas's `focusOnNode` does: Sigma's
 * `getNodeDisplayData`, never the layout's position), leaving the zoom as it is; resolves when the camera has stopped. */
export async function centreOn(handle: GraphHandle | undefined, id: string): Promise<void> {
  const shown = handle?.graph.hasNode(id) ? handle.renderer.getNodeDisplayData(id) : undefined;
  if (!handle || !shown) return;
  await handle.renderer.getCamera().animate({ x: shown.x, y: shown.y }, { duration: 200 });
}

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, text?: string): HTMLElementTagNameMap[K] => {
  const made = document.createElement(tag);
  if (text !== undefined) made.textContent = text;
  return made;
};

export function attachMetrics(deps: MetricsDeps): { changed(): void } {
  // The section itself, wherever the page put it: the side column's Metrics panel holds it (the owner's answer 2, 5 December 2026).
  const region: ParentNode = document.getElementById("live-metrics") ?? deps.region;
  const find = <T extends HTMLElement>(id: string): T | null => region.querySelector<T>(`#${id}`);
  // The owner's answer 2: Ranking is a display option in the toolbar, outside the region.
  const fold = document.querySelector<HTMLButtonElement>('button[data-action="ranking-fold"]');
  const body = find("live-metrics-body");
  const rightSays = find("live-metrics-right");
  // Batch 2 (0.7.5, REQ-006 and REQ-021): each a labelled list of choices, radios when short (`choice.ts`); the page serves the boxes.
  const byBox = find("live-metrics-by");
  const says = find("live-metrics-says");
  const compareBox = find("live-metrics-compare");
  const rankButton = region.querySelector<HTMLButtonElement>('button[data-action="rank"]');
  const status = find("live-metrics-status");
  const tableBox = find("live-metrics-table");
  const pager = find("live-metrics-pages");
  const note = find("live-metrics-note");
  const legendBox = find("live-metrics-legend");
  const legendFold = region.querySelector<HTMLButtonElement>('button[data-action="strength-legend-fold"]');
  const legendBody = find("live-metrics-legend-body");
  if (!fold || !body || !byBox || !compareBox || !rankButton || !status || !tableBox) return { changed: () => undefined };
  const by = choiceControl(byBox, "rank-by", METRICS_WORDS.rankBy);
  const compare = choiceControl(compareBox, "compare-with", METRICS_WORDS.compareWith);

  const calls = metricsCalls(deps.caseId, deps.csrf);
  let offered: RankChoice[] = [];
  let ready = false;
  let openWanted = false;
  // The ranking this page holds: the measures it was asked by, their figures, and the page shown. Held here alone, for this page.
  let primary: { metric: RankMetric; values: Record<string, number> } | null = null;
  let second: { metric: RankMetric; values: Record<string, number> } | null = null;
  let page = 1;
  let asked = 0;

  const say = (words: string): void => {
    status.textContent = words;
  };
  const choiceOf = (metric: string): RankChoice | undefined => RANK_CHOICES.find((c) => c.metric === metric);
  const fill = (): void => {
    by.set(offered.map((c) => ({ value: c.metric, text: c.label })));
    compare.set([{ value: "", text: METRICS_WORDS.nothing }, ...offered.map((c) => ({ value: c.metric, text: c.label }))]);
    describe();
    rankButton.disabled = offered.length === 0;
  };
  const describe = (): void => {
    if (says) says.textContent = choiceOf(by.value)?.says ?? "";
  };
  // REQ-021: choosing a measure visibly says what it measures and, once a ranking is shown, that Rank applies the choice; nothing is
  // sent until Rank is pressed (the brief's "a button if it submits").
  const pending = (): void => {
    if (primary !== null) say(METRICS_WORDS.pressRank(choiceOf(by.value)?.label ?? ""));
  };
  by.onChange(() => {
    describe();
    pending();
  });
  compare.onChange(pending);

  void calls.rights().then((rights) => {
    ready = true;
    if (rights === null) {
      if (rightSays) {
        rightSays.textContent = METRICS_WORDS.noRights;
        rightSays.hidden = false;
      }
    } else {
      offered = offeredChoices(rights);
      if (rightSays) {
        rightSays.textContent = !rights.includes("investigate") ? METRICS_WORDS.noInvestigate : !rights.includes("run_analysis") ? RANK_WORDS.needsRight : "";
        rightSays.hidden = rightSays.textContent === "";
      }
    }
    fill();
    if (openWanted) void rank();
  });

  const valuesOf = async (metric: RankMetric, graph: WorkingSetGraph): Promise<Answer> => {
    if (metric === "mentions") return { values: mentionsOf(graph.nodes(), graph.mapEdges((_id, a, source, target) => ({ type: a.data.type, source, target }))) };
    return calls.values(metric, graph);
  };

  const rank = async (): Promise<void> => {
    const graph = deps.graph();
    const metric = by.value as RankMetric;
    if (!graph || !ready || !choiceOf(metric)) return;
    const comparing = compare.value === "" ? null : (compare.value as RankMetric);
    const mine = (asked += 1);
    say("");
    const first = await valuesOf(metric, graph);
    const other = comparing === null || "refused" in first ? null : await valuesOf(comparing, graph);
    if (mine !== asked) return;
    const refused = "refused" in first ? first.refused : other && "refused" in other ? other.refused : null;
    if (refused !== null) {
      primary = null;
      second = null;
      say(refused);
      tableBox.replaceChildren();
      if (pager) pager.replaceChildren();
      if (note) note.textContent = "";
      showLegend(undefined);
      return;
    }
    primary = { metric, values: (first as { values: Record<string, number> }).values };
    second = comparing === null || other === null ? null : { metric: comparing, values: (other as { values: Record<string, number> }).values };
    page = 1;
    showLegend(metric === "connection_strength" ? (first as { legend?: LegendLike }).legend : undefined);
    draw();
  };

  const showLegend = (legend: LegendLike | undefined): void => {
    if (!legendBox || !legendBody) return;
    legendBox.hidden = legend === undefined;
    legendBody.replaceChildren();
    if (!legend) return;
    const lines = legendLines(legend);
    const composition = el("p");
    composition.id = "live-metrics-composition";
    if (lines.caseOverride) composition.append(el("strong", METRICS_WORDS.caseOverride), document.createTextNode(" "));
    composition.append(document.createTextNode(lines.composition));
    const list = el("ul");
    list.setAttribute("aria-label", METRICS_WORDS.influencers);
    for (const line of lines.influencers) {
      const li = el("li");
      li.append(el("strong", line.label), document.createTextNode(" "));
      if (line.caseOverride) li.append(el("strong", METRICS_WORDS.caseOverride), document.createTextNode(" "));
      li.append(document.createTextNode(line.words));
      list.append(li);
    }
    if (lines.influencers.length === 0) list.append(el("li", METRICS_WORDS.noInfluencers));
    legendBody.append(composition, list, el("p", lines.direct), el("p", lines.rarity));
  };
  legendFold?.addEventListener("click", () => {
    if (!legendBody) return;
    legendBody.hidden = !legendBody.hidden;
    legendFold.setAttribute("aria-expanded", String(!legendBody.hidden));
  });

  const draw = (): void => {
    const graph = deps.graph();
    if (!graph || !primary) return;
    const name = (id: string): string => deps.labelOf(id) ?? "";
    const ranked: Ranked[] = rankingOf(primary.values, (id) => graph.hasNode(id), name);
    const shown = pageOfRanking(ranked, page);
    page = shown.page;
    const members = memberOfAll(graph.mapEdges((_id, a, source, target) => ({ type: a.data.type, source, target })), (id) => (graph.hasNode(id) ? graph.getNodeAttribute(id, "data").type : ""), name);
    const table = el("table");
    table.className = "govuk-table";
    table.append(el("caption", rankCaption(shown)));
    const head = el("thead");
    const headRow = el("tr");
    const headers = [METRICS_WORDS.headers.rank, METRICS_WORDS.headers.item, METRICS_WORDS.headers.type, METRICS_WORDS.headers.memberOf, choiceOf(primary.metric)?.label ?? "", ...(second ? [choiceOf(second.metric)?.label ?? ""] : [])];
    for (const header of headers) {
      const th = el("th", header);
      th.scope = "col";
      headRow.append(th);
    }
    head.append(headRow);
    const rows = el("tbody");
    for (const row of shown.rows) {
      const tr = el("tr");
      const item = el("th");
      item.scope = "row";
      const button = el("button", name(row.id));
      button.type = "button";
      button.className = "govuk-button govuk-button--secondary";
      button.addEventListener("click", () => deps.focusOn(row.id));
      item.append(button);
      const other = second?.values[row.id];
      tr.append(el("td", String(row.place)), item, el("td", graph.getNodeAttribute(row.id, "data").type), el("td", (members.get(row.id) ?? []).join(", ")), el("td", figureOf(row.value)));
      if (second) tr.append(el("td", typeof other === "number" ? figureOf(other) : ""));
      rows.append(tr);
    }
    table.append(head, rows);
    tableBox.replaceChildren(table);
    if (pager) {
      const turn = (words: string, to: number): HTMLButtonElement => {
        const b = el("button", words);
        b.type = "button";
        b.className = "govuk-button govuk-button--secondary";
        b.addEventListener("click", () => {
          page = to;
          draw();
          pager.querySelector<HTMLButtonElement>("button")?.focus();
        });
        return b;
      };
      pager.replaceChildren(...(shown.page > 1 ? [turn(RANK_WORDS.previous, shown.page - 1)] : []), ...(shown.page < shown.pages ? [turn(RANK_WORDS.next, shown.page + 1)] : []));
    }
    if (note) {
      const missing = graph.order - ranked.length;
      note.textContent = [primary.metric === "mentions" ? RANK_WORDS.mentionsNote : "", missing > 0 ? RANK_WORDS.noFigure(missing) : ""].filter((s) => s !== "").join(" ");
    }
  };

  fold.addEventListener("click", () => {
    const open = body.hidden;
    body.hidden = !open;
    fold.setAttribute("aria-expanded", String(open));
    // Its figures are in the side column's Analyse panel (P5: Metrics is one of its tabs): opening the ranking shows the column and opens the panel, as their own
    // buttons would.
    if (open) {
      const show = document.querySelector<HTMLButtonElement>('[data-panel-frame="side"] button[data-action="show-side-panel"]');
      if (show && !show.hidden) show.click();
      const panelFold = body.closest("[data-panel-slot]")?.querySelector<HTMLButtonElement>('button[data-action="toggle-fold"]');
      if (panelFold?.getAttribute("aria-expanded") === "false") panelFold.click();
    }
    if (open && primary === null) {
      openWanted = true;
      if (ready) void rank();
    }
  });
  rankButton.addEventListener("click", () => void rank());

  return {
    /** The graph changed: a ranking held is out of date, said, and drawn again over what the store still holds; nothing is sent. */
    changed(): void {
      if (primary === null) return;
      say(RANK_WORDS.outOfDate);
      draw();
    },
  };
}
