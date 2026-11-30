// The three located nodes `map-tiles-harness.tsx` draws over the synthetic basemap, apart so a spec run in Node can read
// them (`map-tiles.spec.ts`'s "each marker is drawn on its place"). Synthetic places on the fixture's own ground.
export const YARDS: Readonly<Record<string, { lat: number; lng: number }>> = {
  "yard-03": { lat: 51.4309, lng: -1.1503 },
  "yard-04": { lat: 51.4305, lng: -1.1478 },
  "yard-05": { lat: 51.4296, lng: -1.1489 },
};
