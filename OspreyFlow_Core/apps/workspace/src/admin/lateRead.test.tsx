// @vitest-environment jsdom
// CO3f: a late read in Admin never overwrites an administrator's edit (the owner's ruling of 28 November 2026;
// CO3e's round 2). On one open, the Admin place drew itself again when `GET /v1/me` answered, with a new `api`
// object; Operations then read `operations/ageing` a second time and put the server's number back over the one the
// administrator had typed, and Save sent the old number.
//
// Which test fails if an invariant is broken (rules 12 and 15):
//  - the place gives its sections one `api` for as long as its address and token are the same, so a section reads
//    once per open: "keeps the typed number when the place draws again on `/v1/me`" and "reads once more for
//    nothing when it is drawn again with nothing changed";
//  - a read that does repeat (a new token) never replaces what the administrator changed, one case for each such
//    field: the overdue days, Dataset owners may be, a dashboard's clearance, each job's default engine, the maps'
//    prefetch schedule and *Admit guest accounts*;
//  - and the other way: a field left alone still follows a later read.
//
// Every case renders the whole Admin place, and each late read is held until the field has been changed, then let
// go; `landed` proves the page took that answer in. All data is synthetic (rule 9). No read path changes here, so
// each section's access-control tests stay where they are (rules 3 and 4).
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { AdminPlace } from "./AdminPlace";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

interface Sent {
  /** `METHOD path`, the path without `/v1/admin/`. */
  key: string;
  body: unknown;
}

/** A fake Conduit. `answer` gives the n-th (from 1) request of a `METHOD path`; the answer is made when the request is
 * asked, as the server's is. A request named in `held` (`METHOD path#n`) is answered only when `land` lets it go. */
function fake(answer: (key: string, n: number) => unknown, held: string[] = []) {
  const sent: Sent[] = [];
  /** Each answer whose body the page has read. */
  const landed: string[] = [];
  const gates = new Map(
    held.map((label) => {
      let release!: () => void;
      const opened = new Promise<void>((done) => (release = done));
      return [label, { opened, release }] as const;
    }),
  );
  const asked = (key: string) => sent.filter((s) => s.key === key).length;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      const path = new URL(String(url)).pathname.replace("/v1/admin/", "");
      const key = `${init?.method ?? "GET"} ${path}`;
      sent.push({ key, body: init?.body ? JSON.parse(String(init.body)) : null });
      const label = `${key}#${asked(key)}`;
      const body = answer(key, asked(key));
      await gates.get(label)?.opened;
      const response =
        body instanceof Response ? body : new Response(JSON.stringify(body === undefined ? {} : body), { status: body === undefined ? 404 : 200 });
      const read = response.json.bind(response);
      response.json = async () => {
        const value: unknown = await read();
        landed.push(label);
        return value;
      };
      return response;
    }),
  );
  /** Lets a held answer go, if it was asked, and lets the page take in everything answered so far. */
  const land = async (label: string) => {
    await act(async () => {
      gates.get(label)?.release();
      await new Promise((done) => setTimeout(done, 20));
    });
  };
  const bodyOf = (key: string) => sent.filter((s) => s.key === key).at(-1)?.body;
  return { asked, land, landed, bodyOf };
}

const place = (right: string, token = "t") => (
  // A new `rights` set each time, as a caller's render may give one.
  <AdminPlace apiBaseUrl="http://api" bearerToken={token} rights={new Set([right])} />
);

const ME = { id: "adm-1", clearance: "SECRET", org_unit: "verify", roles: ["osprey-admin"], receivable_handling_codes: [] };
/** `/v1/me` never answers (one read for each token a case uses), so the place is never drawn again by it: the only
 * read that repeats is the one a new token asks, whatever the place does with `api`. */
const NO_ME = ["GET /v1/me#1", "GET /v1/me#2", "GET /v1/me#3"];

// ---- Operations: the overdue days -------------------------------------------------------------------------------

const DAYS = "Alert the reviewers and administrators after N days";
const ageing = (days: number, ruleDays = days) => ({
  alert_after_days: days,
  promotions_recorded: false,
  waiting: [],
  rules: [{ what: "A promotion waiting for review", after_days: ruleDays, then: `After ${ruleDays} days it is flagged overdue.` }],
});

function operations(later: unknown, held: string[]) {
  return fake((key, n) => {
    if (key === "GET /v1/me") return ME;
    if (key === "GET operations/ageing") return n === 1 ? ageing(3) : later;
    if (key === "PUT settings/promotion-alert-days") return { alert_after_days: 4 };
    if (key === "GET operations/runs")
      return { days: 7, units: ["unit-1"], rows: [], external: [], quotas: [],
               scheduler: { skipped: 0, missed: 0, running_now: 0, refused: [], paused: [] } };  // prettier-ignore
    if (key === "GET schedules") return [];
    return undefined;
  }, held);
}

const daysField = async () => (await screen.findByLabelText(DAYS)) as HTMLInputElement;

describe("Operations: the overdue days", () => {
  it("keeps the typed number when the place draws again on `/v1/me`, and reads ageing once", async () => {
    // The Conduit answers ageing twice if asked twice; the second answer is held until the field has been changed.
    const api = operations(ageing(3), ["GET /v1/me#1", "GET operations/ageing#2"]);
    render(place("operate_schedules"));
    const days = await daysField();
    expect(days.value).toBe("3");
    await api.land("GET /v1/me#1"); // the place draws again
    expect(api.landed).toContain("GET /v1/me#1");
    fireEvent.change(days, { target: { value: "4" } });
    await api.land("GET operations/ageing#2");
    expect(days.value).toBe("4");
    expect(api.asked("GET operations/ageing")).toBe(1);
    fireEvent.click(screen.getByRole("button", { name: "Save when promotions are overdue" }));
    await waitFor(() => expect(api.bodyOf("PUT settings/promotion-alert-days")).toEqual({ alert_after_days: 4 }));
  });

  it("reads once more for nothing when it is drawn again with nothing changed", async () => {
    const api = operations(ageing(3), []);
    const view = render(place("operate_schedules"));
    await daysField();
    view.rerender(place("operate_schedules"));
    view.rerender(place("operate_schedules"));
    await api.land("none");
    expect(api.asked("GET operations/ageing")).toBe(1);
    expect(api.asked("GET operations/runs")).toBe(1);
    expect(api.asked("GET schedules")).toBe(1);
  });

  it("keeps the typed number when a read after a new token answers late, and Save sends it", async () => {
    const api = operations(ageing(5), [...NO_ME, "GET operations/ageing#2"]);
    const view = render(place("operate_schedules"));
    const days = await daysField();
    view.rerender(place("operate_schedules", "t2"));
    await waitFor(() => expect(api.asked("GET operations/ageing")).toBe(2));
    fireEvent.change(days, { target: { value: "4" } });
    await api.land("GET operations/ageing#2");
    // The late answer is on the page: its words are shown. The field is the administrator's.
    expect(screen.getByText("After 5 days it is flagged overdue.")).toBeTruthy();
    expect(days.value).toBe("4");
    fireEvent.click(screen.getByRole("button", { name: "Save when promotions are overdue" }));
    await waitFor(() => expect(api.bodyOf("PUT settings/promotion-alert-days")).toEqual({ alert_after_days: 4 }));
  });

  it("follows a later read while the field is left alone", async () => {
    operations(ageing(5), NO_ME);
    const view = render(place("operate_schedules"));
    const days = await daysField();
    view.rerender(place("operate_schedules", "t2"));
    await waitFor(() => expect(days.value).toBe("5"));
  });
});

// ---- System: Dataset owners may be -------------------------------------------------------------------------------

describe("System: Dataset owners may be", () => {
  const system = (held: string[]) =>
    fake((key, n) => {
      if (key === "GET /v1/me") return ME;
      if (key === "GET system") return { components: [] };
      if (key === "GET settings/dataset-owners") return { owners_may_be: n === 1 ? "people_and_teams" : "teams_only" };
      if (key === "PUT settings/dataset-owners") return { owners_may_be: "people_only" };
      return undefined;
    }, [...NO_ME, ...held]);
  const choice = async () => {
    // `administer_system` opens another of its sections first.
    fireEvent.click(screen.getByRole("button", { name: "System" }));
    return (await screen.findByLabelText("Dataset owners may be")) as HTMLSelectElement;
  };

  it("keeps the chosen value when a later read answers, and Save sends it", async () => {
    const api = system(["GET settings/dataset-owners#2"]);
    const view = render(place("administer_system"));
    const select = await choice();
    view.rerender(place("administer_system", "t2"));
    await waitFor(() => expect(api.asked("GET settings/dataset-owners")).toBe(2));
    fireEvent.change(select, { target: { value: "people_only" } });
    await api.land("GET settings/dataset-owners#2");
    expect(api.landed).toContain("GET settings/dataset-owners#2");
    expect(select.value).toBe("people_only");
    fireEvent.click(screen.getByRole("button", { name: "Save who dataset owners may be" }));
    await waitFor(() => expect(api.bodyOf("PUT settings/dataset-owners")).toEqual({ owners_may_be: "people_only" }));
  });

  it("follows a later read while the choice is left alone", async () => {
    system([]);
    const view = render(place("administer_system"));
    const select = await choice();
    expect(select.value).toBe("people_and_teams");
    view.rerender(place("administer_system", "t2"));
    await waitFor(() => expect(select.value).toBe("teams_only"));
  });
});

// ---- Dashboard identities: the clearance it reads at -------------------------------------------------------------

describe("Dashboard identities: the clearance a new dashboard reads at", () => {
  const LEVELS = ["OFFICIAL", "SECRET"];
  const dashboards = (later: unknown, held: string[]) =>
    fake((key, n) => {
      if (key === "GET /v1/me") return ME;
      if (key === "GET dashboards") return [];
      if (key === "GET dashboards/sign-in") return { kind: "keycloak" };
      if (key === "GET /v1/handling-scheme") return n === 1 ? { classification: LEVELS, handling_codes: {} } : later;
      if (key === "POST dashboards")
        return { dashboard: { client_id: "osprey-dashboard-board", account_id: "sa-1", clearance: "SECRET", org_unit: "verify" }, secret: "s3cret" };
      return undefined;
    }, [...NO_ME, ...held]);
  const clearance = async () => {
    const select = (await screen.findByLabelText("Dashboard reads at clearance")) as HTMLSelectElement;
    await waitFor(() => expect(select.value).toBe("OFFICIAL"));
    return select;
  };

  async function chooseThenLand(api: ReturnType<typeof fake>, view: ReturnType<typeof render>) {
    const select = await clearance();
    view.rerender(place("manage_dashboards", "t2"));
    await waitFor(() => expect(api.asked("GET /v1/handling-scheme")).toBe(2));
    fireEvent.change(select, { target: { value: "SECRET" } });
    await api.land("GET /v1/handling-scheme#2");
    return select;
  }

  async function registersAtSecret(api: ReturnType<typeof fake>) {
    fireEvent.change(screen.getByLabelText("Dashboard name"), { target: { value: "board" } });
    fireEvent.change(screen.getByLabelText("Dashboard unit"), { target: { value: "verify" } });
    fireEvent.click(screen.getByRole("button", { name: "Register" }));
    await waitFor(() => expect(api.bodyOf("POST dashboards")).toMatchObject({ clearance: "SECRET" }));
  }

  it("keeps the chosen level when a later read answers, and Register sends it", async () => {
    const api = dashboards({ classification: [...LEVELS, "TOP SECRET"], handling_codes: {} }, ["GET /v1/handling-scheme#2"]);
    const view = render(place("manage_dashboards"));
    const select = await chooseThenLand(api, view);
    expect(screen.getByRole("option", { name: "TOP SECRET" })).toBeTruthy();
    expect(select.value).toBe("SECRET");
    await registersAtSecret(api);
  });

  it("keeps the chosen level, and the levels, when a later read fails", async () => {
    const api = dashboards(new Response("{}", { status: 503 }), ["GET /v1/handling-scheme#2"]);
    const view = render(place("manage_dashboards"));
    const select = await chooseThenLand(api, view);
    expect(select.value).toBe("SECRET");
    await registersAtSecret(api);
  });
});

// ---- Models: each job's default engine ---------------------------------------------------------------------------

describe("Models: each job's default engine", () => {
  const engine = (name: string, label: string) => ({
    provider: { name, label, roles: { extraction: "model-1", vision: "model-2" }, api_base: null, privacy_contract: false, contract_reference: null },
    key_state: "none", key_set_at: null, key_set_by: null, default_for: [],
  });  // prettier-ignore
  const view = (engines: object[], defaults: Record<string, string>) => ({
    engines,
    defaults,
    local_models: { extraction: "qwen2.5:7b-instruct", vision: null, transcription: null, embedding: "all-minilm" },
    local_only: false,
    sendable_handling_codes: ["O"],
    source: "models file",
    engine_kinds: ["provider", "gateway"],
  });
  const BOTH = [engine("gemini", "Gemini"), engine("openai", "OpenAI")];
  const NO_FIGURES = { calls: 0, succeeded: 0, failed: 0, prompt_tokens: 0, completion_tokens: 0, tokens: 0 };
  const models = (held: string[]) =>
    fake((key, n) => {
      if (key === "GET /v1/me") return ME;
      // The later read: another administrator has since set a default for Image description.
      if (key === "GET models") return n === 1 ? view(BOTH, {}) : view(BOTH, { vision: "openai" });
      if (key === "GET models/history") return { entries: [] };
      if (key === "GET models/usage")
        return { start: "2026-11-01", end: "2026-11-08", rows: [], by_engine: {}, by_job: {}, total: NO_FIGURES };
      if (key === "PUT models/defaults") return view(BOTH, { extraction: "gemini", vision: "openai" });
      if (key === "DELETE models/engines/gemini") return view([engine("openai", "OpenAI")], {});
      return undefined;
    }, [...NO_ME, ...held]);
  const job = async (label: string) => (await screen.findByLabelText(label, { selector: "select" })) as HTMLSelectElement;

  it("keeps the chosen engine when a later read answers, follows it for a job left alone, and Save sends both", async () => {
    const api = models(["GET models#2"]);
    const drawn = render(place("manage_models"));
    const extraction = await job("Extraction and Ask");
    const vision = await job("Image description");
    drawn.rerender(place("manage_models", "t2"));
    await waitFor(() => expect(api.asked("GET models")).toBe(2));
    fireEvent.change(extraction, { target: { value: "gemini" } });
    await api.land("GET models#2");
    expect(api.landed).toContain("GET models#2");
    expect(extraction.value).toBe("gemini");
    expect(vision.value).toBe("openai");
    fireEvent.click(screen.getByRole("button", { name: "Save the defaults" }));
    await waitFor(() => expect(api.bodyOf("PUT models/defaults")).toEqual({ defaults: { extraction: "gemini", vision: "openai" } }));
  });

  it("drops a choice of an engine that has been removed, so Save sends what is on the screen", async () => {
    const api = models([]);
    render(place("manage_models"));
    const extraction = await job("Extraction and Ask");
    fireEvent.change(extraction, { target: { value: "gemini" } });
    fireEvent.click(screen.getByRole("button", { name: "Remove Gemini" }));
    await screen.findByText("Gemini is removed.");
    expect(extraction.value).toBe("local");
    fireEvent.click(screen.getByRole("button", { name: "Save the defaults" }));
    await waitFor(() => expect(api.bodyOf("PUT models/defaults")).toEqual({ defaults: {} }));
  });
});

// ---- Maps: the prefetch schedule, saved as it is chosen ----------------------------------------------------------

describe("Maps: the prefetch schedule", () => {
  const maps = (everyHours: number | null) => ({
    default: "osm-local",
    providers: [],
    changed_in_admin: false,
    basemap: { basemaps: [], glyphs_installed: false, glyph_fonts: [], builder_ready: true, builder_state: "Ready.", regions: ["rutland"] },
    areas: [],
    schedule: { every_hours: everyHours },
    next_run_at: null,
  });

  it("keeps the change when a read asked before it answers late, and follows a read asked after it", async () => {
    const api = fake(
      (key, n) => {
        if (key === "GET /v1/me") return ME;
        // The second read is asked before the change, so it still says *By hand only*; the third is asked after.
        if (key === "GET maps") return maps(n === 3 ? 168 : null);
        if (key === "GET maps/history") return { entries: [] };
        if (key === "PUT maps/schedule") return maps(24);
        return undefined;
      },
      [...NO_ME, "GET maps#2"],
    );
    const view = render(place("manage_geospatial"));
    const select = (await screen.findByLabelText("Fetch every area")) as HTMLSelectElement;
    view.rerender(place("manage_geospatial", "t2"));
    await waitFor(() => expect(api.asked("GET maps")).toBe(2));
    fireEvent.change(select, { target: { value: "24" } });
    await screen.findByText("The prefetch schedule is saved.");
    expect(select.value).toBe("24");
    await api.land("GET maps#2");
    expect(api.landed).toContain("GET maps#2");
    expect(select.value).toBe("24");
    view.rerender(place("manage_geospatial", "t3"));
    await waitFor(() => expect(select.value).toBe("168"));
  });
});

// ---- People on Entra ID: Admit guest accounts, saved as it is ticked ---------------------------------------------

describe("People: Admit guest accounts", () => {
  it("keeps the change when a read asked before it answers late, and follows a read asked after it", async () => {
    const api = fake(
      (key) => {
        if (key === "GET /v1/me") return ME;
        if (key === "GET sign-in") return { kind: "entra" };
        // Not admitted whenever asked here: the second read is asked before the tick; by the third, another
        // administrator has switched it off again.
        if (key === "GET sign-in/guests") return { admitted: false };
        if (key === "PUT sign-in/guests") return { admitted: true };
        if (key === "GET people") return [];
        if (key === "GET people/rows") return { rows: [], without_author: [] };
        if (key === "GET roles") return { built_in: [], custom: [] };
        if (key === "GET organisation-arrivals") return [];
        if (key === "GET /v1/handling-scheme") return { classification: ["OFFICIAL"], handling_codes: {} };
        return undefined;
      },
      [...NO_ME, "GET sign-in/guests#2"],
    );
    const view = render(place("manage_people"));
    const box = (await screen.findByLabelText("Admit guest accounts")) as HTMLInputElement;
    await waitFor(() => expect(box.disabled).toBe(false));
    view.rerender(place("manage_people", "t2"));
    await waitFor(() => expect(api.asked("GET sign-in/guests")).toBe(2));
    fireEvent.click(box);
    await waitFor(() => expect(box.checked).toBe(true));
    await api.land("GET sign-in/guests#2");
    expect(api.landed).toContain("GET sign-in/guests#2");
    expect(box.checked).toBe(true);
    view.rerender(place("manage_people", "t3"));
    await waitFor(() => expect(box.checked).toBe(false));
  });
});
