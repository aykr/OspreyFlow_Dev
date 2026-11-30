// Admin › Grading scheme's words, kept once for both front ends (ADR-152 decision 6; slice AD3u moved them, byte for byte but for
// `export` and the parts' name, out of the React `admin/sections/GradingScheme.tsx`, which imports them back): the change command, its
// dry run always first, and the scheme's three parts in order.

/** The dry run, always first: the change itself is refused without its token (Amendment 6, 2). */
export const GRADING_COMMAND = "ospreyflow grading change --to <scheme> --mapping <file> --dry-run";

export const GRADING_PARTS: { key: "source" | "intelligence" | "handling"; label: string }[] = [
  { key: "source", label: "Source" },
  { key: "intelligence", label: "Intelligence" },
  { key: "handling", label: "Handling" },
];
