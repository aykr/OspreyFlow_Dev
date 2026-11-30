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
import { casesConduit } from "./casesConduit.js";
import type { Assets } from "./helpServer.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import { main } from "../../server/start.js";
import type { Running } from "../../server/start.js";
import { generateSecret } from "../support/secret.js";
import { FOOTER_TAB_STOPS } from "../support/footerStops.js";
import { GLASS_PLACE_STOPS } from "../support/frameRead.js";
import { bearer } from "../support/studioWorld.js";

const WORLD = askWorld();
export const CASE_PATH = `/cases?case=${WORLD.case_id}`;
export const ASK_PATH = `/cases/ask?case=${WORLD.case_id}`;

/** The page's stops for the senior reader, an Editor who may ask (slice GA1b), in its own order: the skip link, the frame's place
 * link, the layout's sign-out and the account link, the question's field and its two buttons, the way back to the case, the way back
 * to Home, then the footer's. */
// The world's one pending proposal carries its two review buttons (slice GA1c), before the question's form.
export const ASK_TAB_ORDER = ["a: Skip to main content", ...GLASS_PLACE_STOPS, "button: Sign out", "a: Your account", "button: Accept as inferred Person · MERCER, Dana · 82%", "button: Reject Person · MERCER, Dana · 82%", "textarea: ", "button: Check what will be read", "button: Ask", "a: Back to the case", "a: Back to Home", ...FOOTER_TAB_STOPS];

/** Slice GA1d: the senior's own private saved view, its page, and its stops: its one pending proposal's two review buttons, then the
 * question's form, then the ways back. */
export const VIEW_NAME = "Berth four watch";
export const VIEW_PATH = `/cases/ask?case=${WORLD.case_id}&view=v-berths`;
export const VIEW_TAB_ORDER = ["a: Skip to main content", ...GLASS_PLACE_STOPS, "button: Sign out", "a: Your account", "button: Accept as inferred Person · HOLT, Robin · 64%", "button: Reject Person · HOLT, Robin · 64%", "textarea: ", "button: Check what will be read", "button: Ask", "a: Back to the case", "a: Back to Home", ...FOOTER_TAB_STOPS];
export const ASK_ABOUT = `Ask about this view ${VIEW_NAME}`;

/** A question asked in the specs (synthetic), and what the fixture's will-read says of it (slice GA1b). */
export const ASKED = "Who rented the unit in March?";
export const WILL_READ = "Will read: 2 matches found in the case: 1 document whole and 1 other record";

/** One address over the two fixtures: the conversation's routes (reading and asking) and the person's rights to one, everything else to
 * the other, with the method, the bearer, the body and its type as sent. */
async function oneConduit(conversation: string, rest: string): Promise<{ url: string; stop(): Promise<void> }> {
  const server = createServer((req, res) => {
    const url = req.url ?? "/";
    // The conversation, asking, will-read and a proposal's review (slice GA1c) are the ask fixture's, and so are the rights; and so is
    // the list of the case's saved views (slice GA1d), so that the case's page lists the views whose conversations the ask fixture holds.
    const views = req.method === "GET" && /^\/v1\/investigations\/[^/?]+\/views(\?|$)/.test(url);
    const target = views || /\/questions(\/will-read|\/candidates\/[^/?]+\/(accept|reject))?(\?|$)|^\/v1\/me\/rights(\?|$)/.test(url) ? conversation : rest;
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

export async function withAsk(assets: Assets, run: (base: string) => Promise<void>): Promise<void> {
  const token = bearer();
  const conversation = await askConduit({ readers: [{ token, key: "senior" }] });
  const cases = await casesConduit({
    // The senior's own account, so that the case's page offers share and delete on their own saved views (slice GA1d).
    readers: [{ token, unit: WORLD.unit, rights: ["investigate"], levels: { [WORLD.case_id]: "editor" }, account: WORLD.readers["senior"]?.id ?? "" }],
    cases: [
      { id: WORLD.case_id, name: "Harbour watch", created_at: "2026-08-01T09:00:00Z", created_by: "acct-senior", owning_unit: WORLD.unit, domains: [], datasets: [], brief: { priority: "", requirements: [] } },
    ],
  });
  const conduit = await oneConduit(conversation.url, cases.url);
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
    await conversation.stop();
    await cases.stop();
  }
}

export async function openAsk(page: Page, base: string): Promise<void> {
  await page.goto(`${base}/session/sign-in`);
  await page.goto(`${base}${ASK_PATH}`);
}
