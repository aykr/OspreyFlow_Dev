/**
 * FE7: About says what the service is for (R99), and the three explainers (R91: "Three explainers from one text: Administrator 'How
 * access works', Data engineer 'How data reaches a dataset', Analyst 'How cases and data work', each the first chapter of its guide and
 * linked as 'How this works' from the role's screens") are one page, `/how-this-works`, linked from About. The links from each role's
 * screens (its Home card, the administrator's Welcome step) are not added: R93 moved them to 0.7.6. The page is words alone: it reads nothing from the Conduit, so it says the same to every signed-in
 * person, and a request without a session goes to sign-in as every page's does (rule 4: its one access check).
 */
import type { Express } from "express";
import { JSDOM } from "jsdom";
import { describe, expect, it } from "vitest";

import { createApp } from "../../server/app.js";
import { PAGES } from "../../server/pageList.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import { EXPLAINER_WORDS } from "../../server/views/explainerWords.js";
import { WELCOME_ROLES } from "../../server/views/welcomeWords.js";
import { testClock } from "../support/clock.js";
import { cookieFrom, request } from "../support/http.js";
import { generateSecret } from "../support/secret.js";
import { bearer, providerFor } from "../support/studioWorld.js";

const PATH = "/how-this-works";

function appFor(): Express {
  return createApp({
    store: new MemorySessionStore({ clock: testClock() }),
    identityProvider: providerFor(bearer()),
    sessionSecret: generateSecret(48),
    pages: PAGES,
    tree: "govuk",
    frame: { organisation: "A department", serviceName: "Test service", phase: "beta" },
  });
}

async function signedIn(app: Express, path: string): Promise<{ status: number; doc: Document; location: string | undefined }> {
  const cookie = cookieFrom(await request(app).get("/session/sign-in"));
  const res = await request(app).get(path).set("Cookie", cookie);
  return { status: res.status, doc: new JSDOM(res.text).window.document, location: res.headers["location"] };
}

const words = (el: Element | null | undefined): string => (el?.textContent ?? "").replace(/\s+/g, " ").trim();

describe("How this works (FE7, R91)", () => {
  it("EX1: one page, the three explainers in order, each its heading, who it is for and which guide's first chapter it is", async () => {
    const { status, doc } = await signedIn(appFor(), PATH);
    expect(status).toBe(200);
    expect(words(doc.querySelector("main h1"))).toBe("How this works");
    const sections = Array.from(doc.querySelectorAll("main section[id]"));
    expect(sections.map((s) => [s.id, words(s.querySelector("h2"))])).toEqual([
      ["access", "How access works"],
      ["data", "How data reaches a dataset"],
      ["analyst", "How cases and data work"],
    ]);
    for (const [n, s] of sections.entries()) {
      const explainer = EXPLAINER_WORDS.explainers[n];
      expect(words(s), s.id).toContain(explainer?.audience ?? "?");
      expect(words(s), s.id).toContain(explainer?.guideChapter ?? "?");
      expect(words(s), s.id).toContain(explainer?.lead ?? "?");
      for (const block of explainer?.blocks ?? []) expect(words(s), `${s.id}: ${block.heading}`).toContain(block.heading);
    }
    // Each explainer's words are its own: no chapter is empty, and no block is without a paragraph, a list or a table.
    for (const explainer of EXPLAINER_WORDS.explainers) {
      expect(explainer.blocks.length, explainer.id).toBeGreaterThan(1);
      for (const block of explainer.blocks) expect(Boolean(block.paragraphs?.length || block.list?.length || block.table), block.heading).toBe(true);
    }
    expect(words(doc.querySelector("main"))).toContain(EXPLAINER_WORDS.glossary.heading);
  });

  it("EX1b: the explainers name nothing the service no longer has (R96: saved views went; R94: what an analyst adds is submitted data, with no Additions tab or Send step)", () => {
    const text = JSON.stringify(EXPLAINER_WORDS);
    for (const gone of ["Saved view", "saved view", "Additions", "Send to the dataset"]) expect(text, gone).not.toContain(gone);
  });

  it("EX1c: the explainers promise nothing this release does not serve (the review): no verify step, no Submitted data page, no analysis finding sent to it, no reason shown in the case, no in-app revert", () => {
    const text = JSON.stringify(EXPLAINER_WORDS);
    for (const unserved of ["verif", "Submitted data", "submitted data", "analysis as its source", "can be reverted", "sees the reason in the case", "reason you will see", "history together", "Stop them signing in"]) {
      expect(text, unserved).not.toContain(unserved);
    }
  });

  it("EX2: access: without a session the page is not drawn, and the request goes to sign-in", async () => {
    const res = await request(appFor()).get(PATH);
    expect(res.status).toBe(302);
    expect(res.headers["location"]).toBe("/session/sign-in");
    expect(res.text).not.toContain("How access works");
  });
});

describe("the Welcome's data engineer step (the review's S4)", () => {
  it("WS1: it says what Analyst promotions does, and promises no verify step and no dry run before a merge", () => {
    const step = (WELCOME_ROLES["data_engineer"]?.steps ?? []).find((s) => s.href.startsWith("/studio/runs/promotions"));
    expect(step?.says).toBe("Analysts promote what they draw on a case's board. Approve and commit each one, reject it with a reason, or keep it waiting.");
    expect(JSON.stringify(WELCOME_ROLES)).not.toMatch(/verif|Dry run, then merge/);
  });
});

describe("About (FE7, R99)", () => {
  it("AB1: About says what the service is for, its aim in bold, after its heading, and links the explainers", async () => {
    const { status, doc } = await signedIn(appFor(), "/about");
    expect(status).toBe(200);
    const purpose = doc.querySelector("main h1 + p");
    expect(words(purpose)).toMatch(/^OspreyFlow lets analysts stitch intelligence together to support an investigation\. /);
    expect(words(purpose?.querySelector("b, strong"))).toBe("stitch intelligence together to support an investigation");
    const links = Array.from(doc.querySelectorAll("main a")).map((a) => [words(a), a.getAttribute("href")]);
    expect(links).toContainEqual(["How this works", PATH]);
    // The product and its licence are still said here and only here (REQ-062).
    expect(words(doc.querySelector("main"))).toContain("Apache License 2.0");
  });
});
