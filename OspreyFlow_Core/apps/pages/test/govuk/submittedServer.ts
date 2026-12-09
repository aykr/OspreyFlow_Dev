/**
 * The Submitted data tab's walks' service (FC11 step 3b; `CLAUDE.md` rule 13): the pages service started for the `govuk` tree against the
 * tab's own fixture Conduit (`submittedConduit.ts`, which refuses what the real routes refuse). The reader is an Editor of the case holding
 * `verify_submitted`; the case holds another analyst's Added item, the reader's own, and a verified one.
 */
import type { Page } from "@playwright/test";

import type { Assets } from "./helpServer.js";
import { submittedConduit } from "./submittedConduit.js";
import type { SubmittedRow } from "./submittedConduit.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import { main } from "../../server/start.js";
import type { Running } from "../../server/start.js";
import { generateSecret } from "../support/secret.js";
import { bearer } from "../support/studioWorld.js";

const UNIT = "walk-unit";
export const CASE_ID = "w-quay";
const ME = "acct-walker";

const row = (over: Partial<SubmittedRow> & Pick<SubmittedRow, "item_id">): SubmittedRow => ({
  kind: "node", state: "added", label: "SIM card 1930", type: "SIM card", added_by: "acct-alex", added_by_name: "Alex Morgan",
  added_at: "2026-12-07T09:52:00Z", content: `token-${over.item_id}`, ...over,
});  // prettier-ignore

export async function withSubmitted(assets: Assets, run: (base: string) => Promise<void>): Promise<void> {
  const token = bearer();
  const conduit = await submittedConduit({
    readers: [{ token, account: ME, unit: UNIT, rights: ["investigate", "submit_data", "verify_submitted"], levels: { [CASE_ID]: "editor" }, clearance: 0 }],
    cases: [{
      id: CASE_ID, name: "Quay watch", owning_unit: UNIT,
      rows: [
        row({ item_id: "w-alex" }),
        row({ item_id: "w-mine", label: "SIM card 4407", added_by: ME, added_by_name: "Walker" }),
        row({ item_id: "w-done", label: "Visit log 21 March", type: "Document", state: "verified", verified_by: "acct-alex",
              verified_by_name: "Alex Morgan", verified_comment: "Matches visit bookings." }),
      ],
    }],
  });  // prettier-ignore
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
          return { subject: "sub-walker", displayName: "Walker", accessToken: token, refreshToken: "not-used", idpSessionExpiresAt: Date.now() + 3_600_000 };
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

export const submittedPath = (query = ""): string => `/cases/submitted?case=${CASE_ID}${query}`;

export async function openSubmitted(page: Page, base: string, query = ""): Promise<void> {
  await page.goto(`${base}/session/sign-in`);
  await page.goto(`${base}${submittedPath(query)}`);
}

