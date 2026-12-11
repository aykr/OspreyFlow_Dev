/**
 * The deployment's session length (`governance.session_hours`, written as `OSPREY_PAGES_SESSION_HOURS`; ADR-152 decision 4 and
 * ADR-050 Amendment 4, amended). Absent: exactly today's policy (idle an hour, absolute eight hours). 9 to 12: the absolute
 * limit is that many hours and the idle limit rises to the same, so a break between captures does not sign the person out.
 * No key's TTL ever passes what remains of the identity provider's own session.
 */
import { afterEach, describe, expect, it } from "vitest";

import { loadConfig } from "../../server/config.js";
import {
  ABSOLUTE_SECONDS,
  DEFAULT_SESSION_HOURS,
  IDLE_SECONDS,
  MAX_SESSION_HOURS,
  absoluteSeconds,
  configureSessionHours,
  idleSeconds,
  ttlSeconds,
} from "../../server/sessionPolicy.js";
import type { SessionRecord } from "../../server/sessionPolicy.js";

const SECRET = "s".repeat(40);
const HOUR = 3600;

function record(createdAt: number, idpEnds: number): SessionRecord {
  return { v: 1, subject: "s", displayName: "n", accessToken: "a", refreshToken: "r", csrfToken: "c".repeat(43), createdAt, idpSessionExpiresAt: idpEnds };
}

afterEach(() => configureSessionHours(undefined));

describe("OSPREY_PAGES_SESSION_HOURS", () => {
  it("absent: the service's own default, today's policy", () => {
    expect(loadConfig({ OSPREY_PAGES_SESSION_SECRET: SECRET }).sessionHours).toBeUndefined();
    expect(idleSeconds()).toBe(IDLE_SECONDS);
    expect(absoluteSeconds()).toBe(ABSOLUTE_SECONDS);
  });
  it.each(["12", "9", "8"])("%s is read as a whole number of hours", (raw) => {
    expect(loadConfig({ OSPREY_PAGES_SESSION_SECRET: SECRET, OSPREY_PAGES_SESSION_HOURS: raw }).sessionHours).toBe(Number(raw));
  });
  it.each(["7", "13", "0", "1.5", "ten", "-9", ""])("%j is refused in words naming the setting", (raw) => {
    expect(() => loadConfig({ OSPREY_PAGES_SESSION_SECRET: SECRET, OSPREY_PAGES_SESSION_HOURS: raw })).toThrow(/OSPREY_PAGES_SESSION_HOURS/);
  });
});

describe("the session's limits follow the setting", () => {
  it("12 hours: absolute and idle are both twelve hours", () => {
    configureSessionHours(12);
    expect(absoluteSeconds()).toBe(12 * HOUR);
    expect(idleSeconds()).toBe(12 * HOUR);
  });
  it("8 hours set explicitly is today's policy, idle an hour", () => {
    configureSessionHours(8);
    expect(idleSeconds()).toBe(IDLE_SECONDS);
    expect(absoluteSeconds()).toBe(ABSOLUTE_SECONDS);
  });
  it("a key's TTL at 12 hours is 12 hours from sign-in, not an hour", () => {
    configureSessionHours(12);
    const now = 1_000_000_000_000;
    expect(ttlSeconds(record(now, now + 13 * HOUR * 1000), now)).toBe(12 * HOUR);
  });
  it("never passes what remains of the identity provider's own session", () => {
    configureSessionHours(12);
    const now = 1_000_000_000_000;
    expect(ttlSeconds(record(now, now + 10 * HOUR * 1000), now)).toBe(10 * HOUR);
  });
  it("never passes what remains of the absolute limit", () => {
    configureSessionHours(12);
    const created = 1_000_000_000_000;
    const now = created + 11 * HOUR * 1000;
    expect(ttlSeconds(record(created, created + 20 * HOUR * 1000), now)).toBe(HOUR);
  });
  it("without the setting, the TTL is still the idle hour", () => {
    const now = 1_000_000_000_000;
    expect(ttlSeconds(record(now, now + 10 * HOUR * 1000), now)).toBe(HOUR);
  });
});

describe("the two bounds agree", () => {
  it("config.ts's range is sessionPolicy's range", () => {
    expect(() => configureSessionHours(DEFAULT_SESSION_HOURS - 1)).toThrow();
    expect(() => configureSessionHours(MAX_SESSION_HOURS + 1)).toThrow();
    configureSessionHours(MAX_SESSION_HOURS);
    configureSessionHours(DEFAULT_SESSION_HOURS);
    const base = { OSPREY_PAGES_SESSION_SECRET: SECRET };
    expect(() => loadConfig({ ...base, OSPREY_PAGES_SESSION_HOURS: String(DEFAULT_SESSION_HOURS - 1) })).toThrow();
    expect(() => loadConfig({ ...base, OSPREY_PAGES_SESSION_HOURS: String(MAX_SESSION_HOURS + 1) })).toThrow();
    expect(loadConfig({ ...base, OSPREY_PAGES_SESSION_HOURS: String(MAX_SESSION_HOURS) }).sessionHours).toBe(MAX_SESSION_HOURS);
  });
});
