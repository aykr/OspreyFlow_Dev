// Admin › Datasets' words about a case's layer, kept once for both front ends (ADR-152 decision 6; slice AD3j moved them, byte for byte,
// out of the React `admin/sections/Datasets.tsx`, which imports them back): a layer's size in words, and where a removed case's merge or
// delete itself is done.

/** A layer's size as the screen says it: bytes, kB or MB (the owner's ruling of 8 November 2026). */
export function sizeWords(bytes: number): string {
  if (bytes < 1024) return `${bytes} bytes`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} kB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** Where the merge or delete itself is done (ADR-143 Amendment 2 decision 1, L3.4): a merge by one
 * of the dataset's Authors, in the Ingest Studio's *4 Runs*, after their own dry run; a delete here
 * too, by Admin's own *Delete* (L2.5c), or there. */
export function doneWhere(action: "merge" | "delete"): string {
  return action === "merge"
    ? "One of the dataset's Authors merges it in the Ingest Studio, under 4 Runs, after their own dry run."
    : "You may delete it below; one of the dataset's Authors may also delete it in the Ingest Studio, under 4 Runs.";
}
