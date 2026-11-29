/**
 * The pages server started for the GOV.UK tree for the assessment page's keyboard spec (slice AE1; scenario AS19). Its Conduit is
 * `assessmentConduit.ts`, which refuses what the real routes refuse and keeps what a form saves, so a form sent by keyboard is drawn
 * back on the page. The signed-in person is the world's senior reader, an Editor of the case holding `record_assessment`.
 */
import type { Page } from "@playwright/test";

import { assessmentConduit, assessmentWorld } from "./assessmentConduit.js";
import type { Assets } from "./helpServer.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import { main } from "../../server/start.js";
import type { Running } from "../../server/start.js";
import { generateSecret } from "../support/secret.js";
import { bearer } from "../support/studioWorld.js";

const WORLD = assessmentWorld();
export const ASSESSMENT_PATH = `/cases/assessment?case=${WORLD.case_id}`;

/** The server and its fixture; `consult` names the nodes whose export asks the originator's sign-off (slice AE2). */
export async function withAssessment(assets: Assets, run: (base: string) => Promise<void>, options: { consult?: string[] } = {}): Promise<void> {
  const token = bearer();
  const conduit = await assessmentConduit({ readers: [{ token, key: "senior" }], ...options });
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

export async function openAssessment(page: Page, base: string): Promise<void> {
  await page.goto(`${base}/session/sign-in`);
  await page.goto(`${base}${ASSESSMENT_PATH}`);
}
