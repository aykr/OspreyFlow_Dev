/**
 * The frame's checks (0.7.5 group 4, FRAME; the owner's frame ruling of 5 December 2026, 08:20; `design/
 * FRAME_SKETCH_v3_2026-12-05.html`, sections 1, 2 and 6). Every page has the same seven layers, in the same order and colours, and only
 * the page itself changes. `frameProblems` renders a page's HTML in Chromium (Playwright's, headless, no network) with the stylesheet
 * the build writes, its scripts left out (what the page is with scripts off), and says each way it breaks the frame, under the check's
 * own id:
 *
 *  - **C1 layers**: the marking strip, `govuk-generic-header`, `govuk-service-navigation`, the phase banner (when the deployment has a
 *    phase), the context bar, `main` and the footer, each once and in that order. The Generic header holds its one home link and no
 *    section or account link. The service navigation's first item is the service's name, and its last two are Your account and Sign out.
 *  - **C2 bands**: no `govuk-notification-banner` (it drew "Where you are" as a blue band); no element drawn in link blue (#1d70b8) wider
 *    than 200px, as a ground or as a rule of 4px or more on any side (a side stripe too).
 *  - **C3 primary**: at most one primary (green) GOV.UK button in each working area (the context bar, or the nearest `section`, `details`,
 *    `aside` or `[data-working-area]`, else `main`); the Search is the service navigation's (FE1, R96) and secondary (on the case's
 *    search page, whose own form is the search, the frame draws none).
 *  - **C4 text**: reading text (a paragraph, list item or label in `main`, outside a dense area) is 19px at 641px and wider; every text
 *    size drawn is 16px or a GOV.UK heading size (19, 24, 27, 36, 48). The AI mark is a mark, not text (the sketch draws it at 11px).
 *  - **C5 links**: every link is link blue, or the visited colour, except what the sketch draws otherwise (the Generic header's home link,
 *    white; the service's name and the current place, black; a link drawn as a button); no Atkinson Hyperlegible or GDS Transport face is
 *    loaded or asked for, and none is in a computed font.
 *  - **C6 marking**: the strip never says a marking lower than one the page shows for an item (PUBLIC beside OFFICIAL): a marking word as
 *    an element's whole text, outside a form's choices, and not a person's clearance (its row's key or column's heading says Clearance).
 *  - **L (the layers' own look, section 2)**: the strip white with bold black words; the Generic header black; the service navigation
 *    light grey, the page's own place current (when the caller names it), bold and black with a 4px black underline, and first in "Where
 *    you are"; each box in the context bar labelled where it is seen; each layer at the sketch's height (strip 29, Generic header 40,
 *    navigation 49, phase banner 41, context bar 51, footer 51px, within 2px); the phase banner's own tag and no link; the context bar
 *    says "Where you are:" and holds no search box (FE1); each search box of the frame labelled where it is seen; the footer light grey
 *    with no blue rule.
 *  - **P pinned (FE1; R96: "marking strip and that row pinned")**: the marking strip and the service navigation stay at the window's top
 *    as the page scrolls, the navigation directly under the strip.
 *
 * The checks read only what the browser computed and the markup's own classes, so a planted page of a defect's shape fails them the
 * same way the real page would (`frame-layers.test.ts`, FX0: rule 15).
 */
import { chromium } from "@playwright/test";

export const LINK_BLUE = "rgb(29, 112, 184)";
const VISITED = "rgb(84, 49, 159)";
const BLACK = "rgb(11, 12, 12)";
const WHITE = "rgb(255, 255, 255)";
const GREY = "rgb(243, 242, 241)";
/** GOV.UK's body sizes and heading sizes, at 641px and wider. */
const SIZES = [16, 19, 24, 27, 36, 48];

export interface FrameOptions {
  width?: number;
  /** Whether the page is a case's (Ask AI shows only there). */
  inCase?: boolean;
  /** Whether the deployment has a phase, so the phase banner is a layer. */
  phase?: boolean;
  /** The scheme's markings, lowest first. */
  order?: readonly string[];
  /** The place the page is in, as the service navigation names it (Rules and alerts, …), or null for a page in no place (Home, Your
   * account). Given, check L holds that place current in the navigation and first in "Where you are"; left out, it reads neither. */
  place?: string | null;
  /** On a case's page, the case's name, the last crumb of "Where you are" (review S2); left out, it is not read. */
  caseName?: string;
}

/** The page with its stylesheet links replaced by `sheet` and its scripts left out: what the page is with scripts off. */
export function styledPage(html: string, sheet: string): string {
  return html
    .replace(/<link rel="stylesheet"[^>]*>/g, "")
    .replace(/<script\b[\s\S]*?<\/script>/g, "")
    .replace("</head>", `<style>${sheet.replace(/<\/style/gi, "<\\/style")}</style></head>`);
}

/** Each way `html`, under `sheet`, breaks the frame, as `"<check>: <what>"`. */
export async function frameProblems(html: string, sheet: string, options: FrameOptions = {}): Promise<string[]> {
  const width = options.width ?? 1280;
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width, height: 900 } });
    await page.setContent(styledPage(html, sheet), { waitUntil: "load" });
    await page.evaluate(() => document.fonts.ready);
    const args = { caseName: options.caseName, place: options.place, inCase: options.inCase ?? false, phase: options.phase ?? true, order: [...(options.order ?? ["PUBLIC", "OFFICIAL", "OFFICIAL-SENSITIVE", "SECRET", "TOP SECRET"])], SIZES, LINK_BLUE, VISITED, BLACK, WHITE, GREY };
    return await page.evaluate((a) => {
      const found: string[] = [];
      const say = (check: string, what: string): void => void found.push(`${check}: ${what}`);
      const text = (el: Element | null): string => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
      // What a screen reader says of an element: its words less any part hidden from it (the header's decorative initials box).
      const spoken = (el: Element | null): string => {
        if (el === null) return "";
        const copy = el.cloneNode(true) as Element;
        copy.querySelectorAll("[aria-hidden='true']").forEach((hidden) => hidden.remove());
        return text(copy);
      };
      const own = (el: Element): string =>
        Array.from(el.childNodes)
          .filter((n) => n.nodeType === Node.TEXT_NODE)
          .map((n) => n.textContent ?? "")
          .join("")
          .replace(/\s+/g, " ")
          .trim();
      const seen = (el: Element): boolean => {
        const style = getComputedStyle(el);
        if (style.visibility === "hidden" || style.display === "none") return false;
        const box = el.getBoundingClientRect();
        return box.width > 1 && box.height > 1;
      };
      const where = (el: Element): string => {
        const parts: string[] = [];
        for (let at: Element | null = el; at !== null && at !== document.body; at = at.parentElement) {
          parts.unshift(at.id ? `${at.tagName.toLowerCase()}#${at.id}` : `${at.tagName.toLowerCase()}${at.classList[0] ? "." + at.classList[0] : ""}`);
          if (at.id) break;
        }
        return parts.join(" > ");
      };

      // ------------------------------------------------------------------------------------------------ C1: the seven layers
      const layers: [string, string][] = [
        ["the marking strip", ".classification-strip"],
        ["the Generic header", ".govuk-generic-header"],
        ["the service navigation", ".govuk-service-navigation"],
        ...(a.phase ? ([["the phase banner", ".govuk-phase-banner"]] as [string, string][]) : []),
        ["the context bar", ".app-context-bar"],
        ["main", "main"],
        ["the footer", "footer"],
      ];
      let before: Element | null = null;
      let beforeName = "";
      for (const [name, selector] of layers) {
        const all = Array.from(document.querySelectorAll(selector));
        if (all.length !== 1) {
          say("C1", `${name} (${selector}) is drawn ${all.length} times, not once`);
          continue;
        }
        const el = all[0] as Element;
        if (before !== null && !(before.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING)) say("C1", `${name} is not after ${beforeName}`);
        before = el;
        beforeName = name;
      }
      const generic = document.querySelector(".govuk-generic-header");
      if (generic !== null) {
        const links = Array.from(generic.querySelectorAll("a, button"));
        if (links.length !== 1 || links[0]?.getAttribute("href") !== "/") say("C1", `the Generic header holds ${links.map((l) => `"${spoken(l)}"`).join(", ") || "no link"}: it holds its one home link and nothing else`);
      }
      const nav = document.querySelector(".govuk-service-navigation");
      if (nav !== null) {
        const stops = Array.from(nav.querySelectorAll("a, button")).filter(seen);
        const first = stops[0];
        if (first === undefined || first.closest(".govuk-service-navigation__service-name") === null) say("C1", "the service navigation does not start with the service's name");
        const last = stops.slice(-2).map(text);
        if (last.join(" | ") !== "Your account | Sign out") say("C1", `the service navigation ends ${JSON.stringify(last)}, not Your account and Sign out`);
      }

      // ------------------------------------------------------------------------------------------------ C2: no blue bands
      if (document.querySelector(".govuk-notification-banner") !== null) say("C2", "a govuk-notification-banner is drawn");
      for (const el of Array.from(document.body.querySelectorAll("*"))) {
        if (!seen(el)) continue;
        const box = el.getBoundingClientRect();
        if (box.width <= 200) continue;
        const style = getComputedStyle(el);
        if (style.backgroundColor === a.LINK_BLUE) say("C2", `${where(el)} has a link-blue ground ${Math.round(box.width)}px wide`);
        // Every side: a top or bottom band, and a side stripe (ruling 4 made side stripes the cards' top rule; review S3).
        for (const side of ["Top", "Bottom", "Left", "Right"] as const) {
          const w = parseFloat(style.getPropertyValue(`border-${side.toLowerCase()}-width`));
          if (w >= 4 && style.getPropertyValue(`border-${side.toLowerCase()}-color`) === a.LINK_BLUE && style.getPropertyValue(`border-${side.toLowerCase()}-style`) !== "none") {
            say("C2", `${where(el)} has a ${w}px link-blue rule ${Math.round(box.width)}px wide`);
          }
        }
      }

      // ------------------------------------------------------------------------------------------------ C3: one primary button
      // A form is a working area of its own: it has its own action (Admin's person page: Save roles, and, apart, Save access).
      const AREA = ".app-context-bar, form, section, details, aside, [data-working-area]";
      const counts = new Map<Element, Element[]>();
      for (const button of Array.from(document.querySelectorAll(".govuk-button"))) {
        if (!seen(button) || button.matches(".govuk-button--secondary, .govuk-button--warning, .govuk-button--inverse")) continue;
        const area = button.closest(".app-context-bar") ?? button.closest(AREA) ?? button.closest("main") ?? document.body;
        counts.set(area, [...(counts.get(area) ?? []), button]);
      }
      for (const [area, buttons] of counts) {
        if (area.matches(".app-context-bar")) say("C3", `the context bar has a primary button: ${buttons.map((b) => `"${text(b)}"`).join(", ")}`);
        else if (buttons.length > 1) say("C3", `${where(area)} has ${buttons.length} primary buttons: ${buttons.map((b) => `"${text(b)}"`).join(", ")}`);
      }
      // FE1 (R96: "Search in the service navigation row"): the Search is the service navigation's, before Your account. Inside a case it
      // is the case's search form's button; outside one, the search of your cases.
      const search = document.querySelector(".govuk-service-navigation form[role='search'] button");
      // The case's search page is the one page whose own form is the search: the frame draws no second box there (no two fields share a label).
      if (search === null && document.querySelector("main form[action='/cases/search']") === null) say("C3", "the service navigation has no Search");
      else if (search === null) void 0;
      else if (!search.matches(".govuk-button--secondary")) say("C3", "the service navigation's Search is not secondary");

      // ------------------------------------------------------------------------------------------------ C4: text sizes
      const MARK = ".app-ai-mark, .ofx-ai";
      // R132 (the owner, 6 December 2026, 17:08): the side column at GOV.UK's small body, 16px, in the panel frame and, outside it, a side
      // panel marked `app-side-type` (the case map's); `frame-look.test.ts` FL3 holds both at 16px.
      const DENSE = "table, .panel-frames, .app-side-type, .app-context-bar, .govuk-service-navigation, .govuk-phase-banner, footer, .app-dense, [data-dense]";
      const HEADING = "h1, h2, h3, h4, h5, h6, legend, caption, summary, [class*='govuk-heading'], [class*='caption'], [class*='__title'], [class*='__heading']";
      const odd = new Map<number, string>();
      for (const el of Array.from(document.body.querySelectorAll("*"))) {
        if (own(el) === "" || !seen(el) || el.matches(MARK)) continue;
        const size = Math.round(parseFloat(getComputedStyle(el).fontSize) * 100) / 100;
        if (!a.SIZES.includes(size) && !odd.has(size)) odd.set(size, where(el));
        if (window.innerWidth >= 641 && el.matches("p, li, label, dd") && el.closest("main") !== null && el.closest(DENSE) === null && el.closest(HEADING) === null && size !== 19) {
          say("C4", `reading text at ${size}px, not 19px: ${where(el)} "${own(el).slice(0, 40)}"`);
        }
      }
      for (const [size, at] of odd) say("C4", `text at ${size}px, neither 16px nor a GOV.UK heading size: ${at}`);

      // ------------------------------------------------------------------------------------------------ C5: links and faces
      for (const link of Array.from(document.querySelectorAll("a[href]"))) {
        if (!seen(link) || text(link) === "") continue;
        if (link.matches(".govuk-button, .govuk-skip-link") || link.closest(".govuk-generic-header, .govuk-service-navigation__service-name, .govuk-service-navigation__item--active") !== null) continue;
        const colour = getComputedStyle(link).color;
        if (colour !== a.LINK_BLUE && colour !== a.VISITED) say("C5", `the link "${text(link).slice(0, 40)}" is ${colour}, not link blue`);
      }
      const BANNED = /atkinson|gds transport/i;
      document.fonts.forEach((face) => {
        if (BANNED.test(face.family) && face.status !== "unloaded") say("C5", `the face ${face.family} was asked for (${face.status})`);
      });
      for (const el of Array.from(document.body.querySelectorAll("*"))) {
        if (own(el) !== "" && seen(el) && BANNED.test(getComputedStyle(el).fontFamily.split(",")[0] ?? "")) {
          say("C5", `${where(el)} is set in ${getComputedStyle(el).fontFamily.split(",")[0]}`);
          break;
        }
      }

      // ------------------------------------------------------------------------------------------------ C6: the marking
      const strip = document.querySelector(".classification-strip");
      const rank = (m: string): number => a.order.indexOf(m);
      const stripRank = rank(text(strip));
      // What a marking word labels: a summary list row's key, or a table cell's column heading. A person's clearance is not an item's marking.
      const labelOf = (el: Element): string => {
        const row = el.closest(".govuk-summary-list__row");
        if (row !== null) return text(row.querySelector("dt"));
        const cell = el.closest("td, th");
        const table = el.closest("table");
        if (cell !== null && table !== null) {
          const index = Array.from(cell.parentElement?.children ?? []).indexOf(cell);
          return text(table.querySelectorAll("thead th")[index] ?? null);
        }
        return "";
      };
      for (const el of Array.from(document.querySelectorAll("main *"))) {
        const said = own(el);
        if (!a.order.includes(said) || !seen(el) || el.closest("label, option, select, legend, .govuk-radios, .govuk-checkboxes") !== null) continue;
        if (/clearance/i.test(labelOf(el))) continue;
        if (rank(said) > stripRank) {
          say("C6", `the strip says "${text(strip)}" on a page showing ${said} (${where(el)})`);
          break;
        }
      }

      // ------------------------------------------------------------------------------------------------ L: each layer's own look
      if (strip !== null) {
        const s = getComputedStyle(strip);
        if (s.backgroundColor !== a.WHITE || s.color !== a.BLACK || Number(s.fontWeight) < 700) say("L", `the marking strip is ${s.color} on ${s.backgroundColor}, weight ${s.fontWeight}: not bold black on white`);
      }
      if (generic !== null && getComputedStyle(generic).backgroundColor !== a.BLACK) say("L", `the Generic header's ground is ${getComputedStyle(generic).backgroundColor}, not black`);
      if (nav !== null) {
        if (getComputedStyle(nav).backgroundColor !== a.GREY) say("L", `the service navigation's ground is ${getComputedStyle(nav).backgroundColor}, not light grey`);
        const current = nav.querySelector(".govuk-service-navigation__item--active");
        // The page's place is current (M1: Rules and alerts' own pages were in no place, so nothing was marked and the check, reading the
        // marker only when one was drawn, passed); a page in no place marks none.
        if (a.place !== undefined) {
          const named = current === null ? null : text(current);
          if (named !== a.place) say("L", `the service navigation marks ${named === null ? "no place" : `"${named}"`} current, not ${a.place === null ? "none" : `"${a.place}"`}`);
          const crumb = text(document.querySelector(".app-context-bar__where"));
          if (a.place !== null && !crumb.startsWith(`Where you are: ${a.place}`)) say("L", `"Where you are" says "${crumb}", not the place "${a.place}"`);
          // On a case's page the case's name is the crumb after the place (review S2), whatever the page's own view holds, and the last
          // but for the page's own name where the page has one (the final prototype: "Analyse networks › ‹case› › Timeline"; B7's S4).
          const crumbs = crumb.replace(/^Where you are:\s*/, "").split("›").map((c) => c.replace(/^\s*,\s*/, "").trim());
          if (a.caseName !== undefined && (crumbs[1] !== a.caseName || crumbs.length > 3)) say("L", `"Where you are" says "${crumb}", not the case "${a.caseName}" after the place, then at most the page's own name`);
        }
        if (current !== null) {
          const link = current.querySelector("a") ?? current;
          const ls = getComputedStyle(link);
          const is = getComputedStyle(current);
          const underline = [ls, is].some((st) => parseFloat(st.borderBottomWidth) === 4 && st.borderBottomColor === a.BLACK);
          if (ls.color !== a.BLACK || Number(ls.fontWeight) < 700 || !underline) say("L", `the current place is ${ls.color}, weight ${ls.fontWeight}, ${underline ? "" : "with no "}4px black underline`);
        }
      }
      const phase = document.querySelector(".govuk-phase-banner");
      if (phase !== null && phase.querySelector("a") !== null) say("L", "the phase banner has a link (no feedback page in 0.7.5)");
      const bar = document.querySelector(".app-context-bar");
      if (bar !== null) {
        if (!text(bar).startsWith("Where you are:")) say("L", `the context bar starts "${text(bar).slice(0, 30)}", not "Where you are:"`);
        const ask = Array.from(bar.querySelectorAll("a")).some((l) => /Ask AI/.test(text(l)));
        if (a.inCase && !ask) say("L", "a case page's context bar has no Ask AI");
        if (!a.inCase && ask) say("L", "Ask AI is in the context bar outside a case");
      }
      const footer = document.querySelector("footer");
      if (footer !== null) {
        const f = getComputedStyle(footer);
        if (f.backgroundColor !== a.GREY) say("L", `the footer's ground is ${f.backgroundColor}, not light grey`);
      }
      // FE1 (R96): no search in the context bar; it holds "Where you are" and, in a case, Ask AI.
      if (bar !== null && bar.querySelector("form[role='search'], input:not([type='hidden'])") !== null) say("L", "the context bar has a search box: Search is the service navigation's (R96)");
      // Each search box of the frame has a label a sighted person sees (review S1, WCAG 2.2 3.3.2): a visually hidden label is not one.
      for (const [holder, said] of [
        [bar, "the context bar"],
        [nav, "the service navigation"],
      ] as const) {
        if (holder === null) continue;
        for (const box of Array.from(holder.querySelectorAll("input:not([type='hidden'])"))) {
          const label = box.id === "" ? null : holder.querySelector(`label[for='${box.id}']`);
          if (label === null || !seen(label) || label.matches(".govuk-visually-hidden")) say("L", `${said}'s box ${box.id || "(no id)"} has no label one can see`);
        }
      }
      // Each layer at the sketch's height (FRAME_SKETCH_v3's drawn frames, measured at 1280 and 1440: review S7), within 2px.
      const HEIGHTS: [string, string, number][] = [
        ["the marking strip", ".classification-strip", 29],
        ["the Generic header", ".govuk-generic-header", 40],
        ["the service navigation", ".govuk-service-navigation", 49],
        ...(a.phase ? ([["the phase banner", ".app-phase", 41]] as [string, string, number][]) : []),
        ["the context bar", ".app-context-bar", 51],
        ["the footer", "footer", 51],
      ];
      for (const [name, selector, want] of HEIGHTS) {
        const el = document.querySelector(selector);
        if (el === null) continue;
        const h = Math.round(el.getBoundingClientRect().height);
        if (Math.abs(h - want) > 2) say("L", `${name} is ${h}px tall, not the sketch's ${want}px`);
      }

      // ------------------------------------------------------------------------------------------------ P: pinned (FE1, R96)
      // The marking strip and the service navigation stay at the top of the window as the page scrolls; the black header goes under the
      // strip. Read from the computed style, then, where the page is taller than the window, from where the two are once scrolled.
      if (strip !== null && nav !== null) {
        // Pinned is its region's, the strip's wrapper and a child of the body: a sticky strip inside a wrapper of its own height never sticks.
        const region = strip.parentElement?.closest("[aria-label='Protective marking']") ?? strip;
        const ss = getComputedStyle(region);
        if (ss.position !== "sticky" || ss.top !== "0px") say("P", `the marking strip is ${ss.position} at top ${ss.top}, not pinned at the top`);
        const holder = nav.closest("header") ?? nav;
        if (!["sticky", "fixed"].includes(getComputedStyle(holder).position) && !["sticky", "fixed"].includes(getComputedStyle(nav).position)) say("P", "the service navigation is not pinned");
        const room = document.documentElement.scrollHeight - window.innerHeight;
        if (room > 200) {
          window.scrollTo(0, room);
          const s = strip.getBoundingClientRect();
          const n = nav.getBoundingClientRect();
          if (Math.abs(s.top) > 1) say("P", `scrolled, the marking strip is at ${Math.round(s.top)}px, not the window's top`);
          if (Math.abs(n.top - s.bottom) > 1) say("P", `scrolled, the service navigation is at ${Math.round(n.top)}px, not under the strip (${Math.round(s.bottom)}px)`);
          window.scrollTo(0, 0);
        }
      }
      return found;
    }, args);
  } finally {
    await browser.close();
  }
}
