/**
 * What the GOV.UK tree's Pipelines Playwright cases share (slice IS4a): the pages service started for the `govuk` tree with the Studio's
 * fake Conduit (`../support/fakeConduit.ts`, which refuses what the real routes refuse), signing in as one person who holds one case
 * with two pipelines, on a free port, with the real assets built to a scratch folder and the in-memory store. The front proxy's word
 * that the request came over TLS and the tab order read off the page are `helpServer.ts`'s. Synthetic throughout (rule 9).
 */
import { MemorySessionStore } from "../../server/sessionStore.js";
import { main } from "../../server/start.js";
import type { Running } from "../../server/start.js";
import { fakeConduit } from "../support/fakeConduit.js";
import type { Person } from "../support/fakeConduit.js";
import { generateSecret } from "../support/secret.js";
import type { Assets, Govuk } from "./helpServer.js";

export const CASE = "case-harbour";
export const DATASET = "harbour-extract";
export const DATASET_NAME = "Harbour prison extract (synthetic)";

const node = (id: string, kind: string, label: string) => ({ id, kind, label, config: {} });
const edge = (source: string, target: string) => ({ source, target });
const GRAPH = {
  nodes: [node("a", "source", "Gate log"), node("b", "source", "Officer list"), node("j", "join", "Visits with officers"), node("l", "load", "Load")],
  edges: [edge("a", "j"), edge("b", "j"), edge("j", "l")],
};

export async function startPipelinesService(assets: Assets): Promise<Govuk> {
  const token = `eyJ${generateSecret(24)}.${generateSecret(40)}.${generateSecret(43)}`;
  const me: Person = {
    token,
    rights: ["edit_pipelines"],
    cases: [
      { id: CASE, name: "Wing review", level: "author", created_at: "2026-11-01T09:00:00Z", created_by: "analyst-1", domains: [], datasets: [DATASET_NAME], dataset_ids: [DATASET] },
    ],
    // Every required field of `StudioRecipeDraft`, as the real read sends it: since slice IS4b a step's drawer reads the pipeline
    // as a whole, and says one missing a field could not be read.
    pipelines: [
      {
        recipe_id: "r1",
        version: 3,
        status: "published",
        label: "Visits",
        dataset_id: "harbour-extract",
        owning_unit: "unit-1",
        created_by: "analyst-1",
        created_at: "2026-11-02T10:00:00Z",
        ready_for_profile: true,
        pipeline: GRAPH,
      },
    ],
  };
  const conduit = await fakeConduit([me]);
  const said: string[] = [];
  const io = { log: () => undefined, error: (message: string) => void said.push(message), exit: () => undefined };
  const running: Running | undefined = await main(
    {
      OSPREY_PAGES_PORT: "0",
      OSPREY_PAGES_SESSION_SECRET: generateSecret(48),
      OSPREY_PAGES_TREE: "govuk",
      OSPREY_PAGES_CONDUIT_URL: conduit.url,
      OSPREY_PAGES_PUBLIC_ORIGIN: "https://pages.example.org",
    },
    io,
    {
      store: new MemorySessionStore(),
      host: "127.0.0.1",
      assets,
      identityProvider: {
        async signIn() {
          return { subject: "sub-pipelines-keyboard", displayName: "Alex Example", accessToken: token, refreshToken: "not-used", idpSessionExpiresAt: Date.now() + 3_600_000 };
        },
      },
    },
  );
  if (!running) throw new Error(`the pages server did not start: ${said.join(" ")}`);
  return {
    base: `http://127.0.0.1:${running.port}`,
    stop: async () => {
      await running.stop();
      await conduit.stop();
    },
  };
}
