/**
 * FE5 (R97; the final prototype's search screen): "How are these connected?" from a case's search. Stub for the red run.
 */
export const CONNECT_LEAST = 2;
export const CONNECT_MOST = 25;

export const CONNECT_WORDS = {
  button: "How are these connected?",
  hint: "Choose 2 to 25 results.",
  error: "Choose between 2 and 25 results",
  column: "Choose",
  choose: (name: string): string => `Choose ${name}`,
} as const;

export function graphChoice(_query: Record<string, unknown>): string[] | undefined {
  return undefined;
}
