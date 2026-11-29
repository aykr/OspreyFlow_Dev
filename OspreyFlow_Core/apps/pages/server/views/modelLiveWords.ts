/**
 * The words of *Make live* on the GOV.UK Model page (slice IS2b; scenario ML), drawn from the Conduit's impact as
 * `modelImpact.ts` reads it. In the Studio's words: Pipeline, domain model, "needs
 * attention", "previous version". A pipeline's reason is the Conduit's own (`model_impact.flag_reason`), worked out here for the
 * version about to go live exactly as the Conduit words it, since the impact read names the pipeline and the types it writes.
 */

import type { ModelImpact } from "./modelImpact.js";

const listed = (items: readonly string[]): string => (items.length === 0 ? LIVE_WORDS.none : items.join(", "));

export const LIVE_WORDS = {
  link: "Make this draft live",
  heading: (version: number) => `Make version ${version} live`,
  versions: (draft: number, live: number | null) =>
    live === null ? `Version ${draft} becomes the dataset's first live domain model.` : `Version ${draft} becomes live; version ${live} becomes a previous version.`,
  whose: (version: number, by: string, opened: string) =>
    `The draft is version ${version}, opened by ${by} on ${opened}. Anyone who may change this dataset's domain model may make it live.`,
  never: "Loaded data is never rewritten: what is already in the graph stays as it was loaded.",
  changesHeading: "What changes",
  none: "None",
  changes: (impact: ModelImpact): { key: string; value: string }[] => [
    { key: "Packs added", value: listed(impact.packs_added) },
    { key: "Packs removed", value: listed(impact.packs_removed) },
    { key: "Packs pinned to another version", value: listed(impact.packs_repinned) },
    { key: "Types added", value: listed(impact.extensions_added) },
    { key: "Types retired", value: listed(impact.extensions_retired) },
    { key: "Types in force again", value: listed(impact.extensions_restored) },
    { key: "Types whose definition changes", value: listed(impact.changed_types) },
  ],
  pipelinesCaption: "Pipelines that will need attention",
  pipelineColumns: ["Pipeline", "Writes", "What happens"],
  /** `model_impact.flag_reason`, for the version about to go live: the Conduit's own words. */
  flagReason: (version: number, writes: readonly string[]) =>
    `the dataset's domain model version ${version} changes ${writes.join(", ")}, which this pipeline writes: check its mapping and deploy it again`,
  whatHappens: (reason: string) => `It needs attention, and its schedule is paused: ${reason}.`,
  noPipelines: "No pipeline needs attention.",
  casesHeading: "Cases that read this dataset",
  caseName: (name: string | null) => name ?? "A case with no name",
  noCases: "No case of yours reads this dataset.",
  compositesHeading: "Composites that include this dataset",
  noComposites: "No composite you can read includes this dataset.",
  ownersLegend: "Who answers for this dataset",
  ownersHint: "This is the dataset's first Make live. Name who answers for it: they become the Authors of its home case.",
  me: (id: string) => `Me (${id})`,
  teamLabel: "A team, by its name (optional)",
  noOwner: "Name who answers for this dataset: tick yourself, or give a team.",
  button: "Make live",
  back: "Back to the domain model",
  bannerTitle: "Success",
  banner: (version: number, flagged: number) =>
    `Version ${version} is live; ${flagged === 0 ? "no pipeline needs" : flagged === 1 ? "1 pipeline needs" : `${flagged} pipelines need`} attention.`,
  noDraft: "There is no draft to make live.",
  /** How the Conduit's refusal begins when the dataset already has its owners (`ALREADY_OWNED`, `services/api/app.py`). */
  alreadyOwned: "this dataset already has its owners",
  unreadable: "What making this draft live would change could not be read just now. Nothing was changed. Try again in a few minutes.",
  failed: "The draft could not be made live just now. Nothing was changed. Try again in a few minutes.",
  refusedWith: (status: number) => `Making the draft live was refused (${status}). Nothing was changed.`,
};
