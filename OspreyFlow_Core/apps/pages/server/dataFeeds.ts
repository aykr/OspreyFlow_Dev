/**
 * Data feeds, a page of the GOV.UK tree (slice GR6b, build GR4; ADR-110 decision 9; FUNCTIONS row `reports-data-feeds`; scenario DF):
 *
 *   GET  /reports/data-feeds?case=<case>   each pipeline feeding the case's data, its schedule, its next run and its last run, read-only
 *
 * The page makes one call for the feeds, `GET /v1/investigations/{id}/data-feeds`, as the person (`conduit.ts`: their bearer, the case
 * encoded as one piece), and one for the person's rights (`GET /v1/me/rights`) for the Reports places (`views/reportsNav.ts`), and
 * draws only what the feeds call sends. **It has no access rule of its own** (rules 3 and 4): the route asks `read_data_feeds` and
 * the case's level, and sends a run's counts only where the reader may view its source; this page says what it was sent.
 *
 * **One page for every case the person cannot open**, as the Figures': no case named, a case that is not there, a case the person
 * holds no level on (the Conduit answers it as one that is not there) and a person without `read_data_feeds` (refused first, 403) are
 * all answered 404 with the same page and the same words. A Conduit that cannot be reached, fails, or answers a body that is not the
 * feeds is a page of words with 502, never a part of a table (rule 2).
 *
 * GET is the only method it answers; it adds no action beyond links.
 */
import type { Request, Response } from "express";

import { SessionEnded } from "./accessToken.js";
import { ConduitUnreachable, conduitFor, v1 } from "./conduit.js";
import type { Conduit, Reply } from "./conduit.js";
import type { ForwardSettings } from "./config.js";
import type { PageModule } from "./pages.js";
import { identifier } from "./plainName.js";
import { DATA_FEEDS_WORDS, feedRows, readFeeds } from "./views/dataFeedsWords.js";
import { placesFor, rightsOf } from "./views/reportsNav.js";

interface Settings {
  forward: ForwardSettings | undefined;
  log: (message: string) => void;
}

function notFound(res: Response): void {
  res.status(404).render("error", { title: DATA_FEEDS_WORDS.notFound.title, message: DATA_FEEDS_WORDS.notFound.message });
}

function unreadable(res: Response): void {
  res.status(502).render("error", { title: DATA_FEEDS_WORDS.unreadable.title, message: DATA_FEEDS_WORDS.unreadable.message });
}

/** The person's rights for the places, once a render: `undefined` (Figures alone) when they cannot be read. */
async function rightsFor(conduit: Conduit): Promise<ReadonlySet<string> | undefined> {
  try {
    const reply = await conduit({ path: v1("me", "rights") });
    return reply.status === 200 ? rightsOf(reply.json) : undefined;
  } catch (error) {
    if (error instanceof SessionEnded) throw error;
    return undefined;
  }
}

async function dataFeedsGet(req: Request, res: Response): Promise<void> {
  const settings = req.app.locals["studio"] as Settings | undefined;
  const auth = req.session.auth;
  const asked = identifier(req.query["case"]);
  if (asked === undefined) return notFound(res);
  if (!auth || !settings?.forward) return unreadable(res);
  let conduit: Conduit;
  let reply: Reply;
  try {
    conduit = await conduitFor(settings.forward, auth, settings.log);
    reply = await conduit({ path: v1("investigations", asked, "data-feeds") });
  } catch (error) {
    if (error instanceof SessionEnded) throw error;
    if (!(error instanceof ConduitUnreachable)) settings.log("pages: data feeds: the person's access could not be prepared (502)");
    return unreadable(res);
  }
  if (reply.status === 404 || reply.status === 403) return notFound(res);
  const feeds = reply.status === 200 ? readFeeds(reply.json) : undefined;
  if (feeds === undefined) {
    if (reply.status === 200) settings.log("pages: data feeds: the Conduit's answer was not the feeds (502)");
    return unreadable(res);
  }
  const served = (req.app.locals["pagePaths"] as ReadonlySet<string> | undefined) ?? new Set<string>();
  const places = placesFor(served, await rightsFor(conduit), asked, "feeds");
  res.status(200).render("data-feeds", { title: DATA_FEEDS_WORDS.title, page: "data-feeds", words: DATA_FEEDS_WORDS, view: { rows: feedRows(feeds), places } });
}

export const dataFeeds: PageModule = {
  id: "reports-data-feeds",
  path: "/reports/data-feeds",
  methods: ["GET"],
  trees: ["govuk"],
  handler: dataFeedsGet,
};
