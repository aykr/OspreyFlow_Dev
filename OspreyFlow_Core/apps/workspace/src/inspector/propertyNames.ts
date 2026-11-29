// How the Inspector names an entity's properties (build order step 30; rule 7) is the shared package's
// (`packages/glass-shared/src/inspector/propertyNames.ts`, slice GG3d1; I11), so the GOV.UK inspector leaves out the same internal
// references; re-exported here for the workspace's importers.
export { isInternalReference, propertyLabel } from "@ospreyflow/glass-shared";
