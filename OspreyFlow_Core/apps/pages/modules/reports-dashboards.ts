// The Dashboards page's script (0.7.5 batch 4; ADR-111 Amendments 3 and 4): loaded by `views/reports-dashboards.njk` only when a
// dashboard is chosen and the server has allowed its frame. It draws the dashboard with the embedded SDK (`@superset-ui/embedded-sdk`
// 0.4.0, Apache-2.0) into the page's mount, asking each pass of the Conduit through the `/v1` forwarder (`dashboards/embed.ts`), and
// says what it is doing in the page's status region with `textContent`. The sentence for a browser not running scripts is hidden once
// this runs; the link to the figures stays.
import { embedDashboard } from "@superset-ui/embedded-sdk";

import { drawDashboard, readPageData, themeModeOf } from "./dashboards/embed.js";

function start(): void {
  const data = readPageData(document.getElementById("page-data")?.textContent);
  const mount = document.getElementById("dashboard-mount");
  const status = document.getElementById("dashboard-status");
  if (!data || !mount || !status) return;
  const noScript = document.getElementById("dashboard-needs-script");
  if (noScript) noScript.hidden = true;
  const csrf = document.querySelector<HTMLMetaElement>('meta[name="csrf-token"]')?.content ?? "";
  void drawDashboard({
    slug: data.dashboard,
    title: data.title,
    origin: data.origin,
    csrf,
    mount,
    mode: themeModeOf(document.documentElement.getAttribute("data-theme")),
    say: (words) => {
      if (status.textContent !== words) status.textContent = words;
    },
    embed: embedDashboard,
    fetcher: (url, init) => fetch(url, init),
  });
}

start();
