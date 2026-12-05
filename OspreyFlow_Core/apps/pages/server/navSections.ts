/**
 * The service navigation's sections: a section is shown to a person who can open at least one page in it, and its link leads to the
 * first such page the tree serves (0.7.5 group 4; the owner's answer of 5 December 2026, 12:21, point 3).
 *
 * The table is `navSections.json`, beside this file (copied there by `apps/pages/scripts/build.mjs`): each section's pages, each with the checks its
 * first screen's Conduit read declares, held to the routes by `OspreyFlow_Build/tests/services/api/test_nav_sections_routes.py`. A
 * check is a right, or `place:rules`, the Rules and alerts gate (`places.json`'s rights and needs, as `placesFor` reads them). A `place`
 * entry is the place's own entry as `places.json` records it.
 *
 * **Presentation only, never a gate** (ADR-145 decision 3's rule kept): each page's own read decides, and the Conduit refuses whatever
 * it refuses. A link drawn here to a page the person cannot open would be a link to a refusal; a page they can open with no link to its
 * section would be a page they cannot find. `test/kit/nav-sections.test.ts` holds both.
 */
import { readFileSync } from "node:fs";

import { PLACE_NAME, placesFor } from "@ospreyflow/glass-shared";
import type { PlaceId } from "@ospreyflow/glass-shared";

interface SectionPage {
  path: string;
  entry?: "place";
  checks?: readonly string[];
}

interface Section {
  place: PlaceId;
  pages: readonly SectionPage[];
}

const TABLE = JSON.parse(readFileSync(new URL("./navSections.json", import.meta.url), "utf8")) as { sections: Section[] };

/** The sections in the places' own order (`places.json`, as `PLACE_NAME` holds it; the build's stub of the shared package declares that). */
const SECTIONS: readonly Section[] = (Object.keys(PLACE_NAME) as PlaceId[]).map((id) => TABLE.sections.find((s) => s.place === id)).filter((s): s is Section => s !== undefined);

function opens(rights: ReadonlySet<string>, offered: readonly PlaceId[], section: Section, page: SectionPage): boolean {
  if (page.entry === "place") return offered.includes(section.place);
  return (page.checks ?? []).every((check) => (check.startsWith("place:") ? offered.includes(check.slice("place:".length) as PlaceId) : rights.has(check)));
}

/** Whether the person can open the section's page at `path` (its pathname): `undefined` when the table lists no such page. */
export function pageOpens(rights: ReadonlySet<string>, path: string): boolean | undefined {
  const offered = placesFor(rights);
  for (const section of SECTIONS) {
    const page = section.pages.find((p) => p.path === path);
    if (page !== undefined) return opens(rights, offered, section, page);
  }
  return undefined;
}

interface TreeLike {
  groups: { heading: string; items: { href: string | null; current: boolean }[] }[];
}

/** A section's side tree with only the leaves whose pages the person can open (the frame answers review, should-fix 2): the current leaf
 * always; a leaf with no address, or one the table lists no page for, as it was; a group left with no leaf left out. */
export function treeFor<T extends TreeLike>(tree: T, rights: ReadonlySet<string>): T {
  const keep = (item: { href: string | null; current: boolean }): boolean =>
    item.current || item.href === null || pageOpens(rights, new URL(item.href, "http://pages").pathname) !== false;
  return { ...tree, groups: tree.groups.map((g) => ({ ...g, items: g.items.filter(keep) })).filter((g) => g.items.length > 0) };
}

/** Each section the person can open a page of, with the first such page the tree serves, in the places' order. */
export function sectionsFor(rights: ReadonlySet<string>, served: ReadonlySet<string>): { place: PlaceId; href: string }[] {
  const offered = placesFor(rights);
  return SECTIONS.flatMap((section) => {
    const page = section.pages.find((p) => served.has(p.path) && opens(rights, offered, section, p));
    return page === undefined ? [] : [{ place: section.place, href: page.path }];
  });
}
