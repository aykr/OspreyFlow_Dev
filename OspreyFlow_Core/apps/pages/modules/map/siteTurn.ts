// The site plan map's turn and tilt, its pure parts (slice GG5e2; `spec/02_GLASS_FRONTEND.md` §3.5, rotation and pitch): the steps, the
// tilts, and the bearing the page writes into its address, wrapped to 0 to 359. MapLibre itself reads a bearing back from −180 to 180
// (`setBearing` wraps it), so the module compares like with like: the page's own value for the address, the map's for the map.

/** One turn of the buttons, in degrees. */
export const TURN_STEP = 15;
/** The tilts offered: Tilt 30°, Tilt 60° (MapLibre's own most) and Flat. */
export const TILTS = [30, 60, 0] as const;

/** A bearing wrapped to 0 to 359, as the page writes it. */
export function wrap360(bearing: number): number {
  const whole = Math.round(bearing);
  return ((whole % 360) + 360) % 360;
}

/** The address's query with `bearing` and `pitch` set to the page's own values (0 to 359, and 0 to 60), everything else kept. */
export function withTurn(search: string, bearing: number, pitch: number): string {
  const query = new URLSearchParams(search);
  query.set("bearing", String(wrap360(bearing)));
  query.set("pitch", String(Math.round(Math.min(60, Math.max(0, pitch)))));
  return `?${query.toString()}`;
}
