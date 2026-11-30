// The shared playback clock's pure math (`spec/02_GLASS_FRONTEND.md` §3.4) is the shared package's
// (`packages/glass-shared/src/playback/clock.ts`, slice GG3i; I11), so the GOV.UK live graph's
// playback runs the same clock; re-exported here for the workspace's importers.
export {
  INTERPOLATION_MS,
  PLAYBACK_DURATION_MS_AT_1X,
  REDUCED_MOTION_STEP_FRACTION,
  instantAtFraction,
  itemsUpTo,
  playbackFraction,
} from "@ospreyflow/glass-shared";
