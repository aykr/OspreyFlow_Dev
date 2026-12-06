/**
 * The pages server started for the GOV.UK tree for the Dossiers page's keyboard spec (FS2). Its Conduit is `dossiersConduit.ts`, which
 * refuses what the real routes refuse and keeps what a form saves, so a form sent by keyboard is drawn back on the page. The signed-in
 * person is the world's Priya Shah, the case's Author, holding `record_assessment` and `work_cases`.
 */
import type { Page } from "@playwright/test";

import { CASE, PEOPLE, dossiersConduit } from "./dossiersConduit.js";
import type { World } from "./dossiersConduit.js";
import type { Assets } from "./helpServer.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import { main } from "../../server/start.js";
import type { Running } from "../../server/start.js";
import { generateSecret } from "../support/secret.js";
import { bearer } from "../support/studioWorld.js";

export const DOSSIERS_PAGE = `/cases/dossiers?case=${CASE}`;

/** `as` is the world's person signed in (Priya Shah by default); `world` the fixture's world (the prototype's by default). */
export async function withDossiers(assets: Assets, run: (base: string) => Promise<void>, as = "priya", world?: World): Promise<void> {
  const token = bearer();
  const conduit = await dossiersConduit([{ token, key: as }], world);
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
          return { subject: "sub-keyboard", displayName: PEOPLE[as]?.name ?? "Priya Shah", accessToken: token, refreshToken: "not-used", idpSessionExpiresAt: Date.now() + 3_600_000 };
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

export async function openDossiers(page: Page, base: string): Promise<void> {
  await page.goto(`${base}/session/sign-in`);
  await page.goto(`${base}${DOSSIERS_PAGE}`);
}
