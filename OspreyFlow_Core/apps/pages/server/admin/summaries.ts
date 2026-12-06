/**
 * The Admin index's one-line summaries (the 6 December prototype; the conductor's 08:56 list, item 1): each card's line, a count or a
 * state, read as the person from its own section's route, the route the section's page reads. Every count is the route's own answer to
 * this person, so nothing they may not see is in it (rules 3, 4 and 7). A read that is refused (403, 404), fails (5xx, unreachable) or
 * answers in a shape this does not hold is no line: a card says nothing rather than a guess.
 */
import type { Conduit } from "../conduit.js";
import { v1 } from "../conduit.js";
import { ask } from "./section.js";

type Body = unknown;
type Line = (body: Body) => string | undefined;

const isList = (v: unknown): v is unknown[] => Array.isArray(v);
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const plural = (n: number, one: string, many: string = `${one}s`): string => `${n} ${n === 1 ? one : many}`;

/** Each section's read and its line from the answer. Maps reads two (its base maps and its site plans). */
const LINES: Record<string, { path: string[]; query?: Record<string, string | number>; line: Line }[]> = {
  units: [{ path: ["admin", "units"], line: (b) => (isObj(b) && isList(b["units"]) ? plural(b["units"].length, "unit") : undefined) }],
  people: [{
    path: ["admin", "people"],
    line: (b) => {
      if (!isList(b) || !b.every(isObj)) return undefined;
      const people = (b as Record<string, unknown>[]).filter((p) => p["system_account"] !== true);
      const waiting = people.filter((p) => p["enabled"] === true && p["signed_in"] === false).length;
      return plural(people.length, "person", "people") + (waiting > 0 ? ` · ${waiting} invited, not signed in yet` : "");
    },
  }],
  roles: [{ path: ["admin", "roles"], line: (b) => (isObj(b) && isList(b["built_in"]) && isList(b["custom"]) ? `${plural(b["built_in"].length, "built-in role")} · ${b["custom"].length} custom` : undefined) }],
  "grading-scheme": [{ path: ["grading-scheme"], line: (b) => (isObj(b) && typeof b["scheme"] === "string" && isList(b["handling"]) ? `The ${b["scheme"]} scheme · ${plural(b["handling"].length, "handling code")}` : undefined) }],
  datasets: [{ path: ["admin", "datasets"], line: (b) => (isList(b) ? plural(b.length, "dataset") : undefined) }],
  cases: [{
    path: ["admin", "cases"],
    line: (b) => {
      if (!isList(b) || !b.every(isObj)) return undefined;
      const none = (b as Record<string, unknown>[]).filter((c) => c["no_author"] === true).length;
      return plural(b.length, "case") + (none > 0 ? ` · ${none} ${none === 1 ? "has" : "have"} no Author` : "");
    },
  }],
  connections: [{ path: ["admin", "connections"], line: (b) => (isList(b) ? plural(b.length, "connection") : undefined) }],
  models: [{ path: ["admin", "models"], line: (b) => (isObj(b) && isList(b["engines"]) ? plural(b["engines"].length, "engine") : undefined) }],
  maps: [
    { path: ["admin", "maps"], line: (b) => (isObj(b) && isList(b["providers"]) ? plural(b["providers"].length, "base map") : undefined) },
    { path: ["admin", "maps", "site-plans"], line: (b) => (isObj(b) && isList(b["plans"]) ? plural(b["plans"].length, "site plan") : undefined) },
  ],
  "demo-packs": [{
    path: ["admin", "demo-packs"],
    line: (b) => {
      if (!isList(b) || !b.every(isObj)) return undefined;
      const installed = (b as Record<string, unknown>[]).filter((p) => typeof p["loaded_case_id"] === "string");
      if (installed.length === 0) return "None installed";
      return installed.length === 1 && typeof installed[0]?.["title"] === "string" ? `1 installed: ${installed[0]["title"]}` : `${installed.length} installed`;
    },
  }],
  menu: [{ path: ["admin", "menu"], line: (b) => (isObj(b) && isList(b["order"]) ? plural(b["order"].length, "place") + " in the menu" : undefined) }],
  dashboards: [{ path: ["admin", "dashboards"], line: (b) => (isList(b) ? (b.length === 0 ? "None yet" : plural(b.length, "dashboard")) : undefined) }],
  themes: [{ path: ["appearance"], line: (b) => (isObj(b) && typeof b["service_name"] === "string" ? `${b["service_name"]}${typeof b["phase"] === "string" && b["phase"] !== "" ? ` · ${b["phase"]}` : ""}` : undefined) }],
  system: [{
    path: ["admin", "system"],
    line: (b) => {
      if (!isObj(b) || !isList(b["components"]) || !b["components"].every(isObj)) return undefined;
      const all = b["components"] as Record<string, unknown>[];
      const ok = all.filter((c) => c["ok"] === true).length;
      return ok === all.length ? `All ${plural(all.length, "service")} healthy` : `${ok} of ${plural(all.length, "service")} healthy`;
    },
  }],
  operations: [{
    path: ["admin", "schedules"],
    line: (b) => {
      if (!isList(b) || !b.every(isObj)) return undefined;
      const paused = (b as Record<string, unknown>[]).filter((s) => s["paused"] === true).length;
      return plural(b.length, "schedule") + (paused > 0 ? ` · ${paused} paused` : "");
    },
  }],
  audit: [{ path: ["admin", "audit"], query: { offset: 0, limit: 50 }, line: (b) => (isObj(b) && typeof b["total"] === "number" ? `${plural(b["total"], "entry", "entries")} you may read` : undefined) }],
};

/** One section's line, or none: every read the line needs, as the person; a refusal, a failure or a shape not held is no line. */
export async function summaryOf(conduit: Conduit, sectionId: string): Promise<string | undefined> {
  const reads = LINES[sectionId];
  if (reads === undefined) return undefined;
  const parts: string[] = [];
  for (const read of reads) {
    const reply = await ask(conduit, v1(...read.path), read.query);
    if (reply === undefined || reply.status !== 200) return undefined;
    const part = read.line(reply.json);
    if (part === undefined) return undefined;
    parts.push(part);
  }
  return parts.join(" · ");
}
