// How a recorded change reads in the link's history (ADR-080) is the shared package's
// (`packages/glass-shared/src/inspector/describeChange.ts`, slice GG3d1; I11), so the GOV.UK inspector says a change in the same
// words; re-exported here for the workspace's importers.
export { describeChange } from "@ospreyflow/glass-shared";
