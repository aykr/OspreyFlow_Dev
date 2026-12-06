/**
 * The pages server started for the GOV.UK tree against the Studio pages' fake Conduit (`test/support/fakeConduit.ts`, the one the
 * vitest cases use, which refuses what the real one refuses), for the GOV.UK Studio frame's keyboard and scripts-off walks (slice
 * GS0; scenario SF2, SF6, SF8 and SF5). The signed-in person has two synthetic cases, each loading into its own dataset, and two
 * proposed link types waiting in the first, so the reminder is drawn. Synthetic throughout (rule 9).
 */
import { FOOTER_TAB_STOPS } from "../support/footerStops.js";
import type { Page } from "@playwright/test";

import { MemorySessionStore } from "../../server/sessionStore.js";
import { main } from "../../server/start.js";
import type { Running } from "../../server/start.js";
import { fakeConduit } from "../support/fakeConduit.js";
import type { FakeConduit, Person } from "../support/fakeConduit.js";
import { generateSecret } from "../support/secret.js";
import { CASE_ID, DATASET, DATASET_NAME, caseRow, person } from "../support/studioWorld.js";
import type { Assets } from "./helpServer.js";

export const OTHER_CASE = "case-other";
export const OTHER_DATASET_NAME = "Second dataset (synthetic)";

/** The frame's stops, in the page's own order: the skip link, the sign-out, the switch, the help, the reminder, the five places. */
export const FRAME_TAB_ORDER = [
  "a: Skip to main content",
  "a: Home",
  // The frame (FRM1): the reader's place, the Ingest Studio (HM2), and the account link (SI1); the footer last.
  "a: Load data",
  // The frame's search of your cases, in the service navigation row before the account (FE1, R96): `helpServer.ts`'s `tabOrder` names
  // a field by its aria-label or text, so none.
  "input: ", "button: Search",
  "a: Your account", "button: Sign out",
  // Two datasets: the switch's radios (batch 1, slice 14; REQ-006), one stop at the chosen one (named by its text, which an input
  // has none of: its label is proved by `studio-frame.test.ts` SF2), and its grey button.
  "input: ",
  "button: Switch dataset",
  "summary: Roles, teams and Authors",
  "a: 2 proposed link types wait for you on the Model tab.",
  "a: 1 Model · 2 proposed",
  "a: 2 Sources",
  "a: 3 Pipelines",
  "a: 4 Runs",
  "a: 5 Releases",
  ...FOOTER_TAB_STOPS,
];

/**
 * The service for the GOV.UK tree against the fake Conduit, for one walk: `run` is given the address and the fake (to read what it
 * was asked). `over` changes the signed-in person (a Releases walk wants no reminder, or a draft of its own open).
 */
export async function withStudio(
  assets: Assets,
  run: (base: string, conduit: FakeConduit) => Promise<void>,
  over: Partial<Person> = {},
): Promise<void> {
  const me = person({
    cases: [caseRow(), caseRow({ id: OTHER_CASE, name: "Other work", datasets: [OTHER_DATASET_NAME], dataset_ids: ["second-ds"] })],
    proposals: [{ dataset_id: DATASET, dataset_name: DATASET_NAME, to_decide: 2 }],
    roles: ["data_engineer"],
    ...over,
  });
  const conduit = await fakeConduit([me]);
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
          return { subject: "sub-keyboard", displayName: "Alex Example", accessToken: me.token, refreshToken: "not-used", idpSessionExpiresAt: Date.now() + 3_600_000 };
        },
      },
    },
  );
  if (!running) throw new Error("the pages server did not start");
  try {
    await run(`http://127.0.0.1:${running.port}`, conduit);
  } finally {
    await running.stop();
    await conduit.stop();
  }
}

export async function openStudio(page: Page, base: string, path = `/studio?case=${CASE_ID}`): Promise<void> {
  await page.goto(`${base}/session/sign-in`);
  await page.goto(`${base}${path}`);
}

export { CASE_ID };
