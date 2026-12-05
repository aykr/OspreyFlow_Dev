/**
 * Admin's open display findings from 0.7.0 (0.7.5 batch 5, slice A12): each was recorded for the owner and left as built; the brief of
 * 2 December 2026 gives the display ones to this batch and the access ones to the security batch. Each is taken here by the reading
 * that shows less, never more: words the page cannot vouch for are withheld and said to be withheld (rule 2: nothing dropped unsaid).
 *
 *  - AD3n: the update check's own failure text is drawn as written, and can hold the checkout's origin with a credential in it.
 *  - AD3o: an engine's address is drawn as sent, on the list, its page and its edit form, and can hold a key (`user:key@`, `?api-key=`).
 *  - AD3l: the scheduler's refusal reasons are drawn as written, and the Conduit puts a schedule owner's name in them.
 *  - AD3e1 (point 3): a refusal the identity store makes of an access save (`setter_cannot_set`, `entra_holds_accounts`) is drawn as the
 *    page of a path nothing serves, so a giver who may read the page is told it does not exist.
 *
 * Which test fails if it is broken (rule 12): DF1 to DF4, one a finding, each with the planted value in the shape the Conduit sends it.
 */
import { afterEach, describe, expect, it } from "vitest";

import { closeAll, openPage, recording } from "../kit/page.js";
import type { Recording } from "../kit/page.js";
import { checkPage } from "../kit/pageRules.js";
import { submit } from "../kit/scriptsOff.js";
import type { ModelsConduit } from "../govuk/adminModelsConduit.js";
import { modelsWorld, postAs } from "../govuk/adminModelsWorld.js";

afterEach(closeAll);

/** A captured recording with one answer's body changed. */
function changed(name: string, request: string, change: (body: Record<string, unknown>) => void): Recording {
  const rec = recording(name);
  const answer = rec.answers.find((a) => a.request === request);
  if (answer === undefined) throw new Error(`${name} holds no ${request}`);
  change(answer.body as Record<string, unknown>);
  return rec;
}

const SECRET = "tok-synthetic-0000";
const KEY = "sk-synthetic-0000";

describe("Admin's display findings", () => {
  it("DF1 (AD3n): the update check's failure is said, its own words (which can hold a credential) are not", async () => {
    const rec = changed("admin-system", "GET /v1/admin/system", (b) => {
      b["update"] = { current: "v0.7.0", checked_at: "2026-11-27T09:00:00Z", latest: null, update_available: false, notes: null, url: null, problem: `The check could not reach https://builder:${SECRET}@git.example.test/releases (timed out).` };
    });
    const page = await openPage("/admin?section=system", { recording: rec });
    expect(page.status).toBe(200);
    expect(page.html).not.toContain(SECRET);
    expect(page.html).not.toContain("builder:");
    expect(page.text).toContain("The last update check could not answer.");
    expect(page.text).toContain("Its own words are not shown here, as they can hold an address with a credential in it.");
    await checkPage(page);
  });

  it("DF2 (AD3o): an engine's address is drawn without the parts that can hold a key, on its list, its page and its edit form", async () => {
    const address = `https://user:${KEY}@llm.example.test/v1?api-key=${KEY}`;
    const rec = changed("admin-models", "GET /v1/admin/models", (b) => {
      const engine = (b["engines"] as { provider: Record<string, unknown> }[])[0];
      if (engine) engine.provider["api_base"] = address;
    });
    for (const path of ["/admin?section=models", "/admin?section=models&engine=pr-alpha", "/admin?section=models&engine=pr-alpha&edit=1"]) {
      const page = await openPage(path, { recording: rec });
      expect(page.status, path).toBe(200);
      expect(page.html, path).not.toContain(KEY);
      expect(page.html, path).not.toContain("user:");
      expect(page.html, path).toContain("https://llm.example.test/v1");
      expect(page.text, path).toContain("part of this address is not shown");
    }
  });

  it("DF5 (AD3o): the edit form sent back with the address unchanged keeps the address the Conduit holds; a changed one is sent as typed", async () => {
    const held = `https://user:${KEY}@llm.example.test/v1?api-key=${KEY}`;
    const view = changed("admin-models", "GET /v1/admin/models", (b) => {
      const engine = (b["engines"] as { provider: Record<string, unknown> }[])[0];
      if (engine) engine.provider["api_base"] = held;
    }).answers.find((a) => a.request === "GET /v1/admin/models")?.body as Record<string, unknown>;
    const conduits: ModelsConduit[] = [];
    try {
      const w = await modelsWorld(conduits, { view });
      const form = { label: "Provider Alpha", role_extraction: "pr-alpha-model-synthetic", privacy_contract: "yes", contract_reference: "DPA-0000-synthetic" };
      const sentAddress = (): unknown => {
        const put = w.conduit.calls.filter((c) => c.method === "PUT").at(-1);
        return (JSON.parse(put?.body ?? "{}") as { provider?: { api_base?: unknown } }).provider?.api_base;
      };
      await postAs(w, "/admin?section=models&engine=pr-alpha&edit=1", { ...form, api_base: "https://llm.example.test/v1" });
      expect(sentAddress()).toBe(held);
      await postAs(w, "/admin?section=models&engine=pr-alpha&edit=1", { ...form, api_base: "https://other.example.test/v2" });
      expect(sentAddress()).toBe("https://other.example.test/v2");
    } finally {
      while (conduits.length > 0) await conduits.pop()?.stop();
    }
  });

  it("DF3 (AD3l): the scheduler's refusals are counted, and their reasons (which can name a person) are not drawn", async () => {
    const rec = changed("admin-operations", "GET /v1/admin/operations/runs?days=7", (b) => {
      (b["scheduler"] as Record<string, unknown>)["refused"] = [
        { reason: "the schedule's owner, Owner Synthetic, no longer holds Run pipelines", count: 2 },
        { reason: "the dataset's quota was reached", count: 3 },
      ];
    });
    const page = await openPage("/admin?section=operations", { recording: rec });
    expect(page.status).toBe(200);
    expect(page.text).not.toContain("Owner Synthetic");
    expect(page.text).toContain("5 runs were refused by the scheduler.");
    expect(page.text).toContain("Their reasons can name a person, so they are not shown here: Audit records each one.");
  });

  it("DF4 (AD3e1): the identity store's refusals of an access save are said on the form, never the page of a path nothing serves", async () => {
    for (const [status, error, said] of [
      [403, "setter_cannot_set", "This deployment's sign-in does not let these be set here: the organisation's identity service holds them."],
      [409, "entra_holds_accounts", "The organisation's identity service holds this account: change it there."],
    ] as const) {
      const rec = recording("admin-people");
      rec.answers.push({ request: "PUT /v1/admin/people/p-alex/access", status, body: { detail: { error, detail: "refused by the identity store" } } });
      const page = await openPage("/admin?section=people&person=p-alex", { recording: rec });
      const after = await submit(page, { button: "Save access" }, { clearance: "OFFICIAL", org_unit: "unit-north" });
      expect(after.status, error).toBe(status);
      expect(after.text, error).not.toContain("Page not found");
      expect(after.text, error).toContain(said);
      expect(after.text, error).not.toContain(error);
    }
  });
});
