/**
 * Admin › Datasets: who answers for a dataset, and *Change owner…*, on the GOV.UK tree (slice AD3i; ADR-145 Amendment 4 decisions 3, 4 and
 * 6; scenario DS, rows DS12 to DS21). The dataset's page lists its Authors by name; *Change owner of {name}* opens React's one field,
 * people's account ids separated by commas, so no list of people is read and nothing is widened. The fixture Conduit
 * (`adminDatasetsConduit.ts`) refuses as `change_dataset_owners_route` and `_owners_allowed` do, in their order (rule 15).
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - the Authors or the form drawn to a person the Conduit refuses the list                      -> DS12 (access control, the Authors' read)
 *  - a list of people or roles asked of the Conduit to draw the form                             -> DS13 (access control, no widened read)
 *  - a blank account id sent, or one not trimmed                                                 -> DS14
 *  - the body anything but exactly {"people"}, or the banner left out                            -> DS15
 *  - nothing typed sent to the Conduit, or its 422 drawn as the failure page                     -> DS16
 *  - an `owner_needed` refusal drawn as its code                                                 -> DS17
 *  - the form drawn for a dataset that is not live                                               -> DS18
 *  - a write by a person without the right, or to another unit's dataset, drawn as the dataset   -> DS19 (access control, the write)
 *  - a post outside the anti-forgery check                                                       -> DS20
 *  - a control needing a script                                                                  -> DS21
 */
import type { Express } from "express";
import { afterEach, describe, expect, it } from "vitest";

import { createApp } from "../../server/app.js";
import { PAGES } from "../../server/pageList.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import { ADMIN_DATASETS_WORDS as W } from "../../server/views/adminDatasetsWords.js";
import { testClock } from "../support/clock.js";
import { FRAME_READS } from "../support/frameRead.js";
import { cookieFrom, csrfFromPage, request } from "../support/http.js";
import { generateSecret } from "../support/secret.js";
import { bearer, providerFor, textOf } from "../support/studioWorld.js";
import { rightRefusalProblems } from "../batch5/support/refusal.js";
import { bannerWords, buttonsIn, errorSummaryOf, fieldOf, legendOf } from "../batch5/support/read.js";
import { ADMINISTER_SYSTEM, datasetsConduit } from "./adminDatasetsConduit.js";
import type { DatasetWorld, DatasetsConduit, DatasetsConduitOptions } from "./adminDatasetsConduit.js";

const DATASETS = "/admin?section=datasets";
const SUPPLIERS = `${DATASETS}&dataset=ds-suppliers`;
const OWNERS = `${SUPPLIERS}&owners=1`;
const NOWHERE = "/nothing-is-served-here";

const conduits: DatasetsConduit[] = [];
afterEach(async () => {
  while (conduits.length > 0) await conduits.pop()?.stop();
});

const WORLD: DatasetWorld[] = [
  { id: "ds-suppliers", name: "Suppliers", owning_unit: "North unit", kind: "source", authors: [{ id: "acct-ash", name: "Ash Example", approves: true }, { id: "acct-nameless", name: null }] },
  // Not live: no home case yet.
  { id: "ds-orders", name: "Orders", owning_unit: "North unit", kind: "drawn" },
  // Another unit's (SE4c).
  { id: "ds-deliveries", name: "Deliveries", owning_unit: "South unit", kind: "source", authors: [{ id: "acct-cy", name: "Cy Other" }] },
];
const DIRECTORY = [
  { id: "acct-ash", name: "Ash Example", approves: true },
  { id: "acct-bo", name: "Bo Sample" },
  { id: "acct-nameless", name: null },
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
  const conduit = await datasetsConduit({ readers: [{ token, rights: rights ?? [ADMINISTER_SYSTEM], unit: "North unit" }], datasets: WORLD, directory: DIRECTORY, ...rest });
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
const authorsList = (html: string): string[] => [...(/<ul aria-label="Authors of [^"]+">([\s\S]*?)<\/ul>/.exec(mainOf(html))?.[1] ?? "").matchAll(/<li>([\s\S]*?)<\/li>/g)].map((m) => textOf(m[1] as string));
const owners = (w: World, people: string) => post(w, { action: "owners", dataset: "ds-suppliers", people });

describe("Admin › Datasets: who answers for a dataset (the govuk tree)", () => {
  // 0.7.5 batch 5 (slice A11; REQ-044): a refusal for want of a right now names the right (rightRefusalProblems); "the 404 page" in this
  // title stays true only for an item the person may not see, a write the section has not, or a refusal that is not the right's.
  it("DS12: access control, the Authors' read: for a person the Conduit refuses the list, the dataset's page and its owners' form are the 404 page, and no Author is asked", async () => {
    const w = await world({ rights: ["manage_people"] });
    for (const path of [SUPPLIERS, OWNERS]) expect(rightRefusalProblems(await getAs(w, path), "administer_system"), path).toEqual([]);
    expect(asked(w.conduit)).toEqual(["GET /v1/admin/datasets", "GET /v1/admin/datasets"]);
    // A holder sees the Authors by name, never an id, and the link to change them.
    const holder = await world();
    const page = await getAs(holder, SUPPLIERS);
    expect(authorsList(page.text)).toEqual(["Ash Example · can approve promotions", "an account without a name"]);
    for (const id of ["acct-ash", "acct-nameless"]) expect(textOf(mainOf(page.text)), id).not.toContain(id);
    expect(mainOf(page.text)).toContain('<a href="/admin?section=datasets&amp;dataset=ds-suppliers&amp;owners=1">Change owner of Suppliers</a>');
    expect(textOf(mainOf(page.text))).toContain(W.authorsSays);
  });

  it("DS13: access control, no widened read: an administrator without the right to manage people gets the form, and no list of people or roles is asked", async () => {
    const w = await world({ rights: [ADMINISTER_SYSTEM] });
    const res = await getAs(w, OWNERS);
    expect(res.status).toBe(200);
    // The Admin frame's heading: the page's own name, no "Admin: " (the 6 December prototype).
    expect(textOf(/<h1>([\s\S]*?)<\/h1>/.exec(res.text)?.[1] ?? "")).toBe("Change owner of Suppliers");
    expect(asked(w.conduit)).toEqual(["GET /v1/admin/datasets", "GET /v1/admin/datasets/ds-suppliers/authors", "GET /v1/me/rights", ...FRAME_READS]);
    const main = mainOf(res.text);
    // 0.7.5 batch 5: the field and its legend read as facts from the pack's markup.
    expect(legendOf(main, "people")).toBe("Who answers for Suppliers?");
    expect(fieldOf(main, "people")?.label).toBe("New owners of Suppliers: people's account ids, separated by commas");
    // React fills the field with the present Authors' accounts, as React does.
    expect(main).toContain('value="acct-ash, acct-nameless"');
    expect(textOf(main)).toContain(W.ownersNote);
  });

  it("DS14: \"a1, , a2 \" typed sends {\"people\": [\"a1\", \"a2\"]}: the blanks dropped and the spaces trimmed, as React reads the field", async () => {
    const w = await world({ directory: [{ id: "a1", name: "Ash Example" }, { id: "a2", name: "Bo Sample" }] });
    const res = await owners(w, "a1, , a2 ");
    expect(res.status).toBe(303);
    expect(writes(w.conduit)).toEqual([`PUT /v1/admin/datasets/ds-suppliers/owners ${JSON.stringify({ people: ["a1", "a2"] })}`]);
  });

  it("DS15: Save owners is one PUT with exactly {\"people\"}, then a 303 to the dataset's page and \"{name}'s Authors are now …\" once, by name", async () => {
    const w = await world();
    const res = await owners(w, "acct-bo, acct-ash");
    expect(res.status).toBe(303);
    expect(res.headers["location"]).toBe(SUPPLIERS);
    expect(writes(w.conduit)).toEqual([`PUT /v1/admin/datasets/ds-suppliers/owners ${JSON.stringify({ people: ["acct-bo", "acct-ash"] })}`]);
    const after = await getAs(w, SUPPLIERS);
    expect(bannerWords(after.text)).toEqual(["Suppliers's Authors are now Ash Example, Bo Sample."]);
    expect(authorsList(after.text)).toEqual(["Ash Example · can approve promotions", "Bo Sample"]);
    expect(textOf(mainOf((await getAs(w, SUPPLIERS)).text))).not.toContain("Authors are now");
  });

  it("DS16: nothing typed is refused on the page with the error summary, and nothing is sent", async () => {
    const w = await world();
    for (const typed of ["", " , ,", "   "]) {
      const res = await owners(w, typed);
      expect(res.status, JSON.stringify(typed)).toBe(422);
      expect(errorSummaryOf(res.text)?.title).toBe("There is a problem");
      expect(textOf(mainOf(res.text))).toContain(W.ownersMissing);
    }
    expect(writes(w.conduit)).toEqual([]);
  });

  it("DS17: each owner_needed refusal is the Conduit's words in the error summary, the answer kept, never its code", async () => {
    const cases: [Partial<DatasetsConduitOptions>, string, string][] = [
      [{}, "acct-ash, svc-loader", "Only a person may answer for a dataset, never a service account: svc-loader is not one."],
      [{ owner_setting: "teams_only" }, "acct-ash", "Admin › System allows teams only as a dataset's owners: name a team and no people."],
      [{ no_directory: true }, "acct-ash", "Who answers for a dataset cannot be checked: this deployment has no identity provider directory to say who is a person."],
    ];
    for (const [options, typed, words] of cases) {
      const w = await world(options);
      const res = await owners(w, typed);
      expect(res.status, words).toBe(409);
      expect(textOf(mainOf(res.text)), words).toContain(words);
      expect(mainOf(res.text), words).toContain(`value="${typed}"`);
      expect(res.text, words).not.toContain("owner_needed");
    }
  });

  it("DS18: a dataset not live yet: React's sentence and no link; its owners' form is the 404 page; a post by hand is the Conduit's words", async () => {
    const w = await world();
    const page = mainOf((await getAs(w, `${DATASETS}&dataset=ds-orders`)).text);
    expect(textOf(page)).toContain(W.notLive);
    expect(page).not.toContain("Change owner of Orders");
    expect(await isNotFound(w, await getAs(w, `${DATASETS}&dataset=ds-orders&owners=1`))).toBe(true);
    const res = await post(w, { action: "owners", dataset: "ds-orders", people: "acct-ash" });
    expect(res.status).toBe(409);
    expect(textOf(mainOf(res.text))).toContain("This dataset is not live yet: who answers for it is asked at its first Make live.");
  });

  // 0.7.5 batch 5 (slice A11; REQ-044): a refusal for want of a right now names the right (rightRefusalProblems); "the 404 page" in this
  // title stays true only for an item the person may not see, a write the section has not, or a refusal that is not the right's.
  it("DS19: access control, the write: by a person without the right it is the 404 page and nothing is written; to another unit's dataset it is said in words and changes nothing", async () => {
    const w = await world({ rights: ["manage_people"] });
    expect(rightRefusalProblems(await owners(w, "acct-ash"), "administer_system")).toEqual([]);
    expect(writes(w.conduit)).toEqual([]);
    const holder = await world();
    const other = await getAs(holder, `${DATASETS}&dataset=ds-deliveries&owners=1`);
    expect(other.status).toBe(403);
    expect(textOf(mainOf(other.text))).toContain(W.otherUnit("Deliveries", "South unit"));
    expect(mainOf(other.text)).not.toMatch(/<form\b/);
    const refused = await post(holder, { action: "owners", dataset: "ds-deliveries", people: "acct-ash" });
    expect(refused.status).toBe(403);
    expect(textOf(mainOf(refused.text))).toContain(`${W.otherUnit("Deliveries", "South unit")} ${W.nothingChanged}`);
    expect(holder.conduit.datasets.find((d) => d.id === "ds-deliveries")?.authors?.map((a) => a.id)).toEqual(["acct-cy"]);
    expect(await isNotFound(holder, await post(holder, { action: "owners", dataset: "ds-nowhere", people: "acct-ash" }))).toBe(true);
  });

  it("DS20: an owners' post with no anti-forgery token is refused and sends nothing", async () => {
    const w = await world();
    const res = await request(w.app).post(DATASETS).set("Cookie", w.cookie).type("form").send({ action: "owners", dataset: "ds-suppliers", people: "acct-ash" });
    expect(res.status).toBe(403);
    expect(asked(w.conduit)).toEqual([]);
  });

  it("DS21: the owners' form has no script; its field is in a fieldset with its legend, labelled, Save owners a native button and Cancel a link", async () => {
    const w = await world();
    const main = mainOf((await getAs(w, OWNERS)).text);
    expect(main).not.toMatch(/<script|\son[a-z]+=|\sstyle=/i);
    expect(main).toMatch(/<fieldset[^>]*id="owners"/);
    expect(legendOf(main, "people")).toBe("Who answers for Suppliers?");
    expect(fieldOf(main, "people")).toMatchObject({ name: "people", type: "text" });
    expect(buttonsIn(main)).toEqual([{ words: "Save owners", kind: "main" }]);
    expect(main).toContain('<a href="/admin?section=datasets&amp;dataset=ds-suppliers">Cancel</a>');
  });
});
