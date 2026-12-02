/**
 * A plain signed-in page for the service's own machinery tests (sessions, renewal, the forwarder, the stream): the anti-forgery
 * token in a form, and nothing read from the Conduit. Until 0.7.5 those tests used the Default tree's Home, which read nothing;
 * that tree is gone (slice D4), and the GOV.UK Home reads the person's places and figures, which would add calls to every
 * fake Conduit those tests count. It is registered only by the test apps (`build.ts`, `providerRig.ts`), behind the same
 * headers, session and anti-forgery check as every page, and answers sign-in's redirect when no one is signed in.
 */
import type { Router } from "express";

export const PLAIN_PAGE = "/_test/page";

export function plainPage(router: Router): void {
  router.get(PLAIN_PAGE, (req, res) => {
    const token = req.session.auth?.csrfToken;
    if (token === undefined) {
      res.redirect(302, "/session/sign-in");
      return;
    }
    res
      .status(200)
      .type("html")
      .send(
        '<!doctype html><html lang="en-GB"><head><title>A plain page</title></head><body><main id="main"><h1>A plain page</h1>' +
          `<form method="post" action="/session/sign-out"><input type="hidden" name="_csrf" value="${token}"><button>Sign out</button></form>` +
          "</main></body></html>",
      );
  });
}
