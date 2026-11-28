// @vitest-environment jsdom
// CO3f: a later read that no longer offers what an administrator chose, or no longer lists what they are changing,
// swaps nothing and hides nothing. The page keeps it on the screen, says so in words, and sends what is on the screen:
// the Conduit is the one that refuses.
//
// Which test fails if an invariant is broken (rules 12 and 15), one case for each such place: a dashboard's level, a
// job's default engine, the provider a new engine is added from, an engine's or a map provider's open form, the maps'
// region and a prefetch area's provider, a person's access, the disable's recipients, a case's new Author, the account
// an arrival is joined to, a team's lead and cover, a connection's datasets and the audit's person. Also: the invite
// form AD2 draws afresh says that it did; a person's role boxes follow the roles read after the people; and a later
// read that fails leaves People and Roles as they were.
//
// Each later read is the one a new sign-in token asks. All data is synthetic (rule 9). No read path changes here, so
// each section's access-control tests stay where they are (rules 3 and 4).
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { AdminPlace } from "./AdminPlace";
import { Audit } from "./sections/Audit";
import { Connections } from "./sections/Connections";
import { Dashboards } from "./sections/Dashboards";
import { Maps } from "./sections/Maps";
import { Models } from "./sections/Models";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/** A fake Conduit over a world the test changes between reads: `answer` gives a `METHOD path`'s body (the path without
 * `/v1/admin/`), a `Response`, or nothing (404). */
function fake(answer: (key: string) => unknown) {
  const sent: { key: string; body: unknown }[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      const path = new URL(String(url)).pathname.replace("/v1/admin/", "");
      const key = `${init?.method ?? "GET"} ${path}`;
      sent.push({ key, body: init?.body ? JSON.parse(String(init.body)) : null });
      const body = answer(key);
      if (body instanceof Response) return body;
      return new Response(JSON.stringify(body === undefined ? {} : body), { status: body === undefined ? 404 : 200 });
    }),
  );
  return {
    asked: (key: string) => sent.filter((s) => s.key === key).length,
    bodyOf: (key: string) => sent.filter((s) => s.key === key).at(-1)?.body,
  };
}

/** Lets the page take in everything answered so far. */
const settle = () => act(async () => void (await new Promise((done) => setTimeout(done, 20))));

const api = (bearerToken: string) => ({ apiBaseUrl: "http://api", bearerToken });
const saidSomewhere = (words: RegExp) => screen.getAllByRole("status").some((s) => words.test(s.textContent ?? ""));
const select = async (name: string | RegExp) => (await screen.findByLabelText(name, { selector: "select" })) as HTMLSelectElement;
const shownIn = (box: HTMLSelectElement) => box.selectedOptions[0]?.textContent;
const choose = (box: HTMLElement, value: string) => fireEvent.change(box, { target: { value } });
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));

// ---- Dashboard identities ----------------------------------------------------------------------------------------

describe("Dashboard identities: a chosen level the scheme no longer has", () => {
  it("stays on the screen, is said, and Register sends it", async () => {
    let levels = ["OFFICIAL", "SECRET"];
    const conduit = fake((key) => {
      if (key === "GET dashboards") return [];
      if (key === "GET dashboards/sign-in") return { kind: "keycloak" };
      if (key === "GET /v1/handling-scheme") return { classification: levels, handling_codes: {} };
      return undefined;
    });
    const view = render(<Dashboards api={api("t")} />);
    const box = await select("Dashboard reads at clearance");
    await waitFor(() => expect(box.value).toBe("OFFICIAL"));
    choose(box, "SECRET");
    levels = ["PUBLIC"];
    view.rerender(<Dashboards api={api("t2")} />);
    await screen.findByRole("option", { name: "PUBLIC" });
    expect(box.value).toBe("SECRET");
    expect(shownIn(box)).toBe("SECRET (no longer offered)");
    expect(saidSomewhere(/SECRET is no longer in this deployment's handling scheme/)).toBe(true);
    choose(screen.getByLabelText("Dashboard name"), "board");
    choose(screen.getByLabelText("Dashboard unit"), "verify");
    press("Register");
    await waitFor(() => expect(conduit.bodyOf("POST dashboards")).toMatchObject({ clearance: "SECRET" }));
  });

  it("says nothing while the level is only the first offered, and follows the scheme", async () => {
    let levels = ["OFFICIAL", "SECRET"];
    fake((key) => {
      if (key === "GET dashboards") return [];
      if (key === "GET dashboards/sign-in") return { kind: "keycloak" };
      if (key === "GET /v1/handling-scheme") return { classification: levels, handling_codes: {} };
      return undefined;
    });
    const view = render(<Dashboards api={api("t")} />);
    const box = await select("Dashboard reads at clearance");
    await waitFor(() => expect(box.value).toBe("OFFICIAL"));
    levels = ["PUBLIC"];
    view.rerender(<Dashboards api={api("t2")} />);
    await waitFor(() => expect(box.value).toBe("PUBLIC"));
    expect(screen.queryByText(/no longer/)).toBeNull();
  });
});

// ---- Models ------------------------------------------------------------------------------------------------------

const engine = (name: string, label: string) => ({
  provider: { name, label, roles: { extraction: "model-1" }, api_base: null, privacy_contract: false, contract_reference: null },
  key_state: "none", key_set_at: null, key_set_by: null, default_for: [], limits: {},
});  // prettier-ignore
const entry = (id: string, label: string) => ({
  id, label, kind: "provider", address: `https://${id}.example.org`, address_asked: false, key: true, example: null,
  jobs: ["extraction"], prefix: id, note: "",
});  // prettier-ignore
const NO_FIGURES = { calls: 0, succeeded: 0, failed: 0, prompt_tokens: 0, completion_tokens: 0, tokens: 0 };

function modelsWorld(world: { engines: object[]; providers?: object[] }) {
  const view = () => ({
    engines: world.engines, providers: world.providers ?? [], checks: [], defaults: {}, local_only: false,
    sendable_handling_codes: ["O"], source: "models file", engine_kinds: ["provider"],
    local_models: { extraction: "qwen2.5:7b-instruct", vision: null, transcription: null, embedding: "all-minilm" },
  });  // prettier-ignore
  return fake((key) => {
    if (key === "GET models" || key === "PUT models/defaults") return view();
    if (key === "GET models/history") return { entries: [] };
    if (key === "GET models/usage") return { start: "2026-11-01", end: "2026-11-08", rows: [], by_engine: {}, by_job: {}, total: NO_FIGURES };
    if (key === "POST models/engines/check") return { ok: false, check: null, words: "Refused.", models: [] };
    return undefined;
  });
}

describe("Models: a chosen default engine another administrator has removed", () => {
  it("stays on the screen, is said, and Save the defaults sends it", async () => {
    const world = { engines: [engine("gemini", "Gemini")] as object[] };
    const conduit = modelsWorld(world);
    const view = render(<Models api={api("t")} />);
    const box = await select("Extraction and Ask");
    choose(box, "gemini");
    world.engines = [];
    view.rerender(<Models api={api("t2")} />);
    await waitFor(() => expect(screen.queryByRole("button", { name: "Remove Gemini" })).toBeNull());
    expect(box.value).toBe("gemini");
    expect(shownIn(box)).toBe("Gemini (no longer offered)");
    expect(saidSomewhere(/Gemini is no longer offered for Extraction and Ask/)).toBe(true);
    press("Save the defaults");
    await waitFor(() => expect(conduit.bodyOf("PUT models/defaults")).toEqual({ defaults: { extraction: "gemini" } }));
  });
});

describe("Models: the provider a new engine is being added from, no longer listed", () => {
  it("keeps the provider and what was typed, says so, and Check sends that provider", async () => {
    const world = { engines: [] as object[], providers: [entry("gemini", "Google Gemini"), entry("anthropic", "Anthropic")] };
    const conduit = modelsWorld(world);
    const view = render(<Models api={api("t")} />);
    fireEvent.click(await screen.findByRole("button", { name: "Add an engine" }));
    const form = screen.getByRole("form", { name: "Add an engine" });
    const provider = within(form).getByLabelText("Provider") as HTMLSelectElement;
    choose(provider, "anthropic");
    choose(within(form).getByLabelText("Extraction and Ask: model name"), "claude-example");
    choose(within(form).getByLabelText(/^Key/), "synthetic-key-for-anthropic");
    world.providers = [entry("gemini", "Google Gemini")];
    view.rerender(<Models api={api("t2")} />);
    await waitFor(() => expect(conduit.asked("GET models")).toBe(2));
    await settle();
    expect(provider.value).toBe("anthropic");
    expect(shownIn(provider)).toBe("Anthropic (no longer offered)");
    expect(saidSomewhere(/Anthropic is no longer offered/)).toBe(true);
    fireEvent.click(within(form).getByRole("button", { name: "Check" }));
    await waitFor(() => expect(conduit.bodyOf("POST models/engines/check")).toMatchObject({ provider: { name: "anthropic" } }));
  });
});

describe("Models: an engine's open form, when a later read no longer lists the engine", () => {
  it.each([
    ["Edit Gemini", "Edit gemini", "Label analysts see"],
    ["Enter key for Gemini", "Key for gemini", /^Key for Gemini/],
    ["Set limits for Gemini", "Limits for Gemini", "Requests a minute"],
  ] as const)("%s: the form and what is typed stay, and it is said", async (opens, name, field) => {
    const world = { engines: [engine("gemini", "Gemini")] as object[] };
    modelsWorld(world);
    const view = render(<Models api={api("t")} />);
    fireEvent.click(await screen.findByRole("button", { name: opens }));
    const typed = within(screen.getByRole("form", { name })).getByLabelText(field) as HTMLInputElement;
    choose(typed, "12");
    world.engines = [];
    view.rerender(<Models api={api("t2")} />);
    await waitFor(() => expect(screen.queryByRole("button", { name: opens })).toBeNull());
    expect(screen.queryByRole("form", { name })).toBeTruthy();
    expect(typed.isConnected).toBe(true);
    expect(typed.value).toBe("12");
    expect(saidSomewhere(/Gemini is no longer listed/)).toBe(true);
  });
});

// ---- Maps --------------------------------------------------------------------------------------------------------

const provider = (id: string, label: string) => ({
  provider: {
    id, label, kind: "raster", source: `https://${id}.example.org/{z}/{x}/{y}?k={credential}`, endpoint: null, proxy: "required",
    cache: { ttl_days: 7 }, style: null, attribution: "Example", client_scope: "open",
    licence: { id: "ex", note: null, redistributable: false },
  },
  tier: 2, needs_key: true, key_state: "none", key_set_at: null, key_set_by: null, state: "Ready",
});  // prettier-ignore

function mapsWorld(world: { providers: object[]; regions: string[] }) {
  const view = () => ({
    default: "osm-local", providers: world.providers, changed_in_admin: false, areas: [], next_run_at: null,
    basemap: { basemaps: [], glyphs_installed: false, glyph_fonts: [], builder_ready: true, builder_state: "Ready.", regions: world.regions },
    schedule: { every_hours: null },
  });  // prettier-ignore
  return fake((key) => {
    if (key === "GET maps" || key === "PUT maps/areas") return view();
    if (key === "GET maps/history") return { entries: [] };
    if (key === "POST geospatial/build-basemap") return { passed: true, message: "Built.", lines: [] };
    return undefined;
  });
}

describe("Maps: a later read that no longer offers or lists it", () => {
  it.each([
    ["Edit Sat", "Edit Sat", "Label analysts see"],
    ["Enter key for Sat", "The key for Sat", /^Key for Sat/],
  ] as const)("%s: the form and what is typed stay, and it is said", async (opens, name, field) => {
    const world = { providers: [provider("sat", "Sat")] as object[], regions: ["rutland"] };
    mapsWorld(world);
    const view = render(<Maps api={api("t")} />);
    fireEvent.click(await screen.findByRole("button", { name: opens }));
    const typed = within(screen.getByRole("form", { name })).getByLabelText(field) as HTMLInputElement;
    choose(typed, "typed");
    world.providers = [];
    view.rerender(<Maps api={api("t2")} />);
    await waitFor(() => expect(screen.queryByRole("button", { name: opens })).toBeNull());
    expect(screen.queryByRole("form", { name })).toBeTruthy();
    expect(typed.isConnected).toBe(true);
    expect(typed.value).toBe("typed");
    expect(saidSomewhere(/Sat is no longer listed/)).toBe(true);
  });

  it("keeps the chosen region on the screen, says so, and Build sends it", async () => {
    const world = { providers: [] as object[], regions: ["rutland", "wales"] };
    const conduit = mapsWorld(world);
    const view = render(<Maps api={api("t")} />);
    const box = await select("Region to build");
    choose(box, "wales");
    world.regions = ["rutland"];
    view.rerender(<Maps api={api("t2")} />);
    await waitFor(() => expect(saidSomewhere(/wales is no longer offered/)).toBe(true));
    expect(box.value).toBe("wales");
    press("Build the basemap");
    await waitFor(() => expect(conduit.bodyOf("POST geospatial/build-basemap")).toEqual({ region: "wales" }));
  });

  it("with no region chosen, builds the one on the screen", async () => {
    const conduit = mapsWorld({ providers: [], regions: ["wales"] });
    render(<Maps api={api("t")} />);
    const box = await select("Region to build");
    expect(box.value).toBe("wales");
    press("Build the basemap");
    await waitFor(() => expect(conduit.bodyOf("POST geospatial/build-basemap")).toEqual({ region: "wales" }));
  });

  it("keeps a prefetch area's chosen provider on the screen, says so, and sends it", async () => {
    const world = { providers: [provider("sat", "Sat"), provider("topo", "Topo")] as object[], regions: ["rutland"] };
    const conduit = mapsWorld(world);
    const view = render(<Maps api={api("t")} />);
    fireEvent.click(await screen.findByRole("button", { name: "Add a prefetch area" }));
    const box = await select("Provider");
    choose(box, "topo");
    world.providers = [provider("sat", "Sat")];
    view.rerender(<Maps api={api("t2")} />);
    await waitFor(() => expect(saidSomewhere(/Topo is no longer offered/)).toBe(true));
    expect(box.value).toBe("topo");
    expect(shownIn(box)).toBe("Topo (no longer offered)");
    press("Add the area");
    await waitFor(() => expect(conduit.bodyOf("PUT maps/areas")).toMatchObject({ areas: [{ provider_id: "topo" }] }));
  });
});

// ---- People and Roles --------------------------------------------------------------------------------------------

const ANA = { id: "u1", username: "ana", name: "Ana Analyst", enabled: true, roles: ["analyst", "role:r1"],
              clearance: "OFFICIAL", org_unit: "verify", receivable_handling_codes: [] };  // prettier-ignore
const BEA = { ...ANA, id: "u2", username: "bea", name: "Bea Engineer", roles: [] };
const CAL = { ...ANA, id: "u3", username: "cal", name: "Cal Carer", roles: [] };
const ME = { id: "adm-1", clearance: "SECRET", org_unit: "verify", roles: ["osprey-admin"], receivable_handling_codes: ["C"] };
const TEAM = { role_id: "r1", display_name: "Intel", mailbox: "intel@example.org", lead: "u1", cover: null, cover_until: null,
               acting_lead: "u1", members: [{ id: "u1", name: "Ana Analyst" }, { id: "u2", name: "Bea Engineer" }] };  // prettier-ignore
const builtIn = (id: string, label: string) => ({ id, label, rights: ["investigate"], gives: [] });
const catalogue = (team: object) => ({
  built_in: [builtIn("analyst", "Analyst"), builtIn("data_engineer", "Data Engineer"), builtIn("osprey-admin", "Admin"),
             builtIn("reports_viewer", "Reports Viewer"), builtIn("rule_author", "Rule author"), builtIn("super_user", "Super user")],
  custom: [{ id: "r1", name: "Intel desk", version: 2, rights: ["investigate"], changed_by: "a", changed_at: "", holders: 1, team }],
});  // prettier-ignore

interface PeopleWorld {
  people: object[];
  levels: string[];
  codes: string[];
  inviterCodes: string[];
  arrivals: object[];
  team: object;
  failing: Set<string>;
  /** Resolves when the roles' catalogue may be answered. */
  rolesGate?: Promise<void>;
}

function peopleWorld(change: Partial<PeopleWorld> = {}) {
  const world: PeopleWorld = {
    people: [ANA, BEA, CAL], levels: ["OFFICIAL", "SECRET"], codes: ["C", "P"], inviterCodes: ["C"], arrivals: [],
    team: TEAM, failing: new Set(), ...change,
  };  // prettier-ignore
  const conduit = fake((key) => {
    if (world.failing.has(key)) return new Response("{}", { status: 503 });
    if (key === "GET /v1/me") return { ...ME, receivable_handling_codes: world.inviterCodes };
    if (key === "GET sign-in") return { kind: "keycloak" };
    if (key === "GET /v1/handling-scheme")
      return { classification: world.levels, handling_codes: Object.fromEntries(world.codes.map((c) => [c, {}])) };
    if (key === "GET people") return world.people;
    if (key === "GET people/rows") return { rows: [], without_author: [{ investigation_id: "c3", name: "Wren" }] };
    if (key === "GET roles") return catalogue(world.team);
    if (key === "GET organisation-arrivals") return world.arrivals;
    if (key === "GET people/u1/disable-plan")
      return { person: "u1", not_yet_listed: [], items: [{ kind: "view", id: "v1", label: "A private view" }] };
    if (key === "GET people/u1/ownership") return { withheld: false };
    if (key === "POST people/u1/disable") return new Response('{"detail":{"message":"Bea cannot take it."}}', { status: 409 });
    if (key === "PUT people/u1/access" || key === "PUT people/u1/roles") return ANA;
    if (key === "PUT cases/c3/authors/u2") return new Response("{}", { status: 409 });
    if (key === "PUT teams/r1/lead") return new Response("{}", { status: 409 });
    if (key === "PUT teams/r1/cover") return new Response("{}", { status: 409 });
    return undefined;
  });
  return { world, conduit };
}

const place = (token = "t") => (
  <AdminPlace apiBaseUrl="http://api" bearerToken={token} rights={new Set(["manage_people"])} />
);
/** Draws People, lets everything first asked land, then gives a function asking each read again with a new token. */
async function drawPeople() {
  const view = render(place());
  await screen.findByRole("checkbox", { name: "Analyst for ana" });
  await settle();
  return async () => {
    view.rerender(place("t2"));
    await settle();
    await settle();
  };
}

describe("People: a person's access, when a later read drops the chosen level or code", () => {
  it("keeps both on the screen, says so, and Save access sends them", async () => {
    const { world, conduit } = peopleWorld();
    const readAgain = await drawPeople();
    press("Edit access for ana");
    const level = await select("Clearance for ana");
    choose(level, "SECRET");
    fireEvent.click(screen.getByLabelText("Handling code P for ana"));
    world.levels = ["OFFICIAL"];
    world.codes = ["C"];
    await readAgain();
    expect(level.value).toBe("SECRET");
    expect(shownIn(level)).toBe("SECRET (no longer offered)");
    const code = screen.queryByLabelText("Handling code P for ana (no longer offered)") as HTMLInputElement | null;
    expect(code?.checked).toBe(true);
    expect(saidSomewhere(/SECRET and handling code P are no longer in this deployment's handling scheme/)).toBe(true);
    press("Save access for ana");
    await waitFor(() =>
      expect(conduit.bodyOf("PUT people/u1/access")).toMatchObject({ clearance: "SECRET", receivable_handling_codes: ["P"] }),
    );
  });
});

describe("People: the invite form drawn afresh (AD2)", () => {
  it("says that it was cleared, and says nothing on the first draw or when the same details come back", async () => {
    const { world } = peopleWorld();
    const readAgain = await drawPeople();
    await screen.findByRole("form", { name: "Invite a person" });
    expect(screen.queryByText(/this form was cleared/)).toBeNull();
    world.inviterCodes = [];
    await readAgain();
    expect(saidSomewhere(/What you can give has changed, so this form was cleared/)).toBe(true);
  });
});

describe("People: a chosen person a later list no longer offers", () => {
  it("keeps the disable's recipient on the screen, says so, and sends them", async () => {
    const { world, conduit } = peopleWorld();
    const readAgain = await drawPeople();
    press("Disable ana");
    const box = await select("Transfer to, for A private view");
    choose(box, "u2");
    world.people = [ANA, CAL];
    await readAgain();
    expect(box.value).toBe("u2");
    expect(shownIn(box)).toBe("Bea Engineer (bea) (no longer offered)");
    expect(saidSomewhere(/Bea Engineer \(bea\) is no longer offered for A private view/)).toBe(true);
    press("Transfer and disable ana");
    await waitFor(() =>
      expect(conduit.bodyOf("POST people/u1/disable")).toEqual({ transfers: [{ kind: "view", id: "v1", to: "u2" }] }),
    );
  });

  it("keeps a case's chosen new Author on the screen, says so, and names them", async () => {
    const { world, conduit } = peopleWorld();
    const readAgain = await drawPeople();
    const box = await select("Author for Wren");
    choose(box, "u2");
    world.people = [ANA, CAL];
    await readAgain();
    expect(box.value).toBe("u2");
    expect(saidSomewhere(/Bea Engineer \(bea\) is no longer offered for Wren/)).toBe(true);
    press("Name an Author of Wren");
    await waitFor(() => expect(conduit.asked("PUT cases/c3/authors/u2")).toBe(1));
  });

  it("keeps the account an arrival is to be joined to on the screen, says so, and does not offer Join", async () => {
    const arrival = { subject: "s1", provider_username: "ana@org.example", attempts: 1, last_refused: "2026-11-20T10:00:00Z" };
    const { world } = peopleWorld({ arrivals: [arrival] });
    const readAgain = await drawPeople();
    const box = await select("Account to join ana@org.example to");
    choose(box, "u2");
    world.people = [ANA, CAL];
    await readAgain();
    expect(box.value).toBe("u2");
    expect(saidSomewhere(/Bea Engineer \(bea\) is no longer offered/)).toBe(true);
    expect((screen.getByRole("button", { name: "Join ana@org.example" }) as HTMLButtonElement).disabled).toBe(true);
  });
});

describe("People: the role boxes, when the roles are read after the people", () => {
  it("ticks a custom role the person holds, and Save keeps it beside the administrator's own change", async () => {
    let release!: () => void;
    const gate = new Promise<void>((done) => (release = done));
    const { conduit } = peopleWorld();
    const real = globalThis.fetch;
    vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
      if (String(url).endsWith("/v1/admin/roles")) await gate;
      return real(url, init);
    });
    render(place());
    const analyst = (await screen.findByRole("checkbox", { name: "Analyst for ana" })) as HTMLInputElement;
    fireEvent.click(analyst); // untick, before the roles have landed
    await act(async () => release());
    const custom = (await screen.findByRole("checkbox", { name: "Intel desk for ana" })) as HTMLInputElement;
    expect(custom.checked).toBe(true);
    expect(analyst.checked).toBe(false);
    press("Save roles for ana");
    await waitFor(() => expect(conduit.bodyOf("PUT people/u1/roles")).toEqual({ roles: ["role:r1"] }));
  });
});

describe("People and Roles: a later read that fails", () => {
  it("leaves People, and what is typed, as they were, and says the failure", async () => {
    const { world } = peopleWorld();
    const readAgain = await drawPeople();
    press("Edit access for ana");
    const unit = (await screen.findByLabelText("Unit for ana")) as HTMLInputElement;
    choose(unit, "unit-9");
    world.failing.add("GET people");
    await readAgain();
    expect(unit.isConnected).toBe(true);
    expect(unit.value).toBe("unit-9");
    expect(screen.getAllByRole("alert").length).toBeGreaterThan(0);
  });

  const openRoles = async () => {
    const readAgain = await drawPeople();
    press("Roles");
    await screen.findByRole("button", { name: "Team for Intel desk" });
    return readAgain;
  };

  it("leaves a new role's typed name as it was, and says the failure", async () => {
    const { world } = peopleWorld();
    const view = render(<AdminPlace apiBaseUrl="http://api" bearerToken="t" rights={new Set(["manage_people"])} />);
    await screen.findByRole("checkbox", { name: "Analyst for ana" });
    press("Roles");
    fireEvent.click(await screen.findByRole("button", { name: "New role" }));
    const name = screen.getByLabelText("Role name") as HTMLInputElement;
    choose(name, "Night desk");
    world.failing.add("GET roles");
    view.rerender(place("t2"));
    await settle();
    expect(name.isConnected).toBe(true);
    expect(name.value).toBe("Night desk");
    expect(screen.getAllByRole("alert").length).toBeGreaterThan(0);
  });

  it.each([
    ["Lead of Intel", "lead", "Hand over the lead of Intel", "PUT teams/r1/lead"],
    ["Cover for Intel", "cover", "Save cover for Intel", "PUT teams/r1/cover"],
  ] as const)("%s: a chosen member who has left the team stays, is said, and is sent", async (label, what, button, route) => {
    const { world, conduit } = peopleWorld();
    const readAgain = await openRoles();
    press("Team for Intel desk");
    const box = await select(label);
    choose(box, "u2");
    world.team = { ...TEAM, members: [{ id: "u1", name: "Ana Analyst" }] };
    await readAgain();
    expect(box.value).toBe("u2");
    expect(shownIn(box)).toBe("Bea Engineer (no longer offered)");
    expect(saidSomewhere(/Bea Engineer is no longer a member of this team/)).toBe(true);
    press(button);
    await waitFor(() => expect(conduit.bodyOf(route)).toMatchObject({ [what]: "u2" }));
  });
});

// ---- Connections -------------------------------------------------------------------------------------------------

describe("Connections: the datasets a new connection is bound to", () => {
  const dataset = (id: string, name: string) => ({ id, name, kind: "source", owning_unit: "verify", egress: "none" });
  async function bindTwo(world: { datasets: unknown }) {
    const conduit = fake((key) => {
      if (key === "GET connections") return [];
      if (key === "GET datasets") return world.datasets;
      if (key === "POST connections") return new Response("{}", { status: 409 });
      return undefined;
    });
    const view = render(<Connections api={api("t")} />);
    choose(screen.getByLabelText("Kind"), "json");
    fireEvent.click(await screen.findByRole("checkbox", { name: "Calls" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Visits" }));
    choose(screen.getByLabelText("Connection name"), "drop");
    const readAgain = async () => {
      view.rerender(<Connections api={api("t2")} />);
      await waitFor(() => expect(conduit.asked("GET datasets")).toBe(2));
      await settle();
    };
    return { conduit, readAgain };
  }
  const FIRST = [dataset("d1", "Calls"), dataset("d2", "Visits")];

  it("keeps one a later list drops on the screen, ticked and marked, says so, and sends both", async () => {
    const world = { datasets: FIRST as unknown };
    const { conduit, readAgain } = await bindTwo(world);
    world.datasets = [dataset("d1", "Calls")];
    await readAgain();
    const gone = screen.queryByRole("checkbox", { name: "Visits (no longer offered)" }) as HTMLInputElement | null;
    expect(gone?.checked).toBe(true);
    expect(saidSomewhere(/Visits is no longer offered/)).toBe(true);
    press("Name the connection");
    await waitFor(() => expect(conduit.bodyOf("POST connections")).toMatchObject({ datasets: ["d1", "d2"] }));
  });

  it("keeps the list a later failed read leaves", async () => {
    const world = { datasets: FIRST as unknown };
    const { readAgain } = await bindTwo(world);
    world.datasets = new Response("{}", { status: 503 });
    await readAgain();
    expect((screen.queryByRole("checkbox", { name: "Calls" }) as HTMLInputElement | null)?.checked).toBe(true);
    expect((screen.queryByRole("checkbox", { name: "Visits" }) as HTMLInputElement | null)?.checked).toBe(true);
    expect(screen.queryByText(/no longer offered/)).toBeNull();
  });
});

// ---- Audit -------------------------------------------------------------------------------------------------------

describe("Audit: a chosen person the entries last read do not name", () => {
  it("stays on the screen, is said, and Show entries asks for them", async () => {
    let people = ["Ana Analyst", "Bea Engineer"];
    const asked: (string | null)[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        asked.push(new URL(String(url)).searchParams.get("who"));
        return new Response(JSON.stringify({ entries: [], total: 0, offset: 0, people }), { status: 200 });
      }),
    );
    const view = render(<Audit api={api("t")} />);
    const box = (await screen.findByLabelText("Person")) as HTMLSelectElement;
    await screen.findByRole("option", { name: "Bea Engineer" });
    choose(box, "Bea Engineer");
    people = ["Ana Analyst"];
    view.rerender(<Audit api={api("t2")} />);
    await waitFor(() => expect(asked.length).toBe(2));
    await settle();
    expect(box.value).toBe("Bea Engineer");
    expect(shownIn(box)).toBe("Bea Engineer (no longer offered)");
    expect(saidSomewhere(/Bea Engineer is not among the people in the entries last read/)).toBe(true);
    press("Show entries");
    await waitFor(() => expect(asked.at(-1)).toBe("Bea Engineer"));
  });
});
