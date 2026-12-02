/**
 * Slice GR2a, round 2 (the end of this file): the registration rules for a service with two trees. Which test fails if the rule is
 * broken (rule 12), each shown red by planting the fault at `server/pages.ts` / `server/app.ts` (rule 15):
 *  - the throw for a page whose `trees` is empty deleted                                              -> "names no tree"
 *  - the throw for a page naming a tree the service does not have deleted                             -> "does not have"
 *  - `check` made one whole-list check (a Default and a GOV.UK twin then refuse each other)           -> "twin"
 *  - `checkTree` filtered to the Default tree (two GOV.UK pages could then claim one path or id)       -> "two pages on one path in the GOV.UK tree"
 *  - the `servedBy` filter on the upload paths (app.ts) left out                                      -> "upload"
 *
 * Slice IS5a0, round 2: the start-up refusals of the route-module convention hold for what Express treats as one route,
 * not only for byte-identical strings. Express (router 2.x) matches a route ignoring case and an optional trailing slash, so
 * `/studio` and `/Studio/` are one route and the later page would never be reached; `/Healthz` is answered by the health
 * route before any page. The planted shapes are the ones `createApp` is really given: a page list with a path each.
 */
import { describe, expect, it } from "vitest";

import { build } from "../support/build.js";
import { fixturePage } from "../fixtures/pages.js";
import { request, signIn } from "../support/http.js";
import type { PageModule } from "../../server/pages.js";
import { join } from "node:path";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";

const FIXTURE_VIEWS = [join(dirname(fileURLToPath(import.meta.url)), "..", "fixtures", "views")];

function served(pages: ReturnType<typeof fixturePage>[]) {
  return build({ pages, viewDirs: FIXTURE_VIEWS, functionIds: new Set(pages.map((page) => page.id)) });
}

describe("two modules on what Express treats as one route", () => {
  const a = { ...fixturePage(), id: "studio-frame", path: "/studio" };
  const other = (path: string) => ({ ...fixturePage(), id: "studio-releases", path });

  it("the premise: Express answers a differently cased or slashed request from the one route", async () => {
    const { app } = served([a]);
    for (const path of ["/studio", "/Studio", "/STUDIO/", "/studio/"]) {
      const res = await request(app).get(path);
      expect(res.status, path).toBe(302); // the page's session check ran: the route matched
      expect(res.headers["location"], path).toBe("/session/sign-in");
    }
  });

  it.each(["/Studio", "/STUDIO", "/studio/", "/Studio/"])("refuses a second page at %s, in words, as the same path", (path) => {
    expect(() => served([a, other(path)]), path).toThrow(/path/i);
  });

  it("accepts two different plain paths (the refusal is not a blanket one)", () => {
    expect(() => served([a, other("/studio-releases")])).not.toThrow();
  });

  it.each(["/Healthz", "/HEALTHZ", "/SESSION/sign-in", "/Session", "/healthz/", "/session/", "/V1/x", "/Assets/pages/x", "/assets/pages/"])(
    "refuses %s as a path the server answers itself",
    (path) => {
      expect(() => served([{ ...a, path }]), path).toThrow(new RegExp(path.replace(/[/.]/g, "\\$&"), "i"));
    },
  );
});

describe("the registration rules of a service with one tree (slice GR2a; one tree since slice D4)", () => {
  const text = (words: string): PageModule["handler"] => (_req, res) => void res.type("text/plain").send(words);
  // Both pages are real rows of the real FUNCTIONS.yaml, as `createApp` is given them; no `functionIds` override.
  const base = { methods: ["GET"] as const, id: "studio-frame", path: "/twin" };
  const real = (pages: readonly PageModule[]) =>
    build({ pages, viewDirs: FIXTURE_VIEWS, functionIds: new Set(["studio-frame", "studio-releases", "help"]) });

  it("a page whose `trees` is empty is refused at start, in words (never a page no tree serves)", () => {
    const page: PageModule = { ...base, trees: [], handler: text("x") };
    expect(() => real([page])).toThrow(/studio-frame.*\/twin.*names no tree/s);
    expect(() => real([page])).toThrow(/govuk/);
    // The control: the same page naming the tree, and the same page naming none (the GOV.UK tree's), are accepted.
    expect(() => real([{ ...page, trees: ["govuk"] }])).not.toThrow();
    const { trees: _none, ...plain } = page;
    expect(() => real([plain])).not.toThrow();
  });

  it("a page naming a tree the service does not have is refused, in words, whether or not the GOV.UK tree is named too", () => {
    for (const trees of [["civic"], ["default"], ["govuk", "civic"], ["default", "govuk"]] as unknown as (readonly "govuk"[])[]) {
      const page: PageModule = { ...base, trees, handler: text("x") };
      expect(() => real([page]), trees.join()).toThrow(/studio-frame.*"(civic|default)".*which the service does not have/s);
    }
  });

  it("two pages on one path are refused, and so are two with one id", () => {
    const one: PageModule = { ...base, trees: ["govuk"], handler: text("one") };
    expect(() => real([one, { ...one, id: "studio-releases" }])).toThrow(/two pages claim the path \/twin: studio-frame and studio-releases/);
    expect(() => real([one, { ...one, path: "/other" }])).toThrow(/the id studio-frame is used by more than one page/);
    // A page that names no tree is the GOV.UK tree's, so it clashes there too.
    const { trees: _none, ...plain } = one;
    expect(() => real([plain, { ...one, id: "studio-releases" }])).toThrow(/two pages claim the path \/twin/);
  });

  it("upload: a page's upload path is left to its own reader, and any other multipart POST meets the anti-forgery check", async () => {
    const reached = { count: 0 };
    const uploadPage: PageModule = {
      ...base,
      path: "/twin-upload",
      methods: ["GET", "POST"],
      upload: true,
      trees: ["govuk"],
      handler: (_req, res) => {
        reached.count += 1;
        res.status(202).type("text/plain").send("the page's own reader");
      },
    };
    const multipart = async (pages: readonly PageModule[]) => {
      const { app } = real(pages);
      const who = await signIn(app);
      // A signed-in multipart POST carrying no token anywhere: the page's reader would be the one to refuse it.
      return request(app).post("/twin-upload").set("Cookie", who.cookie).attach("file", Buffer.from("x"), "x.txt");
    };
    // With the page served, the check is left to the reader (the handler is reached).
    expect((await multipart([uploadPage])).status).toBe(202);
    expect(reached.count).toBe(1);
    // With the page not marked as an upload, its path is no upload path: the anti-forgery check refuses, as for any POST.
    const other = await multipart([{ ...uploadPage, upload: false }]);
    expect(other.status).toBe(403);
    expect(other.text).toContain("could not be checked");
    expect(reached.count).toBe(1);
  });
});
