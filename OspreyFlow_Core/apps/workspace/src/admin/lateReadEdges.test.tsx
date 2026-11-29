// @vitest-environment jsdom
// CO3f: the edges of `lateRead.test.tsx`, each one a case no test there reaches (rule 12): a read asked while a change
// saved at once is still going, and answered after it, is late too: the maps' prefetch schedule and *Admit guest
// accounts*. A later read that no longer offers what was chosen is `lateReadWithdrawn.test.tsx`.
// All data is synthetic (rule 9). No read path changes here.
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { Maps } from "./sections/Maps";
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
  return { asked, land, landed };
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
