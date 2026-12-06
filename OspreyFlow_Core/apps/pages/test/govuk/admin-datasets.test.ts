/**
 * Admin › Datasets on the GOV.UK tree (slice AD3h; ADR-136 decision 2; ADR-145 decision 8 and Amendment 4 decision 6; scenario DS, rows
 * DS1 to DS11): every dataset as a table, each dataset's own page with its egress and its promotion policy changed by form, and how many
 * of its Authors may approve. The fixture Conduit (`adminDatasetsConduit.ts`) refuses as the real routes do, in their order, with SE4c's
 * unit check: another unit's dataset is listed to every administrator, and every route on it answers exactly as for no dataset (rule 15).
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - a dataset sorted, dropped, or its id shown                                                  -> DS1
 *  - the list drawn, or Datasets offered, to a person without the right                          -> DS2 (access control, the list)
 *  - the Authors asked before the list has decided, or drawn to a person the Conduit refuses     -> DS3 (access control, the Authors)
 *  - an id not in the list drawn as anything but the 404 page                                    -> DS4
 *  - the egress body anything but exactly {"egress"}                                             -> DS5
 *  - the warning left out below two approvers, or an Author's id drawn                           -> DS6
 *  - the policy form drawn for a composite, or a hand post's 409 said as its code                -> DS7
 *  - another unit's dataset drawn with its forms, or its refusal drawn as anything but words     -> DS8 (access control, the unit)
 *  - a write by a person without the right drawn as anything but the 404 page                    -> DS9 (access control, the writes)
 *  - a post outside the anti-forgery check                                                       -> DS10
 *  - a control needing a script                                                                  -> DS11
 */
import type { Express } from "express";
import { afterEach, describe, expect, it } from "vitest";

import { createApp } from "../../server/app.js";
import { PAGES } from "../../server/pageList.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import { ADMIN_DATASETS_WORDS } from "../../server/views/adminDatasetsWords.js";
import { testClock } from "../support/clock.js";
import { FRAME_READS } from "../support/frameRead.js";
import { cookieFrom, csrfFromPage, request } from "../support/http.js";
import { generateSecret } from "../support/secret.js";
import { bearer, providerFor, textOf } from "../support/studioWorld.js";
import { rightRefusalProblems } from "../batch5/support/refusal.js";
import { bannerWords, buttonsIn, choicesOf, errorSummaryOf, headsIn, legendOf, rowsIn } from "../batch5/support/read.js";
import { ADMINISTER_SYSTEM, COMPOSITE_WORDS, datasetsConduit } from "./adminDatasetsConduit.js";
import type { DatasetWorld, DatasetsConduit, DatasetsConduitOptions } from "./adminDatasetsConduit.js";

const DATASETS = "/admin?section=datasets";
const SUPPLIERS = `${DATASETS}&dataset=ds-suppliers`;
const ORDERS = `${DATASETS}&dataset=ds-orders`;
const JOINED = `${DATASETS}&dataset=ds-joined`;
const DELIVERIES = `${DATASETS}&dataset=ds-deliveries`;
const NOWHERE = "/nothing-is-served-here";
const SUPPLIER_WRITES: Record<string, string>[] = [{ action: "egress", dataset: "ds-suppliers", egress: "any" }, { action: "promotion-policy", dataset: "ds-suppliers", promotion_policy: "second_person_reviews" }];

const conduits: DatasetsConduit[] = [];
afterEach(async () => {
  while (conduits.length > 0) await conduits.pop()?.stop();
});

/** In the store's order, which the page keeps: never sorted. */
const WORLD: DatasetWorld[] = [
  { id: "ds-suppliers", name: "Suppliers", owning_unit: "North unit", egress: "none", highest_marking: "OFFICIAL", kind: "source", promotion_policy: "author_promotes", authors: [{ id: "acct-ash", name: "Ash Example", approves: true }, { id: "acct-bo", name: "Bo Sample", approves: true }] },
  { id: "ds-orders", name: "Orders", owning_unit: "North unit", egress: "contracted", highest_marking: null, kind: "drawn", promotion_policy: "second_person_reviews", authors: [{ id: "acct-ash", name: "Ash Example", approves: true }, { id: "acct-nameless", name: null, approves: false }] },
  { id: "ds-joined", name: "Joined orders", owning_unit: "North unit", egress: "any", kind: "composite" },
  // Another unit's: listed to every administrator, and refused on every route as no dataset (SE4c).
  { id: "ds-deliveries", name: "Deliveries", owning_unit: "South unit", egress: "none", kind: "source", authors: [{ id: "acct-cy", name: "Cy Other", approves: true }] },
];

interface World {
  app: Express;
  conduit: DatasetsConduit;
  cookie: string;
  csrf: string;
}

async function world(options: Partial<Omit<DatasetsConduitOptions, "readers" | "datasets">> & { rights?: string[]; unit?: string | null } = {}): Promise<World> {
  const token = bearer();
  const { rights, unit, ...rest } = options;
  const conduit = await datasetsConduit({ readers: [{ token, rights: rights ?? [ADMINISTER_SYSTEM], unit: unit === undefined ? "North unit" : unit }], datasets: WORLD, ...rest });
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
// 0.7.5 batch 5: the tables, radios, banners and buttons are read as facts from the pack's markup (`test/batch5/support/read.ts`).
const rowsOf = (html: string): string[][] => rowsIn(html);
const headsOf = (html: string): string[] => headsIn(html);
const radios = (html: string, name: string): string[] => choicesOf(html, name).map((c) => `${c.value}: ${c.label}${c.checked ? " (chosen)" : ""}`);
// The sections offered: the Admin index's cards (the 6 December prototype), since a section page lists none.
const navLabels = (html: string): string[] => [...html.matchAll(/<h3 class="app-card__title"><a href="[^"]*"[^>]*>([^<]+)<\/a><\/h3>/g)].map((m) => m[1] as string);

describe("Admin › Datasets (the govuk tree)", () => {
  it("DS1: the table is every dataset sent, in the order sent, in six columns, each name a link to its own page, and no id shown", async () => {
    const w = await world();
    const res = await getAs(w, DATASETS);
    expect(res.status).toBe(200);
    // The Admin frame's heading: the page's own name, no "Admin: " (the 6 December prototype).
    expect(textOf(/<h1>([\s\S]*?)<\/h1>/.exec(res.text)?.[1] ?? "")).toBe("Datasets");
    expect(headsOf(res.text)).toEqual(["Dataset", "Kind", "Unit", "Highest marking it may hold", "Egress", "Promotion of drawn items"]);
    expect(rowsOf(res.text)).toEqual([
      ["Suppliers", "Source", "North unit", "OFFICIAL", "none", "Author promotes"],
      ["Orders", "Drawn", "North unit", "The deployment's highest", "contracted", "Second person reviews"],
      ["Joined orders", "Composite", "North unit", "The deployment's highest", "any", ADMIN_DATASETS_WORDS.compositePolicy],
      ["Deliveries", "Source", "South unit", "The deployment's highest", "none", "Author promotes"],
    ]);
    expect(mainOf(res.text)).toContain(`<a href="/admin?section=datasets&amp;dataset=ds-suppliers">Suppliers</a>`);
    for (const id of ["ds-suppliers", "ds-orders", "ds-joined", "ds-deliveries"]) expect(textOf(mainOf(res.text)), id).not.toContain(id);
    // The list alone is asked, then the rights for the side navigation; never an Author.
    expect(asked(w.conduit)).toEqual(["GET /v1/admin/datasets", "GET /v1/me/rights", ...FRAME_READS]);
    expect(navLabels((await getAs(w, "/admin")).text)).toContain("Datasets");
  });

  // 0.7.5 batch 5 (slice A11; REQ-044): a refusal for want of a right now names the right (rightRefusalProblems); "the 404 page" in this
  // title stays true only for an item the person may not see, a write the section has not, or a refusal that is not the right's.
  it("DS2: access control, the list: a person without the right to administer the system gets the 404 page, and is never offered Datasets", async () => {
    const w = await world({ rights: ["manage_people"] });
    expect(rightRefusalProblems(await getAs(w, DATASETS), "administer_system")).toEqual([]);
    expect(asked(w.conduit)).toEqual(["GET /v1/admin/datasets"]);
    const people = await getAs(w, "/admin");
    expect(navLabels(people.text)).not.toContain("Datasets");
    expect(navLabels((await getAs(await world(), "/admin")).text)).toContain("Datasets");
  });

  // 0.7.5 batch 5 (slice A11; REQ-044): a refusal for want of a right now names the right (rightRefusalProblems); "the 404 page" in this
  // title stays true only for an item the person may not see, a write the section has not, or a refusal that is not the right's.
  it("DS3: access control, the Authors: the same person at a dataset's page gets the 404 page, and the Authors are never asked", async () => {
    const w = await world({ rights: ["manage_people"] });
    expect(rightRefusalProblems(await getAs(w, SUPPLIERS), "administer_system")).toEqual([]);
    expect(asked(w.conduit)).toEqual(["GET /v1/admin/datasets"]);
    // A holder: the list, then the Authors, then (since slice AD3j) the linked cases, then the rights.
    const holder = await world();
    const res = await getAs(holder, SUPPLIERS);
    expect(res.status).toBe(200);
    // The Admin frame's heading: the page's own name, no "Admin: " (the 6 December prototype).
    expect(textOf(/<h1>([\s\S]*?)<\/h1>/.exec(res.text)?.[1] ?? "")).toBe("Suppliers");
    expect(asked(holder.conduit)).toEqual(["GET /v1/admin/datasets", "GET /v1/admin/datasets/ds-suppliers/authors", "GET /v1/admin/datasets/ds-suppliers/cases", "GET /v1/me/rights", ...FRAME_READS]);
    expect(textOf(mainOf(res.text))).toContain("Can approve: Ash Example, Bo Sample.");
    // Authors that cannot be read are said, never left out (rule 2); the forms stay, since the Conduit decides each write.
    const failing = await world({ authors_fail: true });
    const unread = mainOf((await getAs(failing, SUPPLIERS)).text);
    expect(textOf(unread)).toContain(ADMIN_DATASETS_WORDS.authorsUnread);
    expect(textOf(unread)).not.toContain("Can approve");
    expect(buttonsIn(unread)).toContainEqual({ words: "Save promotion policy", kind: "main" });
  });

  it("DS4: an id not in the list, or an address the section has not, is the 404 page, and nothing more is asked", async () => {
    const w = await world();
    expect(await isNotFound(w, await getAs(w, `${DATASETS}&dataset=ds-nowhere`))).toBe(true);
    expect(asked(w.conduit)).toEqual(["GET /v1/admin/datasets"]);
    w.conduit.calls.splice(0);
    for (const path of [`${DATASETS}&other=1`, `${DATASETS}&dataset=ds-suppliers&dataset=ds-orders`, `${DATASETS}&dataset=`, `${DATASETS}&dataset=a%20b`]) {
      expect(await isNotFound(w, await getAs(w, path)), path).toBe(true);
    }
    expect(asked(w.conduit)).toEqual([]);
  });

  it("DS5: Save egress `contracted` is one PUT with exactly {\"egress\": \"contracted\"}, then a 303 to the dataset and its banner once", async () => {
    const w = await world();
    const page = mainOf((await getAs(w, SUPPLIERS)).text);
    expect(radios(page, "egress")).toEqual([
      "none: none — never sent to a hosted engine (chosen)",
      "contracted: contracted — only to a provider under a privacy contract",
      "any: any — to any enabled provider",
    ]);
    w.conduit.calls.splice(0);
    const res = await post(w, { action: "egress", dataset: "ds-suppliers", egress: "contracted" });
    expect(res.status).toBe(303);
    expect(res.headers["location"]).toBe(SUPPLIERS);
    expect(writes(w.conduit)).toEqual([`PUT /v1/admin/datasets/ds-suppliers/egress ${JSON.stringify({ egress: "contracted" })}`]);
    const after = await getAs(w, SUPPLIERS);
    expect(bannerWords(after.text)).toEqual(["Suppliers: egress is now contracted."]);
    expect(radios(after.text, "egress")).toContain("contracted: contracted — only to a provider under a privacy contract (chosen)");
    expect(textOf(mainOf((await getAs(w, SUPPLIERS)).text))).not.toContain("egress is now");
    // A value that is none of the three is refused on the page, and nothing is sent.
    w.conduit.calls.splice(0);
    const wrong = await post(w, { action: "egress", dataset: "ds-suppliers", egress: "everywhere" });
    expect(wrong.status).toBe(422);
    expect(textOf(mainOf(wrong.text))).toContain(ADMIN_DATASETS_WORDS.egressMissing);
    expect(writes(w.conduit)).toEqual([]);
  });

  it("DS6: the policy with fewer than two approvers under Second person reviews: the warning, and Second person reviews still offered; an Author is said by name, never id", async () => {
    const w = await world();
    const res = await getAs(w, ORDERS);
    const main = mainOf(res.text);
    expect(radios(main, "promotion_policy")).toEqual(["author_promotes: Author promotes", "second_person_reviews: Second person reviews (chosen)"]);
    expect(textOf(main)).toContain("Can approve: Ash Example.");
    expect(main).toMatch(/<div class="govuk-warning-text">[\s\S]*Fewer than two people can approve a promotion into Orders: one absence stops every promotion\./);
    for (const id of ["acct-ash", "acct-nameless"]) expect(textOf(main), id).not.toContain(id);
    // Two approvers, no warning.
    expect(mainOf((await getAs(w, SUPPLIERS)).text)).not.toContain("Fewer than two people");
    // The save: one PUT with exactly {"promotion_policy"}, a 303, the banner in React's words.
    w.conduit.calls.splice(0);
    const saved = await post(w, { action: "promotion-policy", dataset: "ds-suppliers", promotion_policy: "second_person_reviews" });
    expect(saved.status).toBe(303);
    expect(writes(w.conduit)).toEqual([`PUT /v1/admin/datasets/ds-suppliers/promotion-policy ${JSON.stringify({ promotion_policy: "second_person_reviews" })}`]);
    expect(textOf(mainOf((await getAs(w, SUPPLIERS)).text))).toContain("Suppliers: Second person reviews.");
    // No home case yet: nobody can approve, said in React's words.
    const none = await world({});
    none.conduit.datasets.find((d) => d.id === "ds-suppliers")!.authors = undefined;
    expect(textOf(mainOf((await getAs(none, SUPPLIERS)).text))).toContain("No one can approve a promotion: none of its Authors holds Review promotions.");
  });

  it("DS7: a composite: no policy form, React's sentence; a post of a policy by hand is the Conduit's 409 in its words, never its code", async () => {
    const w = await world();
    const main = mainOf((await getAs(w, JOINED)).text);
    expect(radios(main, "promotion_policy")).toEqual([]);
    expect(main).not.toContain('value="promotion-policy"');
    expect(textOf(main)).toContain(ADMIN_DATASETS_WORDS.composite);
    expect(radios(main, "egress")).toHaveLength(3);
    const res = await post(w, { action: "promotion-policy", dataset: "ds-joined", promotion_policy: "author_promotes" });
    expect(res.status).toBe(409);
    expect(errorSummaryOf(res.text)?.title).toBe("There is a problem");
    expect(textOf(mainOf(res.text))).toContain(COMPOSITE_WORDS);
    expect(res.text).not.toContain("composite_read_only");
  });

  it("DS8: access control, the unit: another unit's dataset, listed, is refused by the Conduit as no dataset; its page says so in words with no form, and a write to it is said so and changes nothing", async () => {
    const w = await world();
    const res = await getAs(w, DELIVERIES);
    expect(res.status).toBe(403);
    const main = mainOf(res.text);
    expect(textOf(main)).toContain(ADMIN_DATASETS_WORDS.otherUnit("Deliveries", "South unit"));
    expect(main).not.toMatch(/<form\b/);
    expect(textOf(main)).not.toContain("Cy Other");
    expect(asked(w.conduit)).toEqual(["GET /v1/admin/datasets", "GET /v1/admin/datasets/ds-deliveries/authors", "GET /v1/me/rights"]);
    const tries: Record<string, string>[] = [{ action: "egress", dataset: "ds-deliveries", egress: "any" }, { action: "promotion-policy", dataset: "ds-deliveries", promotion_policy: "second_person_reviews" }];
    for (const fields of tries) {
      const refused = await post(w, fields);
      expect(refused.status, fields["action"]).toBe(403);
      expect(textOf(mainOf(refused.text)), fields["action"]).toContain(ADMIN_DATASETS_WORDS.otherUnit("Deliveries", "South unit"));
      expect(textOf(mainOf(refused.text)), fields["action"]).toContain(ADMIN_DATASETS_WORDS.nothingChanged);
      expect(refused.text).not.toContain("dataset_not_found");
    }
    const deliveries = w.conduit.datasets.find((d) => d.id === "ds-deliveries");
    expect([deliveries?.egress, deliveries?.promotion_policy ?? "author_promotes"]).toEqual(["none", "author_promotes"]);
    // An administrator with no unit is refused every dataset alike, in the same words.
    const unitless = await world({ unit: null });
    expect(textOf(mainOf((await getAs(unitless, SUPPLIERS)).text))).toContain(ADMIN_DATASETS_WORDS.otherUnit("Suppliers", "North unit"));
  });

  // 0.7.5 batch 5 (slice A11; REQ-044): a refusal for want of a right now names the right (rightRefusalProblems); "the 404 page" in this
  // title stays true only for an item the person may not see, a write the section has not, or a refusal that is not the right's.
  it("DS9: access control, the writes: by a person without the right each is the 404 page and nothing is written; so is a write to a dataset not in the list, or an action the section has not", async () => {
    const w = await world({ rights: ["manage_people"] });
    for (const fields of SUPPLIER_WRITES) {
      expect(rightRefusalProblems(await post(w, fields), "administer_system"), fields["action"]).toEqual([]);
    }
    expect(writes(w.conduit)).toEqual([]);
    const holder = await world();
    expect(await isNotFound(holder, await post(holder, { action: "egress", dataset: "ds-nowhere", egress: "any" }))).toBe(true);
    expect(await isNotFound(holder, await post(holder, { action: "rename", dataset: "ds-suppliers" }))).toBe(true);
    expect(writes(holder.conduit)).toEqual([]);
  });

  it("DS10: a post with no anti-forgery token is refused and sends nothing", async () => {
    const w = await world();
    for (const fields of SUPPLIER_WRITES) {
      const res = await request(w.app).post(DATASETS).set("Cookie", w.cookie).type("form").send(fields);
      expect(res.status, fields["action"]).toBe(403);
    }
    expect(asked(w.conduit)).toEqual([]);
  });

  it("DS11: the table and the dataset's page have no script; each form is native, its radios in a fieldset with a legend", async () => {
    const w = await world();
    for (const path of [DATASETS, SUPPLIERS]) expect(mainOf((await getAs(w, path)).text), path).not.toMatch(/<script|\son[a-z]+=|\sstyle=/i);
    const main = mainOf((await getAs(w, SUPPLIERS)).text);
    expect([legendOf(main, "egress"), legendOf(main, "promotion_policy")]).toEqual(["Egress for Suppliers", "Promotion policy for Suppliers"]);
    expect(buttonsIn(main).filter((b) => b.kind === "main").map((b) => b.words)).toEqual(["Save egress", "Save promotion policy"]);
  });
});
