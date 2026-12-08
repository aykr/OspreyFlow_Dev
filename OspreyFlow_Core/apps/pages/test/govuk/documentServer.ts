/**
 * The pages server started for the GOV.UK tree against the reader page's fixture Conduit (`documentConduit.ts`), for the reader page's
 * keyboard and scripts-off specs (slice GG3b; scenario DR16). One synthetic case of one unit with three documents: a note with marked
 * words, a picture (a real 1x1 PNG, so a browser can be seen to load it through the forwarder under the page's content security
 * policy) and a film. The way back to the case is followed too, so the case's own routes are answered by GR1a's fixture
 * (`casesConduit.ts`): one front server sends a path of a document to the one and every other path to the other, each refusing as the
 * real routes do. The signed-in person holds a level on the case and the right to investigate.
 * Adding a file (slice GG3e; scenario DR35): the person is an Editor holding the right to extract files, so the case page offers "Add a
 * file"; the upload and the scheme go to the reader's fixture, which keeps the new document, and the person's own reads (`/v1/me`, its
 * rights, the cases) to the cases fixture, as the case page reads them.
 */
import { FOOTER_TAB_STOPS } from "../support/footerStops.js";
import { GLASS_PLACE_STOPS } from "../support/frameRead.js";
import { createServer, request as httpRequest } from "node:http";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";

import { expect } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";

import type { Assets } from "./helpServer.js";
import { byRole, casesConduit } from "./casesConduit.js";
import { PNG, documentConduit } from "./documentConduit.js";
import type { Doc } from "./documentConduit.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import { main } from "../../server/start.js";
import type { Running } from "../../server/start.js";
import { generateSecret } from "../support/secret.js";
import { bearer } from "../support/studioWorld.js";
import { CASE_BAR_STOPS, NAV_SEARCH_STOPS, NAV_SEARCH_STOPS_BY_ID_ONLY, caseNavStops } from "../support/caseBar.js";
import { CASE_BAR_STOPS_BY_ID_ONLY_LEVEL_ALONE } from "../support/caseBar.js";

const UNIT = "keyboard-unit";
export const CASE_ID = "k-harbour";

const doc = (over: Partial<Doc> & Pick<Doc, "id">): Doc => ({
  case_id: CASE_ID,
  title: null,
  text: "",
  truncated: false,
  spans: [],
  sent_at: null,
  sender_id: null,
  recipient_id: null,
  edge_id: null,
  event_id: null,
  media_kind: null,
  has_file: false,
  ...over,
});

export const KEYBOARD_DOCUMENTS: Doc[] = [
  doc({
    id: "k-note",
    title: "Night berth note",
    text: "Ada Quill met the Harbour Board.\nBerth four, after dark.",
    spans: [
      { start: 0, end: 9, node_id: "n-k-1", entity_type: "Person", provenance_state: "asserted" },
      { start: 18, end: 31, node_id: "n-k-2", entity_type: "Organisation", provenance_state: "inferred" },
    ],
  }),
  doc({ id: "k-photo", title: "Gate photograph", media_kind: "image", has_file: true, file: { bytes: PNG, type: "image/png" } }),
  doc({ id: "k-film", title: "Quay camera", media_kind: "video", has_file: true, file: { bytes: Buffer.from("synthetic film"), type: "video/webm" } }),
  // Words twice in its text, for the marking's choice of place (slice GG3f1).
  doc({
    id: "k-twice",
    title: "Two sightings",
    text: "Ada Quill came at dusk. Ada Quill left at dawn.",
    // What each engine finds in it (slice GG3f2).
    scan: {
      recogniser: [
        { id: "kf-ada", entity_type: "Person", name: "Ada Quill", status: "pending", span: [0, 9] },
        { id: "kf-dusk", entity_type: "Location", name: "The east berth", status: "pending", span: [18, 22] },
        { id: "kf-gate", entity_type: "Location", name: "The north gate", status: "pending", span: [43, 47] },
      ],
      model: [{ id: "kf-ferry", entity_type: "Location", name: "The night ferry", status: "pending", span: [34, 38] }],
    },
  }),
  doc({ id: "k-kept", title: "Kept text", text: "A kept note.", media_kind: "text", has_file: true, file: { bytes: Buffer.from("A kept note, from the file."), type: "text/plain" } }),
];

/** The stops of a document's page: the skip link, the layout's sign-out, the way back to the case, the way back to Home. */
// A document with text links to the page that marks words in it (slice GG3f1), before the way back.
export const DOCUMENT_TAB_ORDER = ["a: Skip to main content", "a: Home", ...GLASS_PLACE_STOPS, ...NAV_SEARCH_STOPS, "a: Your account", "button: Sign out", ...CASE_BAR_STOPS, ...caseNavStops(null, { submitted: true }), "a: Mark words as an entity", "a: Findings from this document", "a: Back to the case", "a: Back to Home", ...FOOTER_TAB_STOPS];
/** A picture with no text: nothing to mark, so no link to mark words (slice GG3f1). */
export const PHOTO_TAB_ORDER = ["a: Skip to main content", "a: Home", ...GLASS_PLACE_STOPS, ...NAV_SEARCH_STOPS, "a: Your account", "button: Sign out", ...CASE_BAR_STOPS, ...caseNavStops(null, { submitted: true }), "a: Findings from this document", "a: Back to the case", "a: Back to Home", ...FOOTER_TAB_STOPS];
/** A kept text's page has the file's link before the ways back. */
export const KEPT_TAB_ORDER = ["a: Skip to main content", "a: Home", ...GLASS_PLACE_STOPS, ...NAV_SEARCH_STOPS, "a: Your account", "button: Sign out", ...CASE_BAR_STOPS, ...caseNavStops(null, { submitted: true }), "a: Open the document's file", "a: Mark words as an entity", "a: Findings from this document", "a: Back to the case", "a: Back to Home", ...FOOTER_TAB_STOPS];
/** A film's page has one stop more, the film's own controls, before the ways back. */
export const FILM_TAB_ORDER = ["a: Skip to main content", "a: Home", ...GLASS_PLACE_STOPS, ...NAV_SEARCH_STOPS, "a: Your account", "button: Sign out", ...CASE_BAR_STOPS, ...caseNavStops(null, { submitted: true }), "video: A film from the document", "a: Findings from this document", "a: Back to the case", "a: Back to Home", ...FOOTER_TAB_STOPS];

export async function withDocuments(assets: Assets, run: (base: string) => Promise<void>): Promise<void> {
  const token = bearer();
  // `submit_data` too: placing a finding on a board is a drawing (FC10), and the place form is offered to one who may.
  const reader = { token, unit: UNIT, rights: ["investigate", "extract_files", "submit_data"], levels: { [CASE_ID]: "editor" as const } };
  // The person's own board (`acct-reader` is who the cases fixture says they are), for the place form to offer.
  const boards = [{ id: "kb-pier", case_id: CASE_ID, name: "Pier board", created_by: "acct-reader" }];
  const documents = await documentConduit({ readers: [{ ...reader, clearance: 0 }], cases: [{ id: CASE_ID, owning_unit: UNIT }], documents: KEYBOARD_DOCUMENTS, boards });
  const cases = await casesConduit(byRole({
    readers: [reader],
    cases: [{ id: CASE_ID, name: "Harbour watch", created_at: "2026-10-02T09:05:00Z", created_by: "acct-k", owning_unit: UNIT, domains: [], datasets: [], brief: { priority: "", requirements: [] } }],
  }));
  // One front: a document's path, the upload and the scheme to the reader's fixture, every other path to the cases fixture.
  const front: Server = createServer((req, res) => {
    // (A document's findings, slice GG3f2, are the reader's fixture's too.)
    // (And the boards the place form reads, FC10: the person's own board and what it may be marked and graded.)
    const ours = /^\/v1\/(?:investigations\/[^/]+\/(?:documents(?:[/?]|$)|ingest\/candidates(?:\?|$)|boards(?:\/[^/?]+)?(?:\?|$))|handling-scheme$)/.test(req.url ?? "");
    const target = new URL(ours ? documents.url : cases.url);
    const upstream = httpRequest({ host: target.hostname, port: target.port, path: req.url, method: req.method, headers: req.headers }, (answer) => {
      res.writeHead(answer.statusCode ?? 502, answer.headers);
      answer.pipe(res);
    });
    req.pipe(upstream);
  });
  await new Promise<void>((resolve) => front.listen(0, "127.0.0.1", resolve));
  const io = { log: () => undefined, error: () => undefined, exit: () => undefined };
  const running: Running | undefined = await main(
    {
      OSPREY_PAGES_PORT: "0",
      OSPREY_PAGES_SESSION_SECRET: generateSecret(48),
      OSPREY_PAGES_TREE: "govuk",
      OSPREY_PAGES_CONDUIT_URL: `http://127.0.0.1:${(front.address() as AddressInfo).port}`,
      OSPREY_PAGES_PUBLIC_ORIGIN: "https://osprey.test",
    },
    io,
    {
      store: new MemorySessionStore(),
      host: "127.0.0.1",
      assets,
      identityProvider: {
        async signIn() {
          return { subject: "sub-keyboard", displayName: "Alex Example", accessToken: token, refreshToken: "not-used", idpSessionExpiresAt: Date.now() + 3_600_000 };
        },
      },
    },
  );
  if (!running) throw new Error("the pages server did not start");
  try {
    await run(`http://127.0.0.1:${running.port}`);
  } finally {
    await running.stop();
    front.closeAllConnections();
    await new Promise<void>((resolve) => front.close(() => resolve()));
    await documents.stop();
    await cases.stop();
  }
}

/**
 * The tab order of a page whose film has controls: a browser gives `<video controls>` several stops of its own (play, the timeline,
 * the sound, full screen), each reported as the video, so `tabOrder`'s stop at the first name seen twice would end the walk inside the
 * film. This walk counts a run of stops on one element as one, and goes on until focus leaves the page or comes back to a stop already
 * passed, so it proves the keyboard gets past the film to what follows it (no trap).
 */
export async function tabOrderPastControls(page: Page): Promise<string[]> {
  const seen: string[] = [];
  const walkToken = `walk-${Date.now()}-${Math.random()}`;
  for (let i = 0; i < 60; i += 1) {
    await page.keyboard.press("Tab");
    const name = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement | null;
      if (!el || el === document.body) return "(page)";
      const label = el.getAttribute("aria-label") ?? el.textContent ?? "";
      return `${el.tagName.toLowerCase()}: ${label.replace(/\s+/g, " ").trim()}`;
    });
    if (name === "(page)") break;
    if (seen[seen.length - 1] === name) continue;
    // The element itself, not its name, says the walk has come round: the breadcrumb's place shares the navigation's name.
    const again = await page.evaluate((token) => {
      const el = document.activeElement as HTMLElement | null;
      if (!el || el === document.body) return true;
      if (el.getAttribute("data-tab-walked") === token) return true;
      el.setAttribute("data-tab-walked", token);
      return false;
    }, walkToken);
    if (again) break;
    seen.push(name);
  }
  return seen;
}

export const documentPath = (id: string): string => `/cases/document?case=${CASE_ID}&document=${id}`;

export async function openDocument(page: Page, base: string, id: string): Promise<void> {
  await page.goto(`${base}/session/sign-in`);
  await page.goto(`${base}${documentPath(id)}`);
}

/** The add form's stops (slice GG3e), in the page's own order: each input named by its id, since a field has no text of its own. The
 * frame (FRM1) draws the place the reader's rights open before the sign-out, the account link after it, and the footer's two links last. */
export const ADD_TAB_ORDER = [
  "a: Skip to main content",
  "a: Home",
  ...GLASS_PLACE_STOPS,
  ...NAV_SEARCH_STOPS_BY_ID_ONLY, "a: Your account",
  "button: Sign out", ...CASE_BAR_STOPS_BY_ID_ONLY_LEVEL_ALONE, ...caseNavStops(null, { submitted: true }), // Add a file: its gate is a right other than investigate (R54 review M1)
  "input#marking",
  "input#legal-basis",
  "input#file-to-add",
  "button: Add the file",
  "a: Back to the case",
  "a: Back to Home",
  ...FOOTER_TAB_STOPS,
];

/** Tab through the whole page once: a link or a button by its words, a field by its id; until focus leaves the page or comes back. */
export async function namedTabOrder(page: Page): Promise<string[]> {
  const seen: string[] = [];
  const walkToken = `walk-${Date.now()}-${Math.random()}`;
  for (let i = 0; i < 40; i += 1) {
    await page.keyboard.press("Tab");
    const name = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement | null;
      if (!el || el === document.body) return "(page)";
      const tag = el.tagName.toLowerCase();
      if (tag === "input") return `input#${el.id}`;
      return `${tag}: ${(el.getAttribute("aria-label") ?? el.textContent ?? "").replace(/\s+/g, " ").trim()}`;
    });
    // The element itself, not its name, says the walk has come round: the breadcrumb's place shares the navigation's name.
    const again = await page.evaluate((token) => {
      const el = document.activeElement as HTMLElement | null;
      if (!el || el === document.body) return true;
      if (el.getAttribute("data-tab-walked") === token) return true;
      el.setAttribute("data-tab-walked", token);
      return false;
    }, walkToken);
    if (name === "(page)" || again) break;
    seen.push(name);
  }
  return seen;
}

/** Tab, from wherever the focus is, until the target holds it: by the keyboard alone (slice GG3f1). */
async function tabUntil(page: Page, target: Locator): Promise<void> {
  for (let i = 0; i < 60; i += 1) {
    await page.keyboard.press("Tab");
    if (await target.evaluate((element) => element === document.activeElement)) return;
  }
  throw new Error("Tab never reached the target");
}

/** Marking words as an entity by keyboard alone (slice GG3f1; DR48): once in the text, then where the words are twice, the place chosen. */
export async function markByKeyboard(page: Page, base: string): Promise<void> {
  await openDocument(page, base, "k-note");
  await tabUntil(page, page.getByRole("link", { name: "Mark words as an entity" }));
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Mark words as an entity");
  await tabUntil(page, page.locator("#mark-words"));
  await page.keyboard.type("Ada Quill");
  await tabUntil(page, page.locator("#mark-type"));
  await page.keyboard.press("Space");
  await tabUntil(page, page.getByRole("button", { name: "Mark the words" }));
  await page.keyboard.press("Enter");
  // FC10: the person stays on the mark page, told the words are a suggestion now; nothing is marked in the document.
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Mark words as an entity");
  await expect(page.getByText("Ada Quill is a suggestion now.")).toBeVisible();
  await openDocument(page, base, "k-twice");
  await tabUntil(page, page.getByRole("link", { name: "Mark words as an entity" }));
  await page.keyboard.press("Enter");
  await tabUntil(page, page.locator("#mark-words"));
  await page.keyboard.type("Ada Quill");
  await tabUntil(page, page.locator("#mark-type"));
  await page.keyboard.press("Space");
  await tabUntil(page, page.getByRole("button", { name: "Mark the words" }));
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Which place in the document?");
  await tabUntil(page, page.locator("#mark-place"));
  await page.keyboard.press("ArrowDown");
  await expect(page.locator("#mark-place-2")).toBeChecked();
  await tabUntil(page, page.getByRole("button", { name: "Mark the words here" }));
  await page.keyboard.press("Enter");
  // FC10: the person stays on the mark page, told the words are a suggestion now; nothing is marked in the document.
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Mark words as an entity");
  await expect(page.getByText("Ada Quill is a suggestion now.")).toBeVisible();
}

/** A document's findings by keyboard alone, from the document to the findings page and its two scans (slice GG3f2; DR62): *Quick scan*
 * and *Deep read*, each by Tab and Enter and each ending at its banner. */
export async function scanByKeyboard(page: Page, base: string): Promise<void> {
  await openDocument(page, base, "k-twice");
  await tabUntil(page, page.getByRole("link", { name: "Findings from this document" }));
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Findings from this document");
  for (const button of ["Quick scan", "Deep read"]) {
    await tabUntil(page, page.getByRole("button", { name: button }));
    await page.keyboard.press("Enter");
    await expect(page.getByText("The document was scanned. Its findings are listed below.")).toBeVisible();
  }
  await expect(page.getByRole("rowheader")).toHaveCount(4);
}

/** *Place on the board* by keyboard alone (FC10, rule 13; DR62): the link, then the form's three choices by Tab and Space (the board, the
 * marking, and each part of the grading: none is chosen for the person), then Enter; it ends at the banner and the finding's new state. */
export async function placeByKeyboard(page: Page): Promise<void> {
  await tabUntil(page, page.getByRole("link", { name: "Place on the board Ada Quill" }));
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Place Ada Quill on the board");
  for (const field of ["#place-board", "#place-marking", "#place-grade-source", "#place-grade-intelligence", "#place-grade-handling"]) {
    await tabUntil(page, page.locator(field));
    await page.keyboard.press("Space");
    await expect(page.locator(field)).toBeChecked();
  }
  await tabUntil(page, page.getByRole("button", { name: "Place on the board", exact: true }));
  await page.keyboard.press("Enter");
  await expect(page.getByText("Ada Quill is on the board as Added, with this document as its evidence.")).toBeVisible();
  await expect(page.getByRole("cell", { name: "On the board, by Priya Shah" })).toBeVisible();
}

/** *Show on the board* by keyboard alone, from a finding already placed: Enter on the link opens the board it was placed on. */
export async function showByKeyboard(page: Page, base: string): Promise<void> {
  await tabUntil(page, page.getByRole("link", { name: "Show on the board Ada Quill" }));
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(new RegExp(`^${base}/cases/boards\\?case=${CASE_ID}&board=kb-pier$`));
}

/** *Dismiss* by keyboard alone (FC10, rule 13; DR62): the link, the reason typed, then Enter; it ends at the banner and the new state. */
export async function dismissByKeyboard(page: Page): Promise<void> {
  await tabUntil(page, page.getByRole("link", { name: "Dismiss The east berth" }));
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Dismiss The east berth");
  await tabUntil(page, page.locator("#dismiss-reason"));
  await page.keyboard.type("Not at the quay");
  await tabUntil(page, page.getByRole("button", { name: "Dismiss", exact: true }));
  await page.keyboard.press("Enter");
  await expect(page.getByText("The east berth is dismissed.")).toBeVisible();
  await expect(page.getByRole("cell", { name: "Dismissed by Priya Shah: Not at the quay" })).toBeVisible();
}

/** The whole walk: the scans, a finding placed, shown on its board, and another dismissed. */
export async function findingsByKeyboard(page: Page, base: string): Promise<void> {
  await scanByKeyboard(page, base);
  await placeByKeyboard(page);
  await showByKeyboard(page, base);
  await page.goBack();
  await dismissByKeyboard(page);
}
