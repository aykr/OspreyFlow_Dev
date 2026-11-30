// The Ownership place's words for a share, a chain and an owner's notes (`06_DECISIONS.md` ADR-109 phase C, ruling 9), moved
// unchanged from `apps/workspace/src/ownership/OwnershipPlace.tsx` (slice GG4h, its question 6 (a)) so that the React place and
// the GOV.UK Ownership page (`apps/pages/server/views/ownershipWords.ts`) say them alike and neither writes them again (I11). The
// React place's own suite (`OwnershipPlace.test.tsx`) is the proof that nothing changed in the move.
import type { Edge, OwnerTrace } from "../../../schemas/generated";

const PERCENT = new Intl.NumberFormat("en-GB", { maximumFractionDigits: 2 });

export function percent(value: number): string {
  return `${PERCENT.format(value)}%`;
}

/** One chain in words, owner first: "Petrov → Aegean Fiduciary Trust (60%) → … ". */
export function describeChain(linkIds: string[], edges: Map<string, Edge>, names: Map<string, string>): string {
  const parts: string[] = [];
  linkIds.forEach((id, i) => {
    const edge = edges.get(id);
    if (!edge) return;
    if (i === 0) parts.push(names.get(edge.source) ?? "?");
    const raw = (edge.properties as Record<string, unknown>).percent;
    const how =
      edge.type === "CONTROLS" ? "controls" : typeof raw === "number" ? percent(raw) : "share not stated";
    parts.push(`${names.get(edge.target) ?? "?"} (${how})`);
  });
  return parts.join(" → ");
}

export function ownerNotes(owner: OwnerTrace): string[] {
  const notes: string[] = [];
  if (owner.beneficial_owner) notes.push("Beneficial owner");
  if (owner.possible_beneficial_owner) notes.push("Possible beneficial owner — share partly unknown");
  if (owner.controls) notes.push("Controls");
  if (owner.share_unknown && !owner.possible_beneficial_owner) notes.push("Share partly unknown");
  return notes;
}
