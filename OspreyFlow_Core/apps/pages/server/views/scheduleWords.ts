/**
 * A deployed pipeline's schedule: the Deploy page's words and the plain logic they read from (slice IS5e2; scenario PB12 to PB22),
 * re-expressed from the React screen's schedule editor (`apps/workspace/src/ingest/publish/ScheduleEditor.tsx`, `scheduleChoice.ts`
 * and the Publish screen's schedule panel) for the GOV.UK tree's page. Nothing here is a page or a call.
 *
 * `cronOf` and `choiceOf` are React's `scheduleChoice.ts` written once more, because the server's `NodeNext` build does not read the
 * workspace's source; `test/govuk/studio-schedule.test.ts` (PB12) runs each on the same inputs as React's, so a copy that drifts is
 * red. A cron expression is a schedule's notation, which the Conduit validates, not a language over data (rule 8; the brief's
 * question 1, (a)).
 */

export type ScheduleChoice =
  | { kind: "none" }
  | { kind: "hourly"; minute: number }
  | { kind: "daily"; time: string }
  | { kind: "weekdays"; time: string }
  | { kind: "weekly"; day: number; time: string }
  | { kind: "cron"; cron: string };

export type ScheduleKind = ScheduleChoice["kind"];

const TIME = /^([01]\d|2[0-3]):([0-5]\d)$/;

function hm(time: string): [number, number] | null {
  const match = TIME.exec(time);
  return match ? [Number(match[1]), Number(match[2])] : null;
}

const pad = (n: number): string => String(n).padStart(2, "0");

/** The expression a choice is saved as; `null` for none, or for a time that is not a time (React's `cronOf`). */
export function cronOf(choice: ScheduleChoice): string | null {
  switch (choice.kind) {
    case "none":
      return null;
    case "hourly":
      return Number.isInteger(choice.minute) && choice.minute >= 0 && choice.minute < 60 ? `${choice.minute} * * * *` : null;
    case "cron":
      return choice.cron.trim() || null;
    default: {
      const at = hm(choice.time);
      if (!at) return null;
      const [hour, minute] = at;
      const day = choice.kind === "daily" ? "*" : choice.kind === "weekdays" ? "1-5" : String(choice.day);
      return `${minute} ${hour} * * ${day}`;
    }
  }
}

/** The choice an expression came from; anything not one of the plain shapes is advanced (React's `choiceOf`). */
export function choiceOf(cron: string | null | undefined): ScheduleChoice {
  const text = (cron ?? "").trim();
  if (!text) return { kind: "none" };
  const fields = text.split(/\s+/);
  if (fields.length === 5) {
    const [minute = "", hour = "", dom = "", month = "", dow = ""] = fields;
    const plain = (s: string, max: number): boolean => /^\d{1,2}$/.test(s) && Number(s) <= max;
    if (dom === "*" && month === "*" && plain(minute, 59)) {
      if (hour === "*" && dow === "*") return { kind: "hourly", minute: Number(minute) };
      if (plain(hour, 23)) {
        const time = `${pad(Number(hour))}:${pad(Number(minute))}`;
        if (dow === "*") return { kind: "daily", time };
        if (dow === "1-5") return { kind: "weekdays", time };
        if (/^[0-6]$/.test(dow)) return { kind: "weekly", day: Number(dow), time };
      }
    }
  }
  return { kind: "cron", cron: text };
}

/** The choice after the radio changed, from what was drawn before (React's `changed`). */
export function changed(kind: ScheduleKind, from: ScheduleChoice): ScheduleChoice {
  const time = "time" in from ? from.time : "06:00";
  switch (kind) {
    case "none":
      return { kind };
    case "hourly":
      return { kind, minute: 0 };
    case "daily":
    case "weekdays":
      return { kind, time };
    case "weekly":
      return { kind, day: 1, time };
    case "cron":
      return { kind, cron: cronOf(from) ?? "0 6 * * *" };
  }
}

export const DEFAULT_ZONE = "Europe/London";
/** React's zones, Europe/London first. */
export const SCHEDULE_ZONES = ["Europe/London", "UTC", "Europe/Dublin", "Europe/Paris", "America/New_York", "Asia/Singapore"];
export const SCHEDULE_DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
export const SCHEDULE_KINDS: { id: ScheduleKind; label: string }[] = [
  { id: "none", label: "Not scheduled — run by hand" },
  { id: "hourly", label: "Every hour" },
  { id: "daily", label: "Every day" },
  { id: "weekdays", label: "Every weekday" },
  { id: "weekly", label: "Every week" },
  { id: "cron", label: "Advanced (cron expression)" },
];
const KIND_IDS = new Set<string>(SCHEDULE_KINDS.map((k) => k.id));
export const asKind = (value: string | undefined): ScheduleKind | null => (value !== undefined && KIND_IDS.has(value) ? (value as ScheduleKind) : null);
export const kindLabel = (kind: ScheduleKind): string => SCHEDULE_KINDS.find((k) => k.id === kind)?.label ?? kind;

export const SCHEDULE_WORDS = {
  heading: "Schedule",
  legend: "Run on a schedule",
  minute: "Minutes past the hour",
  day: "On",
  time: "At",
  timeHint: "For example, 06:00",
  cron: "Cron expression (minute, hour, day of month, month, day of week)",
  zone: "Time zone",
  watch: "Run when a file arrives — filename pattern",
  watchHint: (dataset: string) => `Each new file whose name matches, in the ${dataset} folder, runs once, a minute after it stops changing. Leave it blank to watch nothing.`,
  noFolder: "This pipeline belongs to no dataset, so it has no folder to watch.",
  unscheduledOk: "A pipeline may be deployed unscheduled and run only on demand.",
  continue: "Continue",
  preview: "Preview",
  update: "Update schedule",
  pause: "Pause schedule",
  resume: "Resume schedule",
  runs: (words: string) => `Runs ${words}.`,
  nextFive: "Next five runs:",
  paused: (reason: string | null) => `Paused — ${reason ?? "by hand"}.`,
  owner: (owner: string) => `Scheduled runs act as ${owner}, who set this schedule, in the case it was set in.`,
  ownedExternally: "This pipeline is owned externally: its orchestrator runs it, so its schedule is not set here.",
  updated: "Schedule updated.",
  notScheduled: "Not scheduled — run by hand.",
  watching: (pattern: string, dataset: string) => `Runs when a file matching ${pattern} arrives in the ${dataset} folder.`,
  pausedSaid: "Schedule paused.",
  resumedSaid: "Schedule resumed.",
  noTime: "Give a time such as 06:00.",
  details: (label: string) => `Give the details for “${label}”, then preview or update the schedule.`,
  notDeployed: "Only a deployed pipeline has a schedule: deploy it first.",
  scheduleWhat: "Scheduling this pipeline",
  scheduleFailed: "Scheduling",
  previewFailed: "Previewing the schedule",
} as const;

/** The schedule form as drawn: the choice's fields as text, so what was posted is drawn back as it was. */
export interface ScheduleForm {
  kind: ScheduleKind;
  minute: string;
  time: string;
  day: string;
  cron: string;
  zone: string;
  watch: string;
}

/** The form for a choice, in a zone, with a watch. */
export function formOf(choice: ScheduleChoice, zone: string, watch: string): ScheduleForm {
  return {
    kind: choice.kind,
    minute: choice.kind === "hourly" ? String(choice.minute) : "",
    time: "time" in choice ? choice.time : "",
    day: choice.kind === "weekly" ? String(choice.day) : "",
    cron: choice.kind === "cron" ? choice.cron : "",
    zone,
    watch,
  };
}

/** The choice a form says, read as React's editor holds it (a minute or a day that is no number stays one, so `cronOf` refuses it). */
export function choiceOfForm(form: ScheduleForm): ScheduleChoice {
  switch (form.kind) {
    case "none":
      return { kind: "none" };
    case "hourly":
      return { kind: "hourly", minute: form.minute.trim() === "" ? Number.NaN : Number(form.minute) };
    case "daily":
    case "weekdays":
      return { kind: form.kind, time: form.time };
    case "weekly": {
      const day = /^[0-6]$/.test(form.day) ? Number(form.day) : 1;
      return { kind: "weekly", day, time: form.time };
    }
    case "cron":
      return { kind: "cron", cron: form.cron };
  }
}

/** What Update sends: exactly `ScheduleUpdateInput`, as React's `handleUpdateSchedule` builds it. */
export function scheduleBody(form: ScheduleForm): { schedule_cron: string | null; schedule_watch: string | null; schedule_timezone: string | null } {
  const cron = cronOf(choiceOfForm(form));
  return { schedule_cron: cron, schedule_watch: form.watch || null, schedule_timezone: cron ? form.zone : null };
}

/** The screen's words for a refusal of the schedule by its code; null for any other (the Conduit's own words are said then). */
/** The schedule route's 409 for a pipeline owned externally (`app.py`'s `update_studio_recipe_schedule`): after it, no form is drawn. */
export const EXTERNALLY_OWNED_DETAIL = "the pipeline is owned externally: its orchestrator runs it; nobody sets both";
export function ownedExternallyRefusal(reply: { status: number; json: unknown } | undefined): boolean {
  return reply?.status === 409 && (reply.json as { detail?: unknown } | undefined)?.detail === EXTERNALLY_OWNED_DETAIL;
}

export function scheduleRefusalOf(json: unknown): string | null {
  return (json as { error?: unknown } | undefined)?.error === "studio_recipe_not_a_draft" ? SCHEDULE_WORDS.notDeployed : null;
}

/** A preview as `SchedulePreview` serialises it, or `undefined`. */
export function readPreview(value: unknown): { words: string; next_runs: string[] } | undefined {
  const p = value as { words?: unknown; next_runs?: unknown } | undefined;
  if (typeof p?.words !== "string" || !Array.isArray(p.next_runs) || !p.next_runs.every((t) => typeof t === "string")) return undefined;
  return { words: p.words, next_runs: p.next_runs as string[] };
}

function at(iso: string, zone: string): string | null {
  const when = new Date(iso);
  if (Number.isNaN(when.getTime())) return null;
  try {
    return new Intl.DateTimeFormat("en-GB", { dateStyle: "full", timeStyle: "short", timeZone: zone }).format(when);
  } catch {
    return null;
  }
}

/** A run's time in the zone and in UTC, as React's list says it in the zone. */
export function runAt(iso: string, zone: string): string {
  const utc = at(iso, "UTC") ?? iso;
  const local = zone === "UTC" ? null : at(iso, zone);
  return local === null ? `${utc} (UTC)` : `${local} (${zone}); ${utc} (UTC)`;
}
