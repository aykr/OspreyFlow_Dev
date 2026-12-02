/**
 * REQ-064 (workbook, 1 December 2026): "It is clear which case to open." (0.7.5 batch 3, slice C3.)
 *
 * Reading taken: the list stays in the Conduit's order (scenario CS1: nothing on the page sorts), its opening words say what to do,
 * and the case the person last opened (the session's `lastCaseId`, which Home's "Continue:" already reads, ruling R18) is marked in
 * words beside its name, so a person returning sees where they were. A case the person has not opened is marked nowhere.
 *
 * Which test fails if this is broken (rule 15):
 *  - no words saying what to do with the list                                         -> C3a
 *  - the marker missing, on the wrong case, or on a case before any is opened        -> C3b
 */
import { afterEach, describe, expect, it } from "vitest";
import { JSDOM } from "jsdom";

import { closeAll, openPage } from "../kit/page.js";
import { checkPage } from "../kit/pageRules.js";
import { request } from "../support/http.js";
import { textOf } from "../support/studioWorld.js";

afterEach(closeAll);

/** Each row's header words, in order. */
function rowHeaders(html: string): string[] {
  const doc = new JSDOM(html).window.document;
  return Array.from(doc.querySelectorAll("main tbody th")).map((th) => (th.textContent ?? "").replace(/\s+/g, " ").trim());
}

describe("which case to open (REQ-064, slice C3)", () => {
  it("C3a: the list says what to do with it, and no case is marked before one is opened", async () => {
    const list = await openPage("/cases", { recording: "case-page" });
    expect(list.status).toBe(200);
    expect(list.text).toContain("Open a case to work on it: its name takes you to its page.");
    expect(rowHeaders(list.html)).toEqual(["Quay lights", "Ferry routes"]);
    await checkPage(list);
  });

  it("C3b: after a case is opened, the list marks it in words as the one last opened, and keeps the Conduit's order", async () => {
    const opened = await openPage("/cases?case=c-quay", { recording: "case-page" });
    expect(opened.status).toBe(200);
    const res = await request(opened.app).get("/cases").set("Cookie", opened.cookie);
    expect(res.status).toBe(200);
    expect(rowHeaders(res.text)).toEqual(["Quay lights You last opened this case", "Ferry routes"]);
    expect(textOf(res.text).match(/You last opened this case/g)).toHaveLength(1);
    await checkPage({ html: res.text, url: "/cases" });
  });
});
