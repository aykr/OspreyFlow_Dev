/**
 * A source's governance and default marking edited by form on the GOV.UK tree (slice IS5b3; FUNCTIONS row `studio-sources`, page
 * `/studio/sources`; scenario SN, rows SN23 to SN32, written from `apps/workspace/src/ingest/sources/SourcePage.tsx` and
 * `GovernanceFields.tsx`, under SE2's marking rule). `tests/glass_trees/test_govuk_studio_sources_scenario.py` holds each row to a test
 * of its id here or in the walks.
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - the PATCH's body not exactly the form's `SourceGovernanceInput`; the banner not naming the pipelines; the page's copies drifting -> SN23
 *  - the route's `problems` replaced, or the form lost                                                                              -> SN24
 *  - a marking above the reader's clearance offered                                                                                   -> SN25
 *  - the default marking cleared as the empty string                                                                                  -> SN26
 *  - the default marking's button gated on React's single right                                                                       -> SN27
 *  - a race re-sending the person's values, or not said                                                                               -> SN28
 *  - a refused read or write drawn with what it refused; a composite told as "not available"                                         -> SN29
 *  - an edit not checked for its anti-forgery token                                                                                   -> SN30
 */
import { afterEach, describe, expect, it } from "vitest";

import { governanceBody, governanceFormOf } from "../../server/views/sourceGovernanceWords.js";
import { ALL_RIGHTS, CASE_ID, DATASET, person, textOf, world } from "../support/studioWorld.js";
import type { World } from "../support/studioWorld.js";
import { seedGovernance } from "./sourceGovernanceConduit.js";
import { SOURCES, source } from "./studioSourcesConduit.js";


const RIGHTS = [...ALL_RIGHTS];
const MARKED = (): Record<string, unknown> =>
  source({ handling: { classification: "OFFICIAL-SENSITIVE", handling_code: "HC-1", originator: "Harbour team", owning_unit: "unit-1", units: ["unit-1", "unit-2"] }, legal_basis: "Synthetic test basis" });

const open: World[] = [];
async function make(over: Parameters<typeof person>[0] = {}, needsAttention: string[] = ["Calls into events"], raceOn: string[] = []): Promise<World> {
  const w = await world(person({ rights: RIGHTS, sources: [MARKED(), ...SOURCES().slice(1)], clearance: "SECRET", ...over }), [], { tree: "govuk" });
  seedGovernance(w.me, { needsAttention, raceOn });
  open.push(w);
  return w;
}
afterEach(async () => {
  while (open.length > 0) await open.pop()?.stop();
});

const edit = (what: string, id = "src-calls"): string => `/studio/sources?dataset=${DATASET}&source=${id}&edit=${what}`;
const sourcePage = `/studio/sources?dataset=${DATASET}&source=src-calls`;
const placeOf = (html: string): string => /<div class="studio-place">([\s\S]*)<\/div>\s*<div class="studio-after">/.exec(html)?.[1] ?? html;
const summaryOf = (html: string): string => textOf(/<div class="govuk-error-summary__body">([\s\S]*?)<\/div><\/div>/.exec(html)?.[1] ?? "");
const bannerOf = (html: string): string => textOf(/<div class="govuk-notification-banner__content">([\s\S]*?)<\/div>/.exec(html.slice(html.indexOf("<main")))?.[1] ?? "");
const writes = (w: World) => w.conduit.calls.filter((c) => c.method === "PATCH" || (c.method === "PUT" && c.path.endsWith("/default-marking")));
const checkedOf = (html: string, name: string): string | undefined => new RegExp(`name="${name}" type="radio" value="([^"]*)" checked`).exec(html)?.[1];
const radiosOf = (html: string, name: string): string[] => [...html.matchAll(new RegExp(`name="${name}" type="radio" value="([^"]*)"`, "g"))].map((m) => m[1] as string);
const FORM = {
  classification: "OFFICIAL-SENSITIVE",
  handling_code: "HC-1",
  originator: "Harbour team",
  owning_unit: "unit-1",
  units: "unit-1, unit-2",
  legal_basis: "A new synthetic basis",
  refresh_trigger: "manual",
  refresh_pattern: "",
  refresh_mode: "snapshot",
  refresh_dropped: "keep",
  refresh_watermark: "",
};
const post = (w: World, action: string, fields: Record<string, string>, csrf?: string | false) =>
  w.post("/studio/sources", { dataset: DATASET, source: "src-calls", action, ...fields }, csrf);

describe("A source's governance and default marking by form (Scenario SN)", () => {
  it("SN23: a handling part the form does not show (the per-row marking columns) is sent back as stored, never erased by a save", async () => {
    // Catch-up, 29 November 2026 (kind 2): the store replaces the whole handling (`sources.py`'s `_governed`), so a save that left
    // `handling_columns` out erased the per-row markings, and every later load marked every row at the source's one classification.
    const columns = { classification: "row_marking", owning_unit: "row_unit" };
    const stored = source({ handling: { ...(MARKED()["handling"] as Record<string, unknown>), handling_columns: columns }, legal_basis: "Synthetic test basis" });
    const w = await make({ sources: [stored, ...SOURCES().slice(1)] }, []);
    const done = await post(w, "governance", FORM);
    expect(done.status).toBe(303);
    const sent = writes(w).map((c) => JSON.parse(c.body) as { handling: Record<string, unknown> });
    expect(sent).toHaveLength(1);
    expect(sent[0]?.handling["handling_columns"]).toEqual(columns);
    expect(sent[0]?.handling["classification"]).toBe("OFFICIAL-SENSITIVE");
  });

  it("SN23: Edit governance sends one PATCH of exactly the form's SourceGovernanceInput; 303; the banner names the pipelines needing attention", async () => {
    // (The same inputs were compared with the React workspace's own functions until 0.7.5 slice D3 deleted it.)

    const w = await make();
    const form = placeOf((await w.get(edit("governance"))).text);
    expect(form).toContain('<h2 class="govuk-heading-l">Edit governance <span class="govuk-caption-m">Call records 2026</span></h2>');
    expect(checkedOf(form, "classification")).toBe("OFFICIAL-SENSITIVE");
    expect(form).toMatch(/<textarea class="govuk-textarea" id="governance-legal-basis" name="legal_basis" rows="3">Synthetic test basis<\/textarea>/);
    expect(form).toMatch(/name="units" type="text" value="unit-1, unit-2"/);
    const done = await post(w, "governance", FORM);
    expect(done.status).toBe(303);
    expect(done.headers["location"]).toBe(sourcePage);
    expect(writes(w).map((c) => [c.method, c.path, JSON.parse(c.body)])).toEqual([
      [
        "PATCH",
        `/v1/datasets/${DATASET}/sources/src-calls/governance`,
        {
          handling: { classification: "OFFICIAL-SENSITIVE", handling_code: "HC-1", originator: "Harbour team", owning_unit: "unit-1", units: ["unit-1", "unit-2"] },
          legal_basis: "A new synthetic basis",
          refresh: { trigger: "manual", pattern: null, mode: "snapshot", dropped_rows: "keep", watermark_column: null },
        },
      ],
    ]);
    expect(bannerOf((await w.get(sourcePage)).text)).toBe("Saved as version 3. These deployed pipelines now need attention until deployed again: Calls into events.");
    const none = await make({}, []);
    await post(none, "governance", FORM);
    expect(bannerOf((await none.get(sourcePage)).text)).toBe("Saved as version 3. No deployed pipeline needed attention.");
    // Something still to give: React's words, and nothing sent.
    const short = await post(w, "governance", { ...FORM, legal_basis: "  ", originator: "" });
    expect(short.status).toBe(400);
    expect(summaryOf(short.text)).toBe("Still to give: an originator, a legal basis.");
    expect(writes(w)).toHaveLength(1);
  });

  it("SN24: a marking lowered below the current one is refused in the route's problems, with the form kept and nothing written", async () => {
    const w = await make();
    const res = await post(w, "governance", { ...FORM, classification: "OFFICIAL" });
    expect(res.status).toBe(422);
    expect(summaryOf(res.text)).toBe("the marking is below the source's current marking, OFFICIAL-SENSITIVE: an edit never lowers a marking");
    expect(checkedOf(placeOf(res.text), "classification")).toBe("OFFICIAL");
    expect(placeOf(res.text)).toContain(">A new synthetic basis</textarea>");
    expect(textOf(res.text)).not.toContain("Try again");
  });

  it("SN25: only the scheme's classifications at or below the reader's clearance are offered; one above, sent by hand, is refused by the Conduit and said", async () => {
    const w = await make({ clearance: "OFFICIAL-SENSITIVE" });
    expect(radiosOf(placeOf((await w.get(edit("governance"))).text), "classification")).toEqual(["OFFICIAL", "OFFICIAL-SENSITIVE"]);
    expect(radiosOf(placeOf((await w.get(edit("default-marking"))).text), "default_marking")).toEqual(["", "OFFICIAL", "OFFICIAL-SENSITIVE"]);
    const res = await post(w, "governance", { ...FORM, classification: "SECRET" });
    expect(writes(w)).toHaveLength(1);
    expect(res.status).toBe(422);
    expect(summaryOf(res.text)).toBe("the marking is above your clearance: a source's rows are never marked higher than the person declaring it may read");
  });

  it("LM1 (R125): Markings and handling codes, a leaf of Pipelines: with a source, its marking and handling code first in the governance form, the leaf open; with none, Choose a source", async () => {
    const w = await make({ clearance: "OFFICIAL-SENSITIVE" });
    const leaf = `/studio/sources?dataset=${DATASET}&source=src-calls&view=markings`;
    const res = await w.get(leaf);
    expect(res.status).toBe(200);
    const place = placeOf(res.text);
    // The form is the source's own governance form: the marking and the handling code first, as the prototype draws them.
    expect(radiosOf(place, "classification")).toEqual(["OFFICIAL", "OFFICIAL-SENSITIVE"]);
    expect(place.indexOf('name="classification"')).toBeLessThan(place.indexOf('name="handling_code"'));
    expect(place.indexOf('name="handling_code"')).toBeLessThan(place.indexOf('name="legal_basis"'));
    // The leaf's own heading, as the prototype draws it (the leaves review's S1, found in the pairs): the page is "Markings and
    // handling codes", the source named under it, and "Edit governance" is not said, once or twice.
    expect(textOf(/<h1[^>]*>([\s\S]*?)<\/h1>/.exec(res.text)?.[1] ?? "")).toBe("Markings and handling codes");
    expect(textOf(/<h2 class="govuk-heading-l">([\s\S]*?)<\/h2>/.exec(place)?.[1] ?? "")).toBe("Call records 2026");
    expect(res.text).not.toContain("Edit governance");
    // The leaves review's S4: the prototype's own words over the form, now true (ADR-140 Amendment 28).
    expect(textOf(place)).toContain(
      "Every item a pipeline loads gets a marking, and handling codes where needed. You can only set what is within your own clearance and codes.",
    );
    // The leaves review's S5: a source id the page cannot use is the 404, said directly, with nothing asked of a source.
    const before = w.conduit.calls.length;
    const bad = await w.get(`/studio/sources?dataset=${DATASET}&source=..&view=markings`);
    expect(bad.status).toBe(404);
    expect(w.conduit.calls.slice(before).filter((c) => /\/sources\/[^/]+/.test(c.path))).toEqual([]);
    const nav = /<nav[^>]*aria-label="Load data(?:&#39;|')s pages"[^>]*>([\s\S]*?)<\/nav>/.exec(res.text)?.[1] ?? "";
    expect(textOf(/<strong[^>]*aria-current="page"[^>]*>([\s\S]*?)<\/strong>/.exec(nav)?.[1] ?? "")).toBe("Markings and handling codes");
    // With no source: Choose a source, each linking to this leaf for that source.
    const chooser = placeOf((await w.get(`/studio/sources?dataset=${DATASET}&view=markings`)).text);
    expect(textOf(chooser)).toContain("Choose a source");
    expect(chooser).toContain(`href="/studio/sources?dataset=${DATASET}&amp;source=src-calls&amp;view=markings"`);
  });

  it("LM2 (R125): from the leaf, a marking above the reader's clearance, sent by hand, is refused in the Conduit's words, at the form", async () => {
    const w = await make({ clearance: "OFFICIAL-SENSITIVE" });
    await w.get(`/studio/sources?dataset=${DATASET}&source=src-calls&view=markings`);
    const res = await post(w, "governance", { ...FORM, classification: "SECRET" });
    expect(res.status).toBe(422);
    expect(summaryOf(res.text)).toBe("the marking is above your clearance: a source's rows are never marked higher than the person declaring it may read");
  });

  it("LM6 (R125; the leaves re-check's S1): a save refused from the leaf is said on the leaf, its heading and lede kept", async () => {
    const w = await make({ clearance: "OFFICIAL-SENSITIVE" });
    const leaf = placeOf((await w.get(`/studio/sources?dataset=${DATASET}&source=src-calls&view=markings`)).text);
    // The leaf's form says where it was posted from, so its answer is drawn as the leaf.
    expect(leaf).toMatch(/<input type="hidden" name="view" value="markings">/);
    const res = await post(w, "governance", { ...FORM, classification: "SECRET", view: "markings" });
    expect(res.status).toBe(422);
    expect(textOf(/<h1[^>]*>([\s\S]*?)<\/h1>/.exec(res.text)?.[1] ?? "")).toBe("Markings and handling codes");
    expect(res.text).not.toContain("Edit governance");
    expect(textOf(placeOf(res.text))).toContain(
      "Every item a pipeline loads gets a marking, and handling codes where needed. You can only set what is within your own clearance and codes.",
    );
    expect(summaryOf(res.text)).toBe("the marking is above your clearance: a source's rows are never marked higher than the person declaring it may read");
    // From the edit page (no view posted), the edit page's own heading, as before.
    const edit = await post(w, "governance", { ...FORM, classification: "SECRET" });
    expect(textOf(/<h1[^>]*>([\s\S]*?)<\/h1>/.exec(edit.text)?.[1] ?? "")).toBe("Edit governance");
  });

  it("LM3 (ADR-140 Amendment 28, C-2237): the form offers the open codes, the restricted codes the reader receives and the one the source keeps; a restricted code sent by hand is refused in the Conduit's words", async () => {
    const codesOf = (html: string): string[] =>
      [...(/<select[^>]*name="handling_code"[^>]*>([\s\S]*?)<\/select>/.exec(html)?.[1] ?? "").matchAll(/<option value="([^"]+)"/g)].map((m) => m[1] as string);
    // No code of their own: HC-1, open, is offered; HC-2, restricted, is not.
    const none = await make({ clearance: "SECRET" });
    expect(codesOf(placeOf((await none.get(`/studio/sources?dataset=${DATASET}&source=src-calls&view=markings`)).text))).toEqual(["HC-1"]);
    // A source keeping HC-2, the same reader: the open HC-1 as well as the kept HC-2 (an open code needs no receiving).
    const keeps = await make({ clearance: "SECRET", sources: [source({ handling: { ...(MARKED()["handling"] as Record<string, unknown>), handling_code: "HC-2" }, legal_basis: "Synthetic test basis" })] });
    expect(codesOf(placeOf((await keeps.get(`/studio/sources?dataset=${DATASET}&source=src-calls&view=markings`)).text))).toEqual(["HC-1", "HC-2"]);
    // Receiving HC-2: both.
    const held = await make({ clearance: "SECRET", receivableCodes: ["HC-2"] });
    expect(codesOf(placeOf((await held.get(edit("governance"))).text))).toEqual(["HC-1", "HC-2"]);
    // HC-2 sent by hand by the reader who may not receive it: refused, said at the form.
    const res = await post(none, "governance", { ...FORM, handling_code: "HC-2" });
    expect(res.status).toBe(422);
    expect(summaryOf(res.text)).toBe("the handling code HC-2 is restricted to those who receive it, in the rows' own unit, and you may not read rows given it: a source's rows are never given a code the person declaring it could not read");
  });

  it("LM4 (the conductor's ruling Q1): a source with no handling code is saved with no code by a reader who may receive none", async () => {
    const codeless = source({ handling: { classification: "OFFICIAL-SENSITIVE", originator: "Harbour team", owning_unit: "unit-1", units: ["unit-1"] }, legal_basis: "Synthetic test basis" });
    const w = await world(person({ rights: RIGHTS, sources: [codeless], clearance: "SECRET" }), [], { tree: "govuk" });
    seedGovernance(w.me, { needsAttention: [] });
    open.push(w);
    const res = await post(w, "governance", { ...FORM, handling_code: "" });
    expect(res.status, summaryOf(res.text)).toBe(303);
    expect(writes(w)).toHaveLength(1);
  });

  it("LM5 (the conductor's ruling S-R1): a source's code left out of the form is refused in the Conduit's words: never a way to drop a code", async () => {
    const w = await make({ clearance: "SECRET" });
    const res = await post(w, "governance", { ...FORM, handling_code: "" });
    expect(res.status).toBe(422);
    expect(summaryOf(res.text)).toBe("the handling code is left out, which would remove the source's code HC-1: an edit never removes a handling code");
  });

  it("SN26: the default marking set, then cleared: a PUT of exactly {default_marking} each time, null to clear", async () => {
    const w = await make();
    const form = placeOf((await w.get(edit("default-marking"))).text);
    expect(form).toMatch(/<input class="govuk-radios__input" id="default-marking-none" name="default_marking" type="radio" value="" checked>/);
    expect((await post(w, "default-marking", { default_marking: "SECRET" })).status).toBe(303);
    expect(bannerOf((await w.get(sourcePage)).text)).toBe("Saved as version 3. These deployed pipelines now need attention until deployed again: Calls into events.");
    expect((await post(w, "default-marking", { default_marking: "" })).status).toBe(303);
    expect(writes(w).map((c) => [c.method, JSON.parse(c.body)])).toEqual([
      ["PUT", { default_marking: "SECRET" }],
      ["PUT", { default_marking: null }],
    ]);
    // Refused in the route's problems: below the source's own marking.
    const low = await post(w, "default-marking", { default_marking: "OFFICIAL" });
    expect(low.status).toBe(422);
    expect(summaryOf(low.text)).toBe("the default marking is below the source's own marking, OFFICIAL-SENSITIVE: a default never lowers a marking");
  });

  it("SN27: the rights are the route's, all of them, said before the post; a post made all the same is refused by the Conduit", async () => {
    const noPublish = await make({ rights: RIGHTS.filter((r) => r !== "publish_pipelines") });
    const p = placeOf((await noPublish.get(edit("default-marking"))).text);
    expect(p).toMatch(/value="default-marking" disabled aria-describedby="why-default-marking">Save the default marking<\/button>\s*<p id="why-default-marking" class="govuk-hint" data-why-not>You need Publish pipelines\./);
    const forged = await post(noPublish, "default-marking", { default_marking: "SECRET" });
    expect(writes(noPublish)).toHaveLength(1);
    expect(forged.status).toBe(403);
    expect(textOf(placeOf(forged.text))).toBe("Changing this source is not available to you: it needs rights you do not hold, or the dataset is not one of yours.");
    // The default marking needs Edit pipelines too (the Source author role), which React's control does not ask: without it the source
    // is not read at all (its read needs the role), so neither form is drawn.
    const noEdit = await make({ rights: RIGHTS.filter((r) => r !== "edit_pipelines") });
    const unread = await noEdit.get(edit("default-marking"));
    expect(unread.status).toBe(403);
    expect(textOf(placeOf(unread.text))).toBe("Reading the sources is not available to you: it needs rights you do not hold, or the dataset is not one of yours.");
    // Governance needs Add ingest files too, which React's button does not ask.
    const noAdd = await make({ rights: RIGHTS.filter((r) => r !== "add_ingest_files") });
    const g = await noAdd.get(edit("governance"));
    expect(g.status).toBe(403);
  });

  it("SN28: a race (409 source_changed) is said, the form read again, and the person's values listed beside it, never re-sent", async () => {
    const w = await make({}, [], ["src-calls"]);
    const res = await post(w, "governance", FORM);
    expect(res.status).toBe(409);
    expect(summaryOf(res.text)).toBe("This source was changed since you opened it. Its governance is shown as it is now; make your change again.");
    const p = placeOf(res.text);
    // The form as stored now, and what the person typed, said beside it.
    expect(p).toContain(">Synthetic test basis</textarea>");
    expect(textOf(p)).toContain("What you entered, not saved: Legal basis: A new synthetic basis");
    expect(writes(w)).toHaveLength(1);
  });

  it("SN29: every read and write is the person's: a dataset not theirs, an unknown source and a composite, each in one sentence or its words", async () => {
    const plain = (html: string): string =>
      html.replace(/nonce="[^"]*"/g, "").replace(/<meta name="csrf-token" content="[^"]*">/, "").replace(/name="_csrf" value="[^"]*"/g, "").split("src-elsewhere").join("src-none");
    const w = await make();
    for (const what of ["governance", "default-marking"]) {
      const elsewhere = await w.get(edit(what, "src-elsewhere"));
      const nowhere = await w.get(edit(what, "src-none"));
      expect(elsewhere.status, what).toBe(404);
      expect(plain(elsewhere.text), what).toBe(plain(nowhere.text));
      expect(textOf(placeOf(nowhere.text))).toBe("Reading the sources is not available to you: it needs rights you do not hold, or the dataset is not one of yours.");
    }
    const forged = await w.post("/studio/sources", { dataset: DATASET, source: "src-none", action: "governance", ...FORM });
    expect(forged.status).toBe(404);
    expect(textOf(placeOf(forged.text))).toBe("Changing this source is not available to you: it needs rights you do not hold, or the dataset is not one of yours.");
    const denied = await make({ datasetsDenied: [DATASET] });
    expect((await denied.get(edit("governance"))).status).toBe(404);
    // A composite: the Conduit's words, not "not available".
    const composite = await make({ datasetKind: "composite" });
    const no = await post(composite, "governance", FORM);
    expect(no.status).toBe(409);
    expect(summaryOf(no.text)).toContain("read-only for now");
  });

  it("SN30: an edit without its anti-forgery token is refused, and the Conduit is never asked", async () => {
    const w = await make();
    expect((await post(w, "governance", FORM, false)).status).toBe(403);
    expect((await post(w, "default-marking", { default_marking: "SECRET" }, false)).status).toBe(403);
    expect(writes(w)).toEqual([]);
  });
});
