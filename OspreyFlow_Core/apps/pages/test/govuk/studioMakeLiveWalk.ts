/**
 * What the GOV.UK tree's *Make live* walks share (slice IS2b; scenario ML12 and ML13): the person (a holder of the right to edit
 * the domain model, one case, nothing waiting in Needs you), the model the fake Conduit holds, and each step by keyboard alone: a
 * link reached and Enter pressed, a box ticked with Space, the button pressed with Enter. There is no React screen to rebuild: the
 * walk is the page's own.
 */
import { expect } from "@playwright/test";
import type { Page } from "@playwright/test";

import type { FakeConduit, FakeModel, Person } from "../support/fakeConduit.js";
import { CASE_ID, DATASET, caseRow } from "../support/studioWorld.js";
import { openStudio } from "./studioServer.js";
import { focusThenEnter } from "./focusThenEnter.js";

const ME = "alice-1";
export const MODEL = `/studio/model?dataset=${DATASET}`;
export const MAKE_LIVE_PERSON: Partial<Person> = { id: ME, cases: [caseRow({ domains: [] })], proposals: [] };

function version(over: Partial<FakeModel>): FakeModel {
  return {
    dataset_id: DATASET,
    version: 4,
    state: "draft",
    packs: {},
    extensions: [{ name: "SUPPLIES", kind: "link_type", on_type: null, added_in: 4, retired_in: null, pole_class: null, identifiers: [], matching: null, value_type: null, indexed: false }],
    reference_lists: [],
    created_at: "2026-11-28T09:30:00Z",
    created_by: "bob-2",
    made_live_at: null,
    made_live_by: null,
    reverted_from: null,
    revision: "rev-1",
    ...over,
  };
}

/** A draft v4 over live v3, the dataset owned, one pipeline writing the changed link type. */
export function seedLater(conduit: FakeConduit): void {
  conduit.models.set(DATASET, { live: version({ version: 3, state: "live", extensions: [], made_live_by: "sys-1", made_live_at: "2026-11-01T10:00:00Z" }), draft: version({}) });
  conduit.makeLive.owned.add(DATASET);
  conduit.makeLive.impacts.set(DATASET, { pipelines: [{ recipe_id: "r-orders", label: "Supplier orders", writes: ["SUPPLIES"] }] });
}

/** A first draft, v1, with no live model and no owners yet. */
export function seedFirst(conduit: FakeConduit): void {
  conduit.models.set(DATASET, { live: null, draft: version({ version: 1, created_by: ME }) });
}

const makes = (conduit: FakeConduit) => conduit.calls.filter((c) => c.method === "POST" && c.path.endsWith("/model/make-live"));

async function enterOn(page: Page, name: string, role: "link" | "button" = "link"): Promise<void> {
  await focusThenEnter(page, page.getByRole(role, { name, exact: true }));
}

/** From the Model page: "Make this draft live", the impact read, "Make live" pressed, and the banner read. */
export async function makeLiveFromTheModelPage(page: Page, base: string, conduit: FakeConduit): Promise<void> {
  seedLater(conduit);
  await openStudio(page, base, MODEL);
  await enterOn(page, "Make this draft live");
  await expect(page.getByRole("heading", { name: "Make version 4 live" })).toBeVisible();
  await expect(page.getByText("Version 4 becomes live; version 3 becomes a previous version.")).toBeVisible();
  await expect(page.getByRole("rowheader", { name: "Supplier orders" })).toBeVisible();
  await enterOn(page, "Make live", "button");
  await page.waitForURL(`${base}${MODEL}`);
  await expect(page.getByText("Version 4 is live; 1 pipeline needs attention.")).toBeVisible();
  expect(makes(conduit).map((c) => JSON.parse(c.body))).toEqual([{ version: 4 }]);
}

/** A first Make live: the person proposed and ticked, unticked with Space and ticked again, then "Make live" pressed. */
export async function firstMakeLiveWithOwners(page: Page, base: string, conduit: FakeConduit): Promise<void> {
  seedFirst(conduit);
  await openStudio(page, base, MODEL);
  await enterOn(page, "Make this draft live");
  await expect(page.getByText("Version 1 becomes the dataset's first live domain model.")).toBeVisible();
  const me = page.getByLabel(`Me (${ME})`);
  await expect(me).toBeChecked();
  await me.focus();
  await page.keyboard.press("Space");
  await expect(me).not.toBeChecked();
  await enterOn(page, "Make live", "button");
  await expect(page.getByText("Name who answers for this dataset: tick yourself, or give a team.").first()).toBeVisible();
  expect(makes(conduit)).toEqual([]);
  await page.getByLabel(`Me (${ME})`).focus();
  await page.keyboard.press("Space");
  await enterOn(page, "Make live", "button");
  await page.waitForURL(`${base}${MODEL}`);
  await expect(page.getByText("Version 1 is live; no pipeline needs attention.")).toBeVisible();
  expect(makes(conduit).map((c) => JSON.parse(c.body))).toEqual([{ version: 1, owners: { people: [ME] } }]);
}

/** Live v3 over previous v2 and v1, no draft open (slice IS2c1). */
export function seedVersions(conduit: FakeConduit): void {
  conduit.models.set(DATASET, { live: version({ version: 3, state: "live", made_live_by: "bob-2", made_live_at: "2026-11-21T10:00:00Z" }), draft: null });
  conduit.makeLive.previous.set(DATASET, [
    version({ version: 2, state: "previous", packs: { fibo: 1 }, made_live_by: "carol-3", made_live_at: "2026-11-10T10:00:00Z" }),
    version({ version: 1, state: "previous", extensions: [], made_live_by: "sys-1", made_live_at: "2026-11-01T10:00:00Z" }),
  ]);
}

/** From the Model page: "See the version history", its table read, and "Open a draft from version 2" pressed (slice IS2c1). */
export async function openADraftFromAVersion(page: Page, base: string, conduit: FakeConduit): Promise<void> {
  seedVersions(conduit);
  await openStudio(page, base, MODEL);
  await enterOn(page, "See the version history");
  const table = page.getByRole("table", { name: "Versions of the domain model, newest first" });
  await expect(table.getByRole("rowheader")).toHaveText(["Version 3", "Version 2", "Version 1"]);
  await enterOn(page, "Open a draft from version 2", "button");
  await page.waitForURL(`${base}${MODEL}`);
  await expect(page.getByText("A draft was opened from version 2. It goes live as version 4 when made live.")).toBeVisible();
  const reverts = conduit.calls.filter((c) => c.method === "POST" && c.path.endsWith("/model/revert"));
  expect(reverts.map((c) => JSON.parse(c.body))).toEqual([{ version: 2 }]);
}

/** No live model, no lists yet, and one of the dataset's own files in the ingest folder (slice IS2c2). */
export function seedLists(conduit: FakeConduit): void {
  conduit.models.set(DATASET, { live: null, draft: null });
  conduit.lists.files.set(DATASET, [{ name: "depots.csv", source_location: `/ingest/uploaded/${DATASET}/depots.csv`, text: "depot_code,depot_name\nD1,North\n" }]);
}

/** From the Model page's Reference lists panel (batch 1, slice 15), a list added by its name and key column, then given rows from depots.csv (slice IS2c2). */
export async function addAListAndGiveItRows(page: Page, base: string, conduit: FakeConduit): Promise<void> {
  seedLists(conduit);
  await openStudio(page, base, MODEL);
  await enterOn(page, "Reference lists, and adding one from a file");
  await page.getByLabel("Name", { exact: true }).focus();
  await page.keyboard.type("Depots");
  await page.getByLabel("Key column (the column that identifies a row)").focus();
  await page.keyboard.type("depot_code");
  await enterOn(page, "Add a list", "button");
  await expect(page.getByText("Depots was added. Give it rows from one of the dataset's own files.")).toBeVisible();
  const select = page.getByLabel("File for Depots");
  await select.focus();
  await page.keyboard.press("ArrowDown");
  await expect(select).toHaveValue("depots.csv");
  await enterOn(page, "Give Depots its rows", "button");
  await expect(page.getByText("Depots is now version 1")).toBeVisible();
  const made = conduit.calls.filter((c) => c.method === "POST" && /\/reference-lists$/.test(c.path));
  expect(made.map((c) => JSON.parse(c.body))).toEqual([{ name: "Depots", key_column: "depot_code" }]);
}
