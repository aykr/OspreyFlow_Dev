/**
 * The panel frame refuses a side panel whose id is not one of the workspace's four, in words (`tree-govuk/panel-frame.njk`): the render
 * fails with a sentence naming the id and the four, never a call to a name nothing defines, which printed "Unable to call
 * `panel_frame_refuses_an_id_outside_the_workspaces_four`, which is undefined" in CI (G4's run 47652832107, test-pages). The page's
 * own answer, a 500 with no frame, is `keyboard/panel-frames.spec.ts`'s; this is what the server is told.
 *
 * Which test fails if it is broken (rule 12): the refusal gone (a panel left out, or drawn, in silence), or said as an undefined call
 * -> both cases below. Run through the real app (`createApp`), whose template environment registers `refuse`.
 */
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { build } from "../support/build.js";

const VIEW = `{% from "panel-frame.njk" import panelFrame %}{% call(part) panelFrame(frame) %}{{ part }}{% endcall %}`;

function rendered(panels: { id: string; title: string }[]): Promise<{ html?: string; error?: string }> {
  const folder = mkdtempSync(join(process.env["TMPDIR"] ?? tmpdir(), "panel-frame-refusal-"));
  writeFileSync(join(folder, "panel-frame-refusal.njk"), VIEW);
  const { app } = build({ viewDirs: [folder] });
  return new Promise((resolve) => {
    app.render("panel-frame-refusal", { frame: { side: { name: "side panel", panels } } }, (error, html) =>
      resolve(error ? { error: error.message } : { html }),
    );
  });
}

describe("the panel frame's refusal of an id outside the workspace's four", () => {
  it("an unknown id fails the render with a sentence naming it and the four", async () => {
    const { error } = await rendered([{ id: "inspector", title: "Inspector" }, { id: "notes", title: "Notes" }]);
    expect(error).toContain("A side panel's id is one of inspector, metrics, query-builder and connections, not notes.");
    expect(error).not.toMatch(/undefined/);
  });

  it("the four render, the refusal taking nothing from them", async () => {
    const { html, error } = await rendered([{ id: "metrics", title: "Metrics" }, { id: "inspector", title: "Inspector" }]);
    expect(error).toBeUndefined();
    expect(html).toContain("data-panel-frames");
  });
});
