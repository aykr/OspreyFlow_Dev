/**
 * The proposed link types page's words and the plain logic they read from (slice IS2d; scenario MP), re-expressed from the React
 * block (`apps/workspace/src/linktypes/ModelProposals.tsx`) for the GOV.UK tree's page. Nothing here is a page or a call: a word, or a
 * function from what the Conduit answered to words, so each is a test's to read. Rights are named, never their identifiers.
 */

/** A proposal as `ModelProposalView` (`services/api/link_types.py`) serialises it: the fields the page reads. */
export interface Proposal {
  id: string;
  name: string;
  label: string | null;
  from_types: string[];
  to_types: string[];
  directed: boolean;
  proposed_by: string;
  proposed_at: string | null;
  reason: string;
  status: string | null;
  decided_by: string | null;
  decision_reason: string | null;
  in_model: "live" | "draft" | null;
  withheld: boolean;
}

export type Decision = "accept" | "decline";
export type Basis = "direct" | "probabilistic";

export const PROPOSAL_WORDS = {
  title: "Ingest Studio · Proposed link types",
  heading: (toDecide: number) => `Proposed link types${toDecide > 0 ? ` (${toDecide} to decide)` : ""}`,
  intro: (datasetName: string) =>
    `Analysts proposed these in cases reading ${datasetName}. Added to the draft model, a type is made live with the next model version, and its links can then be promoted into the dataset. Declined, its links stay in their case.`,
  noProposals: "No link types have been proposed for this dataset.",
  unreadable: "The proposed link types could not be read. Try again in a few minutes.",
  refusedWhat: "Deciding the proposed link types",
  withheldTitle: "A proposed link type above your clearance",
  withheldWhy:
    "It was proposed in a case marked above your clearance, so its words are not shown and a data engineer of the dataset cleared for it decides it.",
  means: (reason: string) => `What it means: “${reason}”`,
  proposed: (ends: string, by: string, on: string) => `${ends}. Proposed by ${by} on ${on}.`,
  decided: (by: string | null, reason: string) => `Decided by ${by ?? "someone"}: “${reason}”`,
  addLink: (title: string, again: boolean) => (again ? `Add ${title} to the draft model again…` : `Add ${title} to the draft model…`),
  declineLink: (title: string) => `Decline ${title}…`,
  verb: { accept: "Add to the draft model", decline: "Decline" } as Record<Decision, string>,
  reasonLabel: "Why? (required)",
  basisLegend: "What stands behind its links? (required)",
  bases: [
    { value: "direct", text: "Direct: a loader backs its links, from now on (links drawn before stay probabilistic)" },
    { value: "probabilistic", text: "Probabilistic: declared by an analyst, or statistically derived" },
  ] as { value: Basis; text: string }[],
  cancel: "Cancel",
  noBasis: "Say what stands behind its links: Direct or Probabilistic.",
  noReason: "Say why: a reason is required.",
  gone: "That proposal is no longer there to decide.",
  failed: "Nothing was decided; try again.",
  bannerTitle: "Success",
  added: (title: string) => `${title} added to the draft model: its links can be promoted once that version is made live.`,
  declined: (title: string) => `${title} declined: its links stay in their case and are never promoted.`,
  back: "Back to 1 Model",
} as const;

/** The status tag, in the screen's words: an accepted proposal says where its type stands in the model (`in_model`). */
export function statusOf(p: Proposal): { words: string; tag: string } {
  if (p.status === "accepted") {
    if (p.in_model === "live") return { words: "In the live model", tag: "govuk-tag--green" };
    if (p.in_model === "draft") return { words: "In the draft model", tag: "govuk-tag--blue" };
    return { words: "Accepted, not in the model", tag: "govuk-tag--orange" };
  }
  const named: Record<string, { words: string; tag: string }> = {
    pending: { words: "Proposed", tag: "govuk-tag--yellow" },
    rejected: { words: "Declined", tag: "govuk-tag--red" },
    withdrawn: { words: "Withdrawn", tag: "govuk-tag--grey" },
    merged: { words: "Merged", tag: "govuk-tag--grey" },
  };
  return (p.status ? named[p.status] : undefined) ?? { words: p.status ?? "", tag: "govuk-tag--grey" };
}

/** Pending, or accepted and lost from the model: still to decide (never a withheld one, which is not this reader's). */
export function decidable(p: Proposal): boolean {
  if (p.withheld) return false;
  return p.status === "pending" || (p.status === "accepted" && !p.in_model);
}

/** Whether `decision` may be offered for `p`: Decline only from pending, as the store declines. */
export function offered(p: Proposal, decision: Decision): boolean {
  return decidable(p) && (decision === "accept" || p.status === "pending");
}

export function titleOf(p: Proposal): string {
  return p.label?.trim() || p.name;
}

export function endsOf(p: Proposal): string {
  const from = p.from_types.join(" or ");
  const to = p.to_types.join(" or ");
  return p.directed ? `${from} to ${to}, one way` : `${from} and ${to}, either way`;
}

const isStrings = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === "string");
const optString = (v: unknown): v is string | null | undefined => v === undefined || v === null || typeof v === "string";

/**
 * The list as the page draws it, or `undefined` when the body is not a list the page can read whole: every proposal must carry the
 * fields `ModelProposalView` requires (a partial card is never drawn, rule 2).
 */
export function readProposals(body: unknown): Proposal[] | undefined {
  const list = (body as { proposals?: unknown } | undefined)?.proposals;
  if (!Array.isArray(list)) return undefined;
  const out: Proposal[] = [];
  for (const raw of list) {
    if (typeof raw !== "object" || raw === null) return undefined;
    const p = raw as Record<string, unknown>;
    if (typeof p["id"] !== "string" || p["id"] === "" || typeof p["name"] !== "string" || !isStrings(p["from_types"]) || !isStrings(p["to_types"])) return undefined;
    if (typeof p["directed"] !== "boolean" || typeof p["proposed_by"] !== "string" || typeof p["reason"] !== "string") return undefined;
    for (const key of ["label", "proposed_at", "status", "decided_by", "decision_reason"]) if (!optString(p[key])) return undefined;
    const inModel = p["in_model"];
    if (inModel !== undefined && inModel !== null && inModel !== "live" && inModel !== "draft") return undefined;
    out.push({
      id: p["id"],
      name: p["name"],
      label: (p["label"] as string | null | undefined) ?? null,
      from_types: p["from_types"],
      to_types: p["to_types"],
      directed: p["directed"],
      proposed_by: p["proposed_by"],
      proposed_at: (p["proposed_at"] as string | null | undefined) ?? null,
      reason: p["reason"],
      status: (p["status"] as string | null | undefined) ?? null,
      decided_by: (p["decided_by"] as string | null | undefined) ?? null,
      decision_reason: (p["decision_reason"] as string | null | undefined) ?? null,
      in_model: (inModel as "live" | "draft" | null | undefined) ?? null,
      withheld: p["withheld"] === true,
    });
  }
  return out;
}
