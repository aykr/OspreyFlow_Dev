/**
 * The GOV.UK tree's Home at the service's own `/` (slice HM1; FUNCTIONS row `top-bar-home`; scenario HO): a GOV.UK card for each place
 * the person's rights open, with its figures, the identity line, and the recent cases. The React Home (`apps/workspace/src/home/
 * HomePage.tsx`) is the model, and its reads are the shared package's, not written again:
 *
 *   1. `GET /v1/me` (the clearance, and the subject an alert's assignee names) and `GET /v1/me/rights`, as the person;
 *   2. `loadHome` (`packages/glass-shared/src/home/homeData.ts`) with a `fetcher` that is this service's own Conduit call (the bearer
 *      only, `conduit.ts`): the cases list, and per case the alert queue, held rows, pipelines and counts, each only for the right
 *      that reads it, and the System status and the dashboards for theirs. **A 403 leaves that figure out**; any other failure is
 *      said as "could not be read" on its card alone. The Conduit decides every figure (rule 3); this page adds no rule;
 *   3. `summariseHome`, the same summary the React Home draws.
 *
 * The cards are `placesFor`'s (the places' one table, HM2's move), each linked to its GOV.UK page when the tree serves one. Needs your
 * attention is slice NY1's. The rights unreadable: no card, said in words, and the recent cases still drawn if they were read.
 */
import type { Request, Response } from "express";

import { GUIDE_FOR_PLACE, HOME_CARD_WORDS, NEEDS_YOU_WORDS, PLACE_NAME, isOpenInQueue, loadHome, placesFor, summariseHome, whenLabel } from "@ospreyflow/glass-shared";
import type { HomeInputs, HomeSummary, PlaceId } from "@ospreyflow/glass-shared";

import { SessionEnded } from "./accessToken.js";
import { ConduitUnreachable, conduitFor, v1 } from "./conduit.js";
import { refusalWords } from "./views/studioWords.js";
import { domainModelOf, typesMapped } from "./views/datasetMapDrawing.js";
import type { DrawnPipeline } from "./views/datasetMapDrawing.js";
import type { Conduit } from "./conduit.js";
import type { ForwardSettings } from "./config.js";
import { PLACE_PAGES } from "./places.js";
import { caseOpenHref } from "./views/casesWords.js";
import { WELCOME_PATH, firstTimeOf } from "./welcomeFlag.js";
import { WELCOME_WORDS } from "./views/welcomeWords.js";

interface Settings {
  forward: ForwardSettings | undefined;
  log: (message: string) => void;
}

export const HOME_WORDS = {
  title: "Home",
  /** FE6 (R99): what the service is for, under the heading and before who is signed in; its aim in bold, the words Welcome uses. */
  purpose: WELCOME_WORDS.purpose,
  purposeBold: WELCOME_WORDS.purposeBold,
  purposeRest:
    ": records from many sources in one place, how people, places, phones, vehicles and events connect, and hypotheses tested in dossiers, with where every fact came from.",
  signedIn: (name: string, clearance: string | null): string => `Signed in as ${name}, with clearance ${clearance ?? "that could not be read"}.`,
  noPlace: "Your account opens no place yet. Ask an administrator to give you a role.",
  rightsUnread: "What your account may open could not be read just now, so no place is offered. Sign in again, or try again shortly.",
  recent: "Recent cases",
  noCases: "No cases to show yet.",
  startCase: "Start a case",
  casesUnread: "Your cases could not be read just now.",
  columns: ["Case", "Your level", "Entities", "Created"],
  figureUnread: "Its figures could not be read just now.",
  needsYou: "Needs you",
  needsYouAll: "See everything that needs you",
  needsYouUnread: "What needs you could not be read.",
} as const;

/** Where a *Needs you* row opens (slice NY1), each only once the tree serves the page: Admin's Operations section (AD3l) and the
 * Studio's Model step (its GOV.UK twin). Until then a row is its words, with no link: a link to a path nothing serves is a dead link. */
const OPERATIONS_PAGE = "/admin";
const MODEL_PAGE = "/studio/model";

export interface NeedsYouView {
  items: { text: string; href: string | null }[];
  unread: boolean;
}

interface NeedsYouRead {
  promotions: { promotion_id: string; words: string }[];
  notices: { words: string }[];
  total: number;
  proposals: { dataset_id: string; dataset_name: string; to_decide: number }[];
}

/** `GET /v1/me/needs-you`'s `NeedsYou` (`packages/schemas/admin.py`), read strictly, or `undefined` when it is not one. */
function needsYouOf(body: unknown): NeedsYouRead | undefined {
  if (typeof body !== "object" || body === null) return undefined;
  const { promotions_overdue, proposals, schedule_notices, schedule_notices_total } = body as Record<string, unknown>;
  const list = (v: unknown): v is Record<string, unknown>[] => Array.isArray(v) && v.every((x) => typeof x === "object" && x !== null);
  if (!list(promotions_overdue) || !list(proposals) || (schedule_notices !== undefined && !list(schedule_notices))) return undefined;
  const notices = (schedule_notices ?? []) as Record<string, unknown>[];
  if (!promotions_overdue.every((p) => typeof p["promotion_id"] === "string" && typeof p["words"] === "string")) return undefined;
  if (!notices.every((n) => typeof n["words"] === "string")) return undefined;
  if (!proposals.every((p) => typeof p["dataset_id"] === "string" && typeof p["dataset_name"] === "string" && Number.isInteger(p["to_decide"]))) return undefined;
  const total = schedule_notices_total === undefined ? notices.length : schedule_notices_total;
  if (!Number.isInteger(total)) return undefined;
  return {
    promotions: promotions_overdue as NeedsYouRead["promotions"],
    notices: notices as NeedsYouRead["notices"],
    total: total as number,
    proposals: proposals as NeedsYouRead["proposals"],
  };
}

/** The rows in React's order and words (`NeedsYou.tsx`): promotions overdue, schedule notices, the notices not listed (never cut
 * silently, rule 2), proposals to decide. `null` when every list is empty, as React hides it. */
export function needsYouView(body: unknown, served: ReadonlySet<string>): NeedsYouView | null {
  const read = needsYouOf(body);
  if (read === undefined) return { items: [], unread: true };
  const operations = served.has(OPERATIONS_PAGE) ? OPERATIONS_PAGE + "?section=operations" : null;
  const items: NeedsYouView["items"] = [
    ...read.promotions.map((p) => ({ text: p.words, href: operations })),
    ...read.notices.map((n) => ({ text: n.words, href: null })),
    ...(read.total > read.notices.length ? [{ text: NEEDS_YOU_WORDS.moreNotices(read.total - read.notices.length), href: null }] : []),
    ...read.proposals
      .filter((p) => p.to_decide > 0)
      .map((p) => ({ text: NEEDS_YOU_WORDS.proposals(p.to_decide, p.dataset_name), href: served.has(MODEL_PAGE) ? MODEL_PAGE + "?dataset=" + encodeURIComponent(p.dataset_id) : null })),
  ];
  return items.length === 0 ? null : { items, unread: false };
}

/** Needs you as a card of the tiles' grid, after the places' cards (R79 ruling 6: Home as the sketch draws it, cards and the recent
 * cases, no section of its own): its rows as the summary's lines, in React's order and words, each linked where its page is served; the
 * read's failure said on it alone; the whole list last, where the guide sits on a place's card. `null` when nothing needs the person. */
export function needsTile(needs: NeedsYouView | null): HomeTile | null {
  if (needs === null) return null;
  const lines: SummaryLine[] = needs.unread
    ? [{ text: HOME_WORDS.needsYouUnread }]
    : needs.items.map((item) => (item.href === null ? { text: item.text } : { text: "", link: { text: item.text, href: item.href } }));
  return { title: HOME_WORDS.needsYou, href: null, label: null, lead: "", text: "", figure: null, lines, guide: { text: HOME_WORDS.needsYouAll, href: "/needs-you" } };
}

/** A fetch that is this service's own Conduit call, so `loadHome` reads with the bearer alone and nothing of the browser's. */
function fetcherFor(conduit: Conduit): typeof fetch {
  return (async (input: string | URL | Request) => {
    const path = typeof input === "string" ? input : input.toString();
    try {
      const reply = await conduit({ path });
      return new Response(reply.text, { status: reply.status, headers: { "content-type": "application/json" } });
    } catch {
      throw new ConduitUnreachable();
    }
  }) as typeof fetch;
}

export interface HomeCard {
  name: string;
  href: string | null;
  who: string;
  what: string;
  facts: { tone: string; text: string }[];
}

/** The cards: one per place the rights open, its figures from the summary (React's grouping: the alerts on Rules and Monitoring's). */
export function cardsFor(places: PlaceId[], summary: HomeSummary | null, served: ReadonlySet<string>): HomeCard[] {
  const alertsInGlass = !places.includes("rules") && places.includes("glass");
  const factsOf = (place: PlaceId): HomeSummary["glass"] => {
    if (summary === null) return [];
    if (place === "glass") return [...summary.glass, ...(alertsInGlass ? summary.rules : [])];
    if (place === "rules") return summary.rules;
    if (place === "ingest") return summary.studio;
    return summary.admin;
  };
  return places.map((place) => ({
    name: PLACE_NAME[place],
    href: PLACE_PAGES[place].find((path) => served.has(path)) ?? null,
    ...HOME_CARD_WORDS[place],
    facts: factsOf(place).map((fact) => ({ tone: fact.tone, text: fact.text })),
  }));
}

/** Home's card words (ruling R18, 2 December 2026; the owner's sketch `HOME_CARDS_SKETCH_2026-12-02.html`). */
export const CARD_WORDS = {
  // Load data's live count (ruling R18): the dataset map's own (batch 1, slice 2).
  mapped: (mapped: number, of: number): string => `${mapped} of ${of}`,
  mappedWords: "types in the domain model are mapped",
  mappedUnread: "The types mapped could not be counted just now.",
  casesOpen: (n: number): string => `${n === 1 ? "case" : "cases"} open to you`,
  casesUnread: "Your cases could not be read just now.",
  continue: "Continue: ",
  waiting: (n: number): string => `${n === 1 ? "alert" : "alerts"} waiting for you`,
  openCounted: (n: number): string => `${n === 1 ? "alert" : "alerts"} open in your cases' queues`,
  team: (inQueue: number, mine: number): string => `${inQueue} in your team's queue, ${mine} claimed by you`,
  queueUnread: (n: number): string => `The queue of ${n} ${n === 1 ? "case" : "cases"} could not be read.`,
  heldNone: "No rows held for review",
  held: (n: number): string => `${n} ${n === 1 ? "row" : "rows"} held for review`,
  heldUnread: (n: number): string => `The held rows of ${n} ${n === 1 ? "case" : "cases"} could not be read.`,
  healthyAll: (n: number): string => `All ${n} ${n === 1 ? "service" : "services"} healthy`,
  healthy: (ok: number, all: number): string => `${ok} of ${all} services healthy`,
  servicesUnread: "The services could not be asked just now.",
  adminOnly: "Administrators only",
  // Rules and alerts has no guide of its own: its chapter is the user guide's §7 (`docs/user-guide.md`), which the Conduit serves to
  // whoever opens Analyse networks (`services/api/guides.py`'s PLACE_RIGHTS), as every holder of Rules and alerts does: its needed
  // right, `read_alert_queue`, is one of Analyse networks'.
  rulesGuide: "Read the user guide's chapter on alerts (PDF)",
} as const;

export interface SummaryLine {
  strong?: string;
  text: string;
  tick?: boolean;
  link?: { text: string; href: string };
}

export interface HomeTile {
  title: string;
  href: string | null;
  label: string | null;
  lead: string;
  text: string;
  figure: { value: string; words: string } | null;
  lines: SummaryLine[];
  guide: { text: string; href: string } | null;
}

const readable = <T>(value: T | "unreadable" | undefined): value is T => value !== undefined && value !== "unreadable";

/** Analyse networks: the cases open to the person, drawn as the card's figure (one figure style on every card: R79 ruling 3, gap row 5),
 * and Continue: to their last case while their own list still has it (rule 3). */
function glassSummary(inputs: HomeInputs, lastCaseId: string | null, rights: ReadonlySet<string> | null = null): { figure: HomeTile["figure"]; lines: SummaryLine[] } {
  if (!readable(inputs.cases)) return { figure: null, lines: [{ text: CARD_WORDS.casesUnread }] };
  const figure = { value: String(inputs.cases.length), words: CARD_WORDS.casesOpen(inputs.cases.length) };
  const lines: SummaryLine[] = [];
  const last = lastCaseId === null ? undefined : inputs.cases.find((c) => c.id === lastCaseId);
  // Opening a case opens its graph (R54), or a Reports viewer's its reports (R121).
  if (last !== undefined) lines.push({ text: CARD_WORDS.continue, link: { text: last.name, href: caseOpenHref(last.id, rights) } });
  return { figure, lines };
}

/** Rules and alerts: the alerts waiting for the person (open in a team queue, or claimed by them: the shared summary's own "needs
 * you" rows), large, and the team-queue line; for a reader refused the rows, the open count alone. Nothing where nothing was read. */
function rulesSummary(inputs: HomeInputs): { figure: HomeTile["figure"]; lines: SummaryLine[] } {
  const figures = Object.values(inputs.perCase);
  const queues = figures.filter((f) => f.alerts !== undefined);
  const counted = figures.filter((f) => f.alerts === undefined && f.alertCounts !== undefined);
  if (queues.length > 0) {
    let waiting = 0;
    let inQueue = 0;
    let mine = 0;
    let unread = 0;
    for (const f of queues) {
      if (!readable(f.alerts)) {
        unread += 1;
        continue;
      }
      for (const { alert } of f.alerts) {
        const own = alert.status === "claimed" && alert.assignee === inputs.me;
        if (isOpenInQueue(alert.status)) inQueue += 1;
        if (own) mine += 1;
        if (alert.status === "open" || own) waiting += 1;
      }
    }
    const lines: SummaryLine[] = [{ text: CARD_WORDS.team(inQueue, mine) }];
    if (unread > 0) lines.push({ text: CARD_WORDS.queueUnread(unread) });
    return { figure: { value: String(waiting), words: CARD_WORDS.waiting(waiting) }, lines };
  }
  if (counted.length > 0) {
    let open = 0;
    let unread = 0;
    for (const f of counted) {
      if (!readable(f.alertCounts)) unread += 1;
      else open += f.alertCounts.open + f.alertCounts.claimed + f.alertCounts.closing;
    }
    return { figure: { value: String(open), words: CARD_WORDS.openCounted(open) }, lines: unread > 0 ? [{ text: CARD_WORDS.queueUnread(unread) }] : [] };
  }
  return { figure: null, lines: [] };
}

/** Load data: the rows held for review alone. The domain model's "n of m types mapped" waits for batch 1's dataset map (R18). */
function heldLines(inputs: HomeInputs): SummaryLine[] {
  const helds = Object.values(inputs.perCase).filter((f) => f.held !== undefined);
  if (helds.length === 0) return [];
  let held = 0;
  let unread = 0;
  for (const f of helds) {
    if (!readable(f.held)) unread += 1;
    else held += f.held.filter((h) => h.status === "held").length;
  }
  const lines: SummaryLine[] = [held === 0 ? { tick: true, text: CARD_WORDS.heldNone } : { text: CARD_WORDS.held(held) }];
  if (unread > 0) lines.push({ text: CARD_WORDS.heldUnread(unread) });
  return lines;
}

/** The count Load data's tile shows (R18): of the dataset map's own, or unread, or none to show. */
export type TypesMapped = { mapped: number; of: number } | "unread" | null;

/**
 * Load data's count (ruling R18): the dataset map's own (`typesMapped`, batch 1 slice 2), for the dataset of the person's most recent
 * case, read as the person with the right the map asks (Edit pipelines), through the dataset's own routes (R102, FC14: no case's).
 * `null` for a person without it, or with no case reading a dataset; `"unread"` when a read did not work, never a count of nothing.
 */
async function typesMappedForHome(conduit: Conduit, rights: ReadonlySet<string> | null, cases: HomeInputs["cases"], lastCaseId: string | null): Promise<TypesMapped> {
  if (rights === null || !rights.has("edit_pipelines") || cases === "unreadable") return null;
  const listing = cases as unknown as { id?: unknown; created_at?: unknown; dataset_ids?: unknown }[];
  const reading = listing.filter((c) => typeof c.id === "string" && Array.isArray(c.dataset_ids) && typeof c.dataset_ids[0] === "string");
  const chosen = reading.find((c) => c.id === lastCaseId) ?? [...reading].sort((a, b) => String(b.created_at ?? "").localeCompare(String(a.created_at ?? "")))[0];
  if (chosen === undefined) return null;
  const datasetId = (chosen.dataset_ids as string[])[0] as string;
  const read = async (path: string): Promise<unknown> => {
    try {
      const reply = await conduit({ path });
      return reply.status === 200 ? reply.json : undefined;
    } catch {
      return undefined;
    }
  };
  const registry = await read(v1("datasets", datasetId, "ingest", "recipe-registry"));
  const model = domainModelOf(await read(v1("datasets", datasetId, "ontology")));
  if (!Array.isArray(registry) || model === null) return "unread";
  const pipelines = (registry as DrawnPipeline[]).filter((p) => (p as { dataset_id?: unknown }).dataset_id === datasetId && p.status !== "superseded");
  return typesMapped(pipelines, model);
}

/** Admin: the services' health in one line. */
function adminLines(summary: HomeSummary, inputs: HomeInputs): SummaryLine[] {
  if (inputs.system === undefined) return [];
  if (summary.services === null) return [{ text: CARD_WORDS.servicesUnread }];
  const ok = summary.services.filter((s) => s.ok).length;
  const all = summary.services.length;
  return [ok === all ? { tick: true, text: CARD_WORDS.healthyAll(all) } : { text: CARD_WORDS.healthy(ok, all) }];
}

/** Home's tiles (ruling R18): for each place the rights open, its task name, who it is for, its sentence, its live summary and its
 * guide, drawn by the pack's `tiles`. */
export function homeTiles(places: PlaceId[], inputs: HomeInputs, summary: HomeSummary, served: ReadonlySet<string>, lastCaseId: string | null, mapped: TypesMapped = null, rights: ReadonlySet<string> | null = null): HomeTile[] {
  return cardsFor(places, null, served).map((card, i) => {
    const place = places[i] as PlaceId;
    const rules =
      place === "rules"
        ? rulesSummary(inputs)
        : place === "glass"
          ? glassSummary(inputs, lastCaseId, rights)
        : place === "ingest" && mapped !== null
          ? mapped === "unread"
            ? { figure: null, lines: [{ text: CARD_WORDS.mappedUnread }] }
            : { figure: { value: CARD_WORDS.mapped(mapped.mapped, mapped.of), words: CARD_WORDS.mappedWords }, lines: [] }
          : { figure: null, lines: [] };
    const lines = place === "glass" ? rules.lines : place === "ingest" ? [...rules.lines, ...heldLines(inputs)] : place === "admin" ? adminLines(summary, inputs) : rules.lines;
    const own = GUIDE_FOR_PLACE[place];
    const guide =
      own !== undefined
        ? { text: own.words, href: `/v1/guides/${own.id}` }
        : place === "rules" && places.includes("glass")
          ? { text: CARD_WORDS.rulesGuide, href: "/v1/guides/user" }
          : null;
    return { title: card.name, href: card.href, label: place === "admin" ? CARD_WORDS.adminOnly : null, lead: card.who, text: card.what, figure: rules.figure, lines, guide };
  });
}

function rightsOf(body: unknown): Set<string> | null {
  const rights = (body as { rights?: unknown } | null)?.rights;
  return Array.isArray(rights) && rights.every((r) => typeof r === "string") ? new Set(rights as string[]) : null;
}

export function homeHandler(served: ReadonlySet<string>) {
  return async (req: Request, res: Response): Promise<void> => {
    const auth = req.session.auth;
    if (!auth) {
      res.redirect(302, "/session/sign-in");
      return;
    }
    const settings = req.app.locals["studio"] as Settings | undefined;
    const base = { title: HOME_WORDS.title, page: "home", words: HOME_WORDS, displayName: auth.displayName, csrfToken: auth.csrfToken };
    if (!settings?.forward) {
      res.render("home", { ...base, view: { identity: HOME_WORDS.signedIn(auth.displayName, null), cards: [], rightsUnread: true, recent: null } });
      return;
    }
    let conduit: Conduit;
    try {
      conduit = await conduitFor(settings.forward, auth, settings.log);
    } catch (error) {
      if (error instanceof SessionEnded) throw error;
      res.render("home", { ...base, view: { identity: HOME_WORDS.signedIn(auth.displayName, null), cards: [], rightsUnread: true, recent: null } });
      return;
    }
    // The person's own two reads. A 401 is the session's words, as every page says it (slice SI2's shared answer).
    let ended: unknown = null;
    const ask = async (path: string): Promise<unknown> => {
      try {
        const reply = await conduit({ path });
        if (reply.status === 401 && ended === null) ended = reply.json ?? {};
        return reply.status === 200 ? reply.json : undefined;
      } catch {
        return undefined;
      }
    };
    const me = (await ask(v1("me"))) as { id?: unknown; clearance?: unknown } | undefined;
    const rights = rightsOf(await ask(v1("me", "rights")));
    if (ended !== null) {
      res.status(401).render("error", { title: HOME_WORDS.title, message: refusalWords(401, ended, "") });
      return;
    }
    // FC16 (R100): a person who has not seen the Welcome page is sent to it, from the read just made (`welcomeFlag.ts`).
    if (firstTimeOf(me)) {
      res.redirect(303, WELCOME_PATH);
      return;
    }
    const clearance = typeof me?.clearance === "string" ? me.clearance : null;
    const subject = typeof me?.id === "string" ? me.id : "";
    // Needs your attention (slice NY1): one read, as the person; the route names no right and sends the reader's own alone.
    let needs: unknown;
    try {
      const reply = await conduit({ path: v1("me", "needs-you") });
      needs = reply.status === 200 ? reply.json : undefined;
    } catch {
      needs = undefined;
    }
    const inputs = await loadHome({ apiBaseUrl: "", bearerToken: "", rights: rights ?? new Set(), me: subject, lastCaseId: null, fetcher: fetcherFor(conduit) });
    const summary = summariseHome(inputs);
    const now = inputs.now;
    const places = placesFor(rights);
    const recent =
      inputs.cases === "unreadable"
        ? null
        : summary.recent.slice(0, 6).map((c) => ({
            href: caseOpenHref(c.id, rights), // Opening a case opens its graph (R54), or a Reports viewer's its reports (R121).
            name: c.name,
            level: c.level,
            entities: c.entities === null ? "—" : c.entities.toLocaleString("en-GB"),
            created: whenLabel(c.created, now),
          }));
    res.render("home", {
      ...base,
      view: {
        identity: HOME_WORDS.signedIn(auth.displayName, clearance),
        cards: cardsFor(places, summary, served),
        // 0.7.5 (slice H2; ruling R18): the tiles the pack draws, one per place (REQ-060), each with its live summary and guide, and
        // where a first case is started (REQ-040).
        tiles: [
          ...homeTiles(places, inputs, summary, served, req.session.lastCaseId ?? null, await typesMappedForHome(conduit, rights, inputs.cases, req.session.lastCaseId ?? null), rights),
          ...[needsTile(needsYouView(needs, served))].filter((t): t is HomeTile => t !== null),
        ],
        newCaseHref: rights?.has("create_case") ? "/cases?new=1" : null,
        rightsUnread: rights === null,
        recent,
      },
    });
  };
}
