/**
 * N9 (the owner's rulings R242 and R246, "as recommended"; the prototype's `#errors` screen, R244): the service's own three states
 * beside the sign-in page: Page not found, Problem with the service, and Signed out. The sign-in page itself is the identity provider's
 * (`harness/sign_in_form.js`, `govuk_chrome.js`); "I can't sign in" leads here when the deployment names no help page and has no mail.
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - the 404 page without the prototype's two help lines and "Go to Home", or still saying "That page could not be found"   -> N9a
 *  - the 404 page differing between a path nothing serves and a refusal that is "not found" (rule 3: byte for byte)       -> N9b (and
 *    every `refusalProblems` plant of the older suites, which now plant the first help line)
 *  - the 500 page without "Sorry, there is a problem with the service", "Try again later." or its reference                -> N9c
 *  - a reference not logged beside the error it names, the same for two errors, naming the product, or carrying the cause   -> N9d
 *  - the reference showing a secret, a session value or the error's own words                                              -> N9d
 *  - Signed out stating a period that is not the session's own (`IDLE_SECONDS`), or hard-coding "30 minutes"               -> N9e
 *  - Signed out drawn with the service navigation (places, Search, account links) or the "Where you are" bar               -> N9f
 *  - "Sign in again" needing a script, or leading anywhere but sign-in                                                     -> N9f
 *  - `/sign-in-help` needing a session, calling the Conduit, or showing anything of anyone's (rule 4: a read path)         -> N9g
 *  - the help page naming the deployment's account-help page when one is set, or a dead link when none is                  -> N9g
 *  - "Go to Home" and "I can't sign in" not reachable and activated by keyboard alone                                      -> `keyboard/` (rule 13)
 */
import { JSDOM } from "jsdom";
import { afterEach, describe, expect, it } from "vitest";

import { IDLE_SECONDS, ABSOLUTE_SECONDS } from "../../server/sessionPolicy.js";
import { build } from "../support/build.js";
import { captureOutput } from "../support/capture.js";
import { request, signIn } from "../support/http.js";
import { rig, signInAs, stopRigs } from "../support/providerRig.js";
import { openPage, closeAll } from "../kit/page.js";
import { checkPage } from "../kit/pageRules.js";

afterEach(async () => {
  await stopRigs();
  await closeAll();
});

const doc = (html: string): Document => new JSDOM(html).window.document;
const words = (node: Element | null): string => (node?.textContent ?? "").replace(/\s+/g, " ").trim();
const main = (html: string): Element | null => doc(html).querySelector("main");

/** A deployment whose pages throw on `/_test/boom`, so the 500 page is drawn. */
function throwing(log: string[] = []): ReturnType<typeof build> {
  return build({
    log: (m) => void log.push(m),
    routes: (router) => {
      router.get("/_test/boom", () => {
        throw new Error("the database password is hunter2 and the table is called cases");
      });
    },
  });
}

describe("Page not found (N9a, N9b)", () => {
  it("N9a: says the prototype's two help lines and offers Go to Home, and no longer says the old sentence", async () => {
    const { app } = build();
    const res = await request(app).get("/no-such-page");
    expect(res.status).toBe(404);
    const page = doc(res.text);
    expect(words(page.querySelector("main h1"))).toBe("Page not found");
    const text = words(page.querySelector("main"));
    expect(text).toContain("If you typed the web address, check it is correct.");
    expect(text).toContain("If you pasted the web address, check you copied the entire address.");
    expect(text).not.toContain("That page could not be found");
    const home = Array.from(page.querySelectorAll("main a")).find((a) => words(a) === "Go to Home");
    expect(home?.getAttribute("href")).toBe("/");
    expect(home?.classList.contains("govuk-link")).toBe(true);
  });

  it("N9b: a path nothing serves and a not-found refusal are the same page, byte for byte but for the nonce", async () => {
    const { app } = build();
    const a = await request(app).get("/no-such-page");
    const b = await request(app).get("/another/path/nobody/serves");
    const strip = (html: string): string => html.replace(/nonce="[^"]*"/g, "").replace(/content="[^"]{20,}"/g, "");
    expect(strip(a.text)).toBe(strip(b.text));
  });
});

describe("Problem with the service (N9c, N9d)", () => {
  it("N9c: says Sorry, there is a problem with the service, to try later, and gives a reference to tell an administrator", async () => {
    const { app } = throwing();
    const captured = captureOutput();
    let res;
    try {
      res = await request(app).get("/_test/boom");
    } finally {
      captured.restore();
    }
    expect(res.status).toBe(500);
    const page = doc(res.text);
    expect(words(page.querySelector("main h1"))).toBe("Sorry, there is a problem with the service");
    const text = words(page.querySelector("main"));
    expect(text).toContain("Try again later.");
    expect(text).toContain("tell an administrator and give them this reference");
    expect(text).not.toContain("Something went wrong");
    const reference = page.querySelector("main code")?.textContent ?? "";
    expect(reference).toMatch(/^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/);
  });

  it("N9d: the reference is logged beside the error it names, differs between errors, names no product and carries no cause", async () => {
    const { app } = throwing();
    const captured = captureOutput();
    const refs: string[] = [];
    try {
      for (let i = 0; i < 3; i++) {
        const res = await request(app).get("/_test/boom");
        refs.push(doc(res.text).querySelector("main code")?.textContent ?? "");
        expect(res.text).not.toContain("hunter2");
        expect(res.text).not.toContain("the table is called");
      }
    } finally {
      captured.restore();
    }
    const logged = captured.text();
    for (const ref of refs) {
      expect(ref).not.toBe("");
      // Beside the error: on the same line as the unhandled-error words, so the log is searched by the reference.
      expect(logged.split("\n").some((line) => line.includes("pages: unhandled error") && line.includes(ref))).toBe(true);
      expect(ref.toLowerCase()).not.toContain("osprey");
    }
    expect(new Set(refs).size).toBe(3);
  });

  it("N9d: a sign-in that fails in an unexpected way gives the same page, with its reference logged beside it", async () => {
    const r = await rig({
      tree: "govuk",
      wrapFlow: (flow) => ({ ...flow, complete: () => Promise.reject(new Error("the provider's own secret words")) }),
    });
    const captured = captureOutput();
    let res;
    try {
      const start = await request(r.app).get("/session/sign-in");
      const cookie = (start.headers["set-cookie"] as unknown as string[]).map((c) => c.split(";")[0]).join("; ");
      res = await request(r.app).get("/session/callback?code=x&state=y").set("Cookie", cookie);
    } finally {
      captured.restore();
    }
    expect(res.status).toBe(500);
    expect(words(main(res.text))).toContain("Sorry, there is a problem with the service");
    const ref = doc(res.text).querySelector("main code")?.textContent ?? "";
    expect(ref).toMatch(/^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/);
    expect(captured.text().split("\n").some((line) => line.includes("sign-in failed: unexpected") && line.includes(ref))).toBe(true);
    expect(res.text).not.toContain("secret words");
  });
});

describe("Signed out (N9e, N9f)", () => {
  async function ended(): Promise<string> {
    const r = await rig({ tree: "govuk", renewal: { sleep: () => Promise.resolve() } });
    const person = await signInAs(r);
    r.fake.endSession(person.sid);
    r.advance(300 - 60);
    const captured = captureOutput();
    try {
      const res = await request(r.app).get("/_test/echo?x=1").set("Cookie", person.cookie);
      expect(res.status).toBe(401);
      return res.text;
    } finally {
      captured.restore();
    }
  }

  it("N9e: says You've been signed out, and states the session's own idle period, read from the session policy", async () => {
    const html = await ended();
    const page = doc(html);
    expect(words(page.querySelector("main h1"))).toBe("You've been signed out");
    const text = words(page.querySelector("main"));
    const hours = IDLE_SECONDS / 3600;
    expect(hours).toBe(1);
    expect(text).toContain("you hadn't done anything for 1 hour");
    expect(text).not.toContain("30 minutes");
    expect(text).toContain(`${ABSOLUTE_SECONDS / 3600} hours`);
    expect(text).toContain("Anything you saved is kept.");
  });

  it("N9f: is drawn in the signed-out frame: the service named, and no places, no Search, no account links, no Where-you-are bar", async () => {
    const html = await ended();
    const page = doc(html);
    expect(page.querySelector(".app-nav-end")).toBeNull();
    expect(page.querySelector("form.app-account__sign-out")).toBeNull();
    expect(page.querySelector(".govuk-service-navigation__list")).toBeNull();
    expect(page.querySelector('[role="search"]')).toBeNull();
    expect(page.querySelector(".app-context-bar, [aria-label='Where you are']")).toBeNull();
    // The service's own name stays, as in the prototype (the band with the name alone).
    expect(page.querySelector(".govuk-service-navigation")).not.toBeNull();
    const again = Array.from(page.querySelectorAll("main a")).find((a) => words(a) === "Sign in again");
    expect(again?.getAttribute("href")).toBe("/session/sign-in?returnTo=%2F_test%2Fecho%3Fx%3D1");
    expect(page.querySelectorAll("main script, main form, main button").length).toBe(0);
  });
});

describe("The signed-out frame holds even where a session's token is present (N9f)", () => {
  it("N9f: a render that asks for the signed-out frame draws no account links, whoever holds the session", async () => {
    const { app } = build({
      routes: (router) => {
        router.get("/_test/out", (_req, res) => {
          res.render("session-ended", { title: "x", message: "y", signIn: "Sign in again", signInHref: "/session/sign-in", frameSignedOut: true });
        });
        router.get("/_test/in", (_req, res) => {
          res.render("session-ended", { title: "x", message: "y", signIn: "Sign in again", signInHref: "/session/sign-in" });
        });
      },
    });
    const person = await signIn(app);
    const out = await request(app).get("/_test/out").set("Cookie", person.cookie);
    expect(doc(out.text).querySelector("form.app-account__sign-out")).toBeNull();
    // The control: the same session, the ordinary frame, has the sign-out the test looks for.
    const inFrame = await request(app).get("/_test/in").set("Cookie", person.cookie);
    expect(doc(inFrame.text).querySelector("form.app-account__sign-out")).not.toBeNull();
  });
});

describe("The ask-your-administrator page (N9g): where \"I can't sign in\" leads with no help page and no mail", () => {
  it("N9g: opens with no session and asks nothing of the Conduit, and says to ask an administrator", async () => {
    const opened = await openPage("/about", { recording: "home", app: { frame: { phase: "none", serviceName: "Port intelligence" } } });
    opened.conduit.calls.splice(0);
    const res = await request(opened.app).get("/sign-in-help");
    expect(res.status).toBe(200);
    const page = doc(res.text);
    expect(words(page.querySelector("main h1"))).toBe("Help with signing in");
    expect(words(page.querySelector("main"))).toContain("Ask your administrator");
    expect(words(page.querySelector("main"))).not.toMatch(/Signed in as|Alex Example|Harbour/);
    expect(opened.conduit.calls).toEqual([]);
    expect(page.querySelectorAll("main a[href^='http']").length).toBe(0);
    await checkPage({ html: res.text, url: "/sign-in-help" });
  });

  it("N9g: names the deployment's account-help page when one is set, as a link that leaves the site safely", async () => {
    const opened = await openPage("/about", {
      recording: "home",
      app: { frame: { phase: "none", serviceName: "Port intelligence", accountHelp: "https://help.example.test/accounts" } },
    });
    const res = await request(opened.app).get("/sign-in-help");
    const link = doc(res.text).querySelector("main a[href='https://help.example.test/accounts']");
    expect(link?.getAttribute("rel")).toBe("noopener noreferrer");
  });
});

describe("The four states share one column (N9h)", () => {
  const column = (html: string): boolean => doc(html).querySelector("main > .app-state, main .app-state") !== null;

  it("N9h: Page not found, Problem with the service, Signed out and Help with signing in each carry the state column (the layout itself is held in a browser, `error-pages-layout.spec.ts`)", async () => {
    const { app } = throwing();
    expect(column((await request(app).get("/no-such-page")).text), "Page not found").toBe(true);
    expect(column((await request(app).get("/sign-in-help")).text), "Help with signing in").toBe(true);
    const captured = captureOutput();
    try {
      expect(column((await request(app).get("/_test/boom")).text), "Problem with the service").toBe(true);
      const r = await rig({ tree: "govuk", renewal: { sleep: () => Promise.resolve() } });
      const person = await signInAs(r);
      r.fake.endSession(person.sid);
      r.advance(300 - 60);
      const res = await request(r.app).get("/_test/echo?x=1").set("Cookie", person.cookie);
      expect(res.status).toBe(401);
      expect(column(res.text), "Signed out").toBe(true);
    } finally {
      captured.restore();
    }
  });
});
