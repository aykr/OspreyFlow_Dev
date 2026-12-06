/**
 * Admin › Maps' words and the view it is drawn from, read-only (slice AD3r; ADR-147; scenario MG; the owner's key rules: never reveal).
 * Nothing here is a call or a right. A provider's tier, where its key is, and the prefetch schedule are the shared package's words
 * (`packages/glass-shared/src/admin/mapsWords.ts`), the React section's, imported and never written again. **A provider is read from its
 * named fields alone** (its id, label, attribution and licence), so nothing else an answer might carry reaches the page: not a key, not
 * the address its tiles come from, not the installer's variable name. Who set a key and who made a change are left out for 0.7.0, as
 * "who made it" is. A body that is not the shape the page draws from is not a view (rule 2).
 */
import { SERVICE } from "../serviceName.js";
import { MAP_KEY_WORDS, MAP_SCHEDULES, MAP_TIER_WORDS, formatNumber, utcStampOf } from "@ospreyflow/glass-shared";

export const ADMIN_MAPS_WORDS = {
  title: "Admin: Maps",
  // The 6 December prototype's Maps (WP part A, M1a): the base maps people choose from, then the rest the section has kept.
  lede: "The base maps people choose from in Maps and sites, and the site plans pinned onto them. Every change here is audited.",
  baseMaps: "Base maps",
  baseMapColumns: ["Map", "Source", "Detail", "Health", "State"],
  defaultTag: "Default",
  addBaseMap: "Add a base map",
  sources: { file: "A tile file on this server", server: "A tile server", ogc: "An OGC map service" },
  levels: (min: number, max: number): string => `Levels ${min} to ${max}`,
  everyLevel: "Every level its source has",
  live: "Live",
  notLive: "Not live",
  sourceLabel: "Source",
  creditLabel: "Credit shown on the map",
  detailLabel: "Detail",
  healthLabel: "Health",
  checkNow: "Check now",
  defaultMapSaid: "This is the default map. People see it first; they can choose another in Maps and sites.",
  defaultLater: "It can be made the default once it is live.",
  makeDefaultMap: "Make this the default map",
  keyPart: "Key",
  keySetSaid: "A key is set. It is never shown again.",
  keyNoneSaid: "No key is set. The map cannot be used until one is.",
  keyFieldLabel: (set: boolean): string => (set ? "New key" : "Key"),
  keyFieldHint: "Paste the key from the map provider. It takes effect straight away.",
  keyButton: (set: boolean): string => (set ? "Replace the key" : "Save the key"),
  removeKeyWords: "Remove the key",
  // The second route (M1c): the command line, through the same code and audit.
  // R105 (ADR-147 Amendment 7): no key is entered here; the deployment's owner enters it on the server.
  keyCommand: (id: string): string => `A key is entered by the deployment's owner on the server, with the command ospreyflow map key ${id}.`,
  approvedPart: "A tile server from the approved list",
  approvedField: "Tile server",
  approvedHint: "The deployment's owner keeps this list. A tile server is never added by its address.",
  approvedItem: (label: string, credit: string, licence: string): string => `${label} (${credit}; ${licence})`,
  addServer: "Add the tile server",
  chooseServer: "Choose a tile server from the list",
  noApproved: "No tile server is approved for this deployment, so its map is its tile pack. The deployment's owner keeps the list.",
  removePart: "Remove this map",
  removeSaid: "People who chose it see the default map instead. Site plans are pinned by their own points, so they stay on whichever map is open.",
  removeMap: (label: string): string => `Remove ${label}`,
  defaultKept: "The default map cannot be removed. Make another map the default first.",
  mapsCaption: "Maps",
  // Add a base map (M1b): a tile file on this server, checked before it is added.
  addMapTitle: "Add a base map",
  nameField: "Name people see",
  fileField: "Tile file",
  fileHint: "Files in the service's map folder. A server administrator puts a file there, or runs ospreyflow map add with it.",
  fileUsed: (name: string, label: string): string => `${name} (used by ${label})`,
  noFiles: "There is no tile file in the service's map folder yet. A server administrator puts one there.",
  creditHint: "As the licence requires. For example “© OpenStreetMap contributors”.",
  licenceField: "Licence",
  licenceHint: "The licence's identifier, for example ODbL-1.0.",
  checkAndAdd: "Check it and add it",
  checkSaid: "Check it and add it reads the file first, and adds the map only if it holds tiles.",
  addNeeds: {
    label: "Enter the name people see",
    file: "Choose a tile file",
    attribution: "Enter the credit shown on the map",
    licence_id: "Enter the licence",
  } as Record<string, string>,
  checkedAndAdded: (label: string): string => `${label} is checked and added.`,
  // Site plans (M2): every plan of the reader's units, and a removal after its question.
  plansHeading: "Site plans",
  plansLede: "Plans of a site, pinned onto a base map by three points. People add them in a case, in Maps and sites, with the right Add site plans; here you can see them all and remove one.",
  // Every column is named, its links' too (an empty header is no name to a screen reader).
  plansColumns: ["Site plan", "Unit", "Added", "Fit", "Used in", "Remove"],
  pinned: "Pinned by three points",
  notPinned: "Not pinned yet",
  caseNotHeld: "A case not in your list",
  added: (by: string | null, day: string): string => (by === null ? day : `${by}, ${day}`),
  removePlan: "Remove",
  noPlans: "No site plan of your units yet.",
  plansUnread: "The site plans could not be read just now. Try again in a few minutes.",
  addPlan: "Add a site plan in a case",
  removePlanTitle: (label: string): string => `Remove ${label}?`,
  // The 6 December prototype's promise, kept by the Conduit's daily purge (`site_purge.py`: the row, then the file).
  removePlanSaid: "It leaves its case at once. Its file is kept for 30 days, then deleted. The audit log records who removed it.",
  removePlanButton: "Remove the site plan",
  planRemoved: (label: string): string => `${label} is removed.`,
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
  glyphFonts: "Place-name fonts",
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
  // A provider's own page, its forms and its key (slice AD3s): React's words where it has them (`Maps.tsx`).
  addProvider: "Add a provider",
  addTitle: "Add a provider",
  editProvider: "Edit the provider",
  editLabel: (label: string): string => `Edit ${label}`,
  editTitle: (label: string): string => `Edit ${label}`,
  tierLabel: "Tier",
  keyHeading: "Key",
  stateLabel: "State",
  attributionLabel: "Attribution and licence",
  idLabel: "Provider id",
  labelLabel: "Label analysts see",
  kindLabel: "Kind of tiles",
  kinds: [
    { value: "vector", label: "Vector" },
    { value: "raster", label: "Raster" },
    { value: "image", label: "A georeferenced image" },
    { value: "dem", label: "Terrain" },
  ],
  wayLabel: "How the tiles are reached",
  ways: [
    { value: "address", label: "A tile address or a local file" },
    { value: "wmts", label: "A WMTS service" },
  ],
  addressLabel: "Tile address ({z}/{x}/{y}, and {credential} for a key) or file://, or the WMTS service's address",
  wmtsOnly: "For a WMTS service only:",
  layerLabel: "Layer",
  tmsLabel: "Tile matrix set",
  formatLabel: "Image format",
  wmtsStyleLabel: "Service style",
  paramLabel: "The query parameter its key goes in (blank for none)",
  proxyLabel: "Fetched by",
  proxies: [
    { value: "required", label: "The Conduit, always (keeps any key on the server)" },
    { value: "recommended", label: "The Conduit" },
    { value: "none", label: "The analyst's browser" },
  ],
  cacheLabel: "Keep fetched tiles for (days; blank for not at all)",
  styleLabel: "Map style",
  styles: [
    { value: "", label: "None (an image or raster layer)" },
    { value: "bundled:osprey-dark", label: `${SERVICE} dark` },
    { value: "bundled:osprey-light", label: `${SERVICE} light` },
  ],
  attributionField: "Attribution shown on the map",
  licenceLabel: "Licence",
  scopeLabel: "Who the licence covers",
  scopes: [
    { value: "open", label: "Anyone" },
    { value: "per-deployment", label: "This deployment" },
    { value: "per-seat", label: "Each seat" },
  ],
  redistributableLabel: "The tiles may be passed on to others",
  noteLabel: "Anything the licence asks to be said",
  addressRemovesKey: "Changing the address removes the key; set it again after saving. A key is never sent to an address it was not entered for.",
  saveProvider: "Save the provider",
  addTheProvider: "Add the provider",
  providerAdded: (label: string): string => `${label} is added.`,
  providerSaved: (label: string, keyRemoved: boolean): string =>
    keyRemoved
      ? `${label} is saved. Its address changed, so its key was removed: a key is never sent to an address it was not entered for. Enter the key again.`
      : `${label} is saved.`,
  makeDefault: "Make the default",
  makeDefaultLabel: (label: string): string => `Make the default: ${label}`,
  defaultSaid: (label: string): string => `The map now opens on ${label}.`,
  removeProvider: "Remove the provider",
  removeProviderLabel: (label: string): string => `Remove ${label}`,
  removeProviderTitle: (label: string): string => `Remove ${label}?`,
  removeProviderLede: (label: string): string =>
    `${label} is no longer offered on the map, and a key set for it here is removed with it. A provider an area uses needs the area removed first.`,
  removeProviderConfirm: "Yes, remove the provider",
  keepProvider: "No, keep the provider",
  providerRemoved: (label: string): string => `${label} is removed.`,
  keyLabel: (label: string, rotates: boolean): string => `${rotates ? "New key" : "Key"} for ${label} (not shown, never sent back)`,
  keyHint: "The key is kept by the Conduit and sent only to this provider's own address. It is never shown again.",
  setKey: (rotates: boolean): string => (rotates ? "Rotate the key" : "Set the key"),
  keySaid: (label: string): string => `${label}: the key is set. It is kept by the Conduit and never shown again.`,
  removeKey: "Remove the key",
  removeKeyLabel: (label: string): string => `Remove the key for ${label}`,
  removeKeyTitle: (label: string): string => `Remove the key for ${label}?`,
  removeKeyLede: (label: string): string => `The Conduit deletes the key. ${label}'s tiles cannot be fetched until a key is set again. Nothing of the key is shown, here or anywhere.`,
  removeKeyConfirm: "Yes, remove the key",
  keepKey: "No, keep the key",
  keyRemovedSaid: (label: string): string => `${label}: the key is removed.`,
  keyNotTaken: (label: string): string =>
    `${label} takes no key here: its tiles need none, or they are fetched by the browser or come from a ready-made profile. Nothing was sent.`,
  errorTitle: "There is a problem",
  keyEmpty: "Enter the key",
  keyTooLong: "The key must be 4,096 characters or fewer. Nothing was sent.",
  /** Said instead of the Conduit's words if they were ever to hold what was typed, or were not words. */
  keyRefused: "The key was refused, and nothing was changed. Nothing of it is shown here.",
  refused: "The Conduit refused the change, and nothing was changed.",
  notKnown: "The Conduit could not be reached, so it is not known whether the change was made. Read Maps again before trying.",
  backToMaps: "Back to Maps",
  backToProvider: "Back to the provider",
  // Prefetch areas, the schedule, prefetch, verify and the basemap's build (slice AD3t): React's words where it has them (`Maps.tsx`).
  addArea: "Add a prefetch area",
  areaNameLabel: "Area name",
  areaProviderLabel: "Provider",
  boxLabels: [
    { name: "west", label: "West (degrees of longitude)" },
    { name: "south", label: "South (degrees of latitude)" },
    { name: "east", label: "East (degrees of longitude)" },
    { name: "north", label: "North (degrees of latitude)" },
    { name: "zoom_min", label: "Lowest zoom" },
    { name: "zoom_max", label: "Highest zoom" },
  ],
  addTheArea: "Add the area",
  areaAdded: (name: string): string => `The area ${name} is added.`,
  areaWrong:
    "An area needs a name of letters, digits, spaces, dots, dashes and underscores, beginning with a letter or digit, of at most 80; one of the providers listed; its west below its east (each from -180 to 180) and its south below its north (each from -85.0511 to 85.0511); and zooms from 0 to 22, the lowest not above the highest. Nothing was sent.",
  removeAreaLabel: (name: string): string => `Remove the area ${name}`,
  removeAreaTitle: (name: string): string => `Remove the area ${name}?`,
  removeAreaLede: "Its tiles are no longer fetched ahead of use. The tiles already kept stay until they age out.",
  removeAreaConfirm: "Yes, remove the area",
  keepArea: "No, keep the area",
  areaRemoved: (name: string): string => `The area ${name} is removed.`,
  areaChanged: (done: "added" | "removed", name: string): string => `The area ${name} is ${done}.`,
  wholeList: "Every area is sent together: the list as it stands now, with this one change.",
  changeSchedule: "Change the schedule",
  saveSchedule: "Save the schedule",
  scheduleSaved: "The prefetch schedule is saved.",
  scheduleWrong: "Choose how often every area is fetched. Nothing was sent.",
  prefetchLink: "Fetch every area now",
  prefetchLede: "Every area's tiles are fetched now, through the Conduit, and kept. Counts only are shown.",
  prefetchDone: "Every area is fetched.",
  prefetchSome: "Some areas did not finish.",
  runLine: (area: string, fetched: string, kept: string, failed: string | null): string => `${area}: ${fetched} fetched, ${kept} already kept${failed ? `. ${failed}` : ""}`,
  verifyLink: "Verify the providers",
  verifyLede: "Each provider's attribution is checked, and a tier-4 service's projection and zooms are asked of it.",
  verifyPassed: "Verify passed: every provider is attributed and reachable as declared.",
  verifyFound: "Verify found issues.",
  /** A check's name in words; a projection's exception text is never shown (as O-A6 (a) keeps a component's failure text back). */
  checkWords: (check: string): string =>
    check === "crs" ? "its service's projection or zooms are not ones the map can use; the Conduit's log has the reason" : check === "attribution" ? "its attribution" : `the ${check} check`,
  buildByCommand:
    "The local basemap is built on the server, by its own command, since a build runs for a long while and a page cannot follow it. For each region the map can be built for:",
  buildCommand: (region: string): string => `ospreyflow map build ${region} --unit <unit>`,
} as const;

/** A prefetch area as `PrefetchArea` holds it: its named fields alone, for the whole-list write (slice AD3t). */
export interface AreaInput {
  name: string;
  provider_id: string;
  west: number;
  south: number;
  east: number;
  north: number;
  zoom_min: number;
  zoom_max: number;
}

/** The areas the view holds, as the write sends them back, or `undefined` for a body that is not a view. */
export function areasOf(body: unknown): AreaInput[] | undefined {
  if (mapsView(body) === undefined) return undefined;
  return ((body as Record<string, unknown>)["areas"] as Record<string, unknown>[]).map((a) => {
    const area = a["area"] as Record<string, unknown>;
    return {
      name: area["name"] as string,
      provider_id: area["provider_id"] as string,
      west: area["west"] as number,
      south: area["south"] as number,
      east: area["east"] as number,
      north: area["north"] as number,
      zoom_min: area["zoom_min"] as number,
      zoom_max: area["zoom_max"] as number,
    };
  });
}

/** The providers an area may name: those the Conduit fetches and keeps (React's `fetchable`), by id and label. */
export function fetchableOf(body: unknown): { id: string; label: string }[] | undefined {
  if (mapsView(body) === undefined) return undefined;
  return ((body as Record<string, unknown>)["providers"] as Record<string, unknown>[])
    .map((r) => r["provider"] as Record<string, unknown>)
    .filter((p) => (p["proxy"] ?? "none") !== "none" && isObject(p["cache"]))
    .map((p) => ({ id: p["id"] as string, label: p["label"] as string }));
}

/** Prefetch's answer: each area's counts in words, and whether every one finished; `undefined` for a body that is not one. */
export function prefetchRunsView(body: unknown): { lines: string[]; done: boolean } | undefined {
  if (!Array.isArray(body)) return undefined;
  const lines: string[] = [];
  let done = true;
  for (const r of body) {
    if (!isObject(r) || !isString(r["area"]) || !isNumber(r["tiles_fetched"]) || !isNumber(r["tiles_already_cached"]) || !optionalString(r["failed"])) return undefined;
    if (isString(r["failed"])) done = false;
    lines.push(ADMIN_MAPS_WORDS.runLine(r["area"], formatNumber(r["tiles_fetched"]), formatNumber(r["tiles_already_cached"]), isString(r["failed"]) ? r["failed"] : null));
  }
  return { lines, done };
}

/** Verify's answer: passed or not, and each issue as its provider and the check in words; an attribution's fixed words are shown. */
export function verifyView(body: unknown): { passed: boolean; lines: string[] } | undefined {
  if (!isObject(body) || typeof body["passed"] !== "boolean" || !Array.isArray(body["issues"])) return undefined;
  const lines: string[] = [];
  for (const i of body["issues"]) {
    if (!isObject(i) || !isString(i["provider_id"]) || !isString(i["check"]) || !isString(i["detail"])) return undefined;
    // `scripts/verify_map.py`'s attribution issues are its own fixed words; any other check's detail is an exception's text, kept back.
    lines.push(`${i["provider_id"]}: ${i["check"] === "attribution" ? i["detail"] : ADMIN_MAPS_WORDS.checkWords(i["check"])}`);
  }
  return { passed: body["passed"], lines };
}

/** One provider, for its own page and its forms (slice AD3s): the row's words, and what the Conduit holds, never anything typed. */
export interface ProviderView extends ProviderRow {
  /** A key may be set here: it takes one, the Conduit fetches it, and it is no ready-made profile. */
  offersKey: boolean;
  /** The provider as the Conduit holds it, for an edit to keep what the form does not show. */
  held: Record<string, unknown>;
  /** The form's values, as React's `draftOf` makes them. */
  draft: Record<string, string | boolean>;
}

/** The provider named `id` in a view the page can draw: `undefined` for a body that is not one, `null` for an id it does not list. */
export function providerView(body: unknown, id: string): ProviderView | null | undefined {
  const drawn = mapsView(body);
  if (drawn === undefined) return undefined;
  const row = drawn.providers.find((p) => p.id === id);
  const raw = ((body as Record<string, unknown>)["providers"] as Record<string, unknown>[]).find((r) => (r["provider"] as Record<string, unknown>)["id"] === id);
  if (row === undefined || raw === undefined) return null;
  const held = raw["provider"] as Record<string, unknown>;
  // A map's own page names its file, for a tile file on this server (M1a); the section's view does not read the address.
  const local = isString(held["source"]) && held["source"].startsWith("file://") ? held["source"].split("/").pop() : undefined;
  const sourceSaid = local ? `${ADMIN_MAPS_WORDS.sources.file}: ${local}` : row.sourceSaid;
  return { ...row, sourceSaid, offersKey: row.needsKey && (held["proxy"] ?? "none") !== "none" && (held["profile"] ?? null) === null, held, draft: draftOf(held) };
}

const text = (v: unknown): string => (isString(v) ? v : isNumber(v) ? String(v) : "");

/** The form's values for a provider, as React's `draftOf`; for a new one, React's `EMPTY`. */
export function draftOf(p: Record<string, unknown> | null): Record<string, string | boolean> {
  if (p === null) {
    return { id: "", label: "", kind: "raster", way: "address", address: "", layer: "", tile_matrix_set: "", format: "image/png", wmts_style: "default", credential_param: "", proxy: "required", cache_days: "30", style: "", attribution: "", licence_id: "", redistributable: false, client_scope: "per-deployment", licence_note: "" };
  }
  const wmts = p["service"] === "wmts";
  const licence = isObject(p["licence"]) ? p["licence"] : {};
  const cache = isObject(p["cache"]) ? p["cache"] : null;
  return {
    id: text(p["id"]),
    label: text(p["label"]),
    kind: text(p["kind"]),
    way: wmts ? "wmts" : "address",
    address: text(wmts ? p["endpoint"] : p["source"]),
    layer: text(p["layer"]),
    tile_matrix_set: text(p["tile_matrix_set"]),
    format: text(p["format"]),
    wmts_style: text(p["wmts_style"]),
    credential_param: text(p["credential_param"]),
    proxy: text(p["proxy"] ?? "none"),
    cache_days: cache ? text(cache["ttl_days"]) : "",
    style: text(p["style"]),
    attribution: text(p["attribution"]),
    licence_id: text(licence["id"]),
    redistributable: licence["redistributable"] === true,
    client_scope: text(licence["client_scope"]),
    licence_note: text(licence["note"]),
  };
}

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
  /** The 6 December prototype's columns: where its tiles come from (and, for a file, which), its detail levels, whether it is live. */
  source: string;
  sourceSaid: string;
  detail: string;
  live: string;
  ready: boolean;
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
  /** For the write parts (AD3t): each area's name, the regions the map can be built for, and whether any provider can have an area. */
  areaNames: string[];
  /** The map folder's tile files (M1b), each with the base map using it, by its label. */
  files: { name: string; source: string; usedBy: string | null }[];
  /** R105: the approved tile servers, by id, name, credit and licence; never an address. */
  approved: { id: string; label: string; attribution: string; licenceId: string }[];
  regions: string[];
  fetchable: boolean;
}

/** Where a base map's tiles come from, in words, by the tier the Conduit sends (ADR-147): 1 and 2 a tile file on this server, 3 a tile
 * server, 4 an OGC map service. The section's view reads no address (the key rules); a map's own page names its file. */
function sourceOf(tier: number): { source: string; sourceSaid: string } {
  const words = tier <= 2 ? ADMIN_MAPS_WORDS.sources.file : tier === 4 ? ADMIN_MAPS_WORDS.sources.ogc : ADMIN_MAPS_WORDS.sources.server;
  return { source: words, sourceSaid: words };
}

/** The map folder's tile files (M1b; an older Conduit sends none), each with the base map using it, by its label. */
function folderFiles(listed: unknown, providers: ProviderRow[]): MapsView["files"] | undefined {
  const files: MapsView["files"] = [];
  for (const f of (listed ?? []) as unknown[]) {
    if (!isObject(f) || !isString(f["name"]) || !isString(f["source"]) || !optionalString(f["used_by"])) return undefined;
    const used = isString(f["used_by"]) ? f["used_by"] : null;
    files.push({ name: f["name"], source: f["source"], usedBy: used === null ? null : (providers.find((p) => p.id === used)?.label ?? used) });
  }
  return files;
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
      ...sourceOf(row["tier"]),
      detail: isNumber(p["zoom_min"]) && isNumber(p["zoom_max"]) ? ADMIN_MAPS_WORDS.levels(p["zoom_min"], p["zoom_max"]) : ADMIN_MAPS_WORDS.everyLevel,
      live: row["ready"] === true ? ADMIN_MAPS_WORDS.live : ADMIN_MAPS_WORDS.notLive,
      ready: row["ready"] === true,
    });
  }
  const basemap = body["basemap"];
  if (!Array.isArray(basemap["basemaps"]) || typeof basemap["glyphs_installed"] !== "boolean" || !Array.isArray(basemap["glyph_fonts"]) || !basemap["glyph_fonts"].every(isString) || !isString(basemap["builder_state"])) return undefined;
  const basemaps: string[][] = [];
  for (const b of basemap["basemaps"]) {
    if (!isObject(b) || !isString(b["provider_id"]) || !isString(b["file"]) || typeof b["built"] !== "boolean" || !optionalString(b["built_at"])) return undefined;
    basemaps.push([b["provider_id"], b["file"], b["built"] ? ADMIN_MAPS_WORDS.built(isString(b["built_at"]) ? utcStampOf(b["built_at"]) : "", bytes(b["size_bytes"])) : ADMIN_MAPS_WORDS.notBuilt]);
  }
  const glyphs = [ADMIN_MAPS_WORDS.glyphFonts, (basemap["glyph_fonts"] as string[]).join(", "), basemap["glyphs_installed"] ? ADMIN_MAPS_WORDS.glyphsInstalled : ADMIN_MAPS_WORDS.glyphsMissing];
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
  const regions = Array.isArray(basemap["regions"]) ? basemap["regions"].filter(isString) : [];
  const fetchable = (body["providers"] as Record<string, unknown>[]).some((r) => {
    const p = r["provider"] as Record<string, unknown>;
    return (p["proxy"] ?? "none") !== "none" && isObject(p["cache"]);
  });
  const every = body["schedule"]["every_hours"] ?? 0;
  const schedule = MAP_SCHEDULES.find((s) => s.hours === every);
  if (schedule === undefined) return undefined;
  const files = folderFiles(basemap["files"], providers);
  if (files === undefined) return undefined;
  // R105: the approved list, read strictly; a view from before it (no field) offers none.
  const approved: MapsView["approved"] = [];
  for (const a of (body["approved"] ?? []) as unknown[]) {
    if (!isObject(a) || !isString(a["id"]) || !isString(a["label"]) || !isString(a["attribution"]) || !isString(a["licence_id"])) return undefined;
    approved.push({ id: a["id"], label: a["label"], attribution: a["attribution"], licenceId: a["licence_id"] });
  }
  if (body["approved"] !== undefined && !Array.isArray(body["approved"])) return undefined;
  return {
    files,
    approved,
    changedHere: body["changed_in_admin"],
    providers,
    basemaps,
    glyphs,
    builderState: basemap["builder_state"],
    areas,
    schedule: schedule.label,
    nextRun: isString(body["next_run_at"]) ? ADMIN_MAPS_WORDS.nextRun(utcStampOf(body["next_run_at"])) : null,
    areaNames: areas.map((a) => a[0] as string),
    regions,
    fetchable,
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

// ----------------------------------------------------------------------------------------------------------- site plans (M2)

export interface SitePlanRow {
  id: string;
  label: string;
  unit: string;
  added: string;
  fit: string;
  usedIn: string;
}

const MONTH_WORDS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** A day as the prototype says one, "20 Nov 2026"; what the server sent, if it is not a date. */
function dayOf(iso: string): string {
  const at = new Date(iso);
  return Number.isNaN(at.getTime()) ? iso : `${at.getUTCDate()} ${MONTH_WORDS[at.getUTCMonth()]} ${at.getUTCFullYear()}`;
}

/** `AdminSitePlans`, whole or not at all: who added a plan by name or not at all (never an id), its case by name or not at all. */
export function sitePlansView(body: unknown): SitePlanRow[] | undefined {
  if (!isObject(body) || !Array.isArray(body["plans"])) return undefined;
  const rows: SitePlanRow[] = [];
  for (const p of body["plans"] as unknown[]) {
    if (!isObject(p) || !isString(p["id"]) || !isString(p["label"]) || !isString(p["unit"]) || !isString(p["added_at"]) || typeof p["pinned"] !== "boolean") return undefined;
    if (!optionalString(p["added_by"]) || !optionalString(p["case"])) return undefined;
    rows.push({
      id: p["id"],
      label: p["label"],
      unit: p["unit"],
      added: ADMIN_MAPS_WORDS.added(isString(p["added_by"]) ? p["added_by"] : null, dayOf(p["added_at"])),
      fit: p["pinned"] ? ADMIN_MAPS_WORDS.pinned : ADMIN_MAPS_WORDS.notPinned,
      usedIn: isString(p["case"]) ? p["case"] : ADMIN_MAPS_WORDS.caseNotHeld,
    });
  }
  return rows;
}
