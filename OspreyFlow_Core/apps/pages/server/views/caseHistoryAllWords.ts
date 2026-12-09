/**
 * The words and the view of the case's History (FS7; the owner's ruling R96; the final prototype's `casesettings` screen, History).
 *
 * The page reads `GET /v1/investigations/{case}/case-history`: entries newest first, each `{at, by, by_name, kind, what, restore_step,
 * dossier_id, version, never_undone}`, and `counts` by kind, all already as this reader may read them (rules 3 and 7). The page counts
 * nothing else.
 */
import { dayOf, dossierHref } from "./dossiersWords.js";

export const CASE_HISTORY_PATH = "/cases/case-history";
export const KINDS = ["case_step", "dossier", "data", "case"] as const;
export type Kind = (typeof KINDS)[number];

export const CASE_HISTORY_WORDS = {
  title: "History",
  lede:
    "Everything that happened in this case. Restore works on case steps only: what was in the case, the layout and filters. Data " +
    "events are listed but never undone; a mistake in the data is corrected by submitting again.",
  filtersLabel: "Kinds of change",
  all: (n: number): string => `All (${n})`,
  kindFilter: { case_step: "Case steps", dossier: "Dossiers", data: "Data", case: "Case" } as Record<Kind, string>,
  kindWord: { case_step: "Case step", dossier: "Dossier", data: "Data", case: "Case" } as Record<Kind, string>,
  whenHead: "When",
  whoHead: "Who",
  kindHead: "Kind",
  whatHead: "What",
  actionHead: "Action",
  restore: "Restore to before this",
  open: "Open",
  neverUndone: "Never undone",
  nothing: "Nothing has happened in this case yet.",
  nothingOfKind: "Nothing of this kind yet.",
  rightTitle: "You cannot see this case's history",
  rightNeeded: (right: string): string => `You need the right ${right === "investigate" ? "to investigate" : right} to see a case's history.`,
  rightNext: "Ask your administrator for it if your work needs it.",
  unreadable: "The history could not be read just now. Try again in a few minutes.",
  ended: "Your session has ended. Sign in again.",
  toCase: "Back to the case",
} as const;

export interface HistoryRow {
  when: string;
  who: string;
  kind: Kind;
  kindWord: string;
  what: string;
  restoreHref?: string;
  openHref?: string;
  neverUndone: boolean;
}

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown): v is string => typeof v === "string";
const isKind = (v: unknown): v is Kind => KINDS.some((k) => k === v);

/** The history as the route sent it; `undefined` for a body that is not the route's. */
export function historyOf(
  caseId: string,
  body: unknown,
  mayRestore: boolean,
): { rows: HistoryRow[]; counts: Record<Kind, number> } | undefined {
  if (!isObj(body) || !Array.isArray(body["entries"]) || !isObj(body["counts"])) return undefined;
  const rows: HistoryRow[] = [];
  for (const e of body["entries"] as unknown[]) {
    if (!isObj(e) || !str(e["at"]) || !str(e["by"]) || !str(e["what"]) || !isKind(e["kind"])) return undefined;
    const kind = e["kind"];
    const restore = str(e["restore_step"]) ? e["restore_step"] : undefined;
    const dossier = str(e["dossier_id"]) ? e["dossier_id"] : undefined;
    const version = typeof e["version"] === "number" ? e["version"] : undefined;
    rows.push({
      when: dayOf(e["at"]),
      who: str(e["by_name"]) ? e["by_name"] : "an analyst",
      kind,
      kindWord: CASE_HISTORY_WORDS.kindWord[kind],
      what: e["what"],
      ...(restore !== undefined && mayRestore ? { restoreHref: `/cases/history?case=${encodeURIComponent(caseId)}&step=${encodeURIComponent(restore)}` } : {}),
      ...(dossier !== undefined ? { openHref: dossierHref(caseId, dossier, version !== undefined ? `&version=${version}` : "") } : {}),
      neverUndone: e["never_undone"] === true,
    });
  }
  const c = body["counts"];
  const counts = Object.fromEntries(KINDS.map((k) => [k, typeof c[k] === "number" ? (c[k] as number) : 0])) as Record<Kind, number>;
  return { rows, counts };
}
