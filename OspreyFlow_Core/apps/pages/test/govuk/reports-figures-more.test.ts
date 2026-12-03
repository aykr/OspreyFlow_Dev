/**
 * The rest of the Figures on `/reports` (slice GR3c, build GR3; FUNCTIONS row `reports-figures`; scenario AM12 onward): the POLE
 * summary and customers by KYC status, each a plain SVG chart before a captioned table (spec/02 section 2.0f); the CSV download
 * through the page, as the person, for a holder of `read_report_feed`; and the Reports places, drawn from the service's page list
 * and `GET /v1/me/rights`.
 *
 * The Conduit is the golden Conduit over three routes' goldens, each written by the real route in process
 * (`tests/glass_trees/page_goldens/`): the report (`report-route`), its CSV feed (`report-feed`) and the person's rights
 * (`me-rights`). The worlds: `cards` (`case-cards`, a case reading `fibo` and another pack, so the route sends both cards, with
 * `main`'s alerts and held rows), `kyc-only` (`case-kyc`, `fibo` alone: a KYC card and no POLE card) and `main` (no `fibo`: a POLE
 * card of nothing counted, and no KYC card).
 *
 * Which test fails if the invariant is broken (rule 12; each check is shown red by a plant at the end, rule 15):
 *  - the POLE classes in another order than the route's, or a class, a type, *Other*, the links or the day counted not drawn  -> AM12
 *  - a KYC figure the page works out for itself, or a band not drawn                                                            -> AM13
 *  - a card drawn that the route did not send, or a body missing a card's field drawn as figures                               -> AM14
 *  - a CSV the page made itself, a second read, the reports read on the CSV branch, no attachment name                        -> AM15
 *  - a feed refusal passed through, a CSV served for another reader, the link drawn for a reader without the right            -> AM16
 *  - a place drawn without its page or its right, a fixed list of places, a read per place                                    -> AM17
 */
import { describe, expect, it } from "vitest";
import { afterEach } from "vitest";

import { createApp } from "../../server/app.js";
import { PAGES } from "../../server/pageList.js";
import type { PageModule } from "../../server/pages.js";
import { functionIdsFromFile } from "../../server/pages.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import { testClock } from "../support/clock.js";
import { FRAME_PATHS } from "../support/frameRead.js";
import { goldenConduit, goldenOf } from "../support/goldenConduit.js";
import type { GoldenConduit, GoldenReader } from "../support/goldenConduit.js";
import { request, signIn } from "../support/http.js";
import { generateSecret } from "../support/secret.js";
import { bearer, providerFor, textOf } from "../support/studioWorld.js";

const CARDS = "case-cards";
const KYC_ONLY = "case-kyc";
const MAIN = "case-wing";
const MISSING = "case-that-is-not-there";
const ROUTES = ["report-route", "report-feed", "me-rights", "alert-queue"];
const READERS: GoldenReader[] = ["official-editor", "secret-editor", "official-viewer", "colleague", "no-right", "outsider", "analyst", "data-engineer"];

// ------------------------------------------------------------------------------------------------ a visit

const conduits: GoldenConduit[] = [];
afterEach(async () => {
  const misses = conduits.flatMap((c) => c.misses.map((seen) => `${seen.method} ${seen.path}?${seen.query.toString()}`));
  while (conduits.length > 0) await conduits.pop()?.stop();
  expect(misses, "asked of the golden Conduit and answered by no golden").toEqual([]);
});

interface Visit {
  conduit: GoldenConduit;
  token: string;
  csrf: string;
  get(path: string): ReturnType<ReturnType<typeof request>["get"]>;
}

/** A page module that stands for a later part's place (Trends, Packs, Published, Data feeds): only its path matters here. */
const placeholder = (id: string, path: string): PageModule => ({ id, path, methods: ["GET"], trees: ["govuk"], handler: (_req, res) => void res.status(200).send("a later part's page") });

async function visit(reader: GoldenReader, options: { conduit?: GoldenConduit; pages?: readonly PageModule[] } = {}): Promise<Visit> {
  let conduit = options.conduit;
  if (conduit === undefined) {
    conduit = await goldenConduit(ROUTES, Object.fromEntries(READERS.map((r) => [r, bearer()])));
    conduits.push(conduit);
  }
  const token = conduit.tokens[reader] as string;
  const extra = options.pages ?? [];
  const app = createApp({
    store: new MemorySessionStore({ clock: testClock() }),
    identityProvider: providerFor(token),
    sessionSecret: generateSecret(48),
    pages: [...PAGES, ...extra],
    functionIds: new Set([...functionIdsFromFile(), ...extra.map((p) => p.id)]),
    tree: "govuk",
    forward: { conduitUrl: conduit.url, bodyMaxBytes: 1024, uploadMaxBytes: 1024, upstreamTimeoutSeconds: 2 },
    log: () => undefined,
  });
  const signed = await signIn(app);
  // The sign-in's own Home render (FRM1: HM1 and the frame) is not the page's: neither its calls nor its misses are a case's.
  conduit.calls.splice(0);
  conduit.misses.splice(0);
  return { conduit, token, csrf: signed.csrf, get: (path) => request(app).get(path).set("Cookie", signed.cookie) };
}

// ------------------------------------------------------------------------------------------------ reading a page

const strip = (html: string): string => html.replace(/<!--[\s\S]*?-->/g, "");
const mainOf = (html: string): string => (/<main\b[^>]*>([\s\S]*?)<\/main>/.exec(strip(html))?.[1] as string | undefined) ?? "";
const words = (html: string): string => textOf(mainOf(html)).replace(/&#39;/g, "'").replace(/\s+/g, " ").trim();
const attr = (tag: string, name: string): string | undefined => new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1]?.replace(/&amp;/g, "&");

interface Table {
  caption: string;
  heads: string[];
  rows: string[][];
}

function sectionOf(html: string, heading: string): string {
  return [...mainOf(html).matchAll(/<section\b[^>]*>([\s\S]*?)<\/section>/g)].map((s) => s[1] as string).find((s) => textOf(/<h2\b[^>]*>([\s\S]*?)<\/h2>/.exec(s)?.[1] ?? "") === heading) ?? "";
}

function tablesOf(fragment: string): Table[] {
  return [...fragment.matchAll(/<table\b[^>]*>([\s\S]*?)<\/table>/g)].map((t) => {
    const inner = t[1] as string;
    return {
      caption: textOf(/<caption\b[^>]*>([\s\S]*?)<\/caption>/.exec(inner)?.[1] ?? ""),
      heads: [...(/<thead\b[^>]*>([\s\S]*?)<\/thead>/.exec(inner)?.[1] ?? "").matchAll(/<th\b[^>]*>([\s\S]*?)<\/th>/g)].map((h) => textOf(h[1] as string)),
      rows: [...(/<tbody\b[^>]*>([\s\S]*?)<\/tbody>/.exec(inner)?.[1] ?? "").matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/g)].map((r) =>
        [...(r[1] as string).matchAll(/<(?:th|td)\b[^>]*>([\s\S]*?)<\/(?:th|td)>/g)].map((c) => textOf(c[1] as string)),
      ),
    };
  });
}

/** The chart's bars as label and value, in order. */
function barsOf(fragment: string): string[][] {
  const svg = /<svg\b[^>]*>([\s\S]*?)<\/svg>/.exec(fragment)?.[1] ?? "";
  const labels = [...svg.matchAll(/<text class="figure-chart__label"[^>]*>([^<]*)<\/text>/g)].map((m) => textOf(m[1] as string));
  const values = [...svg.matchAll(/<text class="figure-chart__value"[^>]*>([^<]*)<\/text>/g)].map((m) => textOf(m[1] as string));
  return labels.map((label, i) => [label, values[i] ?? ""]);
}

const NUMBER = new Intl.NumberFormat("en-GB");
const CLASS_NAMES: Record<string, string> = { person: "Person", object: "Object", location: "Location", event: "Event", organisation: "Organisation" };

interface Pole {
  classes: { pole_class: string; total: number; types: { entity_type: string; count: number }[] }[];
  other: { entity_type: string; count: number }[];
  links: number;
  counted_at: string;
}
interface Kyc {
  customers: number;
  verified: number;
  unverified: number;
  by_band: { label: string; value: number }[];
}

const bodyOf = (world: string, reader: GoldenReader): Record<string, unknown> => goldenOf("report-route", world, reader, "weeks=12").body as Record<string, unknown>;

/** Every way the POLE section is not the route's `pole`, in words: the same function reads the real page and each plant (AM12). */
function poleProblems(html: string, pole: Pole): string[] {
  const found: string[] = [];
  const section = sectionOf(html, "POLE summary");
  if (section === "") return ["the page has no POLE summary"];
  const otherTotal = pole.other.reduce((n, t) => n + t.count, 0);
  const expected = [...pole.classes.map((c) => [CLASS_NAMES[c.pole_class] ?? c.pole_class, NUMBER.format(c.total)]), ...(pole.other.length > 0 ? [["Other (not in this domain model)", NUMBER.format(otherTotal)]] : [])];
  const [classes, types] = tablesOf(section);
  if (JSON.stringify(classes?.rows) !== JSON.stringify(expected)) found.push(`the classes are ${JSON.stringify(classes?.rows)}, not the route's ${JSON.stringify(expected)}, in its order`);
  if (JSON.stringify(barsOf(section)) !== JSON.stringify(expected)) found.push("the chart's bars are not the classes' table");
  const typeRows = [...pole.classes.flatMap((c) => c.types.map((t) => [t.entity_type, CLASS_NAMES[c.pole_class] ?? c.pole_class, NUMBER.format(t.count)])), ...pole.other.map((t) => [t.entity_type, "Other (not in this domain model)", NUMBER.format(t.count)])];
  if (JSON.stringify(types?.rows) !== JSON.stringify(typeRows)) found.push(`the types are ${JSON.stringify(types?.rows)}, not the route's`);
  const text = textOf(section);
  if (!text.includes(`Links: ${NUMBER.format(pole.links)}`)) found.push("the links are not said");
  const at = new Date(pole.counted_at);
  const stamp = `${at.getUTCDate()} ${["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][at.getUTCMonth()]} ${at.getUTCFullYear()} ${String(at.getUTCHours()).padStart(2, "0")}:${String(at.getUTCMinutes()).padStart(2, "0")} UTC`;
  if (!text.includes(`Records before resolution, counted at ${stamp}; not for the period.`)) found.push("the day the records were counted is not said");
  return found;
}

/** Every way the KYC section is not the route's `kyc` (AM13). */
function kycProblems(html: string, kyc: Kyc): string[] {
  const found: string[] = [];
  const section = sectionOf(html, "Customers by KYC status");
  if (section === "") return ["the page has no KYC section"];
  const said = `${NUMBER.format(kyc.customers)} customer${kyc.customers === 1 ? "" : "s"}: ${NUMBER.format(kyc.verified)} verified, ${NUMBER.format(kyc.unverified)} unverified`;
  if (!textOf(section).includes(said)) found.push(`the section does not say ${JSON.stringify(said)}`);
  const bands = kyc.by_band.map((b) => [`${b.label.charAt(0).toUpperCase()}${b.label.slice(1)} risk`, NUMBER.format(b.value)]);
  const [table] = tablesOf(section);
  if (table?.caption !== "Customers by risk band" || JSON.stringify(table.rows) !== JSON.stringify(bands)) found.push(`the bands are ${JSON.stringify(table?.rows)}, not the route's`);
  if (JSON.stringify(barsOf(section)) !== JSON.stringify(bands)) found.push("the chart's bars are not the bands' table");
  return found;
}

/** Batch 9: the Reports places are the last group of Rules and alerts' tree, the list its name "Reports" labels (`b9-tree.test.ts`). */
const REPORTS_GROUP = /<p\b[^>]*id="([^"]+)"[^>]*>Reports<\/p>\s*<ul\b[^>]*aria-labelledby="\1"[^>]*>([\s\S]*?)<\/ul>/;
const placesOf = (html: string): string[] => {
  const nav = /<nav\b[^>]*aria-label="Rules and alerts"[^>]*>([\s\S]*?)<\/nav>/.exec(mainOf(html))?.[1] ?? "";
  return [...(REPORTS_GROUP.exec(nav)?.[2] ?? "").matchAll(/<(a|strong)\b([^>]*)>([^<]*)<\/\1>/g)].map((m) => `${m[1] === "a" ? (attr(m[2] as string, "href") ?? "") : "current"} ${m[3] as string}`);
};

const DOWNLOAD = "Download the figures (CSV)";
const downloadHref = (html: string): string | undefined => {
  const found = [...mainOf(html).matchAll(/<a\b([^>]*)>([^<]*)<\/a>/g)].find((m) => m[2] === DOWNLOAD);
  return found === undefined ? undefined : attr(found[1] as string, "href");
};

// ------------------------------------------------------------------------------------------------ the cards

describe("the POLE summary and customers by KYC status (the govuk tree)", () => {
  it("AM12: the POLE summary is the route's classes in its order, Other, each type, the links and the day counted, a chart before its table", async () => {
    const v = await visit("official-editor");
    const html = (await v.get(`/reports?case=${CARDS}`)).text;
    const pole = bodyOf("cards", "official-editor")["pole"] as Pole;
    expect(poleProblems(html, pole)).toEqual([]);
    const section = sectionOf(html, "POLE summary");
    expect(section.indexOf("<svg")).toBeLessThan(section.indexOf("<table"));
    expect(tablesOf(section).map((t) => [t.caption, t.heads])).toEqual([
      ["Records by POLE class", ["POLE class", "Records"]],
      ["Records by type", ["Type", "POLE class", "Records"]],
    ]);
    // The classes are always the route's five, in its order, a class of nothing included; the route's order is not by count.
    expect(pole.classes.map((c) => c.pole_class)).toEqual(["person", "object", "location", "event", "organisation"]);
  });

  it("AM12: a case with nothing counted says so, and still says the links and the day counted", async () => {
    const v = await visit("official-editor");
    const section = sectionOf((await v.get(`/reports?case=${MAIN}`)).text, "POLE summary");
    expect(textOf(section)).toContain("No records are counted for you in this case.");
    expect(section).not.toMatch(/<svg|<table/);
    expect(textOf(section)).toContain("Links: 0");
  });

  it("AM13: customers by KYC status are the route's own figures, a chart of the risk bands before its table", async () => {
    const v = await visit("official-editor");
    const html = (await v.get(`/reports?case=${CARDS}`)).text;
    expect(kycProblems(html, bodyOf("cards", "official-editor")["kyc"] as Kyc)).toEqual([]);
    // `unverified` is the route's own figure, never worked out by the page: a body whose figure is not `customers - verified` is drawn as sent.
    const sent = structuredClone(bodyOf("cards", "official-editor")) as Record<string, Record<string, unknown>>;
    (sent["kyc"] as Record<string, unknown>)["unverified"] = 9;
    v.conduit.next = { status: 200, body: JSON.stringify(sent) };
    expect(words((await v.get(`/reports?case=${CARDS}`)).text)).toContain("4 customers: 2 verified, 9 unverified");
  });

  it("AM13: each reader's cards are their own (rule 4, I15): a customer or a record only the secret reader may see is in no figure of the official reader's", async () => {
    const asOfficial = await visit("official-editor");
    const asSecret = await visit("secret-editor", { conduit: asOfficial.conduit });
    const official = (await asOfficial.get(`/reports?case=${CARDS}`)).text;
    const secret = (await asSecret.get(`/reports?case=${CARDS}`)).text;
    expect(kycProblems(secret, bodyOf("cards", "secret-editor")["kyc"] as Kyc)).toEqual([]);
    expect(poleProblems(secret, bodyOf("cards", "secret-editor")["pole"] as Pole)).toEqual([]);
    expect(words(official)).toContain("4 customers");
    expect(words(secret)).toContain("5 customers");
    expect(words(official)).not.toContain("5 customers");
    // Each page asked with its own reader's bearer.
    expect(new Set(asOfficial.conduit.calls.map((c) => c.authorization))).toEqual(new Set([`Bearer ${asOfficial.token}`, `Bearer ${asSecret.token}`]));
  });

  it("AM14: a card the route did not send is not drawn: no KYC section without `kyc`, no POLE section without `pole`", async () => {
    const v = await visit("official-editor");
    const kycOnly = (await v.get(`/reports?case=${KYC_ONLY}`)).text;
    expect(bodyOf("kyc-only", "official-editor")["pole"]).toBeNull();
    expect(sectionOf(kycOnly, "Customers by KYC status")).not.toBe("");
    expect(sectionOf(kycOnly, "POLE summary")).toBe("");
    expect(words(kycOnly)).not.toContain("POLE");
    const main = (await v.get(`/reports?case=${MAIN}`)).text;
    expect(bodyOf("main", "official-editor")["kyc"]).toBeNull();
    expect(sectionOf(main, "Customers by KYC status")).toBe("");
    expect(words(main)).not.toContain("KYC");
  });

  it("AM14: a body missing a field a card requires is not the figures: a page of words with 502, never a zero", async () => {
    const v = await visit("official-editor");
    const body = bodyOf("cards", "official-editor");
    const cuts: [string, (b: Record<string, Record<string, unknown>>) => void][] = [
      ["kyc.customers", (b) => delete (b["kyc"] as Record<string, unknown>)["customers"]],
      ["kyc.by_band", (b) => delete (b["kyc"] as Record<string, unknown>)["by_band"]],
      ["pole.classes", (b) => delete (b["pole"] as Record<string, unknown>)["classes"]],
      ["pole.counted_at", (b) => delete (b["pole"] as Record<string, unknown>)["counted_at"]],
      ["kyc", (b) => delete (b as Record<string, unknown>)["kyc"]],
      ["pole", (b) => delete (b as Record<string, unknown>)["pole"]],
    ];
    for (const [what, cut] of cuts) {
      const sent = structuredClone(body) as Record<string, Record<string, unknown>>;
      cut(sent);
      v.conduit.next = { status: 200, body: JSON.stringify(sent) };
      const res = await v.get(`/reports?case=${CARDS}`);
      expect(res.status, what).toBe(502);
      expect(mainOf(res.text), what).not.toMatch(/<svg|<table/);
    }
  });
});

// ------------------------------------------------------------------------------------------------ the download

describe("the CSV download (the govuk tree)", () => {
  it("AM15: a holder of read_report_feed is given the link, and the link sends the route's own CSV as an attachment, after one feed read", async () => {
    const v = await visit("official-editor");
    const page = (await v.get(`/reports?case=${MAIN}&weeks=4`)).text;
    expect(downloadHref(page)).toBe(`/reports?case=${MAIN}&weeks=4&format=csv`);
    v.conduit.calls.length = 0;
    const res = await v.get(downloadHref(page) as string);
    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toMatch(/^text\/csv/);
    expect(res.headers["content-disposition"]).toBe('attachment; filename="case-report-4-weeks.csv"');
    expect(res.text).toBe(goldenOf("report-feed", "main", "official-editor", "format=csv&weeks=4").body);
    expect(res.text.split("\n")[0]).toBe("section,label,typology,week_start,value");
    // One read, the feed's, as the person; never the figures, and never a CSV the page made of them.
    expect(v.conduit.calls.map((c) => `${c.method} ${c.path}?${c.query.toString()}`)).toEqual([`GET /v1/investigations/${MAIN}/reports/feed?weeks=4&format=csv`]);
    expect(v.conduit.calls.every((c) => c.authorization === `Bearer ${v.token}`)).toBe(true);
  });

  it("AM15: the download works with scripts off: it is a link, and its period is the one shown", async () => {
    const v = await visit("official-editor");
    const page = (await v.get(`/reports?case=${MAIN}`)).text;
    expect(downloadHref(page)).toBe(`/reports?case=${MAIN}&weeks=12&format=csv`);
    // A link, never a form: the page's one form is the rule filter (GR3d), and the download is not in it.
    expect(/<form\b[\s\S]*?<\/form>/.exec(mainOf(page))?.[0] ?? "").not.toContain(DOWNLOAD);
    expect((await v.get(downloadHref(page) as string)).headers["content-disposition"]).toBe('attachment; filename="case-report-12-weeks.csv"');
  });

  it("AM16: a reader without read_report_feed is given no link, and following it by hand is told the right by name (REQ-044, R25), nothing of the Conduit's", async () => {
    const v = await visit("analyst");
    const page = (await v.get(`/reports?case=${MAIN}`)).text;
    expect(downloadHref(page)).toBeUndefined();
    expect(words(page)).not.toContain(DOWNLOAD);
    const refused = goldenOf("report-feed", "main", "analyst", "format=csv&weeks=12");
    expect(refused.status).toBe(403);
    const res = await v.get(`/reports?case=${MAIN}&weeks=12&format=csv`);
    expect(res.status).toBe(403);
    expect(res.headers["content-disposition"]).toBeUndefined();
    expect(words(res.text)).toContain("You need the right “Read report feed”");
    expect(words(res.text)).not.toContain("This case is not one you can open.");
    expect(res.text).not.toMatch(/right_required|read_report_feed|section,label/);
  });

  it("AM16: a case with no level and a case that is not there are the same 404 for the download (rule 4)", async () => {
    const asOutsider = await visit("outsider");
    const asEditor = await visit("official-editor", { conduit: asOutsider.conduit });
    const outsider = await asOutsider.get(`/reports?case=${MAIN}&weeks=12&format=csv`);
    const missing = await asEditor.get(`/reports?case=${MISSING}&weeks=12&format=csv`);
    for (const res of [outsider, missing]) {
      expect(res.status).toBe(404);
      expect(words(res.text)).toContain("This case is not one you can open.");
      expect(res.text).not.toContain(MISSING);
    }
  });

  it("AM16: every download refused for the case is the figures page's own 404, byte for byte but for the session's token and the nonce (rule 4, AM6)", async () => {
    // Catch-up, 29 November 2026: AM16 held the refusals to the 404 page's words; AM6 holds the figures page's refusals to one page.
    // The owner's ruling R25 (3 December 2026): a refusal for the right is said with the right named (the case above), so it is not here.
    const asEditor = await visit("official-editor");
    const asOutsider = await visit("outsider", { conduit: asEditor.conduit });
    const sameFor = (html: string, csrf: string): string => html.split(csrf).join("CSRF").replace(/nonce="[^"]*"/g, 'nonce="N"');
    const theOne404 = await asEditor.get(`/reports?case=${MISSING}`);
    expect(theOne404.status).toBe(404);
    const refused = [
      { who: asOutsider, res: await asOutsider.get(`/reports?case=${MAIN}&weeks=12&format=csv`) },
      { who: asEditor, res: await asEditor.get(`/reports?case=${MISSING}&weeks=12&format=csv`) },
    ];
    for (const { who, res } of refused) {
      expect(res.status).toBe(404);
      expect(sameFor(res.text, who.csrf)).toBe(sameFor(theOne404.text, asEditor.csrf));
    }
  });

  it("AM16: each reader is sent the CSV the route wrote for them, never another's (rule 4, I15)", async () => {
    const asOfficial = await visit("official-editor");
    const asSecret = await visit("secret-editor", { conduit: asOfficial.conduit });
    const official = (await asOfficial.get(`/reports?case=${MAIN}&weeks=12&format=csv`)).text;
    const secret = (await asSecret.get(`/reports?case=${MAIN}&weeks=12&format=csv`)).text;
    expect(official).toBe(goldenOf("report-feed", "main", "official-editor", "format=csv&weeks=12").body);
    expect(secret).toBe(goldenOf("report-feed", "main", "secret-editor", "format=csv&weeks=12").body);
    expect(official).not.toBe(secret);
    expect(official).not.toContain("circular_flow");
  });

  it("AM16: a CSV past the bound is the page's words for the bound, never a part of a CSV", async () => {
    const v = await visit("secret-editor");
    const res = await v.get(`/reports?case=case-busy&weeks=12&format=csv`);
    expect(res.status).toBe(409);
    expect(res.headers["content-disposition"]).toBeUndefined();
    expect(words(res.text)).toContain("past its limit of 10,000");
  });
});

// ------------------------------------------------------------------------------------------------ the Reports places

describe("the Reports places (the govuk tree)", () => {
  // A later part's place stands in only while its own page is not yet in the page list (GR5a1's Packs page is, from GR5a1 on): one path
  // is one page.
  const LATER = [
    placeholder("reports-trends", "/reports/trends"),
    placeholder("reports-packs", "/packs"),
    placeholder("reports-published", "/reports/published"),
    placeholder("reports-data-feeds", "/reports/data-feeds"),
  ].filter((later) => !PAGES.some((page) => page.path === later.path));
  // Data feeds is a real page of the service from GR6b, so its own module stands in the list in place of a placeholder.
  const feeds = (PAGES.find((page) => page.path === "/reports/data-feeds") ?? LATER.find((later) => later.path === "/reports/data-feeds")) as PageModule;

  it("AM17: with no other place's page in the service, the places are Figures, the current one, and the pages served (GR6b's Data feeds, GR6a1's Published)", async () => {
    // The Reports Viewer holds read_reports and read_data_feeds: once a place's page is in the page list, its place is drawn too.
    const served = (path: string): boolean => PAGES.some((page) => page.path === path);
    const v = await visit("official-editor");
    expect(placesOf((await v.get(`/reports?case=${MAIN}`)).text)).toEqual([
      "current Figures",
      ...(served("/reports/published") ? [`/reports/published?case=${MAIN} Published`] : []),
      ...(served("/reports/data-feeds") ? [`/reports/data-feeds?case=${MAIN} Data feeds`] : []),
    ]);
  });

  it("AM17: a place is drawn once its page is in the service's page list and the person holds its right, in React's order, with the case", async () => {
    const analyst = await visit("analyst", { pages: LATER });
    expect(placesOf((await analyst.get(`/reports?case=${MAIN}`)).text)).toEqual([
      "current Figures",
      `/reports/trends?case=${MAIN} Trends`,
      `/packs?case=${MAIN} Packs`,
      `/reports/published?case=${MAIN} Published`,
      `/reports/data-feeds?case=${MAIN} Data feeds`,
    ]);
    // The Reports Viewer's role holds read_reports and read_data_feeds, and neither run_analysis nor record_assessment.
    const viewer = await visit("official-editor", { pages: LATER, conduit: analyst.conduit });
    expect(placesOf((await viewer.get(`/reports?case=${MAIN}`)).text)).toEqual(["current Figures", `/reports/published?case=${MAIN} Published`, `/reports/data-feeds?case=${MAIN} Data feeds`]);
    // A place with its right and no page is not drawn: the page list decides, not a fixed list.
    const some = await visit("analyst", { pages: PAGES.includes(feeds) ? [] : [feeds], conduit: analyst.conduit });
    expect(placesOf((await some.get(`/reports?case=${MAIN}`)).text)).toEqual([
      "current Figures",
      ...(PAGES.some((page) => page.path === "/reports/trends") ? [`/reports/trends?case=${MAIN} Trends`] : []),
      ...(PAGES.some((page) => page.path === "/packs") ?[`/packs?case=${MAIN} Packs`] : []),
      ...(PAGES.some((page) => page.path === "/reports/published") ? [`/reports/published?case=${MAIN} Published`] : []),
      `/reports/data-feeds?case=${MAIN} Data feeds`,
    ]);
  });

  it("AM17: the places are the person's rights, not the case's level (rule 4): a Viewer of the case is drawn what an Editor with the same rights is", async () => {
    const editor = await visit("official-editor", { pages: LATER });
    const viewer = await visit("official-viewer", { pages: LATER, conduit: editor.conduit });
    expect(placesOf((await viewer.get(`/reports?case=${MAIN}`)).text)).toEqual(placesOf((await editor.get(`/reports?case=${MAIN}`)).text));
  });

  it("AM17: rights that cannot be read are Figures alone and no download link, and the figures are drawn all the same", async () => {
    const v = await visit("official-editor", { pages: LATER });
    v.conduit.failing.add("/me/rights");
    const res = await v.get(`/reports?case=${MAIN}`);
    expect(res.status).toBe(200);
    expect(placesOf(res.text)).toEqual(["current Figures"]);
    expect(downloadHref(res.text)).toBeUndefined();
  });

  it("AM17: one render is one reports read and one rights read, whatever the places; the download is one feed read", async () => {
    const v = await visit("analyst", { pages: LATER });
    await v.get(`/reports?case=${MAIN}`);
    // GR3d adds the queue's rows, once, for the newest alerts.
    expect(v.conduit.calls.map((c) => c.path)).toEqual([`/v1/investigations/${MAIN}/reports`, "/v1/me/rights", `/v1/investigations/${MAIN}/alert-queue`, ...FRAME_PATHS]);
  });
});

// ------------------------------------------------------------------------------------------------ the checks can fail (rule 15)

describe("each check of GR3c is red against the real page with one thing changed", () => {
  it("AM12: the POLE check is red for the classes sorted by count, a type dropped, and the day counted left out", async () => {
    const v = await visit("official-editor");
    const html = (await v.get(`/reports?case=${CARDS}`)).text;
    const pole = bodyOf("cards", "official-editor")["pole"] as Pole;
    // 0.7.5 batch 4: the plants follow the pack's table, its classes and its line breaks between cells.
    const person = /<tr\b[^>]*>\s*<th scope="row"[^>]*>Person<\/th>\s*<td\b[^>]*>12<\/td>\s*<\/tr>/;
    const object = /<tr\b[^>]*>\s*<th scope="row"[^>]*>Object<\/th>\s*<td\b[^>]*>11<\/td>\s*<\/tr>/;
    expect(person.test(html) && object.test(html)).toBe(true);
    const sorted = html.replace(person, "@@").replace(object, '<tr><th scope="row">Person</th><td>12</td></tr>').replace("@@", '<tr><th scope="row">Object</th><td>11</td></tr>');
    expect(poleProblems(sorted, pole).join()).toMatch(/not the route's/);
    expect(poleProblems(html.replace(/<tr\b[^>]*>\s*<th scope="row"[^>]*>Informant<\/th>[\s\S]*?<\/tr>/, ""), pole).join()).toMatch(/the types are/);
    expect(poleProblems(html.replace(/counted at [^;]*;/, "counted;"), pole).join()).toMatch(/day the records were counted/);
  });

  it("AM13: the KYC check is red for unverified worked out by the page", async () => {
    const v = await visit("official-editor");
    const html = (await v.get(`/reports?case=${CARDS}`)).text;
    expect(kycProblems(html, { ...(bodyOf("cards", "official-editor")["kyc"] as Kyc), unverified: 3 }).join()).toMatch(/does not say/);
  });

  it("AM17: the places check is red for a fixed list of five links", async () => {
    const v = await visit("official-editor");
    const html = (await v.get(`/reports?case=${MAIN}`)).text;
    const fixed = html.replace(/(<p\b[^>]*>Reports<\/p>\s*<ul\b[^>]*aria-labelledby="[^"]+"[^>]*>[\s\S]*?)<\/ul>/, `$1<li><a href="/reports/trends?case=${MAIN}">Trends</a></li></ul>`);
    expect(fixed).not.toBe(html);
    expect(placesOf(fixed)).not.toEqual(["current Figures"]);
  });
});
