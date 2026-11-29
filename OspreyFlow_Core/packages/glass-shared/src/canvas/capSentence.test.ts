// The cap's one sentence (slice GG2f1a; `spec/02_GLASS_FRONTEND.md` §3.1 "At the working set's cap"): one plain function both front
// ends say it with, the React canvas's refusal and over-cap dialog (`ViewOverCapDialog.tsx`'s `figure`, re-pointed) and the links-among
// call's refusal (`linksAmong.ts`, which printed the route's `cap_kind` raw: "edges"), and the GOV.UK live page's refusal.
import { afterEach, describe, expect, it, vi } from "vitest";

import { capSentence } from "./capSentence";
import { showLinksAmong } from "./linksAmong";

describe("capSentence", () => {
  it("says nodes in the spec's words, with the figures grouped", () => {
    expect(capSentence({ cap_kind: "nodes", cap: 50_000, would_be: 63_210 })).toBe("Too many for the canvas: 63,210 nodes against a limit of 50,000.");
  });

  it("says links for the route's 'edges', never the field's value", () => {
    expect(capSentence({ cap_kind: "edges", cap: 250_000, would_be: 251_000 })).toBe("Too many for the canvas: 251,000 links against a limit of 250,000.");
  });
});

describe("the links-among call's refusal says the one sentence", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("a 409 limit_exceeded of edges is said as links", async () => {
    vi.stubGlobal("fetch", async () => new Response(JSON.stringify({ error: "limit_exceeded", cap_kind: "edges", cap: 250000, would_be: 251000 }), { status: 409 }));
    await expect(showLinksAmong("http://api.test", "tok", "inv-1", null)).rejects.toThrow(
      "Too many for the canvas: 251,000 links against a limit of 250,000. Select fewer nodes and try again.",
    );
  });

  it("a refusal with no cap_kind is said as links too (the route's default is edges)", async () => {
    vi.stubGlobal("fetch", async () => new Response(JSON.stringify({ error: "limit_exceeded", cap: 250000, would_be: 251000 }), { status: 409 }));
    await expect(showLinksAmong("http://api.test", "tok", "inv-1", null)).rejects.toThrow("251,000 links against a limit of 250,000.");
  });
});
