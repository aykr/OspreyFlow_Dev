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

import { HOME_CARD_WORDS, PLACE_NAME, loadHome, placesFor, summariseHome, whenLabel } from "@ospreyflow/glass-shared";
import type { HomeSummary, PlaceId } from "@ospreyflow/glass-shared";

import { SessionEnded } from "./accessToken.js";
import { ConduitUnreachable, conduitFor, v1 } from "./conduit.js";
import { refusalWords } from "./views/studioWords.js";
import type { Conduit } from "./conduit.js";
import type { ForwardSettings } from "./config.js";
import { PLACE_PAGES } from "./places.js";

interface Settings {
  forward: ForwardSettings | undefined;
  log: (message: string) => void;
}

export const HOME_WORDS = {
  title: "Home",
  signedIn: (name: string, clearance: string | null): string => `Signed in as ${name}, with clearance ${clearance ?? "that could not be read"}.`,
  noPlace: "Your account opens no place yet. Ask an administrator to give you a role.",
  rightsUnread: "What your account may open could not be read just now, so no place is offered. Sign in again, or try again shortly.",
  recent: "Recent cases",
  noCases: "No cases to show.",
  casesUnread: "Your cases could not be read just now.",
  columns: ["Case", "Your level", "Entities", "Created"],
  figureUnread: "Its figures could not be read just now.",
} as const;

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
    const clearance = typeof me?.clearance === "string" ? me.clearance : null;
    const subject = typeof me?.id === "string" ? me.id : "";
    const inputs = await loadHome({ apiBaseUrl: "", bearerToken: "", rights: rights ?? new Set(), me: subject, lastCaseId: null, fetcher: fetcherFor(conduit) });
    const summary = summariseHome(inputs);
    const now = inputs.now;
    const places = placesFor(rights);
    const recent =
      inputs.cases === "unreadable"
        ? null
        : summary.recent.slice(0, 6).map((c) => ({
            href: `/cases?case=${encodeURIComponent(c.id)}`,
            name: c.name,
            level: c.level,
            entities: c.entities === null ? "—" : c.entities.toLocaleString("en-GB"),
            created: whenLabel(c.created, now),
          }));
    res.render("home", {
      ...base,
      view: { identity: HOME_WORDS.signedIn(auth.displayName, clearance), cards: cardsFor(places, summary, served), rightsUnread: rights === null, recent },
    });
  };
}
