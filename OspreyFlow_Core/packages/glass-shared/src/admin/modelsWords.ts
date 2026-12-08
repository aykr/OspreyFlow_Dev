// Admin › Models' words, kept once for both front ends (ADR-152 decision 6; slice AD3o moved them, byte for byte but for `export`,
// out of the React `admin/sections/Models.tsx` (a key's state in words) and `models/ModelsUsage.tsx` (each job's name, an engine's
// limits in words), which import them back). A key's state is words only: never a key, a fragment, a hash or a length.
import type { AdminEngine, EngineLimits } from "../../../schemas/generated";

export const KEY_WORDS: Record<AdminEngine["key_state"], string> = {
  set: "Key set",
  none: "No key",
  lost: "Key lost: enter it again",
  iam_role: "IAM role: no key kept",
};

// ADR-135 Amendment 18: Ask a role of its own, so extraction is no longer "Extraction and Ask".
export const JOB_WORDS: Record<string, string> = {
  extraction: "Extraction from documents",
  ask: "Ask & Chat and Ask to search",
  vision: "Image description",
  transcription: "Transcription",
  embedding: "Embeddings",
};

const number = (n: number | null | undefined) => (n ?? 0).toLocaleString("en-GB");

/** An engine's limits, in words, for its row in the engines' table. */
export function limitsInWords(limits: EngineLimits | undefined): string {
  const parts: string[] = [];
  if (limits?.requests_per_minute) parts.push(`${number(limits.requests_per_minute)} requests a minute`);
  if (limits?.tokens_per_minute) parts.push(`${number(limits.tokens_per_minute)} tokens a minute`);
  if (limits?.budget_tokens && limits.budget_period) {
    parts.push(`${number(limits.budget_tokens)} tokens a ${limits.budget_period}`);
  }
  return parts.length ? parts.join("; ") : "No limits";
}
