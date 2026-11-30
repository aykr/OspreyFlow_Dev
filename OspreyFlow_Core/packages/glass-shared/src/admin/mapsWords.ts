// Admin › Maps' words, kept once for both front ends (ADR-152 decision 6; slice AD3r moved them, byte for byte but for `export` and their
// names, out of the React `admin/sections/Maps.tsx`, which imports them back): a provider's tier, where its key is, and how often every
// prefetch area is fetched. A key's state is words only: never a key, a fragment, a hash or a length.
import type { AdminMapProvider } from "../../../schemas/generated";

export const MAP_KEY_WORDS: Record<AdminMapProvider["key_state"], string> = {
  set: "Key set",
  env: "Key from the installer's settings",
  none: "No key",
};
export const MAP_TIER_WORDS: Record<number, string> = {
  1: "Tier 1: OpenStreetMap, built here",
  2: "Tier 2: open data, a local file",
  3: "Tier 3: hosted, through the Conduit",
  4: "Tier 4: an OGC service",
};
export const MAP_SCHEDULES: { hours: 0 | 6 | 24 | 168; label: string }[] = [
  { hours: 0, label: "By hand only" },
  { hours: 6, label: "Every 6 hours" },
  { hours: 24, label: "Every day" },
  { hours: 168, label: "Every week" },
];
