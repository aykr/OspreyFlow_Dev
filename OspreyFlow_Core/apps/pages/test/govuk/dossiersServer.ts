/**
 * The pages server started for the GOV.UK tree for the Dossiers page's keyboard spec (FS2). Its Conduit is `dossiersConduit.ts`, which
 * refuses what the real routes refuse and keeps what a form saves, so a form sent by keyboard is drawn back on the page. The signed-in
 * person is the world's Priya Shah, the case's Author, holding `record_assessment` and `work_cases`. `withReportCanvas` is the same server
 * over the report canvas's Conduit.
 */
import type { Page } from "@playwright/test";

import { CASE, PEOPLE, dossiersConduit } from "./dossiersConduit.js";
import type { Call, World } from "./dossiersConduit.js";
import type { Assets } from "./helpServer.js";
import { noReportPublished, publishedConduit } from "./publishedConduit.js";
import { reportCanvasConduit } from "./reportCanvasConduit.js";
import type { CanvasWorld } from "./reportCanvasConduit.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import { main } from "../../server/start.js";
import type { Running } from "../../server/start.js";
import { generateSecret } from "../support/secret.js";
import { bearer } from "../support/studioWorld.js";

export const DOSSIERS_PAGE = `/cases/dossiers?case=${CASE}`;

/** `as` is the world's person signed in (Priya Shah by default); `world` the fixture's world (the prototype's by default). */
export async function withDossiers(assets: Assets, run: (base: string, calls: Call[]) => Promise<void>, as = "priya", world?: World): Promise<void> {
  const token = bearer();
  await withPages(assets, await dossiersConduit([{ token, key: as }], world), token, as, run);
}

/** The same server for Reports › Published, over `publishedConduit.ts`: the dossiers' and the canvas's doubles behind one address,
 * since Published lists reports beside dossiers (Amendment 7 decision 5). `canvas` has nothing published unless a walk says so. */
export async function withPublished(
  assets: Assets, run: (base: string) => Promise<void>, as: string, world?: World, canvas: CanvasWorld = noReportPublished(),
): Promise<void> {
  const token = bearer();
  await withPages(assets, await publishedConduit([{ token, key: as }], world, canvas), token, as, run);
}

export const REPORT_CANVAS_PAGE = `/reports/canvas?case=${CASE}`;

/**
 * The same server over `reportCanvasConduit.ts` (FS6; R99, R100), for the report canvas's keyboard and scripts-off specs (rule 13). Its
 * Conduit refuses what the real `…/canvas-reports` routes refuse and computes each reader's own figures; `as` is Alex Morgan, an Editor
 * holding `investigate` and `record_assessment`, by default.
 */
export async function withReportCanvas(assets: Assets, run: (base: string) => Promise<void>, as = "alex", world?: CanvasWorld): Promise<void> {
  const token = bearer();
  await withPages(assets, await reportCanvasConduit([{ token, key: as }], world), token, as, run);
}

async function withPages(assets: Assets, conduit: { url: string; calls?: Call[]; stop(): Promise<void> }, token: string, as: string, run: (base: string, calls: Call[]) => Promise<void>): Promise<void> {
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
    await run(`http://127.0.0.1:${running.port}`, conduit.calls ?? []);
  } finally {
    await running.stop();
    await conduit.stop();
  }
}

export async function openDossiers(page: Page, base: string): Promise<void> {
  await page.goto(`${base}/session/sign-in`);
  await page.goto(`${base}${DOSSIERS_PAGE}`);
}
