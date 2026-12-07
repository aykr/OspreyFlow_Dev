/**
 * External orchestration's words (slice IS5d5; scenario XO), React's `ORCHESTRATION_WORDS` and the screen's own sentences
 * (`apps/workspace/src/ingest/runs/ExternalOrchestration.tsx`) for the GOV.UK tree's page, **less the job file**: the owner's O1 of 29
 * November 2026 is (a), so nothing here builds, names or offers one (ADR-141 Amendment 2 point 3 replaces React's per-pipeline file with
 * one neutral file for the whole dataset, whose run route is not built).
 */

import { SERVICE } from "../serviceName.js";

const runs = (n: number): string => `${n} run${n === 1 ? "" : "s"}`;

/** The quota as `RunQuotaUse` serialises it: the limit, today's runs (to an administrator of the system alone), and whether used. */
export interface QuotaUse {
  limit: number | null;
  today: number | null;
  used: boolean;
}

export function readQuotaUse(value: unknown): QuotaUse | undefined {
  const q = value as { quota?: unknown; runs_today?: unknown; used?: unknown } | undefined;
  if (typeof q !== "object" || q === null) return undefined;
  const quota = q.quota as { runs_per_day?: unknown } | null | undefined;
  const limit = quota === null || quota === undefined ? null : typeof quota.runs_per_day === "number" ? quota.runs_per_day : null;
  const today = typeof q.runs_today === "number" && Number.isInteger(q.runs_today) && q.runs_today >= 0 ? q.runs_today : null;
  return { limit, today, used: q.used === true };
}

/** The quota in words: the day's count only where the route gave it (rule 7), else whether it is used; or that none is set. */
export function quotaInWords(q: QuotaUse): string {
  if (q.limit === null) return EXTERNAL_WORDS.noQuota;
  if (q.today !== null) return `${EXTERNAL_WORDS.runsToday} ${q.today} of ${q.limit} runs a day`;
  return q.used ? EXTERNAL_WORDS.quotaUsed(q.limit) : EXTERNAL_WORDS.quotaSet(q.limit);
}

/** A sign-in ID the route takes (`ExternallyOwnedInput`'s pattern): checked on the page only to say so; the route decides. */
export const CLIENT_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;

export const EXTERNAL_WORDS = {
  title: "Load data · External orchestration and quota",
  heading: "External orchestration and quota",
  intro:
    `An orchestrator such as Airflow may trigger a deployed pipeline through ${SERVICE}'s run API. It signs in as a service identity, and each run acts as the person who marks the pipeline owned externally.`,
  choose: "Choose a deployed pipeline:",
  noneDeployed: "No pipeline of this dataset is deployed yet. Test one in Test before loading, then deploy it in Deploy and run now.",
  noDataset: "No dataset is open, so there are no pipelines to show.",
  runsToday: "Runs today against the dataset's quota:",
  noQuota: "No quota of runs a day is set for this dataset.",
  quotaSet: (limit: number) => `This dataset's quota is ${runs(limit)} a day; it is not used today.`,
  quotaUsed: (limit: number) => `This dataset's quota of ${runs(limit)} a day is used today; the next run may start after midnight.`,
  noRight: "Handing a pipeline to an orchestrator needs Schedule pipelines.",
  owned: (client: string) => `Owned externally: only ${client} may trigger it.`,
  takeBack: "Take it back",
  clientLabel: "The orchestrator's sign-in ID",
  mark: "Mark owned externally",
  hasSchedule: "This pipeline has a schedule of its own: clear it first, so nobody sets both.",
  notDeployed: "Only a deployed pipeline can be owned externally: deploy it again first.",
  badClient: "Give the orchestrator's sign-in ID: letters, digits, dots, dashes and underscores, starting with a letter or a digit.",
  marked: (label: string, client: string) => `${label} is owned externally: only ${client} may trigger it, and each run acts as you.`,
  cleared: (label: string) => `${label} is no longer owned externally.`,
  readWhat: "Reading this pipeline",
  writeWhat: "Handing this pipeline to an orchestrator",
  writeFailed: "Handing this pipeline to an orchestrator",
  ownedUnreadable: "Whether it is owned externally could not be read. Try again in a few minutes.",
  linkText: (label: string) => `External orchestration and quota for ${label}`,
  back: "Back to the runs",
  bannerTitle: "Success",
} as const;
