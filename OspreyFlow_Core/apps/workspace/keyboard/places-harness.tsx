// The four places' keyboard harness (ADR-145 decisions 1–3 and Amendment 4, ADR-146 decision 2,
// `CLAUDE.md` rule 13): the real brand
// frame, the real `TopBar` with the real `PlaceSwitcher` (inside the GOV.UK header under `?brand=govuk`),
// the real `ContextBanner` with the case line and its cross-link (ADR-145 Amendment 15), and the real Admin place,
// wired as `App.tsx` wires them — the view to come back to through the same `useLastGlassView`. `?rights=`
// gives the person's rights. The open case is the real module's (`investigation/investigationId.ts`),
// and choosing another is the real `openCase`, which reloads the page as the Glass does (here, back
// into this harness with `?investigation=` and `?view=`), so a cross-link that lost the case or the
// view across that reload would show it; what was chosen is on `window.__PLACES__`.
import { offeredViews, ON_THE_RAIL, RAIL_LABELS, railMark, splitRail, splitViews, VIEW_LABELS } from "../src/shell/railLayout";
import type { RailEntry } from "../src/rights/visibility";
import { Drawer } from "../src/design/primitives/Drawer";
import { useState } from "react";
import { ShowToolbarButton } from "../src/canvas/ToolbarToggle";
import { isCompactToolbar } from "../src/canvas/toolbarCompact";
import { createRoot } from "react-dom/client";

import "../../../packages/design/tokens.css";
import "../../../packages/design/primitives.css";
import "../src/design/fonts";
import { applyHarnessBrand } from "./brandHarness";
import { loadLookFaces } from "./lookFaces";
import { AdminPlace } from "../src/admin/AdminPlace";
import { BrandFrame } from "../src/brand/BrandFrame";
import { PLAIN_APPEARANCE } from "@ospreyflow/glass-shared";
import { ClassificationStrip } from "../src/shell/ClassificationStrip";
import { ContextBanner, crossLinkFor } from "../src/shell/ContextBanner";
import { CaseSwitcher } from "../src/investigation/CaseSwitcher";
import { PlaceSwitcher } from "../src/shell/PlaceSwitcher";
import { useLastGlassView } from "../src/shell/placeMemory";
import { openCase } from "../src/investigation/caseNavigation";
import { initialInvestigationId } from "../src/investigation/investigationId";
import { placesFor, type PlaceId } from "@ospreyflow/glass-shared";
import { LeftRail } from "../src/shell/LeftRail";
import { AskPage } from "../src/questions/AskPage";
import { useAskPage } from "../src/questions/useAskPage";
import { TopBar } from "../src/shell/TopBar";

declare global {
  interface Window {
    __PLACES__?: { chosen: PlaceId[]; crossed: string[] };
  }
}
window.__PLACES__ = { chosen: [], crossed: [] };
// A walkthrough starts in a fresh tab; a reload inside it (`openCase`) keeps the tab's storage.
if (!new URLSearchParams(location.search).has("investigation")) sessionStorage.clear();

// The Admin place's reads answer empty: nothing here is under test but its frame (rule 9: synthetic).
// The case menu (the real `CaseSwitcher`, as `App.tsx` draws it) lists the two synthetic cases; every other read is empty.
window.fetch = async (input: RequestInfo | URL) =>
  new URL(String(input), location.href).pathname === "/v1/investigations"
    ? new Response(JSON.stringify([
        { id: "kestrel", name: new URLSearchParams(location.search).get("long") === "1" ? "Operation Ledger (synthetic demo)" : "Kestrel", level: "author", created_at: "2026-11-01T09:00:00Z", created_by: "a" },
        { id: "harrier", name: "Harrier", level: "author", created_at: "2026-11-02T09:00:00Z", created_by: "a" },
      ]), { status: 200 })
    : new Response("[]", { status: 200 });

const brand = await applyHarnessBrand();
// The look's own faces loaded before the case line is drawn and folded, so its widths are the product's, not the
// runner's fallback face (CI's DejaVu folded the line at 1440, 16 November 2026; `lookFaces.ts`).
await loadLookFaces(["400", "600", "700"]);
const params = new URLSearchParams(location.search);
// read_reports and trace_ownership by default, so the switch and More views hold every view (`offeredViews`).
const rights = new Set((params.get("rights") ?? "investigate,read_alert_queue,edit_pipelines,manage_people,read_reports,trace_ownership").split(","));
const places = placesFor(rights);
const CASES: Record<string, string> = { kestrel: "Kestrel", harrier: "Harrier" };
type View = "graph" | "map" | "dossier" | "matrix" | "reports" | "strength" | "ownership" | "dashboards" | "alerts" | "ingest" | "boards";

function Harness() {
  const start = (params.get("place") as PlaceId | null) ?? (params.get("view") === "ingest" ? "ingest" : null) ?? places[0] ?? "glass";
  const [admin, setAdmin] = useState(start === "admin");
  const [view, setView] = useState<View>(start === "ingest" ? "ingest" : start === "rules" ? "alerts" : "graph");
  // Ask & Chat, its drawer and its page, by App's own hook (ADR-145 Amendments 18 and 20): no results page here, and no
  // reader.
  const ask = useAskPage(false, { leave: () => undefined });
  // A view chosen leaves the page and keeps the drawer, as App's `viewChosen` does; another place or the cross-link
  // leaves either, as App's `leavePages` does.
  const goTo = (id: View) => {
    ask.viewChosen();
    setView(id);
  };
  // The views `App.tsx` offers this person (`offeredViews`), never a copy.
  const switched = splitViews(
    offeredViews(rights).map((id) => ({ id, label: VIEW_LABELS[id], pressed: view === id, onSelect: () => goTo(id) })),
  );
  // The rail's panels, open or not (ADR-145 Amendment 14): each opener toggles its own, as `App.tsx`'s do.
  const [panels, setPanels] = useState<ReadonlySet<RailEntry>>(new Set());
  const setPanel = (id: RailEntry) => setPanels((open) => new Set(open).add(id));
  const toggle = (id: RailEntry) =>
    setPanels((open) => {
      const next = new Set(open);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  const caseId = initialInvestigationId() ?? "kestrel";
  // The same kept-view list as `App.tsx` (`KEPT_GLASS_VIEWS`), so the Messages case tests the Glass's.
  const lastGlassView = useLastGlassView(view, "ingest", "graph");
  // The real `openCase`, its reload kept inside the harness.
  const reopen = (id: string) =>
    openCase(id, view === "ingest" ? "ingest" : undefined, (url) => {
      const next = new URLSearchParams(new URL(url, location.href).search);
      const here = new URLSearchParams(location.search);
      here.set("investigation", next.get("investigation") ?? id);
      here.delete("place");
      if (next.get("view")) here.set("view", next.get("view")!);
      else here.delete("view");
      location.assign(`${location.pathname}?${here}`);
    });
  const place: PlaceId = admin ? "admin" : view === "ingest" ? "ingest" : view === "alerts" ? "rules" : "glass";
  const choose = (to: PlaceId) => {
    window.__PLACES__!.chosen.push(to);
    ask.leaveBoth();
    setAdmin(to === "admin");
    if (to === "ingest") setView("ingest");
    else if (to === "rules") setView("alerts");
    else if (to === "glass" && (view === "ingest" || view === "alerts")) setView(lastGlassView());
  };
  // The real case menu: a case chosen reopens the page as `openCase` does; *All cases* opens the Cases panel in the Glass
  // and is noted elsewhere (where `App.tsx` opens the case picker).
  const caseMenu = (
    <CaseSwitcher
      apiBaseUrl="http://keyboard-test.invalid"
      bearerToken="unused"
      currentId={caseId}
      onOpen={reopen}
      onBrowse={place === "glass" ? () => setPanel("cases") : () => window.__PLACES__!.crossed.push("browse")}
      showScope={place !== "glass"}
    />
  );
  return (
    <div style={{ display: "flex", flexDirection: "column", width: "100%" }}>
      <ClassificationStrip marking="OFFICIAL" />
      <TopBar
        app={place === "ingest" ? "ingest" : place === "rules" ? "rules" : "glass"}
        // `?badge=1`: Rules and Monitoring with its open count, as `App.tsx` draws it (ADR-146 decision 2).
        places={(folded) => <PlaceSwitcher folded={folded} places={places} current={place} onChoose={choose} counts={{ rules: params.has("badge") ? 3 : undefined }} />}
        // The owner's navigation decision (ADR-145 Amendment 15): the one view switch and its More views, laid out by
        // the same `splitViews` as `App.tsx`; Messages after them, as `App.tsx` adds it for a node.
        views={
          place === "glass"
            ? [
                ...switched.main,
                { id: "dossier", label: "Messages", pressed: view === "dossier", onSelect: () => goTo("dossier") },
              ]
            : []
        }
        moreViews={place === "glass" ? switched.more : []}
        account={null}
      />
      <ContextBanner
        place={place}
        // Amendment 15: no mode toggle and no note; the case line's *Saved views (n)* opens the Cases panel (Amendment 17).
        onViews={place === "glass" ? () => toggle("cases") : undefined}
        viewsOpen={panels.has("cases")}
        // ADR-145 Amendment 17: *Saved views (n)*, the harness's case holding two this reader may see.
        savedViews={2}
        // ADR-145 Amendment 19: what is on the canvas, on the case line. `?openview=1`: a saved view open, said there
        // ("Saved view: ‹name›", its tag, Details, Back to the whole case); otherwise "Whole case". `?long=1`: a long case
        // name, a long saved view name and a long dataset, as a demo's are.
        caseState={
          place !== "glass"
            ? null
            : params.get("openview") === "1"
              ? {
                  id: "v-open",
                  name: params.get("long") === "1" ? "Every payment between the three Ledger accounts in March and April" : "Payments in March",
                  shared: true,
                  missing: 0,
                  onBack: () => undefined,
                }
              : "whole"
        }
        // `?slim=1`: the slim line a hidden toolbar gives (ADR-145 Amendment 19 decision 6), its end case-b's real *Show
        // toolbar*, so the line's fold is measured in both forms (`case-line-type.spec.ts`). Its words follow the owner's
        // ruling 14: short where the toolbar would be narrow; with no canvas here, the window less the rail stands for
        // the canvas's width (as App's is with the side panel folded, below a 1200 px window).
        slim={place === "glass" && params.get("slim") === "1"}
        end={
          place === "glass" && params.get("slim") === "1" ? (
            <ShowToolbarButton onToggle={() => undefined} compact={isCompactToolbar(window.innerWidth - 48)} />
          ) : undefined
        }
        caseSwitcher={place === "admin" ? undefined : caseMenu}
        datasets={place === "glass" ? (params.get("long") === "1" ? ["Prison Intelligence Dataset (synthetic)", "the Ledger visits log"] : ["Prison intel"]) : null}
        crossLink={crossLinkFor(place, places, CASES[caseId] ?? caseId, ["Prison intel"], {
          toStudio: () => {
            window.__PLACES__!.crossed.push("to-studio");
            ask.leaveBoth();
            setView("ingest");
          },
          toGlass: () => {
            window.__PLACES__!.crossed.push("to-glass");
            ask.leaveBoth();
            setView(lastGlassView());
          },
        })}
      />
      {place === "admin" ? (
        <AdminPlace apiBaseUrl="http://keyboard-test.invalid" bearerToken="unused" rights={rights} />
      ) : (
        <div style={{ display: "flex", minHeight: 0 }}>
          {place === "glass" && (
            // The Glass's rail as `App.tsx` splits it (ADR-145 Amendment 15, `shell/railLayout.ts`).
            <LeftRail
              {...splitRail(ON_THE_RAIL.map((id) => ({
                id, label: RAIL_LABELS[id], icon: id,
                // Ask & Chat opens its drawer (ADR-145 Amendment 20), by App's own hook.
                onSelect: id === "questions" ? ask.toggle : () => toggle(id),
                // While Ask & Chat is the page its opener opens no dialog, as App's (ADR-145 Amendment 20).
                opensPage: id === "questions" && ask.expanded,
                // Marked by the same `railMark` as `App.tsx`, never a copy: expanded while its panel is open.
                ...railMark(id, { view, open: ask.shown ? new Set([...panels, "questions" as RailEntry]) : panels }),
              })))}
              onHelp={() => undefined}
            />
          )}
          {/* `position: relative`, as `App.tsx`'s main area is, so Ask & Chat's page fills it; the view beneath is
              inert while the page shows, as there. */}
          <div style={{ flex: 1, position: "relative", minHeight: "60vh" }}>
            <main aria-label="Place content" inert={ask.viewInert ? true : undefined}>
              <p>{`${place}, ${view}, on case ${caseId}`}</p>
            </main>
            {place === "glass" && ask.open && (
              <AskPage
                form={ask.expanded ? "page" : "drawer"}
                backLabel={VIEW_LABELS[view as keyof typeof VIEW_LABELS] ?? "Graph"}
                onBack={ask.back} onDismiss={ask.dismiss}
                onExpand={ask.expand}
                onCollapse={ask.collapse}
                hidden={ask.pageHidden}
              >
                <p>{`${RAIL_LABELS.questions}'s questions and answers.`}</p>
              </AskPage>
            )}
          </div>
          {/* Each open drawer is a real drawer, as `App.tsx`'s are, so closing it returns focus to its opener. */}
          {[...panels].map((id) => (
            <Drawer
              key={id}
              open
              onClose={() => toggle(id)}
              title={id === "cases" ? "Cases" : RAIL_LABELS[id]}
              returnFocusTo={() => document.querySelector<HTMLElement>("[aria-labelledby='context-banner-title'] .menu-button--case")}
            >
              <p>{id === "cases" ? "The case's views, then every case." : `${RAIL_LABELS[id]}'s panel.`}</p>
            </Drawer>
          ))}
        </div>
      )}
    </div>
  );
}

const container = document.getElementById("root");
if (!container) throw new Error("#root not found");
// `?open=views`: the top bar's More views drawn open; `?open=explore` or `?open=cases`: the Explore panel, or the Cases
// panel from *Views in this case*, drawn open (ADR-145 Amendment 15), and `?open=questions` Ask & Chat's drawer (ADR-145
// Amendment 20; with `&form=page`, Expand pressed too, its page), so the accessibility scan sees each
// (`a11y/every-harness.spec.ts`).
const opening = params.get("open");
if (opening) {
  const press = () => {
    const button =
      opening === "explore" || opening === "questions"
        ? [...document.querySelectorAll<HTMLButtonElement>('nav[aria-label="Workspace"] button')].find(
            (b) => b.getAttribute("aria-label") === (opening === "explore" ? "Explore" : "Ask & Chat"),
          )
        : opening === "cases"
          ? [...document.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent?.startsWith("Saved views"))
          : [...document.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent?.startsWith("More"));
    if (button) button.click();
    else setTimeout(press, 50);
    if (button && opening === "questions" && params.get("form") === "page") setTimeout(expand, 0);
  };
  const expand = () => {
    const button = document.querySelector<HTMLButtonElement>('button[aria-label="Expand Ask & Chat to the full page"]');
    if (button) button.click();
    else setTimeout(expand, 50);
  };
  setTimeout(press, 0);
}

// ADR-132 Amendment 8: `?banner=1` is the demonstration's own deployment (osprey-small): its banner words
// alone, no phase, so the height above a case's workspace is measured as the owner saw it.
const DEMO_BANNER = "Demonstration only: this is not a government service, and all data is synthetic.";
const demo = params.get("banner") === "1";

createRoot(container).render(
  <BrandFrame
    appearance={
      brand === "govuk"
        ? { brand: "govuk", serviceName: "Prison Intelligence", organisation: "Ministry of Examples",
            ...(demo ? { phase: "none" as const, bannerText: DEMO_BANNER } : { phase: "beta" as const }) }
        : { ...PLAIN_APPEARANCE, ...(demo ? { bannerText: DEMO_BANNER } : {}) }
    }
  >
    <Harness />
  </BrandFrame>,
);
