/**
 * The test kit's scripts-off pass (0.7.5 foundation, slice K3): a page's action is taken the way a browser with scripts off
 * takes it, by submitting its form or following its link as served, and nothing else.
 *
 * Which test fails if the pass is broken (rule 15, planted pages):
 *  - a form whose only button needs a script is submitted anyway                                   -> K3b
 *  - a field the served form does not have is sent anyway (a script would have had to add it)     -> K3c
 *  - a link to "#" or to a script is followed anyway                                               -> K3d
 *  - a real form is not submitted with its own hidden fields, or its redirect is not followed     -> K3a
 */
import type { Router } from "express";
import { afterEach, describe, expect, it } from "vitest";

import { closeAll, openPage } from "./page.js";
import { follow, submit } from "./scriptsOff.js";

afterEach(closeAll);

const shell = (body: string): string => `<!DOCTYPE html><html lang="en"><head><title>Planted</title></head><body><main>${body}</main></body></html>`;

function planted(router: Router): void {
  router.get("/kit/form", (_req, res) => {
    const token = String(res.locals["csrfToken"] ?? "");
    res.send(
      shell(`<form method="post" action="/kit/form"><input type="hidden" name="_csrf" value="${token}"><label for="who">Who</label><input id="who" name="who"><button type="submit">Save</button></form>`),
    );
  });
  router.post("/kit/form", (req, res) => {
    res.redirect(303, `/kit/done?who=${encodeURIComponent(String((req.body as Record<string, unknown>)["who"] ?? ""))}`);
  });
  router.get("/kit/done", (req, res) => {
    res.send(shell(`<p>Saved ${String(req.query["who"] ?? "")}</p><a href="/kit/form">Again</a> <a href="#">Top</a> <a href="javascript:void(0)">Run</a>`));
  });
  router.get("/kit/script-only", (_req, res) => {
    res.send(shell(`<form method="post" action="/kit/form"><label for="who">Who</label><input id="who" name="who"><button type="button">Save</button></form>`));
  });
}

const open = (path: string) => openPage(path, { recording: { answers: [] }, app: { extraRoutes: planted } });

describe("the kit's scripts-off pass", () => {
  it("K3a: submits the served form with its own hidden fields, and follows the redirect", async () => {
    const page = await open("/kit/form");
    const after = await submit(page, { button: "Save" }, { who: "Robin" });
    expect(after.status).toBe(200);
    expect(after.text).toContain("Saved Robin");
    const again = await follow(after, "Again");
    expect(again.text).toContain("Who");
  });

  it("K3b: a form whose only button is a script's fails, naming the button", async () => {
    const page = await open("/kit/script-only");
    await expect(submit(page, { button: "Save" }, { who: "Robin" })).rejects.toThrow(/no submit button "Save"/);
  });

  it("K3c: a field the served form does not have fails, naming it", async () => {
    const page = await open("/kit/form");
    await expect(submit(page, { button: "Save" }, { who: "Robin", added: "by a script" })).rejects.toThrow(/no field "added"/);
  });

  it("K3d: a link to # or to a script fails, naming the link", async () => {
    const page = await open("/kit/form");
    const done = await submit(page, { button: "Save" }, { who: "Robin" });
    await expect(follow(done, "Top")).rejects.toThrow(/"Top" goes nowhere without a script/);
    await expect(follow(done, "Run")).rejects.toThrow(/"Run" goes nowhere without a script/);
  });
});
