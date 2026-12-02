/**
 * Moved here from `test/default/` when the Default tree was deleted (0.7.5 slice D4). ON1 (the Default tree's links asking the
 * workspace to open on Model) went with that tree; the GOV.UK tree has the proposals as a page (`model-proposals.test.ts` MP14). ON2
 * and ON3 stay: `modules/studio-frame.ts` still writes the request where a link asks the workspace for Model (a hand-off for D5).
 *
 * The Model place is reached from the page, round 6 of slice IS5a (the verifier's first finding).
 *
 * The Needs-you reminder says proposed link types wait on the Model tab, and the Model tab is a link. Model is not on the pages
 * yet, so both open the Studio in the workspace, which opens on Pipelines unless it has been asked for Model: it takes that
 * request from the tab's own storage (`osprey.needsYou.opening`, `packages/glass-shared/src/admin/needsYou/openings.ts`), where
 * the React screen's own Needs-you jump writes it. The page cannot write another origin's page's storage with no script, but it
 * is the same origin and the same tab: the enhancement script writes the same request when either link is followed. Scripts
 * off, the link opens the Studio in the workspace (a place not yet built, said in `spec/08`), and the words say so.
 *
 * Which test fails if the invariant is broken (rule 12): ON1 if a link that should ask for Model carries no dataset to ask
 * for; ON2 if following one does not write the request, writes it for the wrong dataset, loses another kind's request, or is
 * made by a link that is not Model's; ON3 if the key or the shape drifts from the shared package's (the workspace would take
 * nothing and open on Pipelines, as it did).
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { afterEach, describe, expect, it, vi } from "vitest";

import { CASE_ID, DATASET, caseRow, person, world } from "../support/studioWorld.js";
import type { World } from "../support/studioWorld.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const PAGES = join(HERE, "..", "..");

const open: World[] = [];
async function make(me?: Parameters<typeof world>[0]): Promise<World> {
  const w = await world(me);
  open.push(w);
  return w;
}
afterEach(async () => {
  vi.unstubAllGlobals();
  vi.resetModules();
  while (open.length > 0) await open.pop()?.stop();
});

const withProposals = (n: number) =>
  person({ proposals: [{ dataset_id: DATASET, dataset_name: "Harbour prison extract (synthetic)", to_decide: n }] });

/** The opening tags of every link in `html` that carries the attribute `data-opens-model`. */
const askingForModel = (html: string): string[] => [...html.matchAll(/<a\b[^>]*\bdata-opens-model="[^"]*"[^>]*>/g)].map((m) => m[0]);

describe("the page asks for Model when a link to it is followed", () => {

  it("ON2: following a link that asks writes the request the workspace reads; another kind's request is kept, an earlier Model request replaced", async () => {
    const store = new Map<string, string>();
    store.set("osprey.needsYou.opening", JSON.stringify([{ kind: "admin", section: "operations" }, { kind: "studio", tab: "model", datasetId: "old" }]));
    const listeners = new Map<string, ((event: unknown) => void)[]>();
    const link = (attrs: Record<string, string>) => ({
      getAttribute: (n: string) => attrs[n] ?? null,
      addEventListener: (type: string, fn: (event: unknown) => void) => listeners.set(type + attrs["id"], [...(listeners.get(type + attrs["id"]) ?? []), fn]),
    });
    const model = link({ id: "m", "data-opens-model": "harbour-extract" });
    vi.stubGlobal("sessionStorage", {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
    });
    vi.stubGlobal("document", {
      querySelectorAll: (selector: string) => (selector.includes("data-opens-model") ? [model] : []),
    });
    await import("../../modules/studio-frame.js");
    expect(listeners.get("clickm")?.length).toBe(1);
    expect(store.get("osprey.needsYou.opening")).toContain("old"); // nothing is written until a link is followed
    for (const fn of listeners.get("clickm") ?? []) fn({});
    expect(JSON.parse(store.get("osprey.needsYou.opening") ?? "null")).toEqual([
      { kind: "admin", section: "operations" },
      { kind: "studio", tab: "model", datasetId: "harbour-extract" },
    ]);
  });

  it("ON2b: a storage that refuses the write does not stop the link being followed", async () => {
    const listeners: ((event: unknown) => void)[] = [];
    vi.stubGlobal("sessionStorage", {
      getItem: () => null,
      setItem: () => {
        throw new Error("storage is off");
      },
      removeItem: () => undefined,
    });
    vi.stubGlobal("document", {
      querySelectorAll: (selector: string) =>
        selector.includes("data-opens-model")
          ? [{ getAttribute: () => "harbour-extract", addEventListener: (_t: string, fn: (event: unknown) => void) => listeners.push(fn) }]
          : [],
    });
    await import("../../modules/studio-frame.js");
    expect(listeners).toHaveLength(1);
    expect(() => listeners.forEach((fn) => fn({ preventDefault: () => expect.unreachable("the link must still be followed") }))).not.toThrow();
  });

  it("ON3: the key and the shape are the shared package's, read from its source, so a change there fails here", () => {
    const shared = readFileSync(join(PAGES, "..", "..", "packages", "glass-shared", "src", "admin", "needsYou", "openings.ts"), "utf8");
    const mine = readFileSync(join(PAGES, "modules", "studio-frame.ts"), "utf8");
    const key = /const KEY = "([^"]+)"/.exec(shared)?.[1];
    expect(key).toBeTruthy();
    expect(mine).toContain(`"${key}"`);
    expect(shared).toMatch(/\{ kind: "studio"; tab: "model"; datasetId: string \}/);
    expect(mine).toMatch(/kind: "studio", tab: "model", datasetId/);
  });
});
