// The arithmetic behind the "Change this link" form (ADR-080) is the shared package's
// (`packages/glass-shared/src/inspector/linkChangeForm.ts`, slice GG3d2; I11), so the GOV.UK inspector's change form builds the same
// request; re-exported here for the workspace's importers.
export {
  MAX_REASON_CHARS,
  basisChoicesFor,
  currentBasis,
  initialDraft,
  retypeDraft,
  toChangeInput,
  typesFor,
} from "@ospreyflow/glass-shared";
export type { BasisChoice, ChangeOutcome, LinkDraft } from "@ospreyflow/glass-shared";
