/**
 * FE7: About says what the service is for (R99), and the three explainers (R91: "Three explainers from one text: Administrator 'How
 * access works', Data engineer 'How data reaches a dataset', Analyst 'How cases and data work', each the first chapter of its guide and
 * linked as 'How this works' from the role's screens") are one page, `/how-this-works`, linked from About. The links from each role's
 * screens (its Home card, the administrator's Welcome step) are not added: R93 moved them to 0.7.6. The page is words alone: it reads nothing from the Conduit, so it says the same to every signed-in
 * person, and a request without a session goes to sign-in as every page's does (rule 4: its one access check).
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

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

  it("EX1c: the explainers promise nothing this release does not serve (the review): no analysis finding sent to it, no in-app revert", () => {
    const text = JSON.stringify(EXPLAINER_WORDS);
    for (const unserved of ["analysis as its source", "can be reverted", "sees the reason in the case", "reason you will see", "history together", "Stop them signing in"]) {
      expect(text, unserved).not.toContain(unserved);
    }
  });

  it("EX1d: what an analyst adds is said as this release serves it since C3 (FE13): submitted data, verified by another analyst and merged by a data engineer, never promoted from a board", () => {
    const text = JSON.stringify(EXPLAINER_WORDS);
    for (const served of ["Submitted data", "Verify submitted data", "Merge submitted data", "Review submitted data"]) expect(text, served).toContain(served);
    for (const gone of ["promoted to the dataset", "promote them to the dataset", "Review promotions", "what analysts promote"]) expect(text, gone).not.toContain(gone);
  });

  it("EX2: access: without a session the page is not drawn, and the request goes to sign-in", async () => {
    const res = await request(appFor()).get(PATH);
    expect(res.status).toBe(302);
    expect(res.headers["location"]).toBe("/session/sign-in");
    expect(res.text).not.toContain("How access works");
  });
});

/** Each explainer's guide, under `docs/`, by the explainer's id (FE13: each is mirrored into the guide its chapter line names). */
const GUIDE_OF: Record<"access" | "data" | "analyst", string> = { access: "administration-guide.md", data: "developer-guide.md", analyst: "user-guide.md" };
const flat = (text: string): string => text.replace(/\s+/g, " ");
const guideText = (file: string): string => flat(readFileSync(fileURLToPath(new URL(`../../../../docs/${file}`, import.meta.url)), "utf8"));

describe("the guides mirror the explainers (FE13)", () => {
  it("EX3: each guide carries its explainer: its heading, lead, every block's heading and every sentence, row and question of it", () => {
    for (const explainer of EXPLAINER_WORDS.explainers) {
      const guide = guideText(GUIDE_OF[explainer.id]);
      const said: string[] = [explainer.heading, explainer.lead];
      for (const block of explainer.blocks) {
        said.push(block.heading, ...(block.paragraphs ?? []), ...(block.list ?? []));
        for (const row of block.table?.rows ?? []) said.push(...row);
      }
      for (const words of said) expect(guide, `${GUIDE_OF[explainer.id]}: ${words}`).toContain(flat(words));
    }
  });
});

describe("the Welcome's data engineer step (the review's S4)", () => {
  it("WS1: it says what Review submitted data does since C3 (FE13): verified by another analyst, merged after a dry run or rejected with a reason, never promoted", () => {
    const step = (WELCOME_ROLES["data_engineer"]?.steps ?? []).find((s) => s.title === "Review submitted data");
    expect(step?.href).toBe("/studio/review-submitted");
    expect(step?.says).toBe("What analysts draw on a case's board is submitted data, verified by another analyst. Merge it into the dataset after a dry run, or reject it with a reason.");
    expect(JSON.stringify(WELCOME_ROLES)).not.toMatch(/promote|Approve and commit|Keep it waiting|runs\/promotions/);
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
