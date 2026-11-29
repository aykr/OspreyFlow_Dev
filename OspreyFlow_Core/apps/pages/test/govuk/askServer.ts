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

/** The page's stops, in its own order: the skip link, the layout's sign-out, the way back to the case, the way back to Home. */
export const ASK_TAB_ORDER = ["a: Skip to main content", ...GLASS_PLACE_STOPS, "button: Sign out", "a: Your account", "a: Back to the case", "a: Back to Home", ...FOOTER_TAB_STOPS];

/** One address over the two fixtures: the conversation's route to one, everything else to the other, headers and body as sent. */
async function oneConduit(conversation: string, rest: string): Promise<{ url: string; stop(): Promise<void> }> {
  const server = createServer((req, res) => {
    const url = req.url ?? "/";
    const target = /\/questions(\?|$)/.test(url) ? conversation : rest;
    const authorization = req.headers["authorization"];
    void fetch(`${target}${url}`, { method: req.method ?? "GET", headers: typeof authorization === "string" ? { Authorization: authorization } : {} }).then(
      async (answer) => {
        res.statusCode = answer.status;
        res.setHeader("Content-Type", answer.headers.get("content-type") ?? "application/json");
        res.end(await answer.text());
      },
      () => req.socket.destroy(),
    );
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, stop: () => new Promise<void>((resolve) => server.close(() => resolve())) };
}

export async function withAsk(assets: Assets, run: (base: string) => Promise<void>): Promise<void> {
  const token = bearer();
  const conversation = await askConduit({ readers: [{ token, key: "senior" }] });
  const cases = await casesConduit({
    readers: [{ token, unit: WORLD.unit, rights: ["investigate"], levels: { [WORLD.case_id]: "editor" } }],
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
