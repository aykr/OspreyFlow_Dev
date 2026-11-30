/**
 * `/assets/govuk/*`: the GOV.UK sign-in page's assets, served by the page service (slice SA1; ADR-152 Amendment 4). The identity
 * provider's sign-in page loads `/assets/govuk/govuk-frontend.css` on its own name, and the front proxy sends the path to the Glass;
 * once the GOV.UK tree is complete there is no workspace (I22), so the page service must answer it, or the sign-in page loses its
 * stylesheet.
 *
 * The folder is the build's (`packages/themes/govuk/signinAssets.mjs`, written by `apps/pages/scripts/build.mjs` into `dist/govuk-signin`): the
 * stylesheet alone in a default build, with the package's fonts and images only in a build with the GOV.UK identity on (slice GF2's
 * build argument). **No session is read** (the sign-in page asks before anyone is signed in), nothing is asked of the Conduit, and
 * nothing but the folder's own files is served: a GET or a HEAD of a plain path to a file of a known type inside the folder, every
 * other request the same plain-text 404. A file here is named by the package, not by its content, so it is served `no-cache` (each
 * use revalidated), not immutable: a deployment's upgrade changes the stylesheet under the same name.
 */
import { existsSync, realpathSync, statSync } from "node:fs";
import { resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

import type { RequestHandler, Response } from "express";

export const SIGNIN_ASSETS_PREFIX = "/assets/govuk";

const TYPES: Readonly<Record<string, string>> = {
  ".css": "text/css; charset=utf-8",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
};

function notFound(res: Response): void {
  res.status(404).type("text/plain").send("Not found");
}

/** The build's folder beside the running service (`dist/govuk-signin`), or undefined when the build holds none. */
export function defaultSigninAssetsDir(): string | undefined {
  for (const relative of ["../govuk-signin", "../dist/govuk-signin"]) {
    const dir = fileURLToPath(new URL(relative, import.meta.url));
    if (existsSync(resolve(dir, "govuk-frontend.css"))) return dir;
  }
  return undefined;
}

export function signinAssetsHandler(dir: string): RequestHandler {
  const root = realpathSync(resolve(dir));
  return (req, res) => {
    if (req.method !== "GET" && req.method !== "HEAD") return notFound(res);
    const raw = req.url.split("?")[0] ?? "";
    let decoded: string;
    try {
      decoded = decodeURIComponent(raw);
    } catch {
      return notFound(res);
    }
    const segments = decoded.split("/").filter((part) => part !== "");
    if (segments.length === 0 || segments.some((part) => part === "." || part === ".." || part.startsWith(".") || /[\\\u0000-\u001f]/.test(part))) {
      return notFound(res);
    }
    const relative = segments.join("/");
    const type = TYPES[/\.[A-Za-z0-9]+$/.exec(relative)?.[0]?.toLowerCase() ?? ""];
    if (type === undefined) return notFound(res);
    const wanted = resolve(root, relative);
    if (!wanted.startsWith(root + sep) || !existsSync(wanted)) return notFound(res);
    const real = realpathSync(wanted);
    if (!real.startsWith(root + sep) || !statSync(real).isFile()) return notFound(res);
    res.sendFile(real.slice(root.length + 1).split(sep).join("/"), { root, dotfiles: "deny", headers: { "Content-Type": type, "Cache-Control": "no-cache" } });
  };
}
