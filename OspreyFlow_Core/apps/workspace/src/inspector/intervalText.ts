// How a link's dates read (ADR-127 decision 11) is the shared package's (`packages/glass-shared/src/inspector/intervalText.ts`,
// slice GG3d1; I11), so the GOV.UK inspector says a link's dates in the same words; re-exported here for the workspace's importers.
export { intervalText } from "@ospreyflow/glass-shared";
export type { IntervalLike } from "@ospreyflow/glass-shared";
