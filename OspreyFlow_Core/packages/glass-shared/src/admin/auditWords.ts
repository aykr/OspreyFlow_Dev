// Admin › Audit's words and its query, kept once for both front ends (ADR-152 decision 6; slice AD3v moved them, byte for byte but for
// `export` and their names, out of the React `admin/sections/Audit.tsx`, which imports them back): the three records, the stream's kinds,
// an entry's kind, action and words, and the form as the Conduit's query (a day from midnight UTC; "To" takes the whole day).
import type { AuditSectionEntry } from "../../../schemas/generated";
import type { AuditQuery } from "./api";

export const AUDIT_RECORDS: { value: AuditQuery["held_in"]; label: string }[] = [
  { value: "case_and_admin", label: "Cases, people, datasets and loads" },
  { value: "rules", label: "Rule audit of one case" },
  { value: "models", label: "Engines' history" },
];

export const AUDIT_KINDS: { value: string; label: string }[] = [
  { value: "", label: "Every kind" },
  { value: "assertions", label: "Analyst assertions" },
  { value: "loads_and_promotions", label: "Loads and promotions" },
  { value: "types", label: "Types" },
  { value: "people_and_roles", label: "People and roles" },
  { value: "datasets", label: "Datasets" },
  { value: "reads_and_other", label: "Reads and refusals" },
];
export const AUDIT_KIND_LABEL: Record<AuditSectionEntry["kind"], string> = {
  assertions: "Analyst assertion",
  loads_and_promotions: "Load or promotion",
  types: "Type",
  people_and_roles: "People and roles",
  datasets: "Dataset",
  rules: "Rule",
  models: "Engine",
  reads_and_other: "Read or refusal",
};

export const AUDIT_PAGE = 50;

/** An action as words: `set_person_roles` reads "set person roles". */
export const actionWords = (action: string) => action.replace(/_/g, " ");

/** An entry's words as sent, or why there are none. */
export function entryWords(entry: AuditSectionEntry): string {
  if (entry.words_withheld || entry.detail == null) return "Withheld: your own read of this record would not show them";
  const parts = Object.entries(entry.detail)
    .filter(([, v]) => v !== null && v !== undefined && !(Array.isArray(v) && v.length === 0))
    .map(([k, v]) => `${k.replace(/_/g, " ")}: ${typeof v === "object" ? JSON.stringify(v) : String(v)}`);
  return parts.length ? parts.join("; ") : "—";
}

export interface AuditForm {
  held_in: AuditQuery["held_in"];
  kind: string;
  who: string;
  case: string;
  dataset: string;
  since: string;
  until: string;
}

export const AUDIT_EMPTY: AuditForm = { held_in: "case_and_admin", kind: "", who: "", case: "", dataset: "", since: "", until: "" };

/** The form as the Conduit's query: a date's day from midnight UTC; `until` takes the whole day. */
export function auditQueryOf(form: AuditForm, offset: number): AuditQuery {
  const day = (d: string, next: boolean) => {
    if (!d) return undefined;
    const t = new Date(`${d}T00:00:00Z`);
    if (next) t.setUTCDate(t.getUTCDate() + 1);
    return t.toISOString();
  };
  const stream = form.held_in === "case_and_admin";
  return {
    held_in: form.held_in,
    kind: stream ? form.kind || undefined : undefined,
    who: form.who || undefined,
    case: form.held_in !== "models" ? form.case.trim() || undefined : undefined,
    dataset: stream ? form.dataset.trim() || undefined : undefined,
    since: day(form.since, false),
    until: day(form.until, true),
    offset,
    limit: AUDIT_PAGE,
  };
}
