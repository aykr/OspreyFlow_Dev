/**
 * Admin › Maps' words and the view it is drawn from, read-only (slice AD3r; ADR-147; scenario MG; the owner's key rules: never reveal).
 * Nothing here is a call or a right. A provider's tier, where its key is, and the prefetch schedule are the shared package's words
 * (`packages/glass-shared/src/admin/mapsWords.ts`), the React section's, imported and never written again. **A provider is read from its
 * named fields alone** (its id, label, attribution and licence), so nothing else an answer might carry reaches the page: not a key, not
 * the address its tiles come from, not the installer's variable name. Who set a key and who made a change are left out for 0.7.0, as
 * "who made it" is. A body that is not the shape the page draws from is not a view (rule 2).
 */
import { MAP_KEY_WORDS, MAP_SCHEDULES, MAP_TIER_WORDS, formatNumber, utcStampOf } from "@ospreyflow/glass-shared";

export const ADMIN_MAPS_WORDS = {
  title: "Admin: Maps",
  lede: "The basemap providers analysts' maps are drawn from, each with its tier, attribution and licence, where its key is, and its state; the local basemap; and the areas whose tiles are fetched ahead of use. A key is kept by the Conduit alone: it is never shown again, never sent back and never in the audit log. Every change is recorded there.",
  providers: "Providers",
  providersCaption: "Map providers",
  providerColumns: ["Provider", "Tier", "Attribution and licence", "Key", "State"],
  changedHere: "Changed here: these replace the map section of osprey.yaml.",
  asInstalled: "As the installer set them in osprey.yaml, until something is changed here.",
  isDefault: "The map opens on this one",
  noKeyNeeded: "No key needed",
  keySetOn: (when: string): string => `Set on ${when}`,
  basemap: "The local basemap",
  basemapCaption: "Local basemaps",
  basemapColumns: ["Provider", "File", "State"],
  built: (when: string, size: string): string => `Built ${when}${size ? `, ${size}` : ""}`,
  notBuilt: "Not built yet",
  glyphs: "Place-name fonts",
  glyphsInstalled: "Installed",
  glyphsMissing: "Not installed: the map is drawn without names",
  areas: "Prefetch areas",
  areasLede: "An area's tiles are fetched ahead of use, so routine work there asks the provider nothing and says nothing about where analysts look. Only a provider fetched and kept by the Conduit can have one.",
  areasCaption: "Prefetch areas",
  areaColumns: ["Area", "Provider", "Box and zooms", "Last run"],
  box: (west: number, south: number, east: number, north: number, from: number, to: number, tiles: string): string =>
    `${west}, ${south} to ${east}, ${north}; zooms ${from} to ${to} (${tiles} tiles)`,
  lastRun: (when: string, fetched: string, kept: string, failed: string | null): string => `${when}: ${fetched} fetched, ${kept} already kept${failed ? `. ${failed}` : ""}`,
  notRunYet: "Not run yet",
  noAreas: "No area is fetched ahead of use.",
  scheduleLabel: "Fetch every area",
  nextRun: (when: string): string => `Next run: ${when}`,
  history: "History",
  historyCaption: "Maps' history",
  historyColumns: ["When", "What", "Provider", "Outcome"],
  noHistory: "Nothing has been changed here yet.",
  unreadable: "Maps could not be read just now. Nothing is shown, and nothing has changed. Try again in a few minutes.",
} as const;

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isString = (v: unknown): v is string => typeof v === "string";
const isNumber = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const optionalString = (v: unknown): boolean => v === undefined || v === null || isString(v);
const KEY_STATES = new Set(Object.keys(MAP_KEY_WORDS));

/** A size as React says it: megabytes, or gigabytes past one. */
function bytes(size: unknown): string {
  if (!isNumber(size) || size === 0) return "";
  return size > 1e9 ? `${(size / 1e9).toFixed(1)} GB` : `${(size / 1e6).toFixed(1)} MB`;
}

export interface ProviderRow {
  id: string;
  label: string;
  isDefault: boolean;
  tier: string;
  attribution: string;
  licence: string;
  key: string;
  keyNote: string | null;
  state: string;
  /** For the write parts (AD3s): whether it needs a key, and where its key is now. */
  needsKey: boolean;
  keyState: keyof typeof MAP_KEY_WORDS;
}

export interface MapsView {
  changedHere: boolean;
  providers: ProviderRow[];
  basemaps: string[][];
  glyphs: string[];
  builderState: string;
  areas: string[][];
  schedule: string;
  nextRun: string | null;
}

export function mapsView(body: unknown): MapsView | undefined {
  if (!isObject(body) || !isString(body["default"]) || !Array.isArray(body["providers"]) || typeof body["changed_in_admin"] !== "boolean") return undefined;
  if (!isObject(body["basemap"]) || !Array.isArray(body["areas"]) || !isObject(body["schedule"]) || !optionalString(body["next_run_at"])) return undefined;
  const providers: ProviderRow[] = [];
  for (const row of body["providers"]) {
    if (!isObject(row) || !isObject(row["provider"]) || !KEY_STATES.has(row["key_state"] as string) || typeof row["needs_key"] !== "boolean") return undefined;
    const p = row["provider"];
    if (!isString(p["id"]) || !isString(p["label"]) || !isString(p["attribution"]) || !isObject(p["licence"]) || !isString(p["licence"]["id"])) return undefined;
    if (!isNumber(row["tier"]) || !isString(row["state"]) || !optionalString(row["key_set_at"]) || !optionalString(p["licence"]["note"])) return undefined;
    const keyState = row["key_state"] as keyof typeof MAP_KEY_WORDS;
    const note = p["licence"]["note"];
    providers.push({
      // The named fields alone: the id, the label, the attribution and licence, the tier and key in words, the state.
      id: p["id"],
      label: p["label"],
      isDefault: p["id"] === body["default"],
      tier: MAP_TIER_WORDS[row["tier"]] ?? `Tier ${row["tier"]}`,
      attribution: p["attribution"],
      licence: `${p["licence"]["id"]}${isString(note) && note !== "" ? `: ${note}` : ""}`,
      key: row["needs_key"] ? MAP_KEY_WORDS[keyState] : ADMIN_MAPS_WORDS.noKeyNeeded,
      // The date a key was set; who set it is left out for 0.7.0.
      keyNote: keyState === "set" && isString(row["key_set_at"]) ? ADMIN_MAPS_WORDS.keySetOn(utcStampOf(row["key_set_at"])) : null,
      state: row["state"],
      needsKey: row["needs_key"],
      keyState,
    });
  }
  const basemap = body["basemap"];
  if (!Array.isArray(basemap["basemaps"]) || typeof basemap["glyphs_installed"] !== "boolean" || !Array.isArray(basemap["glyph_fonts"]) || !basemap["glyph_fonts"].every(isString) || !isString(basemap["builder_state"])) return undefined;
  const basemaps: string[][] = [];
  for (const b of basemap["basemaps"]) {
    if (!isObject(b) || !isString(b["provider_id"]) || !isString(b["file"]) || typeof b["built"] !== "boolean" || !optionalString(b["built_at"])) return undefined;
    basemaps.push([b["provider_id"], b["file"], b["built"] ? ADMIN_MAPS_WORDS.built(isString(b["built_at"]) ? utcStampOf(b["built_at"]) : "", bytes(b["size_bytes"])) : ADMIN_MAPS_WORDS.notBuilt]);
  }
  const glyphs = [ADMIN_MAPS_WORDS.glyphs, (basemap["glyph_fonts"] as string[]).join(", "), basemap["glyphs_installed"] ? ADMIN_MAPS_WORDS.glyphsInstalled : ADMIN_MAPS_WORDS.glyphsMissing];
  const areas: string[][] = [];
  for (const a of body["areas"]) {
    if (!isObject(a) || !isObject(a["area"]) || !isNumber(a["tiles"])) return undefined;
    const area = a["area"];
    const numbers = ["west", "south", "east", "north", "zoom_min", "zoom_max"].map((k) => area[k]);
    if (!isString(area["name"]) || !isString(area["provider_id"]) || !numbers.every(isNumber)) return undefined;
    const [west, south, east, north, from, to] = numbers as number[];
    const run = a["last_run"];
    let last: string = ADMIN_MAPS_WORDS.notRunYet;
    if (run !== undefined && run !== null) {
      if (!isObject(run) || !isString(run["at"]) || !isNumber(run["tiles_fetched"]) || !isNumber(run["tiles_already_cached"]) || !optionalString(run["failed"])) return undefined;
      last = ADMIN_MAPS_WORDS.lastRun(utcStampOf(run["at"]), formatNumber(run["tiles_fetched"]), formatNumber(run["tiles_already_cached"]), isString(run["failed"]) ? run["failed"] : null);
    }
    areas.push([area["name"], area["provider_id"], ADMIN_MAPS_WORDS.box(west as number, south as number, east as number, north as number, from as number, to as number, formatNumber(a["tiles"])), last]);
  }
  const every = body["schedule"]["every_hours"] ?? 0;
  const schedule = MAP_SCHEDULES.find((s) => s.hours === every);
  if (schedule === undefined) return undefined;
  return {
    changedHere: body["changed_in_admin"],
    providers,
    basemaps,
    glyphs,
    builderState: basemap["builder_state"],
    areas,
    schedule: schedule.label,
    nextRun: isString(body["next_run_at"]) ? ADMIN_MAPS_WORDS.nextRun(utcStampOf(body["next_run_at"])) : null,
  };
}

/** The history, newest as sent; never who. */
export function mapsHistoryView(body: unknown): string[][] | undefined {
  if (!isObject(body) || !Array.isArray(body["entries"])) return undefined;
  const rows: string[][] = [];
  for (const e of body["entries"]) {
    if (!isObject(e) || !isString(e["at"]) || !isString(e["action"]) || !optionalString(e["provider"]) || !isString(e["outcome"])) return undefined;
    rows.push([utcStampOf(e["at"]), e["action"].replaceAll("_", " "), isString(e["provider"]) ? e["provider"] : "", e["outcome"]]);
  }
  return rows;
}
