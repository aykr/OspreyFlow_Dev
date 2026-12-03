/**
 * A page a `studioWorld` served, in the shape the 0.7.5 kit takes (`test/kit/page.ts`'s `OpenedPage`), so the kit's `checkPage`,
 * scripts-off `submit` and `follow` run on the Studio's pages against the fake Conduit that already models them (batch 1). Nothing
 * here answers a request: the world's app and its fake Conduit do.
 */
import type { OpenedPage } from "../kit/page.js";
import type { World } from "./studioWorld.js";
import { textOf } from "./studioWorld.js";

/** Opens `path` as the world's signed-in person. */
export async function worldPage(w: World, path: string): Promise<OpenedPage> {
  const res = await w.get(path);
  return {
    url: path,
    status: res.status,
    html: res.text,
    text: textOf(res.text),
    res,
    app: w.app,
    cookie: w.signed.cookie,
    calls: [],
    unrecorded: [],
    conduit: { url: "", calls: [], unrecorded: [], sent: [], close: async () => undefined },
  };
}
