// Exporting the chart from the live graph, with no browser in it (slice AE3; scenario AS33 to AS42; `spec/02` §10.1 and §10.3; the React
// panel `apps/workspace/src/export/ExportPanel.tsx`). **The gate first, then the picture**: one `POST …/export` through the page service's
// `/v1` forwarder with the page's anti-forgery token (the bearer is added on the server), `artefact_kind: "chart"`, the items built from
// this reader's own store exactly as the stream sent them, no judgement, and the resolution threshold read from its route; only once the
// route has answered `200` is the picture captured (the `capture` this module is given, `liveChartCapture.ts` in the page), from the
// route's own `mark`, and downloaded under the React panel's file name. A blocked export and every refusal are said in AE2's words
// (`server/views/assessmentWords.ts`), and nothing is captured. Nothing here checks a right or a level to decide what may be exported:
// the offer reads them, and the route decides.
import { artefactFilename } from "@ospreyflow/glass-shared";
import type { ExportMark, WorkingSetGraph } from "@ospreyflow/glass-shared";

import { ASSESSMENT_WORDS, EXPORT, EXPORT_OVERRIDE, JUSTIFICATION_MAX, REFERENCE_MAX, blockedOf, resultOf, thresholdOf } from "../../server/views/assessmentWords.js";
import type { ExportItem } from "../../server/views/assessmentWords.js";
import { CHART_WORDS } from "../../server/views/liveGraphWords.js";
import { itemLabel } from "./liveActions.js";

export { CHART_WORDS };

type Fetcher = (url: string, init: RequestInit) => Promise<Response>;
const base = (caseId: string): string => `/v1/investigations/${encodeURIComponent(caseId)}`;

/** The chart's items: every node, then every link, of this reader's own store, each `handling` the very object the stream sent (never
 * read into another shape: the route takes a link's handling as submitted), each named as the React panel names it ("Type: label" for a
 * node, "TYPE edge" for a link), by the page's own label, never its id (rule 7). */
export function chartItemsOf(graph: WorkingSetGraph): ExportItem[] {
  const items: ExportItem[] = [];
  graph.forEachNode((id, attributes) => {
    const data = attributes.data;
    items.push({ id, kind: "node", handling: (data as unknown as Record<string, unknown>)["handling"], label: `${data.type}: ${itemLabel(data)}` });
  });
  graph.forEachEdge((id, attributes) => {
    const data = attributes.data;
    items.push({ id, kind: "edge", handling: (data as unknown as Record<string, unknown>)["handling"], label: `${data.type} edge` });
  });
  return items;
}

export interface ExportRights {
  export: boolean;
  override: boolean;
}

/** Whether *Export the chart* is offered: a holder of `export` at the case's Editor level (an offer; the route decides). */
export const chartOffered = (rights: ExportRights, atEditor: boolean): boolean => rights.export && atEditor;

export interface ChartCalls {
  rights(): Promise<ExportRights>;
  /** The threshold, or the status of the route's refusal (`0` when it gave no answer). */
  threshold(): Promise<number | { refused: number }>;
  submit(body: Record<string, unknown>): Promise<{ status: number; body: unknown } | undefined>;
}

export function chartCalls(caseId: string, csrf: string, fetcher: Fetcher = (u, i) => fetch(u, i)): ChartCalls {
  const send = async (method: string, path: string, body?: unknown): Promise<{ status: number; body: unknown } | undefined> => {
    try {
      const answer = await fetcher(path, {
        method,
        credentials: "same-origin",
        headers: { Accept: "application/json", "X-CSRF-Token": csrf, ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
      let parsed: unknown;
      try {
        parsed = await answer.json();
      } catch {
        parsed = undefined;
      }
      return { status: answer.status, body: parsed };
    } catch {
      return undefined;
    }
  };
  return {
    async rights() {
      const answer = await send("GET", "/v1/me/rights");
      const rights = answer?.status === 200 ? (answer.body as { rights?: unknown } | undefined)?.rights : undefined;
      const held = Array.isArray(rights) ? rights : [];
      return { export: held.includes(EXPORT), override: held.includes(EXPORT_OVERRIDE) };
    },
    async threshold() {
      const answer = await send("GET", `${base(caseId)}/resolution/threshold`);
      const value = answer?.status === 200 ? thresholdOf(answer.body) : undefined;
      return value ?? { refused: answer?.status ?? 0 };
    },
    submit: (body) => send("POST", `${base(caseId)}/export`, body),
  };
}

export interface Override {
  justification: string;
  originator_reference: string;
}

/** The override's fields checked before anything is sent: AE2's limits and words. */
export function overrideProblems(override: Override): { field: "justification" | "originator_reference"; says: string }[] {
  const problems: { field: "justification" | "originator_reference"; says: string }[] = [];
  if (override.justification.trim() === "") problems.push({ field: "justification", says: ASSESSMENT_WORDS.enterJustification });
  else if (override.justification.length > JUSTIFICATION_MAX) problems.push({ field: "justification", says: ASSESSMENT_WORDS.justificationTooLong });
  if (override.originator_reference.trim() === "") problems.push({ field: "originator_reference", says: ASSESSMENT_WORDS.enterReference });
  else if (override.originator_reference.length > REFERENCE_MAX) problems.push({ field: "originator_reference", says: ASSESSMENT_WORDS.referenceTooLong });
  return problems;
}

export type ChartOutcome =
  | { kind: "exported"; name: string; says: string }
  | { kind: "blocked"; intro: string; items: string[]; overridable: boolean; says: string | null }
  | { kind: "problems"; problems: { field: "justification" | "originator_reference"; says: string }[] }
  | { kind: "refused"; says: string };

export interface ChartDeps {
  calls: ChartCalls;
  /** This reader's items, read from their own store at the moment of export. */
  items: () => ExportItem[];
  /** The picture, from the route's own mark: called only once the gate has cleared the export. */
  capture: (mark: ExportMark) => Promise<Blob>;
  download: (blob: Blob, name: string) => void;
  /** Whether the reader holds `export_override` (the override's fields are offered to them alone). */
  mayOverride: boolean;
}

/** The export, gate first: the picture is captured only from a `200`'s mark, and never for a refusal, a block or a failure. */
export async function exportChart(deps: ChartDeps, override?: Override): Promise<ChartOutcome> {
  if (override !== undefined) {
    const problems = overrideProblems(override);
    if (problems.length > 0) return { kind: "problems", problems };
  }
  const items = deps.items();
  if (items.length === 0) return { kind: "refused", says: CHART_WORDS.nothingToExport };
  const threshold = await deps.calls.threshold();
  // A case the reader may not open refuses its threshold as it refuses the export: the same sentence, and nothing more is asked.
  if (typeof threshold !== "number") return { kind: "refused", says: threshold.refused === 403 || threshold.refused === 404 ? CHART_WORDS.notYours : CHART_WORDS.failed };
  const answer = await deps.calls.submit({
    artefact_kind: "chart",
    items,
    judgement_ids: [],
    resolution_threshold: threshold,
    ...(override === undefined ? {} : { justification: override.justification, originator_reference: override.originator_reference }),
  });
  if (answer === undefined) return { kind: "refused", says: CHART_WORDS.failed };
  if (answer.status === 200) {
    const result = resultOf(answer.body);
    if (result === undefined) return { kind: "refused", says: CHART_WORDS.failed };
    const mark = result.mark as unknown as ExportMark;
    let blob: Blob;
    try {
      blob = await deps.capture(mark);
    } catch {
      return { kind: "refused", says: CHART_WORDS.failed };
    }
    const name = artefactFilename("chart", mark);
    deps.download(blob, name);
    return { kind: "exported", name, says: CHART_WORDS.exported(name) };
  }
  if (answer.status === 422) {
    const blocked = blockedOf(answer.body);
    if (blocked !== undefined) return { kind: "blocked", ...blocked, says: blocked.overridable && !deps.mayOverride ? CHART_WORDS.overrideNotYours : null };
    return { kind: "refused", says: CHART_WORDS.refused };
  }
  // The case's gate below Editor says so; a refusal for no right, no level or another unit is one sentence, as no case is named.
  const detail = (answer.body as { detail?: unknown } | undefined)?.detail;
  if (answer.status === 403 && typeof detail === "string") return { kind: "refused", says: CHART_WORDS.editorOnly };
  if (answer.status === 403 || answer.status === 404) return { kind: "refused", says: CHART_WORDS.notYours };
  return { kind: "refused", says: CHART_WORDS.failed };
}
