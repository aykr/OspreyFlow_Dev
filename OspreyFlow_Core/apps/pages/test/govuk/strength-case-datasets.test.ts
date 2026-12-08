/**
 * "Dataset it is in" for the case's own influencers offers only the case's own datasets (B6; the owner's R109: "All dataset level features
 * are for the data engineers"; the adviser's answer of 6 December 2026, 13:05, point 2): an Author adding an influencer to the case is
 * offered the datasets the case reads, never those of the reader's other cases, and with one it is asked nothing. The installation's set
 * (`manage_strength_influencers`) is unchanged: the datasets of the reader's own cases. Through the kit, against the strength routes' own
 * goldens with the case list widened to a second case on another dataset. Synthetic.
 *
 * Which test fails if the invariant is broken (rules 12 and 15):
 *  - another case's dataset offered for this case's own influencer                                     -> SD1
 *  - a choice asked of the Author when the case reads one dataset                                        -> SD1
 *  - the installation's set narrowed to one case                                                         -> SD2
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { JSDOM } from "jsdom";
import { afterEach, describe, expect, it } from "vitest";

import { closeAll, openPage } from "../kit/page.js";
import type { Recording } from "../kit/page.js";

afterEach(closeAll);

const GOLDENS = join(dirname(fileURLToPath(import.meta.url)), "..", "goldens", "strength-routes");
const PAGE = "/connection-strength?case=case-strength";

/** A golden's answers as a recording, the case list widened by a second case of the reader's on another dataset. */
function world(golden: string): Recording {
  const read = JSON.parse(readFileSync(join(GOLDENS, golden), "utf8")) as { answers: { method: string; path: string; status: number; body?: unknown }[] };
  const answers = read.answers.filter((a) => a.method === "GET").map((a) => ({ request: `GET ${a.path}`, status: a.status, body: a.body }));
  // The frame's own reads, which the goldens (a route's answers alone) do not hold.
  answers.push({ request: "GET /v1/handling-scheme", status: 200, body: { name: "synthetic", classification: ["OFFICIAL", "OFFICIAL-SENSITIVE", "SECRET"] } });
  return {
    answers: answers.map((a) =>
      a.request === "GET /v1/investigations"
        ? { ...a, body: [...(a.body as Record<string, unknown>[]), { id: "case-ledger", name: "Ledger review", created_at: "2026-11-03T09:00:00Z", created_by: "analyst-official", dataset_ids: ["ledger-extract"], datasets: ["Ledger extract (synthetic)"] }] }
        : a,
    ),
  };
}

const doc = (html: string): Document => new JSDOM(html).window.document;
const boxes = (html: string): string[] => Array.from(doc(html).querySelectorAll("main input[type=checkbox][name=datasets]")).map((i) => i.getAttribute("value") ?? "");

describe("Dataset it is in, for the case's own influencers (R109)", () => {
  it("SD1: the case's Author is offered the case's own dataset alone, and with one is asked nothing", async () => {
    const page = await openPage(`${PAGE}&add=case&label=Calls&when=dataset`, { recording: world("adder.strength-adder.json") });
    expect(page.status).toBe(200);
    expect(boxes(page.html)).toEqual([]);
    expect(page.html).not.toContain("ledger-extract");
    expect(doc(page.html).querySelector("main input[type=hidden][name=datasets]")?.getAttribute("value")).toBe("harbour-extract");
    expect(page.text).toContain("It applies to this case's dataset, Harbour prison extract (synthetic).");
  });

  it("SD2: the installation's set still offers the datasets of the reader's own cases", async () => {
    const page = await openPage(`${PAGE}&add=set&label=Calls&when=dataset`, { recording: world("propose.set-proposer-3.json") });
    expect(page.status).toBe(200);
    expect(boxes(page.html)).toEqual(["harbour-extract", "ledger-extract"]);
  });
});
