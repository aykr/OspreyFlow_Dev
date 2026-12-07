/**
 * The pages server started for the GOV.UK tree for the Ask & Chat page's keyboard and scripts-off specs (slice GA1a; scenario AC13 and
 * AC14). Its Conduit is the two fixtures that refuse what the real routes refuse, behind one address: a case's conversation is
 * `askConduit.ts`'s (the real route's answers over the synthetic world), and every other read of a case is `casesConduit.ts`'s, so that
 * "Back to the case" is followed to the case's own page. The signed-in person is the world's senior reader.
 */
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import type { Page } from "@playwright/test";

import { askConduit, askWorld } from "./askConduit.js";
import type { AskConduit, AskConduitOptions } from "./askConduit.js";
import { byRole, casesConduit } from "./casesConduit.js";
import type { CasesConduit } from "./casesConduit.js";
import type { Assets } from "./helpServer.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import { main } from "../../server/start.js";
import type { Running } from "../../server/start.js";
import { generateSecret } from "../support/secret.js";
import { FOOTER_TAB_STOPS } from "../support/footerStops.js";
import { GLASS_PLACE_STOPS } from "../support/frameRead.js";
import { bearer } from "../support/studioWorld.js";
import { CASE_BAR_STOPS, NAV_SEARCH_STOPS, caseNavStops } from "../support/caseBar.js";

const WORLD = askWorld();
export const CASE_PATH = `/cases?case=${WORLD.case_id}`;
export const ASK_PATH = `/cases/ask?case=${WORLD.case_id}`;

/** The page's stops for the senior reader, an Editor who may ask (slice GA1b), in its own order: the skip link, the frame's place
 * link, the layout's sign-out and the account link, the question's field and its two buttons, the way back to the case, the way back
 * to Home, then the footer's. */
// The world's one pending proposal carries its two review buttons (slice GA1c), before the question's form.
// Slice GA1e: then each answer's actions that stands for items, in the conversation's order (the graph fact's, the third answer, and the
// search's record, the fifth): *Show all on graph*, the view's name, *Save as a view*, each named by its question for a screen reader.
// A shared pin, added to and not rewritten (the owner's rule 5 widening of 28 November 2026).
export const SHOWN_QUESTION = "Who is Vance linked to?";
export const FOUND_QUESTION = "Where is the Kestrel mentioned?";
// 0.7.5 slice A1: the view's name is named by its question too (the pack's field, its `aria-label`), and the help beside the question's
// form (the pack's details component, REQ-034) is a stop, its summary, before the field.
export const ACTION_STOPS = (question: string): string[] => [`button: Show all on graph for “${question}”`, `input: View name for “${question}”`, `button: Save as a view for “${question}”`];
export const HELP_STOP = "summary: Help with asking a question";
// 0.7.5 slice A3 (REQ-004): each answer's marker that acts is a link, before its answer's actions.
export const SHOWN_MARKER = "[G-1] VANCE, Callum, associate of, MARCHBANK, Lewis";
export const FOUND_MARKER = "[S-1] VANCE, Callum";
export const ASK_TAB_ORDER = ["a: Skip to main content", "a: Home", ...GLASS_PLACE_STOPS, ...NAV_SEARCH_STOPS, "a: Your account", "button: Sign out", ...CASE_BAR_STOPS, ...caseNavStops(null), "button: Accept as inferred Person · MERCER, Dana · 82%", "button: Reject Person · MERCER, Dana · 82%", `a: ${SHOWN_MARKER}`, ...ACTION_STOPS(SHOWN_QUESTION), `a: ${FOUND_MARKER}`, ...ACTION_STOPS(FOUND_QUESTION), HELP_STOP, "textarea: ", "button: Check what will be read", "button: Ask", "a: Back to the case", "a: Back to Home", ...FOOTER_TAB_STOPS];

/** Tab through the page once and say each stop as `helpServer.ts`'s `tabOrder` says it, stopping when focus leaves the page or comes back
 * to a stop already seen, told apart by the element and not by its words (slice GA1e, as `patternsServer.ts`'s walk of slice GA1f): two
 * answers' view names are both "input: ", which the shared walk would take for the walk coming round again. */
export async function askTabOrder(page: Page): Promise<string[]> {
  const seen: string[] = [];
  for (let i = 0; i < 60; i += 1) {
    await page.keyboard.press("Tab");
    const stop = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement | null;
      if (!el || el === document.body || el.hasAttribute("data-tab-walked")) return null;
      el.setAttribute("data-tab-walked", "");
      const label = el.getAttribute("aria-label") ?? el.textContent ?? "";
      return `${el.tagName.toLowerCase()}: ${label.replace(/\s+/g, " ").trim()}`;
    });
    if (stop === null) break;
    seen.push(stop);
  }
  return seen;
}

/** Slice GA1d: the senior's own private saved view, its page, and its stops: its one pending proposal's two review buttons, then the
 * question's form, then the ways back. */
export const VIEW_NAME = "Berth four watch";
export const VIEW_PATH = `/cases/ask?case=${WORLD.case_id}&view=v-berths`;
export const VIEW_TAB_ORDER = ["a: Skip to main content", "a: Home", ...GLASS_PLACE_STOPS, ...NAV_SEARCH_STOPS, "a: Your account", "button: Sign out", ...CASE_BAR_STOPS, ...caseNavStops(null), "button: Accept as inferred Person · HOLT, Robin · 64%", "button: Reject Person · HOLT, Robin · 64%", HELP_STOP, "textarea: ", "button: Check what will be read", "button: Ask", "a: Back to the case", "a: Back to Home", ...FOOTER_TAB_STOPS];
export const ASK_ABOUT = `Ask about this view ${VIEW_NAME}`;

/** A question asked in the specs (synthetic), and what the fixture's will-read says of it (slice GA1b). */
export const ASKED = "Who rented the unit in March?";
export const WILL_READ = "Will read: 2 matches found in the case: 1 document whole and 1 other record";

/** One address over the two fixtures: the conversation's routes (reading and asking) and the person's rights to one, everything else to
 * the other, with the method, the bearer, the body and its type as sent. */
// Slice GA1e: so are an answer's two writes, `POST .../working-set/add-by-ids` and `POST .../views` (a save of a view), which the ask
// fixture refuses as the real routes do over the same world; the live graph page the add lands on reads the case from the cases fixture.
async function oneConduit(conversation: string, rest: string): Promise<{ url: string; stop(): Promise<void> }> {
  const server = createServer((req, res) => {
    const url = req.url ?? "/";
    // The conversation, asking, will-read and a proposal's review (slice GA1c) are the ask fixture's, and so are the rights; and so is
    // the list of the case's saved views (slice GA1d), so that the case's page lists the views whose conversations the ask fixture holds.
    const views = (req.method === "GET" || req.method === "POST") && /^\/v1\/investigations\/[^/?]+\/views(\?|$)/.test(url);
    const adds = /^\/v1\/investigations\/[^/?]+\/working-set\/add-by-ids(\?|$)/.test(url);
    const target = views || adds || /\/questions(\/will-read|\/candidates\/[^/?]+\/(accept|reject))?(\?|$)|^\/v1\/me\/rights(\?|$)/.test(url) ? conversation : rest;
    const headers: Record<string, string> = {};
    for (const name of ["authorization", "content-type"]) {
      const value = req.headers[name];
      if (typeof value === "string") headers[name] = value;
    }
    const chunks: Buffer[] = [];
    req.on("data", (chunk: Buffer) => chunks.push(chunk));
    req.on("end", () => {
      const body = Buffer.concat(chunks);
      void fetch(`${target}${url}`, { method: req.method ?? "GET", headers, ...(body.length > 0 ? { body } : {}) }).then(
        async (answer) => {
          res.statusCode = answer.status;
          res.setHeader("Content-Type", answer.headers.get("content-type") ?? "application/json");
          res.end(await answer.text());
        },
        () => req.socket.destroy(),
      );
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, stop: () => new Promise<void>((resolve) => server.close(() => resolve())) };
}

/** The two fixtures behind one address, for the world's reader `key` signed in with `token` (slice GA1e: the vitest cases of an answer's
 * actions use it too, so the live graph page the add lands on is drawn): the ask fixture with `options`, and the cases fixture holding the
 * case at that reader's level. */
export async function askConduits(token: string, key = "senior", options: Omit<AskConduitOptions, "readers"> = {}): Promise<{ url: string; ask: AskConduit; cases: CasesConduit; stop(): Promise<void> }> {
  const reader = WORLD.readers[key];
  const conversation = await askConduit({ ...options, readers: [{ token, key }] });
  const cases = await casesConduit(byRole({
    // The reader's own account, so that the case's page offers share and delete on their own saved views (slice GA1d).
    readers: [{ token, unit: reader?.unit ?? WORLD.unit, rights: ["investigate"], levels: reader?.level ? { [WORLD.case_id]: reader.level } : {}, account: reader?.id ?? "" }],
    cases: [
      { id: WORLD.case_id, name: "Harbour watch", created_at: "2026-08-01T09:00:00Z", created_by: "acct-senior", owning_unit: WORLD.unit, domains: [], datasets: [], brief: { priority: "", requirements: [] } },
    ],
  }));
  const one = await oneConduit(conversation.url, cases.url);
  return {
    url: one.url,
    ask: conversation,
    cases,
    stop: async () => {
      await one.stop();
      await conversation.stop();
      await cases.stop();
    },
  };
}

export async function withAsk(assets: Assets, run: (base: string) => Promise<void>): Promise<void> {
  const token = bearer();
  const conduit = await askConduits(token);
  const io = { log: () => undefined, error: () => undefined, exit: () => undefined };
  const running: Running | undefined = await main(
    {
      OSPREY_PAGES_PORT: "0",
      OSPREY_PAGES_SESSION_SECRET: generateSecret(48),
      OSPREY_PAGES_TREE: "govuk",
      OSPREY_PAGES_CONDUIT_URL: conduit.url,
      OSPREY_PAGES_PUBLIC_ORIGIN: "https://osprey.test",
    },
    io,
    {
      store: new MemorySessionStore(),
      host: "127.0.0.1",
      assets,
      identityProvider: {
        async signIn() {
          return { subject: "sub-keyboard", displayName: "Alex Example", accessToken: token, refreshToken: "not-used", idpSessionExpiresAt: Date.now() + 3_600_000 };
        },
      },
    },
  );
  if (!running) throw new Error("the pages server did not start");
  try {
    await run(`http://127.0.0.1:${running.port}`);
  } finally {
    await running.stop();
    await conduit.stop();
  }
}

export async function openAsk(page: Page, base: string): Promise<void> {
  await page.goto(`${base}/session/sign-in`);
  await page.goto(`${base}${ASK_PATH}`);
}
