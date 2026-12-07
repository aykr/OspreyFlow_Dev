/**
 * The test kit's page opener and recorded Conduit (0.7.5 foundation, slice K2).
 *
 * Which test fails if the kit is broken (rule 15):
 *  - a page that makes a request the recording does not hold is answered anyway                  -> K2b
 *  - the recorded Conduit answers a request that does not carry the person's own bearer          -> K2c
 *  - the page is not signed in, or the recording is not what it reads                            -> K2a
 */
import { afterEach, describe, expect, it } from "vitest";

import { closeAll, openPage, recordedConduit, recording } from "./page.js";

afterEach(closeAll);

describe("the kit's page opener", () => {
  it("K2a: opens Home signed in, against the recording, and every request it made was recorded", async () => {
    const page = await openPage("/", { recording: "home" });
    expect(page.status).toBe(200);
    expect(page.text).toContain("Harbour records");
    expect(page.unrecorded).toEqual([]);
    expect(page.calls).toContain("GET /v1/me/needs-you");
  });

  it("K2b: a request the recording does not hold fails the test, naming the request", async () => {
    const home = recording("home");
    const without = { ...home, answers: home.answers.filter((a) => a.request !== "GET /v1/me/needs-you") };
    await expect(openPage("/", { recording: without })).rejects.toThrow(/no recording: GET \/v1\/me\/needs-you/);
  });

  it("K2d: an answer with a `when` is taken only for a body that sends those fields, before one with none (FC6 part 4)", async () => {
    const asked = (bucketing: string): RequestInit => ({ method: "POST", headers: { authorization: "Bearer t", "content-type": "application/json" }, body: JSON.stringify({ filter: {}, bucketing }) });
    const rec = { answers: [
      { request: "POST /v1/analytics/histogram", status: 200, body: { said: "plain" } },
      { request: "POST /v1/analytics/histogram", when: { bucketing: "categorical" }, status: 200, body: { said: "kinds" } },
    ] };
    const conduit = await recordedConduit(rec, "t");
    expect(await (await fetch(`${conduit.url}/v1/analytics/histogram`, asked("categorical"))).json()).toEqual({ said: "kinds" });
    expect(await (await fetch(`${conduit.url}/v1/analytics/histogram`, asked("fixed_interval"))).json()).toEqual({ said: "plain" });
    // Review3's S1: with no plain answer, a body no `when` fits is not recorded (501), never given a conditioned answer.
    const only = await recordedConduit({ answers: [rec.answers[1]] as typeof rec.answers }, "t");
    expect((await fetch(`${only.url}/v1/analytics/histogram`, asked("fixed_interval"))).status).toBe(501);
    await only.close();
    // The order of the answers is not what decides: the plain answer listed first still loses to a `when` that fits.
    const reversed = await recordedConduit({ answers: [rec.answers[1], rec.answers[0]] as typeof rec.answers }, "t");
    expect(await (await fetch(`${reversed.url}/v1/analytics/histogram`, asked("categorical"))).json()).toEqual({ said: "kinds" });
    expect(await (await fetch(`${reversed.url}/v1/analytics/histogram`, asked("fixed_interval"))).json()).toEqual({ said: "plain" });
    await conduit.close();
    await reversed.close();
  });

  it("K2c: the recorded Conduit refuses a request without the person's bearer, as the real one does", async () => {
    const conduit = await recordedConduit(recording("home"), "the-person's-token");
    const none = await fetch(`${conduit.url}/v1/me`);
    expect(none.status).toBe(401);
    const other = await fetch(`${conduit.url}/v1/me`, { headers: { authorization: "Bearer someone-else" } });
    expect(other.status).toBe(401);
    const own = await fetch(`${conduit.url}/v1/me`, { headers: { authorization: "Bearer the-person's-token" } });
    expect(own.status).toBe(200);
  });
});
