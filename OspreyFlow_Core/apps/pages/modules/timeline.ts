// The timeline module (FC6 part 3; R100; the final prototype's timeline screen; scenario TL28 to TL31, keyboard TK9). It runs only when
// the page's data block is the timeline's with a week by week to play (`page: "timeline"`, `play`, which the server writes where the page
// offers Show one week at a time); with no script, the player stays hidden and Show one week at a time and each week's Previous week and
// Next week links do what Play does.
//
// It shows the player (`#timeline-player`): Play, which becomes Stop while playing, and the speed (three radios, a week every 2 seconds,
// every second, or every 0.4 seconds). Each step opens the next week as the server drew it (`modules/timeline/play.ts`): first the page's
// own Show one week at a time, then each shown week's Next week, read through the same address a person would follow, as the person; the
// week's part of the page takes the place of the shown one, and the address becomes the week's, so a reload or a link shared shows the
// week the reader stopped on. The first week of a run is pushed (`history.pushState`) and each after it replaces it
// (`history.replaceState`), so one Back returns to the page Play was started from (review2's S2): the browser's Back on a pushed
// address keeps this document, so the module loads the address Back reached (`popstate`).
// Play stops by itself after the week holding the data block's last day, at Stop, when a week cannot be shown, or when the focus moves
// into the week (a reader who Tabs into it to follow a link: review2's S3, as the prototype's player stops on a click), and says so in
// the player's live line, as it says each week ("Playing · From … to … · 5 events this week"). The player is outside the part a step
// swaps, so the focus stays on Play or Stop while the weeks change.
//
// WHAT IT REPORTS, on the player, for the tests (never a timer): `data-playing` (`on` or `off`), `data-week` (the shown week's first
// day, or empty) and `data-speed` (milliseconds a week).
//
// No markup is written as a string and no style is set: text by `textContent`, the week's part adopted as nodes.
import { firstWeekOf, isPastEnd, nextWeekOf, stepInto, weekSaid, weekStartOf } from "./timeline/play.js";

interface PlayWords {
  play: string;
  stop: string;
  playing: string;
  stopped: string;
  finished: string;
  failed: string;
}

interface TimelineData {
  page: "timeline";
  play: { end: string; words: PlayWords };
}

const WORD_KEYS: (keyof PlayWords)[] = ["play", "stop", "playing", "stopped", "finished", "failed"];

function dataOf(): TimelineData | undefined {
  try {
    const data = JSON.parse(document.getElementById("page-data")?.textContent ?? "") as Partial<TimelineData>;
    const play = data.play as Partial<TimelineData["play"]> | undefined;
    if (data.page !== "timeline" || typeof play !== "object" || play === null) return undefined;
    if (typeof play.end !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(play.end)) return undefined;
    const words = play.words as Record<string, unknown> | undefined;
    if (typeof words !== "object" || words === null || WORD_KEYS.some((key) => typeof words[key] !== "string")) return undefined;
    return data as TimelineData;
  } catch {
    return undefined;
  }
}

function start(): void {
  const data = dataOf();
  const player = document.getElementById("timeline-player");
  const button = player?.querySelector<HTMLButtonElement>("button[data-timeline=play]");
  const line = document.getElementById("timeline-player-said");
  if (!data || !player || !button || !line) return;
  const said: HTMLElement = line;
  const { end, words } = data.play;
  const speeds = Array.from(player.querySelectorAll<HTMLInputElement>("input[type=radio][name=timeline_speed]"));
  const checked = speeds.find((radio) => radio.checked);
  let speed = Number(checked?.value ?? "1000");
  let playing = false;
  let timer: number | undefined;
  // Each Play is a run of its own: a step that comes back after Stop, or after a later Play, is dropped.
  let run = 0;
  // Whether this run has pushed its first week yet: the first is pushed, the rest replace it.
  let pushed = false;
  // The address (path and query) this document shows: the page's own, then each week a step swapped in.
  const here = (): string => `${window.location.pathname}${window.location.search}`;
  let shown = here();

  const report = (): void => {
    player.setAttribute("data-playing", playing ? "on" : "off");
    player.setAttribute("data-speed", String(speed));
    player.setAttribute("data-week", weekStartOf(document.location.href) ?? "");
  };
  const setPlaying = (on: boolean): void => {
    playing = on;
    button.textContent = on ? words.stop : words.play;
    button.setAttribute("aria-pressed", on ? "true" : "false");
    if (!on && timer !== undefined) {
      window.clearTimeout(timer);
      timer = undefined;
    }
    report();
  };
  const halt = (line: string): void => {
    setPlaying(false);
    said.textContent = line;
  };

  async function step(mine: number): Promise<void> {
    timer = undefined;
    const href = firstWeekOf(document) ?? nextWeekOf(document);
    const from = href === undefined ? undefined : weekStartOf(href);
    if (href === undefined || from === undefined || isPastEnd(from, end)) return halt(weekSaid(document, words.finished));
    let fetched: Document | undefined;
    try {
      const answer = await fetch(href, { credentials: "same-origin", headers: { Accept: "text/html" } });
      if (answer.ok) fetched = new DOMParser().parseFromString(await answer.text(), "text/html");
    } catch {
      fetched = undefined;
    }
    if (mine !== run || !playing) return;
    if (fetched === undefined || !stepInto(document, fetched)) return halt(words.failed);
    if (pushed) window.history.replaceState({ timeline: "played" }, "", href);
    else window.history.pushState({ timeline: "played" }, "", href);
    pushed = true;
    shown = here();
    said.textContent = weekSaid(document, words.playing);
    report();
    timer = window.setTimeout(() => void step(mine), speed);
  }

  button.addEventListener("click", () => {
    if (playing) return halt(weekSaid(document, words.stopped));
    run += 1;
    pushed = false;
    setPlaying(true);
    void step(run);
  });
  // S3: the focus moving into the part a step swaps stops play there, so the next step never takes the node the reader is on.
  document.addEventListener("focusin", (event) => {
    if (playing && event.target instanceof Element && event.target.closest("[data-part=stepped]") !== null) halt(weekSaid(document, words.stopped));
  });
  // S2: Back (or Forward) to another address than the one shown (the page Play started from, or a week it pushed): load it, so the page
  // is the one the address names. A move within the page (the skip link's `#main`) changes no path or query, and is left alone.
  window.addEventListener("popstate", () => {
    if (here() === shown) return;
    if (playing) setPlaying(false);
    window.location.reload();
  });
  for (const radio of speeds) {
    radio.addEventListener("change", () => {
      if (!radio.checked) return;
      speed = Number(radio.value);
      report();
      // A new speed takes effect at once: the wait for the next week starts again at it.
      if (playing && timer !== undefined) {
        window.clearTimeout(timer);
        const mine = run;
        timer = window.setTimeout(() => void step(mine), speed);
      }
    });
  }
  player.hidden = false;
  report();
}

start();
