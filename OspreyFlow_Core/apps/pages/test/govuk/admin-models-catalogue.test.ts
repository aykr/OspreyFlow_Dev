/**
 * Admin › Models as a catalogue (ADR-135 Amendment 18 decision 6; the owner's landing M step 5; the 12-06 prototype's Models screen;
 * scenario MO, rows MO43 to MO54): the two shelves, On this service and Subscriptions; Each job's model, the router's own default beside
 * the configured one (review2's S2 of step 5b); a record page per local model; Choose the default for Ask with its confirm step, through
 * `PUT /v1/admin/models/ask`; the warning before a first change that would lose a key (the conductor's 09:08 ruling); and how a model is
 * installed or removed, by the server command alone. Every fact a local model shows is the view's (`on_this_service`), which the Conduit
 * reads from the catalogue and ADR-154's parties: the fixture's are synthetic.
 *
 * Which test fails if the invariant is broken (rule 12): each case is titled with its row.
 */
import { afterEach, describe, expect, it, vi } from "vitest";

import { textOf } from "../support/studioWorld.js";
import { rightRefusalProblems } from "../batch5/support/refusal.js";
import { ASKER, EXTRACTOR, LARGER, TRANSCRIBER, refusedBy, viewBody } from "./adminModelsConduit.js";
import type { ModelsConduit } from "./adminModelsConduit.js";
import { SECTION, calls, formsOf, getAs, mainOf, modelsWorld, notFoundProblems, postAs, writes } from "./adminModelsWorld.js";

const MODEL = (name: string): string => `${SECTION}&model=${encodeURIComponent(name)}`;
const PICK = `${SECTION}&ask=1`;
const CONFIRM = (name: string): string => `${PICK}&model=${encodeURIComponent(name)}`;
const ENC = (path: string): string => path.replace(/&/g, "&amp;");

const conduits: ModelsConduit[] = [];
afterEach(async () => {
  vi.restoreAllMocks();
  while (conduits.length > 0) await conduits.pop()?.stop();
});
const world = (options: Parameters<typeof modelsWorld>[1] = {}) => modelsWorld(conduits, options);
const text = async (w: Awaited<ReturnType<typeof world>>, path: string): Promise<string> => textOf(mainOf((await getAs(w, path)).text));

describe("Admin › Models as a catalogue (the govuk tree)", () => {
  it("MO43: On this service lists each model that runs here, from the view: its publisher with its country, its licence, what it is used for, and the default for Ask tagged", async () => {
    const w = await world();
    const main = mainOf((await getAs(w, SECTION)).text);
    const said = textOf(main);
    expect(said).toContain("On this service");
    expect(said).toContain("Models that run on this server, so nothing leaves it.");
    for (const name of [EXTRACTOR, ASKER, LARGER, TRANSCRIBER]) expect(main).toContain(`href="${ENC(MODEL(name))}"`);
    expect(said).toContain("Synthetic Labs · United Kingdom");
    expect(said).toContain("Apache-2.0");
    expect(said).toContain("Default for Ask");
    expect(said).toContain("Extraction from documents");
    expect(said).toContain("Ask & Chat and Ask to search");
    expect(said).toContain("Installed for Ask, not chosen");
    expect(said).toContain("Installed · helper");
  });

  it("MO44: Subscriptions lists the engines outside this service, each linked to its own page, with Add a subscription; this service's own models are not among them", async () => {
    const w = await world();
    const main = mainOf((await getAs(w, SECTION)).text);
    const said = textOf(main);
    expect(said).toContain("Subscriptions");
    expect(said).toContain("Models outside this service. A case's data decides whether a question may go to one: never this page.");
    expect(main).toContain(`href="${ENC(SECTION)}&amp;engine=pr-alpha"`);
    expect(said).toContain("Add a subscription");
    expect(said).not.toContain("This deployment's own models");
  });

  it("MO45: Each job's model gives the five jobs, each at the engine the router sends it to, and says the configured engine beside it where they differ", async () => {
    const w = await world({
      view: viewBody({ defaults: { extraction: "pr-alpha", ask: "pr-beta" }, effective_defaults: { extraction: "pr-alpha", ask: "local", vision: "local", transcription: "local", embedding: "local" } }),
    });
    const said = await text(w, SECTION);
    expect(said).toContain("Each job's model");
    expect(said).toContain(`Ask & Chat and Ask to search: ${ASKER} on this service (set to Provider Beta, which has no key, so it runs here)`);
    expect(said).toContain("Extraction from documents: Provider Alpha");
    expect(said).toContain("Embeddings: local-embedder-synthetic on this service");
    expect(mainOf((await getAs(w, SECTION)).text)).toContain(`href="${ENC(PICK)}"`);
  });

  it("MO46: a local model's own page gives its facts from the view, where a question goes, and that it is installed and removed by the server command", async () => {
    const w = await world();
    const said = await text(w, MODEL(LARGER));
    for (const words of [
      "Synthetic Labs · United Kingdom",
      "Synthetic Research · United States",
      "Apache-2.0",
      "Stays on this service",
      "19.5 GB",
      "pinned 0123456789ab, checked at every start",
      "32,768 tokens",
      "A GPU of 24 GB or more",
      "ospreyflow models add",
      "ospreyflow models remove",
      "Every change on this page is audited.",
    ]) expect(said, words).toContain(words);
    expect(mainOf((await getAs(w, MODEL(LARGER))).text)).toContain(`href="${ENC(CONFIRM(LARGER))}"`);
    // The model Ask runs on: tagged, and it cannot be removed until another is chosen.
    const asker = await text(w, MODEL(ASKER));
    expect(asker).toContain("Default for Ask");
    expect(asker).toContain("The model Ask runs on cannot be removed: make another model the default first.");
    expect(mainOf((await getAs(w, MODEL(ASKER))).text)).not.toContain(`href="${ENC(CONFIRM(ASKER))}"`);
    // A name the view does not list is a path nothing serves, with nothing more asked.
    expect(notFoundProblems(await getAs(w, MODEL("nowhere-synthetic")), await getAs(w, "/nothing-is-served-here"))).toEqual([]);
  });

  it("MO47: a helper model's page says it does one job and is not offered for questions, with no way to make it the default; an origin not yet read is said so", async () => {
    const w = await world();
    const said = await text(w, MODEL(TRANSCRIBER));
    expect(said).toContain("A helper model: it does one job and is not offered for questions.");
    expect(mainOf((await getAs(w, MODEL(TRANSCRIBER))).text)).not.toContain(`href="${ENC(CONFIRM(TRANSCRIBER))}"`);
    expect(await text(w, MODEL("local-embedder-synthetic"))).toContain("Synthetic Origin · not yet read");
  });

  it("MO48: Choose the default for Ask offers the installed models that may answer, the current one chosen; choosing the current one says so and sends nothing", async () => {
    const w = await world();
    const page = await getAs(w, PICK);
    expect(page.status).toBe(200);
    const said = textOf(mainOf(page.text));
    expect(said).toContain("Choose the default for Ask");
    expect(said).toContain("Analysts don't choose a model in this release.");
    const radios = formsOf(page.text).flatMap((f) => f.inputs).filter((i) => i.includes('name="model"'));
    expect(radios.map((i) => /value="([^"]*)"/.exec(i)?.[1])).toEqual([EXTRACTOR, ASKER, LARGER]);
    expect(radios.find((i) => /\bchecked\b/.test(i))).toContain(`value="${ASKER}"`);
    w.conduit.calls.splice(0);
    const same = await getAs(w, CONFIRM(ASKER));
    expect(same.status).toBe(303);
    expect(writes(w.conduit)).toEqual([]);
    expect(await text(w, SECTION)).toContain(`${ASKER} is already the default for Ask.`);
    // A confirm posted by hand for that model is answered as the GET is: nothing sent, nothing audited (review2's S2 of 5c).
    w.conduit.calls.splice(0);
    const posted = await postAs(w, CONFIRM(ASKER), { confirm: "yes" });
    expect(posted.status).toBe(303);
    expect(writes(w.conduit)).toEqual([]);
    expect(await text(w, SECTION)).toContain(`${ASKER} is already the default for Ask.`);
  });

  it("MO49: the confirm step says what changes; Make it the default sends PUT /v1/admin/models/ask once, with the model alone, and the section says it is done", async () => {
    const w = await world();
    const said = await text(w, CONFIRM(LARGER));
    expect(said).toContain(`Make ${LARGER} the default for Ask?`);
    expect(said).toContain(`Now ${ASKER}`);
    expect(said).toContain(`After ${LARGER}`);
    expect(said).toContain("Answers already given keep the model that wrote them, and say which.");
    expect(said).toContain(`${LARGER} needs a GPU of 24 GB or more.`);
    w.conduit.calls.splice(0);
    const done = await postAs(w, CONFIRM(LARGER), { confirm: "yes" });
    expect(done.status).toBe(303);
    expect(writes(w.conduit)).toEqual([`PUT /v1/admin/models/ask ${JSON.stringify({ model: LARGER })}`]);
    const after = await text(w, SECTION);
    expect(after).toContain(`${LARGER} is now the default for Ask. New questions use it from now. The change is audited.`);
    // A model the view does not offer for Ask is a path nothing serves, and nothing is sent for it.
    w.conduit.calls.splice(0);
    expect((await postAs(w, CONFIRM(TRANSCRIBER), { confirm: "yes" })).status).toBe(404);
    expect((await getAs(w, CONFIRM(TRANSCRIBER))).status).toBe(404);
    expect(writes(w.conduit)).toEqual([]);
  });

  it("MO50: a choice the Conduit refuses is said in its own words on the confirm step, and nothing else changes", async () => {
    // The Conduit's own words (`model_admin.py`'s `set_ask_model`), which name no value sent (ruling 22).
    const notInstalled = "That model is not installed on this deployment, so Ask cannot run on it. The installed models are granite4:tiny-h, granite4:micro; one is added with ospreyflow models add. Nothing was changed.";
    const w = await world({ settingsAnswer: refusedBy(409, notInstalled) });
    const refused = await postAs(w, CONFIRM(LARGER), { confirm: "yes" });
    expect(refused.status).toBe(409);
    const said = textOf(mainOf(refused.text));
    expect(said).toContain(notInstalled);
    expect(said).toContain(`Make ${LARGER} the default for Ask?`);
    // Without confirm=yes nothing is sent: a path nothing serves, as the section's other confirmed writes answer it.
    w.conduit.calls.splice(0);
    expect((await postAs(w, CONFIRM(LARGER), {})).status).toBe(404);
    expect(writes(w.conduit)).toEqual([]);
  });

  it("MO51: before the first change, the engines whose key only deployment.env holds are named, with what the first change will need; with none, nothing is said", async () => {
    const w = await world({ view: viewBody({ source: "osprey.yaml", keys_to_enter_again: ["pr-alpha", "pr-beta"] }) });
    const said = await text(w, SECTION);
    expect(said).toContain(
      "Before you change anything here: the keys of Provider Alpha and Provider Beta are only in deployment.env. Once the first change is saved here, each must be entered again in Admin › Models.",
    );
    expect(await text(await world(), SECTION)).not.toContain("only in deployment.env");
  });

  it("MO51: the same warning on each page that leads to the first change: a model's own page that offers Make it the default, and the confirm step, refused or not (landing M's S3)", async () => {
    const warned = "the keys of Provider Alpha and Provider Beta are only in deployment.env. Once the first change is saved here, each must be entered again";
    const w = await world({ view: viewBody({ source: "osprey.yaml", keys_to_enter_again: ["pr-alpha", "pr-beta"] }) });
    expect(await text(w, MODEL(LARGER))).toContain(warned);
    expect(await text(w, CONFIRM(LARGER))).toContain(warned);
    const refused = await world({
      view: viewBody({ source: "osprey.yaml", keys_to_enter_again: ["pr-alpha", "pr-beta"] }),
      settingsAnswer: refusedBy(409, "Refused for this case. Nothing was changed."),
    });
    expect(textOf(mainOf((await postAs(refused, CONFIRM(LARGER), { confirm: "yes" })).text))).toContain(warned);
    // With no key held only in deployment.env, neither page says it.
    const clean = await world();
    expect(await text(clean, MODEL(LARGER))).not.toContain("only in deployment.env");
    expect(await text(clean, CONFIRM(LARGER))).not.toContain("only in deployment.env");
  });

  it("MO52: how a model is installed or removed names the server command, and nothing installs or removes a model from the screen", async () => {
    const w = await world();
    const page = await getAs(w, SECTION);
    const said = textOf(mainOf(page.text));
    expect(said).toContain("How a model is installed or removed");
    expect(said).toContain("ospreyflow models add <name>");
    expect(said).toContain("ospreyflow models remove <name>");
    expect(said).toContain("Nothing is installed from this screen.");
    expect(formsOf(page.text).some((f) => /install|remove-model|models\/add/.test(f.action))).toBe(false);
  });

  it("MO53: a person without the right to manage models: each new page and the choice are refused naming the right, and nothing is sent", async () => {
    const w = await world({ rights: ["administer_system"] });
    for (const path of [MODEL(ASKER), PICK, CONFIRM(LARGER)]) {
      w.conduit.calls.splice(0);
      expect(rightRefusalProblems(await getAs(w, path), "manage_models"), path).toEqual([]);
      expect(writes(w.conduit), path).toEqual([]);
    }
    w.conduit.calls.splice(0);
    expect(rightRefusalProblems(await postAs(w, CONFIRM(LARGER), { confirm: "yes" }), "manage_models")).toEqual([]);
    expect(calls(w.conduit).filter((c) => c.startsWith("PUT"))).toEqual([]);
  });

  it("MO54: by keyboard and with scripts off, the choice works: the picker is a plain GET form and the confirm step a plain POST, each with a submit button and no script", async () => {
    const w = await world();
    // Each form's own markup: its method, and a submit button inside it (the theme draws one as <button>).
    const formOf = (html: string, method: string): string | undefined =>
      [...mainOf(html).matchAll(/<form\b([^>]*)>([\s\S]*?)<\/form>/g)].find((f) => (f[1] as string).includes(`method="${method}"`))?.[2];
    const pickHtml = (await getAs(w, PICK)).text;
    expect(formsOf(pickHtml).find((f) => f.inputs.some((i) => i.includes('name="model"')))?.method).toBe("get");
    expect(formOf(pickHtml, "get")).toMatch(/<button\b/);
    const confirmHtml = (await getAs(w, CONFIRM(LARGER))).text;
    expect(formsOf(confirmHtml).find((f) => f.action === CONFIRM(LARGER))?.method).toBe("post");
    expect(formOf(confirmHtml, "post")).toMatch(/<button\b/);
    for (const path of [SECTION, MODEL(LARGER), PICK, CONFIRM(LARGER)]) {
      const html = mainOf((await getAs(w, path)).text);
      expect(html, path).not.toMatch(/<script\b|\son[a-z]+=|\sstyle=/);
    }
  });
});
