// The case map's trail on the map (0.7.5 batch 7, piece 5; R32, R37; the brief's section 4), wired by `case-map.page.ts` once the map
// has loaded (`caseMapContext.ts`). It reads its part of the data block (`trail`: each sighting's time, position, subject and name, each
// subject's line pattern and colour token, the slice, the step the server marked) and asks the Conduit for nothing.
//
// ON THE MAP. Each subject's sightings as markers and, between two in time order, a straight broken line in the subject's own pattern
// (never snapped to roads: the line is not a route); while time passes between two sightings, a hollow marker with a question mark moves
// along that line, and the page always says "Between two cameras the position is not known" beside the trail (drawn by the template).
// Colour is never the only signal: each subject has its own dashes, named in words in the table and the legend.
//
// THE PLAYER. The template's player (`#case-map-trail-player`, hidden without a script) is shown: Play and Pause, "◀ Previous sighting"
// and "Next sighting ▶" as buttons that step without a reload (the template's links for scripts off are hidden), the speed, how long the
// trail stays, and a time slider made here (the one control the template cannot draw without a raw input element). Animation is never the
// only way: the steps and the slider do everything Play does. Each step marks its row of the sightings table (`aria-current`), centres the
// map on it, and says it in the page's live line.
//
// WHAT IT REPORTS, on the map's container, for the tests (never a timer): `data-trail-time` (the current time, ISO, to the second),
// `data-trail-playing`, `data-trail-step` (the sighting stepped to, or -1), `data-trail-drawn` (sighting markers drawn now),
// `data-trail-unknown` (hollow markers now), `data-trail-speed` and `data-trail-tail` (minutes).
//
// No colour literal (every colour is a token's, read with `context.token`), and no markup written as a string: text by `textContent`.
import type { GeoJSONSource } from "maplibre-gl";

import type { CaseMapContext } from "./caseMapContext.js";

export const TRAIL_LINES_SOURCE = "trail-lines";
export const TRAIL_MARKS_SOURCE = "trail-marks";
export const TRAIL_NOW_SOURCE = "trail-now";
export const TRAIL_MARKS_LAYER = "trail-marks";
export const TRAIL_NOW_LAYER = "trail-now";
export const TRAIL_UNKNOWN_LAYER = "trail-now-unknown";
export const trailLineLayer = (k: number): string => `trail-line-${k}`;

const MINUTE = 60_000;
/** Within this of a sighting, the subject is at that camera; otherwise between two, where its position is not known. */
const AT_CAMERA_MS = MINUTE;

export interface TrailSighting {
  t: number;
  lat: number;
  lng: number;
  s: number;
  at: string;
}

export interface TrailData {
  subjects: { name: string; pattern: string; dashes: number[]; colour: string }[];
  sightings: TrailSighting[];
  from: number;
  to: number;
  current: number | null;
  speeds: number[];
  tails: number[];
  words: Record<string, string>;
}

const isNumber = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** The trail's part of the data block, checked; `undefined` when it is absent or not one. */
export function trailDataOf(raw: unknown): TrailData | undefined {
  if (typeof raw !== "object" || raw === null) return undefined;
  const d = raw as TrailData;
  if (!Array.isArray(d.subjects) || d.subjects.length === 0 || !d.subjects.every((s) => typeof s.name === "string" && Array.isArray(s.dashes) && /^[a-z0-9-]+$/.test(s.colour))) return undefined;
  if (!Array.isArray(d.sightings) || !d.sightings.every((s) => isNumber(s.t) && isNumber(s.lat) && isNumber(s.lng) && Number.isInteger(s.s) && s.s >= 0 && s.s < d.subjects.length && typeof s.at === "string")) return undefined;
  if (!isNumber(d.from) || !isNumber(d.to) || d.to < d.from) return undefined;
  if (d.current !== null && !(Number.isInteger(d.current) && d.current >= 0 && d.current < d.sightings.length)) return undefined;
  if (!Array.isArray(d.speeds) || !Array.isArray(d.tails) || typeof d.words !== "object" || d.words === null) return undefined;
  return d;
}

type Feature = { type: "Feature"; geometry: { type: string; coordinates: unknown }; properties: Record<string, unknown> };
const point = (lng: number, lat: number, properties: Record<string, unknown>): Feature => ({ type: "Feature", geometry: { type: "Point", coordinates: [lng, lat] }, properties });

/**
 * What the map draws at time `t` with the trail staying `tail` minutes (0: the whole slice): the sightings so far as markers, the straight
 * lines between them (the last one drawn as far as `t` reaches along it), and each subject's position now: at a camera within a minute
 * of a sighting, otherwise hollow and unknown, on the straight line between its two sightings (or at its last, once past it).
 */
export function trailFrame(data: TrailData, t: number, tail: number): { lines: Feature[]; marks: Feature[]; now: Feature[]; unknown: number } {
  const keep = (time: number): boolean => tail === 0 || t - time <= tail * MINUTE;
  const lines: Feature[] = [];
  const marks: Feature[] = [];
  const now: Feature[] = [];
  let unknown = 0;
  data.subjects.forEach((_, k) => {
    const own = data.sightings.filter((s) => s.s === k);
    own.forEach((a, i) => {
      if (a.t > t) return;
      if (keep(a.t)) marks.push(point(a.lng, a.lat, { s: k }));
      const b = own[i + 1];
      if (!b || !keep(Math.min(b.t, t))) return;
      const f = b.t <= t ? 1 : (t - a.t) / Math.max(1, b.t - a.t);
      lines.push({ type: "Feature", geometry: { type: "LineString", coordinates: [[a.lng, a.lat], [a.lng + (b.lng - a.lng) * f, a.lat + (b.lat - a.lat) * f]] }, properties: { s: k } });
    });
    const firstSeen = own[0];
    if (!firstSeen || t < firstSeen.t) return;
    const i = own.findIndex((s, n) => s.t <= t && (own[n + 1]?.t ?? Infinity) > t);
    const a = own[Math.max(0, i)] as TrailSighting;
    const b = own[i + 1];
    const near = own.find((s) => Math.abs(s.t - t) < AT_CAMERA_MS);
    if (near) now.push(point(near.lng, near.lat, { s: k, known: true }));
    else {
      const f = b ? (t - a.t) / Math.max(1, b.t - a.t) : 0;
      now.push(point(a.lng + ((b?.lng ?? a.lng) - a.lng) * f, a.lat + ((b?.lat ?? a.lat) - a.lat) * f, { s: k, known: false }));
      unknown += 1;
    }
  });
  return { lines, marks, now, unknown };
}

/** The track's width in its own units (the SVG's `viewBox`): a tick's `x` is its sighting's time across the slice, 0 to this. */
export const TRACK_UNITS = 1000;

/** The player's track (P8; the owner's ruling R231): one tick a sighting, placed by its time across the slice, with its subject. */
export function trailTicks(data: TrailData): { x: number; s: number }[] {
  const span = Math.max(1, data.to - data.from);
  return data.sightings.map((s) => ({ x: Math.round(((s.t - data.from) / span) * TRACK_UNITS * 10) / 10, s: s.s }));
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const two = (n: number): string => String(n).padStart(2, "0");
/** A moment in words, as the server writes it: "8 March 2026 at 07:44 UTC". */
export function momentOf(ms: number): string {
  const at = new Date(ms);
  return `${at.getUTCDate()} ${MONTHS[at.getUTCMonth()] ?? ""} ${at.getUTCFullYear()} at ${two(at.getUTCHours())}:${two(at.getUTCMinutes())} UTC`;
}

const collection = (features: Feature[]): { type: "FeatureCollection"; features: Feature[] } => ({ type: "FeatureCollection", features });

export function wireTrail(context: CaseMapContext): void {
  const data = trailDataOf(context.data["trail"]);
  const player = document.getElementById("case-map-trail-player");
  if (!data || !player) return;
  const { map, container, token } = context;
  const words = data.words;
  const colourOf = ["match", ["get", "s"], ...data.subjects.flatMap((s, k) => [k, token(s.colour)]), token(data.subjects[0]?.colour ?? "")];

  // The trail's layers, over the case's own.
  map.addSource(TRAIL_LINES_SOURCE, { type: "geojson", data: collection([]) } as never);
  map.addSource(TRAIL_MARKS_SOURCE, { type: "geojson", data: collection([]) } as never);
  map.addSource(TRAIL_NOW_SOURCE, { type: "geojson", data: collection([]) } as never);
  data.subjects.forEach((s, k) => {
    map.addLayer({ id: trailLineLayer(k), type: "line", source: TRAIL_LINES_SOURCE, filter: ["==", ["get", "s"], k], paint: { "line-color": token(s.colour), "line-width": 4, "line-dasharray": s.dashes } } as never);
  });
  map.addLayer({ id: TRAIL_MARKS_LAYER, type: "circle", source: TRAIL_MARKS_SOURCE, paint: { "circle-radius": 7, "circle-color": colourOf, "circle-stroke-color": token("map-place-edge"), "circle-stroke-width": 2 } } as never);
  map.addLayer({ id: TRAIL_NOW_LAYER, type: "circle", source: TRAIL_NOW_SOURCE, paint: { "circle-radius": 10, "circle-color": ["case", ["get", "known"], colourOf, token("map-land")], "circle-stroke-color": colourOf, "circle-stroke-width": 3 } } as never);
  map.addLayer({
    id: TRAIL_UNKNOWN_LAYER,
    type: "symbol",
    source: TRAIL_NOW_SOURCE,
    filter: ["!", ["get", "known"]],
    layout: { "text-field": "?", "text-font": ["Noto Sans Regular"], "text-size": 13, "text-allow-overlap": true, "text-ignore-placement": true },
    paint: { "text-color": colourOf },
  } as never);

  // The player: shown, with the slider made here; the links for scripts off hidden. P8 (R231): moved from the side panel to just after
  // the map, where the stylesheet lays it over the map's bottom (`.case-map__player`), or under the map on a narrow window. This runs
  // only once the map is drawn: with no map (no basemap, no WebGL), the player stays in the panel, as before.
  player.hidden = false;
  player.classList.add("case-map__player");
  container.after(player);
  const links = document.getElementById("case-map-trail-steps");
  if (links) links.hidden = true;
  const playButton = player.querySelector<HTMLButtonElement>('button[data-trail="play"]');
  const holder = document.getElementById("case-map-trail-slider");
  const nowLine = document.getElementById("case-map-trail-now");
  const slider = document.createElement("input");
  slider.type = "range";
  slider.id = "case-map-trail-time";
  slider.min = String(data.from);
  slider.max = String(data.to);
  slider.step = String(MINUTE);
  const label = document.createElement("label");
  label.htmlFor = slider.id;
  label.textContent = words["sliderLabel"] ?? "";
  // Above the slider, a tick a sighting, by its subject's class (its colour and dash are the stylesheet's tokens). Decorative: the
  // slider's own words (`aria-valuetext`) and the sightings table say the same.
  const SVG = "http://www.w3.org/2000/svg";
  const track = document.createElementNS(SVG, "svg");
  track.id = "case-map-trail-ticks";
  track.setAttribute("class", "case-map__ticks");
  track.setAttribute("viewBox", `0 0 ${TRACK_UNITS} 10`);
  track.setAttribute("preserveAspectRatio", "none");
  track.setAttribute("aria-hidden", "true");
  track.setAttribute("focusable", "false");
  for (const tick of trailTicks(data)) {
    const line = document.createElementNS(SVG, "line");
    line.setAttribute("class", `case-map__tick case-map__tick--${tick.s}`);
    line.setAttribute("x1", String(tick.x));
    line.setAttribute("x2", String(tick.x));
    line.setAttribute("y1", "0");
    line.setAttribute("y2", "10");
    track.append(line);
  }
  holder?.append(label, track, slider);

  const first = data.sightings[0];
  let t = data.current !== null ? (data.sightings[data.current] as TrailSighting).t : (first?.t ?? data.from);
  let step = data.current ?? -1;
  let playing = false;
  let speed = data.speeds[0] ?? 5;
  let tail = 0;
  let last = 0;

  const rows = (): HTMLTableRowElement[] => Array.from(document.querySelectorAll<HTMLTableRowElement>("#case-map-trail-sightings tbody tr"));
  function mark(n: number): void {
    for (const el of document.querySelectorAll("#case-map-trail-sightings [aria-current]")) el.removeAttribute("aria-current");
    rows()[n]?.setAttribute("aria-current", "true");
  }

  function draw(): void {
    const frame = trailFrame(data as TrailData, t, tail);
    (map.getSource(TRAIL_LINES_SOURCE) as GeoJSONSource | undefined)?.setData(collection(frame.lines) as never);
    (map.getSource(TRAIL_MARKS_SOURCE) as GeoJSONSource | undefined)?.setData(collection(frame.marks) as never);
    (map.getSource(TRAIL_NOW_SOURCE) as GeoJSONSource | undefined)?.setData(collection(frame.now) as never);
    const when = momentOf(t);
    slider.value = String(t);
    slider.setAttribute("aria-valuetext", when);
    if (nowLine) nowLine.textContent = (words["now"] ?? "{when}").replace("{when}", when);
    container.setAttribute("data-trail-time", new Date(t).toISOString().replace(/\.\d{3}Z$/, "Z"));
    container.setAttribute("data-trail-step", String(step));
    container.setAttribute("data-trail-drawn", String(frame.marks.length));
    container.setAttribute("data-trail-unknown", String(frame.unknown));
    container.setAttribute("data-trail-playing", playing ? "on" : "off");
    container.setAttribute("data-trail-speed", String(speed));
    container.setAttribute("data-trail-tail", String(tail));
  }

  function say(text: string): void {
    if (context.said) context.said.textContent = text;
  }

  function goTo(n: number): void {
    const s = data?.sightings[n];
    if (!s || !data) return;
    step = n;
    t = s.t;
    mark(n);
    map.easeTo({ center: [s.lng, s.lat], duration: 200 });
    const name = data.subjects[s.s]?.name ?? "";
    say((words["stepping"] ?? "").replace("{n}", String(n + 1)).replace("{of}", String(data.sightings.length)).replace("{name}", name).replace("{at}", s.at).replace("{when}", momentOf(s.t)));
    draw();
  }

  /** The sighting reached by time `at`: the last at or before it, or -1. */
  const stepAt = (at: number): number => {
    let n = -1;
    data?.sightings.forEach((s, i) => {
      if (s.t <= at) n = i;
    });
    return n;
  };

  function setPlaying(on: boolean): void {
    playing = on;
    if (playButton) {
      playButton.textContent = on ? (words["pause"] ?? "") : (words["play"] ?? "");
      playButton.setAttribute("aria-pressed", String(on));
    }
    say(on ? (words["playing"] ?? "") : (words["paused"] ?? ""));
    draw();
    if (on) {
      last = performance.now();
      requestAnimationFrame(tick);
    }
  }

  function tick(at: number): void {
    if (!playing || !data) return;
    const dt = Math.max(0, at - last) / 1000;
    last = at;
    t = Math.min(data.to, t + dt * speed * MINUTE);
    const n = stepAt(t);
    if (n !== step) {
      step = n;
      if (n >= 0) mark(n);
    }
    if (t >= data.to) {
      setPlaying(false);
      return;
    }
    draw();
    requestAnimationFrame(tick);
  }

  playButton?.addEventListener("click", () => {
    if (!playing && t >= data.to) t = first?.t ?? data.from;
    setPlaying(!playing);
  });
  player.querySelector('button[data-trail="previous"]')?.addEventListener("click", () => {
    if (playing) setPlaying(false);
    goTo(step <= 0 ? 0 : data.sightings[step]?.t === t ? step - 1 : step);
  });
  player.querySelector('button[data-trail="next"]')?.addEventListener("click", () => {
    if (playing) setPlaying(false);
    goTo(Math.min(data.sightings.length - 1, step + 1));
  });
  slider.addEventListener("input", () => {
    t = Number(slider.value);
    const n = stepAt(t);
    step = n;
    if (n >= 0) mark(n);
    draw();
  });
  for (const radio of player.querySelectorAll<HTMLInputElement>('input[name="trail_speed"]')) {
    radio.addEventListener("change", () => {
      if (radio.checked) speed = Number(radio.value);
      draw();
    });
  }
  for (const radio of player.querySelectorAll<HTMLInputElement>('input[name="trail_tail"]')) {
    if (radio.checked) tail = Number(radio.value);
    radio.addEventListener("change", () => {
      if (radio.checked) tail = Number(radio.value);
      draw();
    });
  }

  if (data.current !== null) {
    const s = data.sightings[data.current] as TrailSighting;
    map.jumpTo({ center: [s.lng, s.lat] });
  }
  draw();
}
