/**
 * Admin's refusals say which right (0.7.5 batch 5, slice A11; REQ-044; the F1 look's finding 3): where a person lacks a right, the page
 * says which right and how to ask for it, never "Page not found". Run with the kit against recorded answers.
 *
 * The line it keeps (rule 3; the owner's ruling of 24 November 2026, "a non-viewer gets 404, the same as a missing thing"): only a
 * refusal the Conduit itself gives as `right_required` is said, and it names only the right. An item the person may not see (a dataset
 * of another unit, a person not in the list) is still the page of a path nothing serves, and the refusal asks the Conduit nothing more.
 *
 * Which test fails if it is broken (rule 12):
 *  - a section refused for want of a right drawn as "Page not found", or naming no right                 -> RF1
 *  - the refusal asking the Conduit anything after the refusal (the side navigation's rights, the frame)  -> RF1
 *  - a refusal deeper in a section (the owners' form needs Manage people) drawn as "Page not found"       -> RF2
 *  - the Admin index offered to nobody drawn as "Page not found"                                         -> RF3
 *  - an item the person may not see said as anything but the page of a path nothing serves               -> RF4
 *  - the way to ask (REQ-043) missing when the deployment names one, or a link to nowhere when it does not -> RF5
 */
import { afterEach, describe, expect, it } from "vitest";

import { closeAll, openPage } from "../kit/page.js";
import type { Recording } from "../kit/page.js";
import { announced, checkPage } from "../kit/pageRules.js";

afterEach(closeAll);

const refused = (right: string) => ({ status: 403, body: { detail: { error: "right_required", right } } });
const SCHEME = { request: "GET /v1/handling-scheme", status: 404, body: { detail: "Not Found" } };
const HELP = "https://help.example.org/account";

const datasetsRefused: Recording = { answers: [{ request: "GET /v1/admin/datasets", ...refused("administer_system") }, SCHEME] };

describe("Admin's refusals say which right", () => {
  it("RF1: a section the Conduit refuses for want of a right names it, says how to ask, and asks nothing more", async () => {
    const page = await openPage("/admin?section=datasets", { recording: datasetsRefused });
    expect(page.status).toBe(403);
    expect(page.text).not.toContain("Page not found");
    expect(page.text).toContain("You need the right Administer system to open Admin: Datasets.");
    expect(announced(page.html)).toContain("Administer system");
    expect(page.calls).toEqual(["GET /v1/admin/datasets"]);
    await checkPage(page);
  });

  it("RF2: a section's own page (Invite a person) refused for want of another right names that right", async () => {
    const rec: Recording = { answers: [{ request: "GET /v1/admin/sign-in", ...refused("manage_people") }, SCHEME] };
    const page = await openPage("/admin?section=people&invite=1", { recording: rec });
    expect(page.status).toBe(403);
    expect(page.text).not.toContain("Page not found");
    expect(page.text).toContain("You need the right Manage people to open Admin: People and roles.");
    expect(page.calls).toEqual(["GET /v1/admin/sign-in"]);
  });

  it("RF3: the index, for a person no section is offered to, says Admin needs an administration right", async () => {
    const rec: Recording = { answers: [{ request: "GET /v1/me/rights", status: 200, body: { rights: ["investigate", "create_case"] } }, SCHEME] };
    const page = await openPage("/admin", { recording: rec });
    expect(page.status).toBe(403);
    expect(page.text).not.toContain("Page not found");
    expect(page.text).toContain("Admin needs an administration right, such as Manage people or Administer system.");
    await checkPage(page);
  });

  it("RF4: an item the person may not see is still the page of a path nothing serves", async () => {
    const rec: Recording = { answers: [{ request: "GET /v1/admin/datasets", status: 200, body: [] }, { request: "GET /v1/admin/datasets/ds-elsewhere/authors", status: 404, body: { error: "dataset_not_found", detail: "There is no such dataset." } }, SCHEME] };
    const page = await openPage("/admin?section=datasets&dataset=ds-elsewhere", { recording: rec });
    expect(page.status).toBe(404);
    expect(page.text).toContain("Page not found");
    expect(page.text).not.toMatch(/You need the right/);
  });

  it("RF5 (REQ-043): the refusal links the deployment's own help with accounts when it names one, and says whom to ask when it does not", async () => {
    const withHelp = await openPage("/admin?section=datasets", { recording: datasetsRefused, app: { frame: { phase: "none", accountHelp: HELP } } });
    expect(withHelp.html).toContain(`href="${HELP}"`);
    expect(withHelp.text).toContain("Ask an administrator to give it to you: Help with your account");
    const without = await openPage("/admin?section=datasets", { recording: datasetsRefused });
    expect(without.html).not.toContain("Help with your account");
    expect(without.text).toContain("Ask an administrator to give it to you: the person who looks after accounts on this service.");
  });
});
