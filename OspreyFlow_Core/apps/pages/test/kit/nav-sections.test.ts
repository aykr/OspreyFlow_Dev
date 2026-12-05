/**
 * The service navigation shows a section to a person who can open at least one page in it, and leads to the first such page (0.7.5
 * group 4; the owner's answer of 5 December 2026, 12:21, point 3). The sections' pages and each page's checks are
 * `server/navSections.json` (held to the Conduit's routes by `OspreyFlow_Build/tests/services/api/test_nav_sections_routes.py`); the
 * places' own entries are `places.json`'s. Which test fails if it is broken (rule 12):
 *  - a reader who can open a page of a section is drawn no link to it (the Figures reader, an alert's reader)      -> NS1
 *  - a reader who can open no page of a section is drawn its link (the queue's read alone; a watch keeper with no gate) -> NS2
 *  - the link leads to a page the reader cannot open, or to one the tree does not serve                          -> NS3
 *  - any reader, any section: the link drawn exactly when one of its pages opens, by the table                     -> NS4
 * Shown red on the code before this change (the gate alone decided Rules and alerts) and against a plant that offers a section for any
 * right of any of its pages, whatever else the page asks (`~/osprey-d246/g4frame/red_ns.sh`).
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { PLACES, placesFor } from "@ospreyflow/glass-shared";

import { placeLinks, servedRoutes } from "../../server/places.js";

const TREE_GOVUK = join(import.meta.dirname, "../../tree-govuk");
const served = servedRoutes(TREE_GOVUK);

interface Page {
  path: string;
  entry?: "place";
  checks?: string[];
}
const TABLE = JSON.parse(readFileSync(join(import.meta.dirname, "../../server/navSections.json"), "utf8")) as { sections: { place: string; pages: Page[] }[] };

/** The table's own reading, written out here from the JSON alone: a page opens when the reader holds each of its checks, `place:rules`
 * being the Rules and alerts gate (`places.json`'s rights and needs); a `place` entry opens when `places.json` offers the place. */
function opens(rights: ReadonlySet<string>, place: string, page: Page): boolean {
  if (page.entry === "place") return placesFor(rights).includes(place as never);
  return (page.checks ?? []).every((check) => (check === "place:rules" ? placesFor(rights).includes("rules") : rights.has(check)));
}
const NAME: Record<string, string> = Object.fromEntries(PLACES.map((p) => [p.id, p.name]));
const linkOf = (rights: Iterable<string>, place: string) => placeLinks(new Set(rights), served, null).find((l) => l.name === NAME[place]);

const RULES = "rules";

describe("the service navigation: a section for whoever can open a page in it (owner, 12:21, point 3)", () => {
  it("NS1: an alert's reader, who can open the queue and an alert, has Rules and alerts, leading to the queue", () => {
    expect(linkOf(["investigate", "read_alert_queue", "triage_alerts"], RULES)?.href).toBe("/alert-queue");
  });

  it("NS1: Reports is the case's, under Analyse networks (owner, 14:55): a Figures reader or a Trends maker with no gate has no Rules and alerts", () => {
    expect(linkOf(["read_alert_queue", "read_reports"], RULES)).toBeUndefined();
    expect(linkOf(["investigate", "run_analysis"], RULES)).toBeUndefined();
    expect(linkOf(["read_alert_queue", "read_reports"], "glass")?.href).toBe("/cases");
    expect(TABLE.sections.find((s) => s.place === RULES)?.pages.map((p) => p.path)).toEqual(["/alert-queue", "/alerts", "/rules", "/watches"]);
  });

  it("NS2: a reader who can open no page of Rules and alerts sees no link to it: the queue's read alone, or a watch keeper with no gate", () => {
    expect(linkOf(["investigate", "read_alert_queue"], RULES)).toBeUndefined();
    expect(linkOf(["keep_watches", "read_alert_queue"], RULES)).toBeUndefined();
    expect(linkOf(["triage_alerts"], RULES)).toBeUndefined();
  });

  it("NS3: each link leads to a page of its section the reader can open and the tree serves", () => {
    for (const rights of [["read_reports"], ["run_analysis"], ["record_assessment"], ["read_data_feeds"], ["author_rules", "read_alert_queue"], ["manage_people"], ["edit_pipelines"]]) {
      for (const link of placeLinks(new Set(rights), served, null)) {
        const section = TABLE.sections.find((s) => NAME[s.place] === link.name);
        const page = section?.pages.find((p) => p.path === link.href);
        expect(page, `${rights.join(",")}: ${link.name} leads to ${link.href}, not a page of its section`).toBeDefined();
        expect(opens(new Set(rights), section?.place ?? "", page as Page), `${rights.join(",")}: ${link.href} does not open`).toBe(true);
        expect(served.has(link.href)).toBe(true);
      }
    }
  });

  it("NS4: for every section and every reader, the link is drawn exactly when one of its served pages opens", () => {
    const every = [...new Set([...PLACES.flatMap((p) => [...p.rights, ...(p.needs ?? [])]), ...TABLE.sections.flatMap((s) => s.pages.flatMap((p) => p.checks ?? []))])].filter((r) => !r.includes(":"));
    const readers: string[][] = [[], ...every.map((r) => [r]), ...every.map((r) => [r, "read_alert_queue"]), ["read_alert_queue", "read_reports"], ["investigate", "read_alert_queue"]];
    for (const rights of readers) {
      for (const section of TABLE.sections) {
        const want = section.pages.some((page) => served.has(page.path) && opens(new Set(rights), section.place, page));
        expect(linkOf(rights, section.place) !== undefined, `[${rights.join(", ")}] and ${section.place}`).toBe(want);
      }
    }
  });
});
