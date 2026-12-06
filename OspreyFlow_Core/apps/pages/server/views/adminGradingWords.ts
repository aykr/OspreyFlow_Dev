/**
 * Admin › Grading scheme's words and the view it is drawn from, read-only (slice AD3u; ADR-145 decision 12; ADR-143 decision 11 and
 * Amendment 6; scenario GD). Nothing here is a call or a right. The change command and the scheme's parts are the shared package's words
 * (`packages/glass-shared/src/admin/gradingWords.ts`), the React section's, imported and never written again. Each part's grades are
 * drawn in the order the scheme gives them. A body that is not a scheme of its three parts is not a view (rule 2).
 */
import { SERVICE } from "../serviceName.js";
import { GRADING_COMMAND, GRADING_PARTS } from "@ospreyflow/glass-shared";

export const ADMIN_GRADING_WORDS = {
  title: "Admin: Grading scheme",
  lede: (scheme: string): string =>
    `This deployment grades in ${scheme}. Every drawn item's grade is one of these, and a board's grade fields offer them. It is read-only here.`,
  caption: (scheme: string): string => `The grades of ${scheme}`,
  columns: ["Part", "Grades, in order"],
  changing: "Changing the grading scheme",
  changeNote:
    `The scheme is changed on the machine ${SERVICE} runs on, never from this page. Run the dry run first: it reports how many items each line of your mapping moves and gives the token the change needs. The change itself is made with the Conduit stopped.`,
  command: GRADING_COMMAND,
  selectNote: "Select the command and copy it.",
  unreadable: "The grading scheme could not be read. Nothing is shown. Try again in a few minutes.",
} as const;

const isGrades = (v: unknown): v is string[] => Array.isArray(v) && v.length >= 1 && v.length <= 12 && v.every((g) => typeof g === "string");

/** The scheme's name and each part's grades as sent, or `undefined` for a body that is not one. */
export function gradingView(body: unknown): { scheme: string; rows: string[][] } | undefined {
  if (typeof body !== "object" || body === null || Array.isArray(body)) return undefined;
  const answer = body as Record<string, unknown>;
  if (typeof answer["scheme"] !== "string" || !GRADING_PARTS.every((part) => isGrades(answer[part.key]))) return undefined;
  return { scheme: answer["scheme"], rows: GRADING_PARTS.map((part) => [part.label, (answer[part.key] as string[]).join(", ")]) };
}
