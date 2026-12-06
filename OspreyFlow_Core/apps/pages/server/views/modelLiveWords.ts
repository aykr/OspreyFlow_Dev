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
  // --- the reference lists (slice IS2c2)
  listsLink: "Reference lists",
  listsHeading: "Reference lists",
  // R125: the leaf's own page title, as the prototype draws it.
  listsTitle: "Load data · Reference lists",
  listsIntro:
    "The lists this dataset's pipelines look values up in. A list is added here without making the domain model live, and given its rows from one of the dataset's own files in the ingest folder.",
  listsCaption: "The dataset's own lists",
  // R125: the prototype's Reference lists, its four columns.
  listsColumns: ["List", "Rows", "Used by", "Changed"],
  noRows: "No rows yet",
  usedBy: (names: readonly string[]) =>
    names.length === 0 ? "No pipeline" : `${names.length} ${names.length === 1 ? "pipeline" : "pipelines"}: ${names.join(", ")}`,
  usedByWithheld: "Not shown: reading pipelines needs the right to edit pipelines",
  notChanged: "Not yet",
  changedOn: (iso: string) => {
    const at = new Date(iso);
    const months = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
    return Number.isNaN(at.getTime()) ? iso : `${at.getUTCDate()} ${months[at.getUTCMonth()] as string} ${at.getUTCFullYear()}`;
  },
  noLists: "This dataset has no lists of its own yet.",
  subscribed: (names: readonly string[]) =>
    names.length === 0 ? "It subscribes to no deployment-wide list." : `It also reads the deployment-wide lists it subscribes to: ${names.join(", ")}.`,
  subscribedRefused: "The deployment-wide lists this dataset subscribes to are not shown: reading them needs the right to edit pipelines.",
  subscribedUnreadable: "The deployment-wide lists this dataset subscribes to could not be read just now.",
  addLegend: "Add a list",
  nameLabel: "Name",
  keyLabel: "Key column (the column that identifies a row)",
  addButton: "Add a list",
  addMissing: "Give the list a name and a key column.",
  added: (name: string) => `${name} was added. Give it rows from one of the dataset's own files.`,
  rowsLabel: (name: string) => `File for ${name}`,
  chooseFile: "Choose a file",
  rowsButton: (name: string) => `Give ${name} its rows`,
  rowsGiven: "The list was given its rows.",
  noFiles: "This dataset has no files of its own in the ingest folder to give a list its rows.",
  rowsRefused: "Giving a list its rows needs the right to add ingest files, which you do not hold.",
  filesUnreadable: "The dataset's files could not be read just now, so no list can be given its rows. Try again in a few minutes.",
  noFileChosen: "Choose one of the dataset's files.",
  listsUnreadable: "The reference lists could not be read just now. Try again in a few minutes.",
  listsFailed: "Nothing was changed just now. Try again in a few minutes.",
  listRefusedWith: (status: number) => `That was refused (${status}). Nothing was changed.`,
  // --- the version history (slice IS2c1)
  historyLink: "See the version history",
  historyHeading: "Version history",
  historyIntro:
    "Each version of this domain model that was made live, newest first. Opening a draft from an earlier version copies it into a new draft; nothing that runs changes until that draft is made live.",
  historyCaption: "Versions of the domain model, newest first",
  historyColumns: ["Version", "State", "Made live by", "When", "What it holds"],
  versionName: (version: number) => `Version ${version}`,
  stateWords: (state: "live" | "previous") => (state === "live" ? "Live" : "Previous version"),
  holds: (packs: Record<string, number>, extensions: readonly string[], from: number | null) => {
    const pinned = Object.entries(packs).sort(([a], [b]) => a.localeCompare(b)).map(([pack, v]) => `${pack} ${v}`);
    const packWords = pinned.length === 0 ? "Packs: none, the POLE core alone." : `Packs: ${pinned.join(", ")}.`;
    const typeWords = extensions.length === 0 ? "Types: none of its own." : `Types: ${extensions.join(", ")}.`;
    return `${packWords} ${typeWords}${from === null ? "" : ` Copied from version ${from}.`}`;
  },
  openFrom: (version: number) => `Open a draft from version ${version}`,
  draftOpen: (version: number) => `A draft is open (version ${version}): make it live or discard it before opening a draft from an earlier version.`,
  noVersions: "No version of this domain model has been made live yet.",
  versionsUnreadable: "The version history could not be read just now. Try again in a few minutes.",
  reverted: (from: number, draft: number | null) =>
    draft === null ? `A draft was opened from version ${from}.` : `A draft was opened from version ${from}. It goes live as version ${draft} when made live.`,
  revertFailed: "No draft could be opened just now. Nothing was changed. Try again in a few minutes.",
  revertRefusedWith: (status: number) => `Opening a draft from that version was refused (${status}). Nothing was changed.`,
  /** How the Conduit's refusal begins when the dataset already has its owners (`ALREADY_OWNED`, `services/api/app.py`). */
  alreadyOwned: "this dataset already has its owners",
  unreadable: "What making this draft live would change could not be read just now. Nothing was changed. Try again in a few minutes.",
  failed: "The draft could not be made live just now. Nothing was changed. Try again in a few minutes.",
  refusedWith: (status: number) => `Making the draft live was refused (${status}). Nothing was changed.`,
};
