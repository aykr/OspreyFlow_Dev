// @vitest-environment jsdom
// CO3f: the edges of `lateRead.test.tsx`, each one a case no test there reaches (rule 12).
//  - a read asked while a change saved at once is still going, and answered after it, is late too: the maps'
//    prefetch schedule and *Admit guest accounts*;
//  - what is on the screen is what is sent, even where a later read no longer offers what the administrator chose:
//    a default engine another administrator removed, and a dashboard's level the scheme no longer has.
// All data is synthetic (rule 9). No read path changes here.
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { Dashboards } from "./sections/Dashboards";
import { Maps } from "./sections/Maps";
import { Models } from "./sections/Models";
import { AdminPlace } from "./AdminPlace";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/** As `lateRead.test.tsx`'s: the n-th request of a `METHOD path` is answered as it is asked; one named in `held` is
 * delivered only when `land` lets it go. */
function fake(answer: (key: string, n: number) => unknown, held: string[] = []) {
  const sent: { key: string; body: unknown }[] = [];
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
      const response = new Response(JSON.stringify(body === undefined ? {} : body), { status: body === undefined ? 404 : 200 });
      const read = response.json.bind(response);
      response.json = async () => {
        const value: unknown = await read();
        landed.push(label);
        return value;
      };
      return response;
    }),
  );
  const land = async (label: string) => {
    await act(async () => {
      gates.get(label)?.release();
      await new Promise((done) => setTimeout(done, 20));
    });
  };
  const bodyOf = (key: string) => sent.filter((s) => s.key === key).at(-1)?.body;
  return { asked, land, landed, bodyOf };
}

const api = (bearerToken: string) => ({ apiBaseUrl: "http://api", bearerToken });

describe("a read asked while a change is still going", () => {
  it("never puts the prefetch schedule back", async () => {
    const maps = (everyHours: number | null) => ({
      default: "osm-local", providers: [], changed_in_admin: false, areas: [], next_run_at: null,
      basemap: { basemaps: [], glyphs_installed: false, glyph_fonts: [], builder_ready: true, builder_state: "Ready.", regions: ["rutland"] },
      schedule: { every_hours: everyHours },
    });  // prettier-ignore
    const conduit = fake(
      (key) => {
        if (key === "GET maps") return maps(null);
        if (key === "GET maps/history") return { entries: [] };
        if (key === "PUT maps/schedule") return maps(24);
        return undefined;
      },
      ["PUT maps/schedule#1", "GET maps#2"],
    );
    const view = render(<Maps api={api("t")} />);
    const select = (await screen.findByLabelText("Fetch every area")) as HTMLSelectElement;
    fireEvent.change(select, { target: { value: "24" } }); // sent, not yet answered
    view.rerender(<Maps api={api("t2")} />);
    await waitFor(() => expect(conduit.asked("GET maps")).toBe(2));
    await conduit.land("PUT maps/schedule#1");
    expect(select.value).toBe("24");
    await conduit.land("GET maps#2");
    expect(conduit.landed).toContain("GET maps#2");
    expect(select.value).toBe("24");
  });

  it("never puts Admit guest accounts back", async () => {
    const conduit = fake(
      (key) => {
        // `/v1/me` is never answered: the one read that repeats is the new token's.
        if (key === "GET sign-in") return { kind: "entra" };
        if (key === "GET sign-in/guests") return { admitted: false };
        if (key === "PUT sign-in/guests") return { admitted: true };
        if (key === "GET people") return [];
        if (key === "GET people/rows") return { rows: [], without_author: [] };
        if (key === "GET roles") return { built_in: [], custom: [] };
        if (key === "GET organisation-arrivals") return [];
        if (key === "GET /v1/handling-scheme") return { classification: ["OFFICIAL"], handling_codes: {} };
        return undefined;
      },
      ["GET /v1/me#1", "GET /v1/me#2", "PUT sign-in/guests#1", "GET sign-in/guests#2"],
    );
    const rights = new Set(["manage_people"]);
    const view = render(<AdminPlace {...api("t")} rights={rights} />);
    const box = (await screen.findByLabelText("Admit guest accounts")) as HTMLInputElement;
    await waitFor(() => expect(box.disabled).toBe(false));
    fireEvent.click(box); // sent, not yet answered
    view.rerender(<AdminPlace {...api("t2")} rights={rights} />);
    await waitFor(() => expect(conduit.asked("GET sign-in/guests")).toBe(2));
    await conduit.land("PUT sign-in/guests#1");
    expect(box.checked).toBe(true);
    await conduit.land("GET sign-in/guests#2");
    expect(conduit.landed).toContain("GET sign-in/guests#2");
    expect(box.checked).toBe(true);
  });
});

describe("a later read that no longer offers what was chosen: the screen shows what is sent", () => {
  it("drops a chosen default engine another administrator has removed", async () => {
    const engine = (name: string, label: string) => ({
      provider: { name, label, roles: { extraction: "model-1" }, api_base: null, privacy_contract: false, contract_reference: null },
      key_state: "none", key_set_at: null, key_set_by: null, default_for: [],
    });  // prettier-ignore
    const models = (engines: object[]) => ({
      engines, defaults: {}, local_only: false, sendable_handling_codes: ["O"], source: "models file", engine_kinds: ["provider"],
      local_models: { extraction: "qwen2.5:7b-instruct", vision: null, transcription: null, embedding: "all-minilm" },
    });  // prettier-ignore
    const none = { calls: 0, succeeded: 0, failed: 0, prompt_tokens: 0, completion_tokens: 0, tokens: 0 };
    const conduit = fake((key, n) => {
      if (key === "GET models") return models(n === 1 ? [engine("gemini", "Gemini")] : []);
      if (key === "GET models/history") return { entries: [] };
      if (key === "GET models/usage") return { start: "2026-11-01", end: "2026-11-08", rows: [], by_engine: {}, by_job: {}, total: none };
      if (key === "PUT models/defaults") return models([]);
      return undefined;
    });
    const view = render(<Models api={api("t")} />);
    const select = (await screen.findByLabelText("Extraction and Ask", { selector: "select" })) as HTMLSelectElement;
    fireEvent.change(select, { target: { value: "gemini" } });
    view.rerender(<Models api={api("t2")} />);
    await waitFor(() => expect(screen.queryByRole("button", { name: "Remove Gemini" })).toBeNull());
    expect(select.value).toBe("local");
    fireEvent.click(screen.getByRole("button", { name: "Save the defaults" }));
    await waitFor(() => expect(conduit.bodyOf("PUT models/defaults")).toEqual({ defaults: {} }));
  });

  it("shows and registers the first level when the chosen one has left the scheme", async () => {
    const conduit = fake((key, n) => {
      if (key === "GET dashboards") return [];
      if (key === "GET dashboards/sign-in") return { kind: "keycloak" };
      if (key === "GET /v1/handling-scheme")
        return { classification: n === 1 ? ["OFFICIAL", "SECRET"] : ["PUBLIC"], handling_codes: {} };
      if (key === "POST dashboards")
        return { dashboard: { client_id: "osprey-dashboard-board", account_id: "sa-1", clearance: "PUBLIC", org_unit: "verify" }, secret: "s3cret" };
      return undefined;
    });
    const view = render(<Dashboards api={api("t")} />);
    const select = (await screen.findByLabelText("Dashboard reads at clearance")) as HTMLSelectElement;
    await waitFor(() => expect(select.value).toBe("OFFICIAL"));
    fireEvent.change(select, { target: { value: "SECRET" } });
    view.rerender(<Dashboards api={api("t2")} />);
    await screen.findByRole("option", { name: "PUBLIC" });
    expect(select.value).toBe("PUBLIC");
    fireEvent.change(screen.getByLabelText("Dashboard name"), { target: { value: "board" } });
    fireEvent.change(screen.getByLabelText("Dashboard unit"), { target: { value: "verify" } });
    fireEvent.click(screen.getByRole("button", { name: "Register" }));
    await waitFor(() => expect(conduit.bodyOf("POST dashboards")).toMatchObject({ clearance: "PUBLIC" }));
  });
});
