/**
 * A source's governance and default marking as forms: the words and the plain logic they read from (slice IS5b3; scenario SN23 to
 * SN32), re-expressed from the React screen (`apps/workspace/src/ingest/sources/SourcePage.tsx` and `GovernanceFields.tsx`) for the
 * GOV.UK tree's page. `governanceFormOf` and the handling `governanceBody` sends are React's `governanceOf` and `handlingOf` written once
 * more, held to React's by `test/govuk/studio-source-governance.test.ts` (SN23) on the same inputs. IS5b4's registration uses the same
 * fields (`tree-govuk/studio/governance-fields.njk`).
 */

/** The governance form as drawn and posted: every field as text, so what was posted is drawn back as it was. */
export interface GovernanceForm {
  classification: string;
  handling_code: string;
  originator: string;
  owning_unit: string;
  units: string;
  legal_basis: string;
  refresh_trigger: string;
  refresh_pattern: string;
  refresh_mode: string;
  refresh_dropped: string;
  refresh_watermark: string;
}

export const GOVERNANCE_FIELDS: readonly (keyof GovernanceForm)[] = [
  "classification",
  "handling_code",
  "originator",
  "owning_unit",
  "units",
  "legal_basis",
  "refresh_trigger",
  "refresh_pattern",
  "refresh_mode",
  "refresh_dropped",
  "refresh_watermark",
];

const text = (v: unknown): string => (typeof v === "string" ? v : "");

/** The form for a source's handling, legal basis and refresh (React's `governanceOf`). */
export function governanceFormOf(handling: Record<string, unknown>, legalBasis: string | null | undefined, refresh?: Record<string, unknown> | null): GovernanceForm {
  const units = Array.isArray(handling["units"]) ? (handling["units"] as string[]).join(", ") : "";
  return {
    classification: text(handling["classification"]),
    handling_code: text(handling["handling_code"]),
    originator: text(handling["originator"]),
    owning_unit: text(handling["owning_unit"]),
    units,
    legal_basis: legalBasis ?? "",
    refresh_trigger: refresh?.["trigger"] === "watch" ? "watch" : "manual",
    refresh_pattern: text(refresh?.["pattern"]),
    refresh_mode: refresh?.["mode"] === "incremental" ? "incremental" : "snapshot",
    refresh_dropped: refresh?.["dropped_rows"] === "withdraw" ? "withdraw" : "keep",
    refresh_watermark: text(refresh?.["watermark_column"]),
  };
}

/** The form as posted: each field the form shows, nothing else. */
export function governanceFormFrom(fields: Record<string, string>): GovernanceForm {
  const form = {} as GovernanceForm;
  for (const key of GOVERNANCE_FIELDS) form[key] = fields[key] ?? "";
  return form;
}

/** Exactly `SourceGovernanceInput`: the handling as React's `handlingOf` makes it, the legal basis trimmed, the refresh the form shows. */
/** The handling parts the form shows and sends; any other stored part (the per-row `handling_columns`) is sent back as stored. */
const SHOWN_HANDLING = new Set(["classification", "handling_code", "originator", "owning_unit", "units"]);

export function governanceBody(form: GovernanceForm, storedHandling: Record<string, unknown> = {}): {
  handling: Record<string, unknown>;
  legal_basis: string;
  refresh: { trigger: string; pattern: string | null; mode: string; dropped_rows: string; watermark_column: string | null };
} {
  const units = form.units.split(",").map((u) => u.trim()).filter(Boolean);
  const watch = form.refresh_trigger === "watch";
  const incremental = form.refresh_mode === "incremental";
  return {
    handling: {
      // The store replaces the whole handling, so what the form does not show is carried through, never erased (catch-up,
      // 29 November 2026).
      ...Object.fromEntries(Object.entries(storedHandling).filter(([key]) => !SHOWN_HANDLING.has(key))),
      classification: form.classification,
      handling_code: form.handling_code,
      originator: form.originator.trim(),
      owning_unit: form.owning_unit.trim(),
      ...(units.length > 0 ? { units } : {}),
    },
    legal_basis: form.legal_basis.trim(),
    refresh: {
      trigger: watch ? "watch" : "manual",
      pattern: watch ? form.refresh_pattern.trim() || null : null,
      mode: incremental ? "incremental" : "snapshot",
      dropped_rows: form.refresh_dropped === "withdraw" ? "withdraw" : "keep",
      watermark_column: incremental ? form.refresh_watermark.trim() || null : null,
    },
  };
}

/** What is still missing, in React's words (`GovernanceFields.tsx`'s `missing`); empty when the governance is complete. */
export function missingOf(form: GovernanceForm, { codeRequired = true }: { codeRequired?: boolean } = {}): string[] {
  const out: string[] = [];
  if (!form.classification) out.push("a classification");
  // A governance edit does not ask for a handling code (the conductor's ruling Q1, ADR-140 Amendment 28): a source with none is saved
  // with none, and the route refuses an edit that would remove one a source has (S-R1), so leaving it out never drops a code.
  // Registering a source still asks for one, as it did.
  if (codeRequired && !form.handling_code) out.push("a handling code");
  if (!form.originator.trim()) out.push("an originator");
  if (!form.owning_unit.trim()) out.push("an owning unit");
  if (!form.legal_basis.trim()) out.push("a legal basis");
  if (form.refresh_trigger === "watch" && !form.refresh_pattern.trim()) out.push("a filename pattern to watch for");
  if (form.refresh_trigger === "watch" && form.refresh_mode === "incremental" && !form.refresh_watermark.trim()) out.push("a watermark column");
  return out;
}

/** The scheme's classifications a reader may be offered: those at or below their clearance, and the one the source keeps (the route judges). */
export function offeredMarkings(levels: readonly string[], clearance: string | null, keep: string | null): string[] {
  const at = clearance === null ? -1 : levels.indexOf(clearance);
  return levels.filter((l, i) => i <= at || l === keep);
}

export const GOVERNANCE_WORDS = {
  governanceTitle: "Load data · Edit governance",
  defaultTitle: "Load data · Default marking",
  editGovernance: "Edit governance",
  changeDefault: "Change the default marking",
  classification: "Classification",
  handlingCode: "Handling code",
  chooseCode: "Choose a handling code",
  originator: "Originator",
  owningUnit: "Owning unit",
  units: "Units its rows may name (comma between)",
  legalBasis: "Legal basis",
  refresh: "Refresh",
  byHand: "By hand",
  watch: "When a new file arrives (folder watch)",
  pattern: "Filename pattern to watch for",
  mode: "How each file is read",
  snapshot: "The whole file each time (full snapshot)",
  incremental: "Only rows past a watermark column (incremental)",
  dropped: "Rows a new file no longer carries",
  keep: "Keep them and their events",
  withdraw: "Withdraw their events; their nodes and links stay until their load is reverted (reverting the refresh restores the events)",
  watermark: "Watermark column (its values only grow)",
  watchNote:
    "Each file the watch takes runs every deployed pipeline that reads the source, as whoever set the refresh; a pipeline with no deduplication key is never run by it.",
  saveNote:
    "Saving is a new version of the source, recorded in the audit trail. Every deployed pipeline that reads it will need attention until it is deployed again; every draft reading it takes the change at once and must be tested again.",
  save: "Save the governance",
  cancel: "Cancel",
  defaultMarking: "Default marking",
  noDefaultOption: "No default marking",
  saveDefault: "Save the default marking",
  stillToGive: (missing: string[]) => `Still to give: ${missing.join(", ")}.`,
  saved: (version: number, flagged: string[]) =>
    flagged.length > 0
      ? `Saved as version ${version}. These deployed pipelines now need attention until deployed again: ${flagged.join(", ")}.`
      : `Saved as version ${version}. No deployed pipeline needed attention.`,
  race: "This source was changed since you opened it. Its governance is shown as it is now; make your change again.",
  yours: "What you entered, not saved:",
  changeWhat: "Changing this source",
  changeFailed: "Saving the source",
  schemeUnreadable: "The handling scheme could not be read, so the markings cannot be offered. Try again in a few minutes.",
} as const;
