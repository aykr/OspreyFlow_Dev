/** The seam check's own types (`packSeam.mjs`). */
export declare const VIEWS_DIR: string;
export interface SeamProblem {
  file: string;
  at: number;
  rule: string;
}
export declare function seamProblems(dir?: string): SeamProblem[];
