/**
 * Admin › Datasets: the cases linked to a dataset, a removed case's layer run dry, and its delete, on the GOV.UK tree (slice AD3j; ADR-143
 * Amendment 2 decisions 1 and 2, Amendment 5; scenario DS, rows DS22 to DS32). The dataset's page lists every case reading it with its
 * layer as counts, never its contents; a removed case read directly offers its dry runs as plain forms; a delete dry run's own answer is
 * the confirmation, with the one *Delete {case}'s layer now*. The fixture Conduit (`adminDatasetsConduit.ts`) refuses as the three
 * routes do, in their order (rule 15).
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - the cases drawn, or asked, for a person the Conduit refuses the list                        -> DS22 (access control, the cases' read)
 *  - another unit's dataset's cases or dry run drawn, or its refusal drawn as anything but words -> DS23 (access control, the unit)
 *  - a case id shown, or a dry run offered on an open case or one read through a composite       -> DS24
 *  - a delete dry run answered by a 303 that loses its result, or sent with a body               -> DS25
 *  - a merge offered from a merge dry run                                                        -> DS26
 *  - the delete sent by the dry run's press, or its words left out                               -> DS27
 *  - the delete sent without its dry run's confirm, or the Conduit's refusal for it unsaid (AD3j)  -> DS25, DS27, DS33
 *  - `case_open` or `not_an_author` drawn as their codes                                         -> DS28
 *  - `case_not_linked` or `no_layer` drawn as anything but the 404 page                          -> DS29
 *  - a dry run or delete by a person without the right drawn as anything but the 404 page        -> DS30 (access control, the writes)
 *  - a post outside the anti-forgery check                                                       -> DS31
 *  - a control needing a script                                                                  -> DS32
 */
import type { Express } from "express";
import { afterEach, describe, expect, it } from "vitest";

import type * as Real from "@ospreyflow/glass-shared";
import { createApp } from "../../server/app.js";
import { PAGES } from "../../server/pageList.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import type * as Stub from "../../server/types/glassShared.js";
import { ADMIN_DATASETS_WORDS as W } from "../../server/views/adminDatasetsWords.js";
import { testClock } from "../support/clock.js";
import { FRAME_READS } from "../support/frameRead.js";
import { cookieFrom, csrfFromPage, request } from "../support/http.js";
import { generateSecret } from "../support/secret.js";
import { bearer, providerFor, textOf } from "../support/studioWorld.js";
import { rightRefusalProblems } from "../batch5/support/refusal.js";
import { bannerWords, buttonsIn, errorSummaryOf, tablesIn } from "../batch5/support/read.js";
import { ADMINISTER_SYSTEM, LAYER_DELETED_WORDS, datasetsConduit } from "./adminDatasetsConduit.js";
import type { DatasetWorld, DatasetsConduit, DatasetsConduitOptions } from "./adminDatasetsConduit.js";

// The compiled service is checked against `server/types/glassShared.d.ts`; this holds the new declarations to the package's own types.
type Conforms<R, S> = R extends S ? true : never;
export const STUB_CONFORMS_TO_THE_PACKAGE: [Conforms<typeof Real.sizeWords, typeof Stub.sizeWords>, Conforms<typeof Real.doneWhere, typeof Stub.doneWhere>] = [true, true];

const DATASETS = "/admin?section=datasets";
const SUPPLIERS = `${DATASETS}&dataset=ds-suppliers`;
const NOWHERE = "/nothing-is-served-here";

const conduits: DatasetsConduit[] = [];
afterEach(async () => {
  while (conduits.length > 0) await conduits.pop()?.stop();
});

const WORLD: DatasetWorld[] = [
  {
    id: "ds-suppliers", name: "Suppliers", owning_unit: "North unit", kind: "source",
    authors: [{ id: "acct-admin", name: "Alex Example" }, { id: "acct-ash", name: "Ash Example", approves: true }],
    cases: [
      { id: "c-home", name: "Supplier records", state: "open", home_case: true, items: 10, links: 4, size_bytes: 2048 },
      { id: "c-gone", name: "Old orders review", state: "removed", items: 5, links: 2, size_bytes: 700 },
      { id: "c-via", name: "Joined review", state: "removed", through: "Joined orders", items: 3, links: 1, size_bytes: 3 * 1024 * 1024 },
      { id: "c-bare", name: "Empty review", state: "removed", items: 0, links: 0, size_bytes: 0, no_layer: true },
    ],
  },
  // The reader is none of its Authors, so its merge is refused (403 `not_an_author`).
  { id: "ds-orders", name: "Orders", owning_unit: "North unit", kind: "drawn", authors: [{ id: "acct-ash", name: "Ash Example" }], cases: [{ id: "c-old", name: "Delivery checks", state: "removed", items: 1, links: 0, size_bytes: 100 }] },
  { id: "ds-joined", name: "Joined orders", owning_unit: "North unit", kind: "composite", authors: [{ id: "acct-admin", name: "Alex Example" }], cases: [{ id: "c-comp", name: "Joined desk", state: "removed", items: 2, links: 1, size_bytes: 300 }] },
  { id: "ds-deliveries", name: "Deliveries", owning_unit: "South unit", kind: "source", authors: [{ id: "acct-cy", name: "Cy Other" }], cases: [{ id: "c-south", name: "South review", state: "removed", items: 9, links: 9, size_bytes: 900 }] },
];

interface World {
  app: Express;
  conduit: DatasetsConduit;
  cookie: string;
  csrf: string;
}

async function world(options: Partial<Omit<DatasetsConduitOptions, "readers" | "datasets">> & { rights?: string[] } = {}): Promise<World> {
  const token = bearer();
  const { rights, ...rest } = options;
  const conduit = await datasetsConduit({ readers: [{ token, id: "acct-admin", rights: rights ?? [ADMINISTER_SYSTEM], unit: "North unit" }], datasets: WORLD, ...rest });
  conduits.push(conduit);
  const app = createApp({
    store: new MemorySessionStore({ clock: testClock() }),
    identityProvider: providerFor(token),
    sessionSecret: generateSecret(48),
    pages: PAGES,
    tree: "govuk",
    forward: { conduitUrl: conduit.url, bodyMaxBytes: 4096, uploadMaxBytes: 1024, upstreamTimeoutSeconds: 2 },
  });
  const cookie = cookieFrom(await request(app).get("/session/sign-in"));
  const home = await request(app).get("/").set("Cookie", cookie);
  conduit.calls.splice(0);
  return { app, conduit, cookie, csrf: csrfFromPage(home.text) };
}

const getAs = (w: World, path: string) => request(w.app).get(path).set("Cookie", w.cookie);
const post = (w: World, fields: Record<string, string>) => request(w.app).post(DATASETS).set("Cookie", w.cookie).type("form").send({ _csrf: w.csrf, ...fields });
const asked = (c: DatasetsConduit): string[] => c.calls.map((call) => `${call.method} ${call.url}`);
const writes = (c: DatasetsConduit): string[] => c.calls.filter((call) => call.method !== "GET").map((call) => `${call.method} ${call.url} ${call.body ?? ""}`.trim());
const strip = (html: string): string => html.replace(/<!--[\s\S]*?-->/g, "");
const mainOf = (html: string): string => /<main\b[^>]*>([\s\S]*?)<\/main>/.exec(strip(html))?.[1] ?? "";
const steady = (html: string): string => html.replace(/nonce="[^"]*"/g, 'nonce="N"').replace(/(name="csrf-token" content=|name="_csrf" value=)"[^"]*"/g, '$1"T"');
async function isNotFound(w: World, res: { status: number; text: string }): Promise<boolean> {
  const nowhere = await getAs(w, NOWHERE);
  return res.status === 404 && steady(res.text) === steady(nowhere.text);
}
/** The linked cases' table: each row's cells as text, the last cell its buttons' and notes' words. */
const casesOf = (html: string): string[][] => {
  // 0.7.5 batch 5: read as facts from the pack's markup (`test/batch5/support/read.ts`).
  return (tablesIn(html).find((t) => t.caption.startsWith("Cases linked to "))?.rows ?? []).map((r) =>
    r,
  );
};
/** The confirm a delete dry run's page carries on its Delete now form. */
const confirmIn = (html: string): string => /<input type="hidden" name="confirm" value="([^"]*)">/.exec(mainOf(html))?.[1] ?? "";
const dry = (w: World, dataset: string, kase: string, which: "merge" | "delete") => post(w, { action: "dry-run", dataset, case: kase, which });
const DRY_PATH = (dataset: string, kase: string, which: string): string => `/v1/admin/datasets/${dataset}/cases/${kase}/${which}/dry-run`;

describe("Admin › Datasets: the linked cases (the govuk tree)", () => {
  // 0.7.5 batch 5 (slice A11; REQ-044): a refusal for want of a right now names the right (rightRefusalProblems); "the 404 page" in this
  // title stays true only for an item the person may not see, a write the section has not, or a refusal that is not the right's.
  it("DS22: access control, the cases' read: for a person the Conduit refuses the list, the dataset's page is the 404 page and the cases are never asked; a holder's page reads them after the Authors", async () => {
    const w = await world({ rights: ["manage_people"] });
    expect(rightRefusalProblems(await getAs(w, SUPPLIERS), "administer_system")).toEqual([]);
    expect(asked(w.conduit)).toEqual(["GET /v1/admin/datasets"]);
    const holder = await world();
    await getAs(holder, SUPPLIERS);
    expect(asked(holder.conduit)).toEqual(["GET /v1/admin/datasets", "GET /v1/admin/datasets/ds-suppliers/authors", "GET /v1/admin/datasets/ds-suppliers/cases", "GET /v1/me/rights", ...FRAME_READS]);
    // Cases that cannot be read are said, never left out (rule 2).
    const failing = await world({ cases_fail: true });
    expect(textOf(mainOf((await getAs(failing, SUPPLIERS)).text))).toContain(W.casesUnread);
  });

  it("DS23: access control, the unit: another unit's dataset's page reads no case; a dry run or a delete for it is its refusal in words, and nothing is sent", async () => {
    const w = await world();
    const page = await getAs(w, `${DATASETS}&dataset=ds-deliveries`);
    expect(page.status).toBe(403);
    expect(textOf(mainOf(page.text))).not.toContain("South review");
    expect(asked(w.conduit)).not.toContain("GET /v1/admin/datasets/ds-deliveries/cases");
    w.conduit.calls.splice(0);
    for (const res of [await dry(w, "ds-deliveries", "c-south", "delete"), await post(w, { action: "delete-layer", dataset: "ds-deliveries", case: "c-south" })]) {
      expect(res.status).toBe(403);
      expect(textOf(mainOf(res.text))).toContain(`${W.otherUnit("Deliveries", "South unit")} ${W.nothingChanged}`);
      expect(res.text).not.toContain("dataset_not_found");
    }
    expect(writes(w.conduit)).toEqual([]);
    expect(w.conduit.datasets.find((d) => d.id === "ds-deliveries")?.cases?.[0]?.items).toBe(9);
  });

  it("DS24: the table: every case reading the dataset, its state, the home case and a composite's case said in words, its layer as counts and size; no case id; dry runs only on a removed case read directly", async () => {
    const w = await world();
    const res = await getAs(w, SUPPLIERS);
    expect(casesOf(res.text)).toEqual([
      ["Supplier records Home case", "Open", "10", "4", "2.0 kB", ""],
      ["Old orders review", "Removed", "5", "2", "700 bytes", "Merge Old orders review into the dataset (dry run) Delete Old orders review's layer (dry run)"],
      ["Joined review Through Joined orders", "Removed", "3", "1", "3.0 MB", "Read through Joined orders: deleted there, never merged"],
      ["Empty review", "Removed", "0", "0", "0 bytes", "Merge Empty review into the dataset (dry run) Delete Empty review's layer (dry run)"],
    ]);
    for (const id of ["c-home", "c-gone", "c-via", "c-bare"]) expect(textOf(mainOf(res.text)), id).not.toContain(id);
    expect(mainOf(res.text)).toMatch(/<strong class="govuk-tag[^"]*">\s*Removed\s*<\/strong>/);
    expect(textOf(mainOf(res.text))).toContain(W.dryNote);
    expect(textOf(mainOf(res.text))).toContain(W.casesSays);
    // No case: React's words.
    const none = await world();
    none.conduit.datasets.find((d) => d.id === "ds-suppliers")!.cases = [];
    expect(textOf(mainOf((await getAs(none, SUPPLIERS)).text))).toContain(W.noCases);
  });

  it("DS25: a delete dry run is one POST with no body, answered by its result page (a 200): the route's own words, where it is done, and the one Delete … now", async () => {
    const w = await world();
    const res = await dry(w, "ds-suppliers", "c-gone", "delete");
    expect(res.status).toBe(200);
    expect(writes(w.conduit)).toEqual([`POST ${DRY_PATH("ds-suppliers", "c-gone", "delete")}`]);
    // The Admin frame's heading: the page's own name, no "Admin: " (the 6 December prototype).
    expect(textOf(/<h1>([\s\S]*?)<\/h1>/.exec(res.text)?.[1] ?? "")).toBe("Delete Old orders review's layer (dry run)");
    const main = mainOf(res.text);
    expect(textOf(main)).toContain(
      "Old orders review's layer holds 5 items and 2 links (700 bytes). Deleting it withdraws those not promoted; promoted items are never touched. Nothing has been written. You may delete it below; one of the dataset's Authors may also delete it in Load data, under 4 Runs.",
    );
    expect(buttonsIn(main)).toContainEqual({ words: "Delete Old orders review's layer now", kind: "warning" });
    // AD3j: the Delete now form carries the dry run's own confirm, as the Conduit sent it.
    expect(confirmIn(res.text)).toMatch(/^[0-9a-f]{24}$/);
    expect(textOf(main)).toContain(W.cannotUndo);
    expect(textOf(main)).toContain(W.dryNote);
    // The dry run deleted nothing.
    expect(w.conduit.datasets.find((d) => d.id === "ds-suppliers")?.cases?.find((c) => c.id === "c-gone")?.items).toBe(5);
    // AD3j, kept at the batch 5 join (the join's review, S3): Delete now only when the dry run gave a confirm. A case with no layer is
    // answered with no confirm, and its result page draws no delete form, no Delete … now and no warning.
    const bare = await dry(w, "ds-suppliers", "c-bare", "delete");
    expect(bare.status).toBe(200);
    expect(mainOf(bare.text)).not.toContain('name="action" value="delete-layer"');
    expect(buttonsIn(mainOf(bare.text))).toEqual([]);
    expect(textOf(mainOf(bare.text))).not.toContain(W.cannotUndo);
  });

  it("DS26: a merge dry run is its result and where the merge is done; no merge is offered here; a composite's removed case offers its delete dry run only, with React's sentence", async () => {
    const w = await world();
    const res = await dry(w, "ds-suppliers", "c-gone", "merge");
    expect(res.status).toBe(200);
    const main = mainOf(res.text);
    expect(textOf(main)).toContain(
      "Would merge 5 items and 2 links (700 bytes) from Old orders review's layer into Suppliers, as one load under its promotion policy (the Author promotes). Nothing has been written. One of the dataset's Authors merges it in Load data, under 4 Runs, after their own dry run.",
    );
    expect(main).not.toMatch(/<form\b/);
    expect(main).not.toContain("now<");
    const composite = casesOf((await getAs(w, `${DATASETS}&dataset=ds-joined`)).text);
    expect(composite).toEqual([["Joined desk", "Removed", "2", "1", "300 bytes", `Delete Joined desk's layer (dry run) ${W.compositeCase}`]]);
  });

  it("DS27: Delete … now is one POST …/delete naming its dry run's confirm, then a 303 to the dataset's page and \"{case}: {the route's words}\" once; the dry run's press sent no delete", async () => {
    const w = await world();
    const confirm = confirmIn((await dry(w, "ds-suppliers", "c-gone", "delete")).text);
    expect(writes(w.conduit).filter((c) => c.includes("/delete ") || c.endsWith("/delete"))).toEqual([]);
    w.conduit.calls.splice(0);
    const res = await post(w, { action: "delete-layer", dataset: "ds-suppliers", case: "c-gone", confirm });
    expect(res.status).toBe(303);
    expect(res.headers["location"]).toBe(SUPPLIERS);
    expect(writes(w.conduit)).toEqual([`POST /v1/admin/datasets/ds-suppliers/cases/c-gone/delete ${JSON.stringify({ confirm })}`]);
    const after = await getAs(w, SUPPLIERS);
    expect(bannerWords(after.text)).toEqual([`Old orders review: ${LAYER_DELETED_WORDS}`]);
    expect(textOf(mainOf((await getAs(w, SUPPLIERS)).text))).not.toContain(LAYER_DELETED_WORDS);
  });

  it("DS33: a delete posted by hand with no confirm, or with another dry run's, is the Conduit's refusal in words, and the layer is kept (AD3j)", async () => {
    const w = await world();
    for (const fields of [{}, { confirm: "0".repeat(24) }] as Record<string, string>[]) {
      const res = await post(w, { action: "delete-layer", dataset: "ds-suppliers", case: "c-gone", ...fields });
      expect(res.status, JSON.stringify(fields)).toBe(409);
      expect(textOf(mainOf(res.text))).toContain("Run the delete's dry run first, then delete from its page: nothing was deleted.");
      expect(res.text).not.toContain("dry_run_first");
    }
    expect(w.conduit.datasets.find((d) => d.id === "ds-suppliers")?.cases?.find((c) => c.id === "c-gone")?.items).toBe(5);
  });

  it("DS28: case_open and not_an_author are each the Conduit's words in the error summary, never their codes", async () => {
    const w = await world();
    for (const [res, words, code] of [
      [await dry(w, "ds-suppliers", "c-home", "delete"), "Only a removed case's layer can be merged or deleted: this case is still open.", "case_open"],
      [await dry(w, "ds-orders", "c-old", "merge"), "Only one of the dataset's Authors may merge a removed case's layer into it, in the Ingest Studio's 4 Runs: an Author of its home case.", "not_an_author"],
    ] as const) {
      expect([409, 403], code).toContain(res.status);
      expect(errorSummaryOf(res.text)?.title, code).toBe("There is a problem");
      expect(textOf(mainOf(res.text)), code).toContain(words);
      expect(res.text, code).not.toContain(code);
    }
  });

  it("DS29: case_not_linked (a case read through a composite, posted by hand) and no_layer (a delete of a case that holds none) are the 404 page", async () => {
    const w = await world();
    expect(await isNotFound(w, await dry(w, "ds-suppliers", "c-via", "delete"))).toBe(true);
    expect(await isNotFound(w, await post(w, { action: "delete-layer", dataset: "ds-suppliers", case: "c-bare" }))).toBe(true);
    expect(writes(w.conduit)).toEqual([`POST ${DRY_PATH("ds-suppliers", "c-via", "delete")}`, `POST /v1/admin/datasets/ds-suppliers/cases/c-bare/delete ${JSON.stringify({ confirm: "" })}`]);
  });

  // 0.7.5 batch 5 (slice A11; REQ-044): a refusal for want of a right now names the right (rightRefusalProblems); "the 404 page" in this
  // title stays true only for an item the person may not see, a write the section has not, or a refusal that is not the right's.
  it("DS30: access control, the writes: a dry run or delete by a person without the right is the 404 page and nothing is sent; so is a case the dataset's cases do not hold, or a dry run that is neither", async () => {
    const w = await world({ rights: ["manage_people"] });
    for (const res of [await dry(w, "ds-suppliers", "c-gone", "delete"), await post(w, { action: "delete-layer", dataset: "ds-suppliers", case: "c-gone" })]) {
      expect(rightRefusalProblems(res, "administer_system")).toEqual([]);
    }
    expect(writes(w.conduit)).toEqual([]);
    const holder = await world();
    expect(await isNotFound(holder, await dry(holder, "ds-suppliers", "c-nowhere", "delete"))).toBe(true);
    expect(await isNotFound(holder, await post(holder, { action: "dry-run", dataset: "ds-suppliers", case: "c-gone", which: "rename" }))).toBe(true);
    expect(await isNotFound(holder, await post(holder, { action: "delete-layer", dataset: "ds-suppliers", case: "c-nowhere" }))).toBe(true);
    expect(writes(holder.conduit)).toEqual([]);
  });

  it("DS31: a dry run or a delete with no anti-forgery token is refused and sends nothing", async () => {
    const w = await world();
    for (const fields of [{ action: "dry-run", dataset: "ds-suppliers", case: "c-gone", which: "delete" }, { action: "delete-layer", dataset: "ds-suppliers", case: "c-gone" }] as Record<string, string>[]) {
      const res = await request(w.app).post(DATASETS).set("Cookie", w.cookie).type("form").send(fields);
      expect(res.status, fields["action"]).toBe(403);
    }
    expect(asked(w.conduit)).toEqual([]);
  });

  it("DS32: the table and the dry run's page have no script; each dry run and the delete are native forms with one button", async () => {
    const w = await world();
    const page = mainOf((await getAs(w, SUPPLIERS)).text);
    const result = mainOf((await dry(w, "ds-suppliers", "c-gone", "delete")).text);
    for (const main of [page, result]) expect(main).not.toMatch(/<script|\son[a-z]+=|\sstyle=/i);
    expect(page).toContain('<input type="hidden" name="action" value="dry-run">\n<input type="hidden" name="dataset" value="ds-suppliers">\n<input type="hidden" name="case" value="c-gone">\n<input type="hidden" name="which" value="delete">');
    expect(buttonsIn(page)).toContainEqual({ words: "Delete Old orders review's layer (dry run)", kind: "secondary" });
    // AD3j: the delete's one form carries the dry run's own confirm.
    expect(result).toMatch(/<input type="hidden" name="action" value="delete-layer">\n<input type="hidden" name="dataset" value="ds-suppliers">\n<input type="hidden" name="case" value="c-gone">\n<input type="hidden" name="confirm" value="[0-9a-f]{24}">/);
    expect(buttonsIn(result).map((b) => b.kind)).toEqual(["warning"]);
    expect(result).toContain('<a href="/admin?section=datasets&amp;dataset=ds-suppliers">Back to Suppliers</a>');
  });
});
