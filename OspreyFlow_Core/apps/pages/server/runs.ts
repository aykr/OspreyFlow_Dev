/**
 * The Studio's Runs place, as a page of the GOV.UK tree (slice IS5d1; `spec/09_INGEST_STUDIO.md` §6; ADR-140 decision 16; ADR-152
 * decisions 6, 7 and 12; FUNCTIONS row `studio-runs`; scenario RN). The route, and what it draws:
 *
 *   GET /studio/runs?dataset=<dataset>                                    each deployed pipeline's runs over the last nine days, as a table
 *   GET /studio/runs?dataset=<dataset>&pipeline=<id>&day=<YYYY-MM-DD>     the same, with that cell's day's runs listed under it
 *
 * The Runs place of the GOV.UK tree (`place`), in the Studio's frame. Its runs are the ones the frame's readiness strip already read,
 * as the person, kept on the frame (`runsByPipeline`), so none is read twice; the pipelines are the frame's registry, filtered to the
 * dataset as the dataset map does (DM7). The Conduit authorises each read (rules 3 and 4): a pipeline whose runs it refused or could not
 * give says so in its row, never "no run" (rule 2); when it refused every one, the page says so in one sentence, with no row and no
 * count. A `pipeline` in the address that is not one of the table's (another unit's, another dataset's, a draft, none) is drawn as
 * nothing and never echoed. Each cell is a link to its day; with scripts off that is how a day is chosen (the brief's question 1, (a)).
 *
 * A load's revert (slice IS5d2) is the operator's command, never a button, as React's screen has it: under a day's run that made a
 * load, to a person whose rights hold `revert_loads`, the command as text and React's sentence. Anyone else is told which right they
 * need, and the page holds no command and no load id; rights that could not be read show no command either.
 */
import type { Request, Response } from "express";

import { ConduitUnreachable, v1 } from "./conduit.js";
import type { PageModule } from "./pages.js";
import { heldHref } from "./heldRows.js";
import { context, loadFrame, one } from "./studio.js";
import type { Frame } from "./studio.js";
import { mapRows } from "./views/datasetMapWords.js";
import { GRID_DAYS, RUNS_WORDS, STATE_WORDS, dayInWords, lastDays, readRun, revertCommand, rowCells, runLine } from "./views/runsWords.js";
import type { DayCell, RunRow } from "./views/runsWords.js";
import { isDeployed, refusalWords, whyNot } from "./views/studioWords.js";
import type { Pipeline } from "./views/studioWords.js";

const PATH = "/studio/runs";

interface CellView {
  text: string;
  hidden: string;
  href: string;
  current: boolean;
}

interface RowView {
  id: string;
  header: string;
  cells: CellView[] | null;
}

interface RunsView {
  kind: "none" | "refused" | "unreadable" | "runs";
  problem: string | null;
  heading: string;
  days: string[];
  rows: RowView[];
  links: { text: string; href: string }[];
  /** Each deployed pipeline's external orchestration and quota (slice IS5d5), a page of its own under Runs. */
  external: { text: string; href: string }[];
  /** The analyst promotions into the dataset (slice IS5d3a), a page of its own under Runs; null with no dataset. */
  promotions: string | null;
  /** Merge this drawing into a dataset (slice IS5d4): for a drawn dataset the reader may merge, as the route says; null otherwise. */
  drawnMerge: string | null;
  chosen: {
    heading: string;
    /** `held`: for a run that held rows, the way to them (WP-DS item 3, Q1: released in Load data > the dataset > Runs > the run). */
    lines: { text: string; command: string | null; held: string | null }[];
    empty: string | null;
    revert: { sentence: string | null; why: string | null };
  } | null;
  readAgain: string;
}

const pageHref = (datasetId: string, extra: Record<string, string> = {}): string => `${PATH}?${new URLSearchParams({ dataset: datasetId, ...extra }).toString()}`;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

function bare(frame: Frame, kind: RunsView["kind"], problem: string | null = null): RunsView {
  return {
    kind,
    problem,
    heading: RUNS_WORDS.heading(frame.datasetName),
    days: [],
    rows: [],
    links: [],
    external: [],
    promotions: frame.datasetId !== null ? `/studio/runs/promotions?${new URLSearchParams({ dataset: frame.datasetId }).toString()}` : null,
    drawnMerge: null,
    chosen: null,
    readAgain: pageHref(frame.datasetId ?? ""),
  };
}

function render(req: Request, res: Response, frame: Frame, view: RunsView, status = 200): void {
  res.status(status).render("studio/runs", context(req, frame, { title: RUNS_WORDS.title, rv: view, rw: RUNS_WORDS }));
}

/**
 * The link to merge a drawn dataset (slice IS5d4), as React's Runs tab draws its panel: only when the route answers this reader's
 * targets, which it does only for a drawn dataset and a holder of the right to merge datasets. Asked only of a reader whose rights may
 * hold it; a refusal or a failure draws no link and changes nothing else.
 */
async function drawnMergeLink(frame: Frame): Promise<string | null> {
  if (frame.datasetId === null || frame.conduit === undefined) return null;
  if (frame.rights !== null && !frame.rights.has("merge_datasets")) return null;
  try {
    const reply = await frame.conduit({ path: v1("datasets", frame.datasetId, "merge-targets") });
    return reply.status === 200 ? `/studio/runs/drawn-merge?${new URLSearchParams({ dataset: frame.datasetId }).toString()}` : null;
  } catch (error) {
    if (error instanceof ConduitUnreachable) return null;
    throw error;
  }
}

const isScheduled = (p: Pipeline): boolean => {
  const raw = p as Record<string, unknown>;
  return Boolean(raw["schedule_cron"] || raw["schedule_watch"]) && raw["schedule_paused"] !== true;
};

async function runsGet(req: Request, res: Response): Promise<void> {
  const frame = await loadFrame(req, res, {
    path: PATH,
    place: "runs",
    dataset: one(req.query["dataset"]),
  });
  if (frame === "sent") return;
  if (frame.datasetId === null) {
    render(req, res, frame, bare(frame, "none"));
    return;
  }
  if (frame.datasetId === null) {
    render(req, res, frame, bare(frame, "none", RUNS_WORDS.noDataset));
    return;
  }
  const registry = frame.registry;
  if (registry === null || registry.list === undefined) {
    const refused = registry !== null && registry.status >= 400 && registry.status < 500;
    render(
      req,
      res,
      frame,
      bare(frame, refused ? "refused" : "unreadable", refused ? refusalWords(registry.status, undefined, RUNS_WORDS.pipelinesWhat) : RUNS_WORDS.pipelinesUnreadable),
      refused ? registry.status : 502,
    );
    return;
  }
  const datasetId = frame.datasetId;
  const byId = new Map(registry.list.filter(isDeployed).map((p) => [String(p.recipe_id ?? ""), p]));
  const deployed = mapRows(registry.list, frame.datasetId).filter((row) => row.deployed && byId.has(row.id));
  if (deployed.length === 0) {
    render(req, res, frame, { ...bare(frame, "none", RUNS_WORDS.noneDeployed), drawnMerge: await drawnMergeLink(frame) });
    return;
  }
  const read = frame.runsByPipeline ?? {};
  const answers = deployed.map((row) => read[row.id]);
  // The Conduit refused every pipeline's runs (the right to run pipelines, or the case): one sentence, no row and no count.
  const refusedAll = answers.every((a) => a !== undefined && a.status >= 400 && a.status < 500);
  if (refusedAll) {
    const status = (answers[0] as { status: number }).status;
    render(req, res, frame, bare(frame, "refused", refusalWords(status, undefined, RUNS_WORDS.readWhat)), status);
    return;
  }
  const clock = (req.app.locals["studio"] as { clock?: () => number } | undefined)?.clock ?? Date.now;
  const days = lastDays(new Date(clock()), GRID_DAYS);
  const askedPipeline = one(req.query["pipeline"]);
  const askedDay = one(req.query["day"]);
  const picked: { chosen: RunsView["chosen"] } = { chosen: null };
  const rows: RowView[] = deployed.map((row) => {
    const header = RUNS_WORDS.rowHeader(row.name, row.version, row.status);
    const answered = read[row.id];
    const list = answered?.status === 200 && answered.list !== undefined ? answered.list.map(readRun) : undefined;
    if (list === undefined || list.some((r) => r === undefined)) return { id: row.id, header, cells: null };
    const cells: DayCell[] = rowCells(list as RunRow[], days, isScheduled(byId.get(row.id) as Pipeline));
    return {
      id: row.id,
      header,
      cells: cells.map((cell) => {
        const current = askedPipeline === row.id && askedDay === cell.day;
        if (current) {
          // A load's revert: the command only for a person whose rights are read and hold the right; no load id otherwise.
          const loads = cell.runs.some((r) => r.load_id !== null);
          const mayRevert = frame.rights !== null && frame.rights.has("revert_loads");
          picked.chosen = {
            heading: RUNS_WORDS.dayHeading(row.name, dayInWords(cell.day)),
            lines: cell.runs.map((r) => ({
              text: runLine(r),
              command: mayRevert && r.load_id !== null ? revertCommand(frame.datasetId, r.load_id, null) : null,
              held: (r.rows_held ?? 0) > 0 ? heldHref(datasetId) : null,
            })),
            empty: cell.runs.length > 0 ? null : cell.state === "scheduled" ? RUNS_WORDS.scheduledToday : RUNS_WORDS.noRunThatDay,
            revert: {
              sentence: loads && mayRevert ? RUNS_WORDS.revertIsACommand : null,
              why: !loads || mayRevert ? null : frame.rights === null ? RUNS_WORDS.revertRightsUnknown : whyNot(frame.rights, ["revert_loads"]),
            },
          };
        }
        return {
          text: STATE_WORDS[cell.state],
          hidden: RUNS_WORDS.cellName(row.name, dayInWords(cell.day)),
          href: pageHref(datasetId, { pipeline: row.id, day: cell.day }),
          current,
        };
      }),
    };
  });
  // Only a day of the table is echoed back; anything else asked for is drawn as nothing.
  const valid = picked.chosen !== null && askedPipeline !== undefined && askedDay !== undefined && DAY.test(askedDay);
  render(req, res, frame, {
    ...bare(frame, "runs"),
    drawnMerge: await drawnMergeLink(frame),
    days: days.map(dayInWords),
    rows,
    links: deployed.map((row) => ({ text: RUNS_WORDS.runOrScheduleOne(row.name, row.version), href: `/studio/publish?${new URLSearchParams({ dataset: datasetId, pipeline: row.id }).toString()}` })),
    external: deployed.map((row) => ({ text: RUNS_WORDS.externalOne(row.name), href: `/studio/runs/external?${new URLSearchParams({ dataset: datasetId, pipeline: row.id }).toString()}` })),
    chosen: picked.chosen,
    readAgain: valid ? pageHref(datasetId, { pipeline: askedPipeline, day: askedDay }) : pageHref(datasetId),
  });
}

export const studioRuns: PageModule = {
  id: "studio-runs",
  path: "/studio/runs",
  methods: ["GET"],
  // The GOV.UK tree's alone (slice IS5d1; the Default twin is owed for 0.7.5): its Runs place.
  trees: ["govuk"],
  place: { area: "studio", id: "runs" },
  handler: runsGet,
};
