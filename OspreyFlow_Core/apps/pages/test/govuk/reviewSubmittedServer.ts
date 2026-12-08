/**
 * Review submitted data's walks' service (FC11 step 4; `CLAUDE.md` rule 13; scenario RV): the pages service started for the `govuk` tree
 * against the Studio pages' fake Conduit with the queue's three routes in front of it (`reviewSubmittedConduit.ts`, which refuses what the
 * real routes refuse). The reader holds `merge_submitted` and the model rights; the queue holds a new type, two items another person added
 * and verified, and one the reader added. Synthetic throughout (rule 9).
 */
import type { Page } from "@playwright/test";

import { MemorySessionStore } from "../../server/sessionStore.js";
import { main } from "../../server/start.js";
import type { Running } from "../../server/start.js";
import { generateSecret } from "../support/secret.js";
import { ALL_RIGHTS, CASE_ID, DATASET, DATASET_NAME, person } from "../support/studioWorld.js";
import { world } from "../support/studioWorld.js";
import type { Assets } from "./helpServer.js";
import { reviewSubmittedConduit, seedReview } from "./reviewSubmittedConduit.js";
import type { QueueRow } from "./reviewSubmittedConduit.js";

const ME = "acct-walker";

const row = (over: Partial<QueueRow> & Pick<QueueRow, "item_id">): QueueRow => ({
  kind: "node", case_id: CASE_ID, case_name: "Wing review", dataset_id: DATASET, label: "SIM card 8812", type: "SIM card",
  added_by: "acct-priya", added_by_name: "Priya Shah", verified_by: "acct-alex", verified_by_name: "Alex Morgan",
  verified_comment: "Number matches the seizure log.", content: `token-${over.item_id}`, verified_at: "2026-12-07T10:00:00Z", ...over,
});  // prettier-ignore

export const reviewPath = (query = ""): string => `/studio/review-submitted?dataset=${DATASET}${query}`;

/** The service for one walk: `run` is given the address. */
export async function withReview(assets: Assets, run: (base: string) => Promise<void>): Promise<void> {
  const me = person({ id: ME, rights: [...ALL_RIGHTS, "merge_submitted"] });
  seedReview(me, {
    author: true,
    live: 3,
    datasets: { [DATASET]: DATASET_NAME },
    rows: [
      row({ item_id: "w-sim8812" }),
      row({ item_id: "w-sim1930", label: "SIM card 1930", verified_comment: "Official search record.", verified_at: "2026-12-07T10:10:00Z" }),
      row({ item_id: "w-mine", label: "SIM card 4407", added_by: ME, added_by_name: "Walker", verified_at: "2026-12-07T10:15:00Z" }),
      row({ item_id: "w-type", kind: "type_proposal", label: "USED_IN", type: "New type", verified_comment: "Seized SIMs need their own link.", verified_at: "2026-12-07T10:30:00Z" }),
    ],
  });
  const w = await world(me, [], { tree: "govuk", conduit: reviewSubmittedConduit });
  const io = { log: () => undefined, error: () => undefined, exit: () => undefined };
  const running: Running | undefined = await main(
    {
      OSPREY_PAGES_PORT: "0",
      OSPREY_PAGES_SESSION_SECRET: generateSecret(48),
      OSPREY_PAGES_TREE: "govuk",
      OSPREY_PAGES_CONDUIT_URL: w.conduit.url,
      OSPREY_PAGES_PUBLIC_ORIGIN: "https://osprey.test",
    },
    io,
    {
      store: new MemorySessionStore(),
      host: "127.0.0.1",
      assets,
      identityProvider: {
        async signIn() {
          return { subject: "sub-walker", displayName: "Walker", accessToken: me.token, refreshToken: "not-used", idpSessionExpiresAt: Date.now() + 3_600_000 };
        },
      },
    },
  );
  if (!running) throw new Error("the pages server did not start");
  try {
    await run(`http://127.0.0.1:${running.port}`);
  } finally {
    await running.stop();
    await w.stop();
  }
}

export async function openReview(page: Page, base: string, query = ""): Promise<void> {
  await page.goto(`${base}/session/sign-in`);
  await page.goto(`${base}${reviewPath(query)}`);
}
