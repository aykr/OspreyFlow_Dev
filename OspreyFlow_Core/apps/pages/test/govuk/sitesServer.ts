/**
 * The pages server started for the GOV.UK tree against the site plans' fixture Conduit (`sitesConduit.ts`), for the browser cases (slice
 * GG5e1; MP58, MP59 and MP64): `site-plans.spec.ts` and `keyboard/sites.spec.ts`. The real assets are built once to a scratch folder;
 * the plan's picture is a real PNG made here (`solidPng`, a token's colour), calibrated inside GG6's synthetic archive's box so the
 * basemap's tiles are there under it. Synthetic throughout (rule 9).
 */
import { readFileSync } from "node:fs";

import type { Page } from "@playwright/test";

import type { Assets } from "./helpServer.js";
import { sitesConduit } from "./sitesConduit.js";
import type { SiteRecord, SitesConduitOptions } from "./sitesConduit.js";
import { ARCHIVE_FILE, solidPng, tokenColour } from "../csp/mapServer.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import { main } from "../../server/start.js";
import type { Running } from "../../server/start.js";
import { generateSecret } from "../support/secret.js";
import { bearer } from "../support/studioWorld.js";

export const CASE = "k-yard";
const UNIT = "supply-unit";
/** The plan's four corners, top left first, inside the archive's box. */
export const POINTS = [
  { px: 0, py: 0, lon: -1.16, lat: 51.44 },
  { px: 400, py: 0, lon: -1.14, lat: 51.44 },
  { px: 400, py: 300, lon: -1.14, lat: 51.43 },
  { px: 0, py: 300, lon: -1.16, lat: 51.43 },
];
export const PLAN_COLOUR = tokenColour("ch-violet");

function plan(over: Partial<SiteRecord> = {}): SiteRecord {
  return { id: "k-site", investigation_id: CASE, owning_unit: UNIT, label: "Depot yard", width: 400, height: 300, image: solidPng(400, 300, PLAN_COLOUR), control_points: POINTS, grid_rows: 3, grid_cols: 4, ...over };
}

/** A plan whose top points 135 degrees east of north (GG5e2), inside the archive's box: TL, TR, BR, BL. */
export const TURNED = ((bearing: number) => {
  const c = { lat: 51.435, lon: -1.15 };
  const toRad = Math.PI / 180;
  const metre = { lat: 1 / 111_320, lon: 1 / (111_320 * Math.cos(c.lat * toRad)) };
  const up = { e: Math.sin(bearing * toRad), n: Math.cos(bearing * toRad) };
  const across = { e: Math.sin((bearing + 90) * toRad), n: Math.cos((bearing + 90) * toRad) };
  const at = (a: number, u: number, px: number, py: number) => ({ px, py, lon: c.lon + (across.e * a + up.e * u) * metre.lon, lat: c.lat + (across.n * a + up.n * u) * metre.lat });
  return [at(-200, 150, 0, 0), at(200, 150, 400, 0), at(200, -150, 400, 300), at(-200, -150, 0, 300)];
})(135);

export const SITE_PATH = `/cases/sites?case=${CASE}&site=k-site`;
export const TURNED_PATH = `/cases/sites?case=${CASE}&site=k-turned`;
export const FRESH_PATH = `/cases/sites?case=${CASE}&site=k-fresh`;
export const LIST_PATH = `/cases/sites?case=${CASE}`;
export const READY = '#site-map[data-map-state="ready"]';

export interface SitesServer {
  base: string;
  options: SitesConduitOptions;
  calls(): { method: string; url: string; body: Buffer }[];
}

export async function withSites(assets: Assets, run: (server: SitesServer) => Promise<void>, over: Partial<SitesConduitOptions> = {}): Promise<void> {
  const token = bearer();
  const conduit = await sitesConduit({
    readers: [{ token, id: "acct-k", unit: UNIT, rights: ["investigate", "edit_graph", "add_site_plans"], levels: { [CASE]: "editor" } }],
    cases: [{ id: CASE, owning_unit: UNIT }],
    sites: [plan(), plan({ id: "k-fresh", label: "New yard", control_points: null, grid_rows: null, grid_cols: null }), plan({ id: "k-turned", label: "Turned yard", control_points: TURNED })],
    archive: readFileSync(ARCHIVE_FILE),
    ...over,
  });
  const io = { log: () => undefined, error: () => undefined, exit: () => undefined };
  const running: Running | undefined = await main(
    {
      OSPREY_PAGES_PORT: "0",
      OSPREY_PAGES_SESSION_SECRET: generateSecret(48),
      OSPREY_PAGES_TREE: "govuk",
      OSPREY_PAGES_CONDUIT_URL: conduit.url,
      OSPREY_PAGES_PUBLIC_ORIGIN: "https://osprey.test",
    },
    io,
    {
      store: new MemorySessionStore(),
      host: "127.0.0.1",
      assets,
      identityProvider: {
        async signIn() {
          return { subject: "sub-k", displayName: "Alex Example", accessToken: token, refreshToken: "not-used", idpSessionExpiresAt: Date.now() + 3_600_000 };
        },
      },
    },
  );
  if (!running) throw new Error("the pages server did not start");
  try {
    await run({
      base: `http://127.0.0.1:${running.port}`,
      options: conduit.options,
      calls: () => conduit.calls.filter((c) => c.url.startsWith("/v1/") && !c.url.startsWith("/v1/session-events")).map((c) => ({ method: c.method, url: c.url, body: c.body })),
    });
  } finally {
    await running.stop();
    await conduit.stop();
  }
}

export async function openSites(page: Page, base: string, path = SITE_PATH): Promise<void> {
  await page.goto(`${base}/session/sign-in`);
  await page.goto(`${base}${path}`);
}
