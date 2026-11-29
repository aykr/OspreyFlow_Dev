// The suggested mapping's rule (slice IS4m1b): not built yet. Red first.
export const SUGGESTION_THRESHOLD = 0;
export interface SuggestColumn { name: string; matches: { adapter: string; rate: number }[] }
export interface Suggestion { field: string; column: string; adapter: string; rate: number }
export function suggestMapping(_fields: readonly string[], _columns: readonly SuggestColumn[], _taken: ReadonlySet<string>, _catalogue: readonly { name: string; arity: number; parts: readonly string[] }[]): Suggestion[] {
  return [];
}
