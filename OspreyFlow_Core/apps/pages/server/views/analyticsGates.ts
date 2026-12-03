// A stub until batch 7's W4 fix lands, so the red test compiles.
export const SEAM_KEY = "ospreyflow.pages.test.analytics-reads";
export const ANALYTICS_READS = { heat: false, trail: false };
export function readsOn(_name: "heat" | "trail"): boolean {
  return false;
}
